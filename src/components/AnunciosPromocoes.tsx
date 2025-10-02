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
import { MoreVertical, Copy, Edit, Trash2, Pause, Play, Search } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  sku?: string;
  date_created?: string;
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
  
  const [createCampaignOpen, setCreateCampaignOpen] = useState(false);
  const [campaignName, setCampaignName] = useState("");
  const [campaignStartDate, setCampaignStartDate] = useState("");
  const [campaignEndDate, setCampaignEndDate] = useState("");
  
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortOrder, setSortOrder] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateNewTitle, setDuplicateNewTitle] = useState("");
  const [duplicateGtin, setDuplicateGtin] = useState("");
  const [itemToDuplicate, setItemToDuplicate] = useState<ListingItem | null>(null);

  const filteredListings = listings
    .filter((item) => {
      const matchesStatus = statusFilter === "all" || item.status === statusFilter;
      const matchesSearch = searchQuery === "" || 
        item.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.sku && item.sku.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesStatus && matchesSearch;
    })
    .sort((a, b) => {
      if (sortOrder === "recent" && a.date_created && b.date_created) {
        return new Date(b.date_created).getTime() - new Date(a.date_created).getTime();
      }
      return 0;
    });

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

  const handleActivate = async (itemId: string) => {
    setLoading(true);
    try {
      const { error } = await supabase.functions.invoke("ml-activate-item", {
        body: {
          item_id: itemId,
          owner_id: selectedOwnerId,
        },
      });

      if (error) throw error;

      toast({
        title: "Anúncio ativado com sucesso",
      });
      onRefresh();
    } catch (error: any) {
      toast({
        title: "Erro ao ativar anúncio",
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

  const handleCreateCampaign = async () => {
    setLoading(true);
    try {
      // Get current time
      const now = new Date();
      const currentTime = now.toTimeString().split(' ')[0]; // HH:MM:SS format
      
      // Combine dates with current time
      const startDateTime = `${campaignStartDate}T${currentTime}`;
      const endDateTime = `${campaignEndDate}T${currentTime}`;
      
      const { data, error } = await supabase.functions.invoke("ml-create-campaign", {
        body: {
          owner_id: selectedOwnerId,
          name: campaignName,
          start_date: startDateTime,
          finish_date: endDateTime,
        },
      });

      if (error) throw error;

      toast({
        title: "Campanha criada com sucesso",
        description: `ID: ${data.campaign.id}`,
      });
      
      setCreateCampaignOpen(false);
      setCampaignName("");
      setCampaignStartDate("");
      setCampaignEndDate("");
    } catch (error: any) {
      toast({
        title: "Erro ao criar campanha",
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

  const openDuplicateDialog = (item: ListingItem) => {
    setItemToDuplicate(item);
    setDuplicateNewTitle(`Cópia de ${item.title}`);
    setDuplicateGtin("");
    setDuplicateDialogOpen(true);
  };

  const handleDuplicate = async () => {
    if (!itemToDuplicate) return;
    
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-duplicate-item", {
        body: {
          owner_id: selectedOwnerId,
          item_id: itemToDuplicate.id,
          new_title: duplicateNewTitle,
          gtin: duplicateGtin,
        },
      });

      if (error) throw error;

      toast({
        title: "Anúncio duplicado com sucesso",
        description: `ID: ${data.item_id}`,
      });
      
      setDuplicateDialogOpen(false);
      onRefresh();
    } catch (error: any) {
      toast({
        title: "Erro ao duplicar anúncio",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Tabs defaultValue="anuncios" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="anuncios">Anúncios</TabsTrigger>
          <TabsTrigger value="promocoes">Promoções</TabsTrigger>
        </TabsList>

        <TabsContent value="anuncios" className="space-y-4">
          <div className="flex gap-2 mb-4">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="active">Ativos</SelectItem>
                <SelectItem value="paused">Inativos</SelectItem>
              </SelectContent>
            </Select>
            <Select value={sortOrder} onValueChange={setSortOrder}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Ordenar" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="recent">Mais Recentes</SelectItem>
              </SelectContent>
            </Select>
            <div className="relative flex-1">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Pesquisar por MLB ou SKU..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8"
              />
            </div>
          </div>
          <div className="grid gap-4">
            {filteredListings.map((item) => (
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
                    <div className="flex flex-wrap gap-2 mt-1">
                      <span className="text-xs text-muted-foreground">MLB: {item.id}</span>
                      {item.sku && (
                        <span className="text-xs text-muted-foreground">SKU: {item.sku}</span>
                      )}
                    </div>
                    {item.price && (
                      <p className="text-sm font-medium mt-1">
                        R$ {item.price.toFixed(2)}
                      </p>
                    )}
                    {item.status && (
                      <span className="text-xs px-2 py-1 bg-muted rounded mt-1 inline-block">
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
                      <DropdownMenuItem onClick={() => openDuplicateDialog(item)}>
                        <Copy className="mr-2 h-4 w-4" />
                        Duplicar
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => openEditDialog(item)}>
                        <Edit className="mr-2 h-4 w-4" />
                        Editar
                      </DropdownMenuItem>
                      {item.status === "paused" ? (
                        <DropdownMenuItem onClick={() => handleActivate(item.id)}>
                          <Play className="mr-2 h-4 w-4" />
                          Ativar
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem onClick={() => handlePause(item.id)}>
                          <Pause className="mr-2 h-4 w-4" />
                          Pausar
                        </DropdownMenuItem>
                      )}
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
          <div className="flex gap-2">
            <Button onClick={() => setCreateCampaignOpen(true)}>
              Criar Campanha
            </Button>
            <Button onClick={() => setDuplicatePromotionOpen(true)} variant="outline">
              Duplicar Promoção
            </Button>
          </div>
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

      <Dialog open={createCampaignOpen} onOpenChange={setCreateCampaignOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Criar Campanha</DialogTitle>
            <DialogDescription>
              Selecione as datas de início e fim. O horário será o atual.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="campaignName">Nome da Campanha</Label>
              <Input
                id="campaignName"
                placeholder="Nome da campanha"
                value={campaignName}
                onChange={(e) => setCampaignName(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="startDate">Data Início</Label>
              <Input
                id="startDate"
                type="date"
                value={campaignStartDate}
                onChange={(e) => setCampaignStartDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="endDate">Data Fim</Label>
              <Input
                id="endDate"
                type="date"
                value={campaignEndDate}
                onChange={(e) => setCampaignEndDate(e.target.value)}
              />
            </div>
            <Button 
              onClick={handleCreateCampaign} 
              disabled={loading || !campaignName || !campaignStartDate || !campaignEndDate}
              className="w-full"
            >
              {loading ? "Criando..." : "Criar Campanha"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={duplicateDialogOpen} onOpenChange={setDuplicateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Duplicar Anúncio</DialogTitle>
            <DialogDescription>
              Crie uma cópia do anúncio com um novo título
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="newTitle">Novo Título</Label>
              <Input
                id="newTitle"
                value={duplicateNewTitle}
                onChange={(e) => setDuplicateNewTitle(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="gtin">GTIN (Opcional)</Label>
              <Input
                id="gtin"
                placeholder="Código de barras"
                value={duplicateGtin}
                onChange={(e) => setDuplicateGtin(e.target.value)}
              />
            </div>
            <Button 
              onClick={handleDuplicate} 
              disabled={loading || !duplicateNewTitle}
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
