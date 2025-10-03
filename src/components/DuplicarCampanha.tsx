import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";

interface Campaign {
  id: string;
  name: string;
  type: string;
  start_date: string;
  finish_date: string;
  status: string;
}

interface CampaignItem {
  id: string;
  title: string;
  thumbnail: string;
  price: number;
  campaign_price: number;
  sku?: string;
}

interface ItemToAdd {
  id: string;
  price: number;
  selected: boolean;
}

interface DuplicarCampanhaProps {
  selectedOwnerId: string;
  onClose: () => void;
}

export function DuplicarCampanha({ selectedOwnerId, onClose }: DuplicarCampanhaProps) {
  const { toast } = useToast();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [sourceCampaignId, setSourceCampaignId] = useState("");
  const [targetCampaignId, setTargetCampaignId] = useState("");
  
  const [sourceCampaign, setSourceCampaign] = useState<Campaign | null>(null);
  const [targetCampaign, setTargetCampaign] = useState<Campaign | null>(null);
  
  const [sourceItems, setSourceItems] = useState<CampaignItem[]>([]);
  const [targetItems, setTargetItems] = useState<CampaignItem[]>([]);
  const [itemsToAdd, setItemsToAdd] = useState<ItemToAdd[]>([]);

  const loadCampaigns = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-all-campaigns", {
        body: { owner_id: selectedOwnerId },
      });

      if (error) throw error;

      console.log('Campanhas carregadas:', data);
      setCampaigns(data.campaigns || []);
    } catch (error: any) {
      console.error('Erro ao carregar campanhas:', error);
      toast({
        title: "Erro ao carregar campanhas",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const loadCampaignItems = async (campaignId: string, isSource: boolean) => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-campaign-items", {
        body: { owner_id: selectedOwnerId, campaign_id: campaignId },
      });

      if (error) throw error;

      console.log(`Itens da campanha ${campaignId} (${isSource ? 'origem' : 'destino'}):`, data);

      if (isSource) {
        setSourceItems(data.items || []);
      } else {
        setTargetItems(data.items || []);
      }
    } catch (error: any) {
      console.error('Erro ao carregar itens:', error);
      toast({
        title: "Erro ao carregar itens da campanha",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleNextStep = async () => {
    if (step === 1) {
      await loadCampaigns();
      setStep(2);
    } else if (step === 2) {
      if (!sourceCampaignId) {
        toast({
          title: "Selecione a campanha de origem",
          variant: "destructive",
        });
        return;
      }
      const selected = campaigns.find(c => c.id === sourceCampaignId);
      setSourceCampaign(selected || null);
      await loadCampaignItems(sourceCampaignId, true);
      setStep(3);
    } else if (step === 3) {
      if (!targetCampaignId) {
        toast({
          title: "Selecione a campanha de destino",
          variant: "destructive",
        });
        return;
      }
      const selected = campaigns.find(c => c.id === targetCampaignId);
      setTargetCampaign(selected || null);
      await loadCampaignItems(targetCampaignId, false);
      
      // Initialize items to add
      const targetItemIds = new Set(targetItems.map(item => item.id));
      const items = sourceItems
        .filter(item => !targetItemIds.has(item.id))
        .map(item => ({
          id: item.id,
          price: item.campaign_price,
          selected: true,
        }));
      
      setItemsToAdd(items);
      setStep(4);
    }
  };

  const handlePreviousStep = () => {
    if (step > 1) {
      setStep(step - 1);
    }
  };

  const handleConfirm = async () => {
    const selectedItems = itemsToAdd.filter(item => item.selected);
    
    if (selectedItems.length === 0) {
      toast({
        title: "Selecione pelo menos um item",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    try {
      const items = selectedItems.map(item => ({
        item_id: item.id,
        price: item.price,
      }));

      const { error } = await supabase.functions.invoke("ml-add-items-to-campaign", {
        body: {
          owner_id: selectedOwnerId,
          campaign_id: targetCampaignId,
          items,
        },
      });

      if (error) throw error;

      toast({
        title: "Itens adicionados com sucesso",
        description: `${selectedItems.length} itens foram adicionados à campanha`,
      });
      
      onClose();
    } catch (error: any) {
      toast({
        title: "Erro ao adicionar itens",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const updateItemPrice = (itemId: string, newPrice: string) => {
    setItemsToAdd(items =>
      items.map(item =>
        item.id === itemId ? { ...item, price: parseFloat(newPrice) || 0 } : item
      )
    );
  };

  const toggleItemSelection = (itemId: string) => {
    setItemsToAdd(items =>
      items.map(item =>
        item.id === itemId ? { ...item, selected: !item.selected } : item
      )
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">Duplicar Campanha</h2>
        <p className="text-muted-foreground mt-1">
          Escolha uma campanha que você deseja duplicar. Você apenas pode duplicar campanhas do tipo campanha de vendedor e tradicional.
        </p>
      </div>

      <div className="flex gap-2">
        {[1, 2, 3, 4].map((s) => (
          <div
            key={s}
            className={`flex-1 h-2 rounded ${
              s <= step ? "bg-primary" : "bg-muted"
            }`}
          />
        ))}
      </div>

      <div className="flex gap-4 text-sm">
        <div className={step >= 1 ? "text-primary font-medium" : "text-muted-foreground"}>
          1. Conta
        </div>
        <div className={step >= 2 ? "text-primary font-medium" : "text-muted-foreground"}>
          2. Método
        </div>
        <div className={step >= 3 ? "text-primary font-medium" : "text-muted-foreground"}>
          3. Campanha (origem)
        </div>
        <div className={step >= 4 ? "text-primary font-medium" : "text-muted-foreground"}>
          4. Campanha (destino)
        </div>
      </div>

      {step === 1 && (
        <Card className="p-6">
          <p>Conta selecionada automaticamente</p>
        </Card>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <Card className="p-6">
            <Label>Campanha de Origem</Label>
            <Select value={sourceCampaignId} onValueChange={setSourceCampaignId}>
              <SelectTrigger className="mt-2">
                <SelectValue placeholder="Selecione a campanha de origem" />
              </SelectTrigger>
              <SelectContent>
                {campaigns.map((campaign) => (
                  <SelectItem key={campaign.id} value={campaign.id}>
                    {campaign.name} - {campaign.type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Card>
        </div>
      )}

      {step === 3 && sourceCampaign && (
        <div className="space-y-4">
          <Card className="p-6">
            <h3 className="font-semibold text-lg mb-4">{sourceCampaign.name}</h3>
            <p className="text-sm text-muted-foreground mb-2">
              {sourceCampaign.type === 'SELLER_CAMPAIGN' ? 'Campanha do vendedor' : 'Tradicional'}
            </p>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span>Início:</span>
                <span>{new Date(sourceCampaign.start_date).toLocaleDateString('pt-BR')}</span>
              </div>
              <div className="flex justify-between">
                <span>Término:</span>
                <span>{new Date(sourceCampaign.finish_date).toLocaleDateString('pt-BR')}</span>
              </div>
              <div className="flex justify-between">
                <span>Itens:</span>
                <span>{sourceItems.length}</span>
              </div>
            </div>
          </Card>

          <Card className="p-6">
            <Label>Campanha de Destino</Label>
            <Select value={targetCampaignId} onValueChange={setTargetCampaignId}>
              <SelectTrigger className="mt-2">
                <SelectValue placeholder="Selecione a campanha de destino" />
              </SelectTrigger>
              <SelectContent>
                {campaigns
                  .filter(c => c.id !== sourceCampaignId)
                  .map((campaign) => (
                    <SelectItem key={campaign.id} value={campaign.id}>
                      {campaign.name} - {campaign.type}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Card>
        </div>
      )}

      {step === 4 && sourceCampaign && targetCampaign && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Card className="p-6">
              <h3 className="font-semibold text-lg mb-4">{sourceCampaign.name}</h3>
              <p className="text-sm text-muted-foreground">
                {sourceCampaign.type === 'SELLER_CAMPAIGN' ? 'Campanha do vendedor' : 'Tradicional'}
              </p>
            </Card>
            <Card className="p-6">
              <h3 className="font-semibold text-lg mb-4">{targetCampaign.name}</h3>
              <p className="text-sm text-muted-foreground">
                {targetCampaign.type === 'SELLER_CAMPAIGN' ? 'Campanha do vendedor' : 'Tradicional'}
              </p>
            </Card>
          </div>

          <div className="space-y-3 max-h-[400px] overflow-y-auto">
            {sourceItems
              .filter(sourceItem => itemsToAdd.some(i => i.id === sourceItem.id))
              .map((sourceItem) => {
                const itemToAdd = itemsToAdd.find(i => i.id === sourceItem.id)!;
                return (
                  <Card key={sourceItem.id} className="p-4">
                    <div className="flex items-center gap-4">
                      <Checkbox
                        checked={itemToAdd.selected}
                        onCheckedChange={() => toggleItemSelection(sourceItem.id)}
                      />
                      <img
                        src={sourceItem.thumbnail}
                        alt={sourceItem.title}
                        className="w-16 h-16 object-cover rounded"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">{sourceItem.title}</p>
                        <p className="text-xs text-muted-foreground">MLB: {sourceItem.id}</p>
                        {sourceItem.sku && (
                          <p className="text-xs text-muted-foreground">SKU: {sourceItem.sku}</p>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-4 text-sm">
                        <div>
                          <p className="text-xs text-muted-foreground">Original</p>
                          <p className="font-medium">R$ {sourceItem.price.toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Campanha X</p>
                          <p className="font-medium">R$ {sourceItem.campaign_price.toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Campanha Y</p>
                          <Input
                            type="number"
                            step="0.01"
                            value={itemToAdd.price}
                            onChange={(e) => updateItemPrice(sourceItem.id, e.target.value)}
                            className="h-8"
                            disabled={!itemToAdd.selected}
                          />
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
          </div>
          
          {itemsToAdd.length === 0 && (
            <Card className="p-6 text-center">
              <p className="text-muted-foreground">
                Todos os itens da campanha de origem já estão na campanha de destino.
              </p>
            </Card>
          )}
        </div>
      )}

      <div className="flex justify-between pt-4">
        <Button
          variant="outline"
          onClick={step === 1 ? onClose : handlePreviousStep}
        >
          {step === 1 ? "Cancelar" : "Voltar Passo"}
        </Button>
        <Button
          onClick={step === 4 ? handleConfirm : handleNextStep}
          disabled={loading}
        >
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {step === 4 ? "Confirmar" : "Avançar"}
        </Button>
      </div>
    </div>
  );
}
