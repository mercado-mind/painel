import { useState, useEffect } from "react";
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
import { Loader2, AlertTriangle } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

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
  original_price: number;
  price: number;
  status: string;
}

interface ItemToAdd {
  id: string;
  price: number;
  selected: boolean;
}

interface PriceValidation {
  status: string;
  price?: number;
  original_price?: number;
  min_discounted_price?: number;
  max_discounted_price?: number;
  suggested_discounted_price?: number;
  meli_percentage?: number;
  seller_percentage?: number;
  offer_id?: string;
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
  const [eligibleItems, setEligibleItems] = useState<string[]>([]);
  const [itemsToAdd, setItemsToAdd] = useState<ItemToAdd[]>([]);
  const [roundValues, setRoundValues] = useState(false);
  const [priceValidations, setPriceValidations] = useState<Record<string, PriceValidation>>({});

  // Initialize itemsToAdd when source and target items are loaded
  useEffect(() => {
    if (sourceItems.length > 0) {
      const availableItems = sourceItems.filter(item => {
        const targetItem = targetItems.find(t => t.id === item.id);
        const validation = priceValidations[item.id];
        
        // Priority 1: Check priceValidations for status (most reliable source)
        if (validation && validation.status) {
          const status = validation.status.toLowerCase();
          // Include items with 'candidate' status or not yet started
          return status === 'candidate' || status === 'pending';
        }
        
        // Priority 2: If item is in target campaign
        if (targetItem) {
          const status = targetItem.status.toLowerCase();
          // Only include if status is 'candidate' (not 'started')
          return status === 'candidate';
        }
        
        // Priority 3: If item is NOT in target campaign, check if it's eligible
        // For SMART/UNHEALTHY_STOCK campaigns, eligibleItems will be empty
        // In that case, consider all items as eligible
        if (eligibleItems.length === 0 && targetCampaign?.type && 
            (targetCampaign.type === 'SMART' || targetCampaign.type === 'UNHEALTHY_STOCK')) {
          return true; // All items are eligible for SMART/UNHEALTHY_STOCK
        }
        
        return eligibleItems.includes(item.id);
      });

      setItemsToAdd(availableItems.map(item => ({
        id: item.id,
        price: item.price,
        selected: true
      })));
      
      console.log('Itens disponíveis após filtro:', availableItems.length, 'de', sourceItems.length);
    } else {
      setItemsToAdd([]);
    }
  }, [sourceItems, targetItems, eligibleItems, targetCampaign, priceValidations]);

  const loadCampaigns = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-campaigns", {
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
        body: {
          owner_id: selectedOwnerId,
          campaign_id: campaignId
        },
      });

      if (error) throw error;

      console.log(`Itens da campanha ${campaignId} (${isSource ? 'origem' : 'destino'}):`, data);

      const items = data.items || [];

      if (isSource) {
        // Para origem, filtrar apenas itens "started"
        setSourceItems(items.filter((item: CampaignItem) => item.status === 'started'));
      } else {
        // Para destino, considerar "started" e "candidate"
        setTargetItems(items.filter((item: CampaignItem) =>
          item.status === 'started' || item.status === 'candidate'
        ));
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

  const loadEligibleItems = async (campaignId: string) => {
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-campaign-eligible", {
        body: {
          owner_id: selectedOwnerId,
          campaign_id: campaignId
        },
      });

      if (error) throw error;

      console.log('Itens elegíveis:', data);
      const itemIds = (data.items || []).map((item: any) => item.id);
      setEligibleItems(itemIds);
    } catch (error: any) {
      console.error('Erro ao carregar itens elegíveis:', error);
      toast({
        title: "Erro ao carregar itens elegíveis",
        description: error.message,
        variant: "destructive",
      });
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
      
      // Load campaign items, eligible items and price validations
      setLoading(true);
      try {
        await Promise.all([
          loadCampaignItems(sourceCampaignId, true),
          loadCampaignItems(targetCampaignId, false),
          loadEligibleItems(targetCampaignId)
        ]);
        
        // Load price validations for target campaign
        if (selected) {
          await loadPriceValidations(targetCampaignId, selected.type);
        }
      } finally {
        setLoading(false);
      }
      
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

    if (!targetCampaign) {
      toast({
        title: "Erro",
        description: "Campanha de destino não encontrada",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    const results = {
      success: [] as string[],
      errors: [] as { id: string; error: string }[]
    };

    try {
      // Process each item individually
      for (const item of selectedItems) {
        const finalPrice = roundValues ? Math.round(item.price) : item.price;
        
        try {
          const { data, error } = await supabase.functions.invoke("ml-add-items-to-campaign", {
            body: {
              owner_id: selectedOwnerId,
              campaign_id: targetCampaignId,
              promotion_type: targetCampaign.type,
              item_id: item.id,
              price: finalPrice,
            },
          });

          if (error) {
            results.errors.push({ id: item.id, error: error.message });
          } else if (data?.error) {
            results.errors.push({ id: item.id, error: data.error });
          } else {
            results.success.push(item.id);
          }
        } catch (err: any) {
          results.errors.push({ id: item.id, error: err.message || 'Erro desconhecido' });
        }
      }

      // Show summary
      if (results.success.length > 0) {
        toast({
          title: "Itens adicionados",
          description: `${results.success.length} de ${selectedItems.length} itens foram adicionados com sucesso`,
        });
      }

      if (results.errors.length > 0) {
        console.error('Erros ao adicionar itens:', results.errors);
        toast({
          title: "Alguns itens não foram adicionados",
          description: `${results.errors.length} itens falharam. Verifique o console para detalhes.`,
          variant: "destructive",
        });
      }
      
      // Close if at least one item was successful
      if (results.success.length > 0) {
        onClose();
      }
    } finally {
      setLoading(false);
    }
  };

  const updateItemPrice = (itemId: string, newPrice: number) => {
    setItemsToAdd(items =>
      items.map(item =>
        item.id === itemId ? { ...item, price: newPrice } : item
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

  const toggleSelectAll = () => {
    const allSelected = itemsToAdd.every(item => item.selected);
    setItemsToAdd(items =>
      items.map(item => ({ ...item, selected: !allSelected }))
    );
  };

  const loadPriceValidations = async (campaignId: string, campaignType: string) => {
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-promotion-validation", {
        body: {
          owner_id: selectedOwnerId,
          promotion_id: campaignId,
          promotion_type: campaignType
        },
      });

      if (error) throw error;

      console.log('Price validations received:', data);
      console.log('Validations object keys:', Object.keys(data.validations || {}));
      setPriceValidations(data.validations || {});
    } catch (error: any) {
      console.error('Erro ao carregar validações de preço:', error);
      // Don't show error toast, validations are optional
    }
  };

  const canChangePriceFreely = (campaignType: string) => {
    return ['DEAL', 'DOD', 'LIGHTNING', 'SELLER_CAMPAIGN'].includes(campaignType);
  };

  const isPriceDefinedByML = (campaignType: string) => {
    return ['MARKETPLACE_CAMPAIGN', 'VOLUME', 'SMART', 'PRICE_MATCHING'].includes(campaignType);
  };

  const getPriceWarning = (itemId: string, sourcePrice: number, sourceOriginalPrice: number) => {
    const validation = priceValidations[itemId];
    if (!validation) return null;

    const warnings: string[] = [];

    // Check min/max range
    if (validation.min_discounted_price !== undefined && validation.max_discounted_price !== undefined) {
      if (sourcePrice < validation.min_discounted_price || sourcePrice > validation.max_discounted_price) {
        const suggested = validation.suggested_discounted_price || validation.min_discounted_price;
        warnings.push(
          `Valor fora do intervalo R$ ${validation.min_discounted_price.toFixed(2)} - R$ ${validation.max_discounted_price.toFixed(2)}. Valor sugerido: R$ ${suggested.toFixed(2)}`
        );
      }
    }

    // Check if target campaign has different price and ML defines it
    if (targetCampaign && isPriceDefinedByML(targetCampaign.type)) {
      if (validation.price !== undefined && Math.abs(validation.price - sourcePrice) > 0.01) {
        warnings.push(
          `Atenção: Esta campanha do tipo ${targetCampaign.type} tem preço definido pelo ML (R$ ${validation.price.toFixed(2)}). Seu preço de origem é R$ ${sourcePrice.toFixed(2)}.`
        );
      }
    }

    return warnings.length > 0 ? warnings.join('\n\n') : null;
  };

  const getMeliReturn = (itemId: string, originalPrice: number) => {
    const validation = priceValidations[itemId];
    if (!validation || !validation.meli_percentage || validation.meli_percentage < 0.1) {
      return null;
    }

    const meliReturn = originalPrice * (validation.meli_percentage / 100);
    return meliReturn;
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
          2. Campanha (origem)
        </div>
        <div className={step >= 3 ? "text-primary font-medium" : "text-muted-foreground"}>
          3. Campanha (destino)
        </div>
        <div className={step >= 4 ? "text-primary font-medium" : "text-muted-foreground"}>
          4. Comparativo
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

      {step === 3 && (
        <div className="space-y-4">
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
          {/* Campaign Summary */}
          <div className="grid grid-cols-[1fr_auto_1fr] gap-4 items-center">
            <Card className="p-6">
              <p className="text-sm text-muted-foreground mb-2">Campanha a ser duplicada</p>
              <h3 className="font-bold text-2xl mb-2">{sourceCampaign.name}</h3>
              <p className="text-sm text-muted-foreground">
                Os itens dessa campanha modificarão os preços
              </p>
            </Card>
            
            <div className="flex justify-center">
              <svg width="48" height="48" viewBox="0 0 48 48" fill="none" className="text-primary">
                <path d="M20 14L28 24L20 34" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M26 14L34 24L26 34" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            
            <Card className="p-6">
              <p className="text-sm text-muted-foreground mb-2">Campanha selecionada</p>
              <h3 className="font-bold text-2xl mb-2">{targetCampaign.name}</h3>
              <p className="text-sm text-muted-foreground">
                Os preços dos itens dessa campanha serão modificados
              </p>
            </Card>
          </div>

          {/* Round Values Button */}
          <div className="flex justify-end">
            <Button
              variant={roundValues ? "default" : "outline"}
              onClick={() => setRoundValues(!roundValues)}
              className="gap-2"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="2"/>
              </svg>
              Arredondar valores
            </Button>
          </div>

          {/* Comparison Tables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Source Campaign Items */}
            <Card className="p-0 overflow-hidden">
              <div className="bg-primary text-primary-foreground p-4">
                <h4 className="font-semibold text-base">Campanha a ser duplicada</h4>
              </div>
              <div className="p-4">
                <div className="space-y-2 max-h-[500px] overflow-y-auto pr-2">
                  <div className="grid grid-cols-12 gap-3 text-xs font-semibold text-muted-foreground pb-3 border-b sticky top-0 bg-background">
                    <span className="col-span-6">ANÚNCIO</span>
                    <span className="col-span-3 text-right">PREÇO ORIG.</span>
                    <span className="col-span-3 text-right">PREÇO ATUAL</span>
                  </div>
                  {sourceItems
                    .filter((item) => {
                      // Check if item is not started in target campaign
                      const targetItem = targetItems.find(t => t.id === item.id);
                      const isStartedInTarget = targetItem && targetItem.status === 'started';
                      
                      // Check if item is eligible (candidate) in target campaign
                      const isEligible = eligibleItems.includes(item.id);
                      
                      // Show only items that are eligible and not already started
                      return !isStartedInTarget && isEligible;
                    })
                    .map((item) => (
                    <div key={item.id} className="grid grid-cols-12 gap-3 items-start py-3 border-b hover:bg-muted/50 transition-colors">
                      <div className="col-span-6 flex items-start gap-2 min-w-0">
                        <img
                          src={item.thumbnail}
                          alt={item.title}
                          className="w-10 h-10 object-cover rounded flex-shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-foreground line-clamp-2 leading-tight">{item.title}</p>
                          <p className="text-[10px] text-muted-foreground mt-0.5">#{item.id}</p>
                        </div>
                      </div>
                      <div className="col-span-3 text-right">
                        <p className="text-sm font-medium">R$ {item.original_price.toFixed(2)}</p>
                      </div>
                      <div className="col-span-3 text-right">
                        <p className="text-sm font-semibold text-green-600">R$ {item.price.toFixed(2)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            {/* Target Campaign Items */}
            <Card className="p-0 overflow-hidden">
              <div className="bg-primary text-primary-foreground p-4 flex justify-between items-center">
                <h4 className="font-semibold text-base">Campanha selecionada</h4>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={toggleSelectAll}
                  className="text-xs h-7"
                >
                  {itemsToAdd.every(item => item.selected) ? 'Desmarcar todos' : 'Selecionar todos'}
                </Button>
              </div>
              <div className="p-4">
                <div className="space-y-2 max-h-[500px] overflow-y-auto pr-2">
                  <div className="grid grid-cols-12 gap-3 text-xs font-semibold text-muted-foreground pb-3 border-b sticky top-0 bg-background">
                    <span className="col-span-1"></span>
                    <span className="col-span-5">ANÚNCIO</span>
                    <span className="col-span-3 text-right">PREÇO</span>
                    <span className="col-span-3 text-right">DESC./LUCRO</span>
                  </div>
                  {sourceItems
                    .filter((item) => {
                      // Check if item is not started in target campaign
                      const targetItem = targetItems.find(t => t.id === item.id);
                      const isStartedInTarget = targetItem && targetItem.status === 'started';
                      
                      // Check if item is eligible (candidate) in target campaign
                      const isEligible = eligibleItems.includes(item.id);
                      
                      // Show only items that are eligible and not already started
                      return !isStartedInTarget && isEligible;
                    })
                    .map((item) => {
                      const sourceItem = sourceItems.find(s => s.id === item.id);
                      if (!sourceItem) return null;
                      
                      const currentItem = itemsToAdd.find(i => i.id === item.id);
                      const targetPrice = roundValues 
                        ? Math.round(currentItem?.price || sourceItem.price)
                        : (currentItem?.price || sourceItem.price);
                      
                      const discount = ((sourceItem.original_price - targetPrice) / sourceItem.original_price * 100).toFixed(2);
                      const profit = (targetPrice - (sourceItem.original_price * 0.7)).toFixed(2);
                      const profitPercent = ((parseFloat(profit) / sourceItem.original_price) * 100).toFixed(2);
                      
                      const priceWarning = getPriceWarning(item.id, targetPrice, sourceItem.original_price);
                      const meliReturn = getMeliReturn(item.id, sourceItem.original_price);
                      
                      return (
                        <div key={item.id} className="space-y-2">
                          <div className="grid grid-cols-12 gap-3 items-start py-3 border-b hover:bg-muted/50 transition-colors">
                            <div className="col-span-1 flex items-start pt-1">
                              <Checkbox 
                                checked={currentItem?.selected ?? true}
                                onCheckedChange={() => toggleItemSelection(item.id)}
                              />
                            </div>
                            <div className="col-span-5 flex items-start gap-2 min-w-0">
                              <img
                                src={item.thumbnail}
                                alt={item.title}
                                className="w-10 h-10 object-cover rounded flex-shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start gap-1">
                                  <p className="text-xs font-medium text-foreground line-clamp-2 leading-tight flex-1">{item.title}</p>
                                  {priceWarning && (
                                    <TooltipProvider>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <AlertTriangle className="w-4 h-4 text-yellow-500 flex-shrink-0 mt-0.5" />
                                        </TooltipTrigger>
                                        <TooltipContent className="max-w-xs whitespace-pre-wrap">
                                          <p>{priceWarning}</p>
                                        </TooltipContent>
                                      </Tooltip>
                                    </TooltipProvider>
                                  )}
                                </div>
                                <p className="text-[10px] text-muted-foreground mt-0.5">#{item.id}</p>
                              </div>
                            </div>
                            <div className="col-span-3">
                              <Input
                                type="number"
                                step="0.01"
                                value={targetPrice.toFixed(2)}
                                onChange={(e) => updateItemPrice(item.id, parseFloat(e.target.value) || 0)}
                                className="h-9 text-sm text-right font-medium"
                                disabled={!currentItem?.selected}
                              />
                            </div>
                            <div className="col-span-3 text-right space-y-1">
                              <p className="text-xs font-medium text-green-600">
                                {discount}%
                              </p>
                              <p className="text-[10px] text-green-600 leading-tight">
                                R$ {profit}<br />({profitPercent}%)
                              </p>
                            </div>
                          </div>
                          {meliReturn !== null && (
                            <div className="ml-12 -mt-2 mb-2">
                              <p className="text-xs text-green-500 bg-green-50 dark:bg-green-950/30 px-2 py-1 rounded inline-block">
                                O Mercado Livre retornará R$ {meliReturn.toFixed(2)}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            </Card>
          </div>

          <div className="flex justify-between items-center pt-4 border-t">
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold">{itemsToAdd.filter(i => i.selected).length}</span> de <span className="font-semibold">{sourceItems.filter(item => {
                const targetItem = targetItems.find(t => t.id === item.id);
                const isStartedInTarget = targetItem && targetItem.status === 'started';
                const isEligible = eligibleItems.includes(item.id);
                return !isStartedInTarget && isEligible;
              }).length}</span> anúncios selecionados
            </p>
          </div>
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
