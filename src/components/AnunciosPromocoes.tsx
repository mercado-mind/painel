import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreVertical, Copy, Edit, Trash2, Pause } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ListingItem {
  id: string;
  title: string;
  price?: number;
  thumbnail?: string;
  status?: string;
}

interface AnunciosPromocoesProps {
  listings: ListingItem[];
  selectedOwnerId: string;
  onRefresh: () => void;
}

export function AnunciosPromocoes({ listings, selectedOwnerId, onRefresh }: AnunciosPromocoesProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ListingItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPrice, setEditPrice] = useState("");
  
  const [duplicatePromotionOpen, setDuplicatePromotionOpen] = useState(false);
  const [sourceItemId, setSourceItemId] = useState("");
  const [targetCampaignId, setTargetCampaignId] = useState("");

  const handleEdit = async () => {
    if (!selectedItem) return;
    
    setLoading(true);
    try {
      const updates: any = {};
      if (editTitle !== selectedItem.title) updates.title = editTitle;
      if (editPrice && parseFloat(editPrice) !== selectedItem.price) {
        updates.price = parseFloat(editPrice);
      }

      const { error } = await supabase.functions.invoke("ml-edit-item", {
        body: {
          item_id: selectedItem.id,
          owner_id: selectedOwnerId,
          updates,
        },
      });

      if (error) throw error;

      toast({
        title: "Anúncio editado com sucesso",
      });
      setEditDialogOpen(false);
      onRefresh();
    } catch (error: any) {
      toast({
        title: "Erro ao editar anúncio",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (itemId: string) => {
    setLoading(true);
    try {
      const { error } = await supabase.functions.invoke("ml-delete-item", {
        body: {
          item_id: itemId,
          owner_id: selectedOwnerId,
        },
      });

      if (error) throw error;

      toast({
        title: "Anúncio excluído com sucesso",
      });
      onRefresh();
    } catch (error: any) {
      toast({
        title: "Erro ao excluir anúncio",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handlePause = async (itemId: string) => {
    setLoading(true);
    try {
      const { error } = await supabase.functions.invoke("ml-pause-item", {
        body: {
          item_id: itemId,
          owner_id: selectedOwnerId,
        },
      });

      if (error) throw error;

      toast({
        title: "Anúncio pausado com sucesso",
      });
      onRefresh();
    } catch (error: any) {
      toast({
        title: "Erro ao pausar anúncio",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDuplicatePromotion = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-duplicate-promotion", {
        body: {
          owner_id: selectedOwnerId,
          source_item_id: sourceItemId,
          target_campaign_id: targetCampaignId,
        },
      });

      if (error) throw error;

      toast({
        title: data.success ? "Promoção duplicada com sucesso" : "Atenção",
        description: data.message,
        variant: data.success ? "default" : "destructive",
      });
      
      if (data.success) {
        setDuplicatePromotionOpen(false);
        setSourceItemId("");
        setTargetCampaignId("");
      }
    } catch (error: any) {
      toast({
        title: "Erro ao duplicar promoção",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const openEditDialog = (item: ListingItem) => {
    setSelectedItem(item);
    setEditTitle(item.title);
    setEditPrice(item.price?.toString() || "");
    setEditDialogOpen(true);
  };

  return (
    <>
      <Tabs defaultValue="anuncios" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="anuncios">Anúncios</TabsTrigger>
          <TabsTrigger value="promocoes">Promoções</TabsTrigger>
        </TabsList>

        <TabsContent value="anuncios" className="space-y-4">
          <div className="grid gap-4">
            {listings.map((item) => (
              <Card key={item.id} className="p-4">
                <div className="flex items-center gap-4">
                  {item.thumbnail && (
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      className="w-16 h-16 object-cover rounded"
                    />
                  )}
                  <div className="flex-1">
                    <h3 className="font-semibold text-sm">{item.title}</h3>
                    {item.price && (
                      <p className="text-sm text-muted-foreground">
                        R$ {item.price.toFixed(2)}
                      </p>
                    )}
                    {item.status && (
                      <span className="text-xs px-2 py-1 bg-muted rounded">
                        {item.status}
                      </span>
                    )}
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon">
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => openEditDialog(item)}>
                        <Edit className="mr-2 h-4 w-4" />
                        Editar
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handlePause(item.id)}>
                        <Pause className="mr-2 h-4 w-4" />
                        Pausar
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => handleDelete(item.id)}
                        className="text-destructive"
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Excluir
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="promocoes" className="space-y-4">
          <Button onClick={() => setDuplicatePromotionOpen(true)}>
            <Copy className="mr-2 h-4 w-4" />
            Duplicar Promoção
          </Button>
        </TabsContent>
      </Tabs>

      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar Anúncio</DialogTitle>
            <DialogDescription>
              Faça as alterações necessárias no anúncio
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="title">Título</Label>
              <Input
                id="title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="price">Preço</Label>
              <Input
                id="price"
                type="number"
                step="0.01"
                value={editPrice}
                onChange={(e) => setEditPrice(e.target.value)}
              />
            </div>
            <Button onClick={handleEdit} disabled={loading} className="w-full">
              {loading ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={duplicatePromotionOpen} onOpenChange={setDuplicatePromotionOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Duplicar Promoção</DialogTitle>
            <DialogDescription>
              Informe o ID do item origem e o ID da campanha destino
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="sourceItem">ID do Item Origem</Label>
              <Input
                id="sourceItem"
                placeholder="MLB123456789"
                value={sourceItemId}
                onChange={(e) => setSourceItemId(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="targetCampaign">ID da Campanha Destino</Label>
              <Input
                id="targetCampaign"
                placeholder="C-MLB123456"
                value={targetCampaignId}
                onChange={(e) => setTargetCampaignId(e.target.value)}
              />
            </div>
            <Button 
              onClick={handleDuplicatePromotion} 
              disabled={loading || !sourceItemId || !targetCampaignId}
              className="w-full"
            >
              {loading ? "Duplicando..." : "Duplicar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
