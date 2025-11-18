import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { invokeFunction } from "@/lib/supabaseClient";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreVertical, Copy, Edit, Trash2, Pause, Play, Search, Loader2, AlertTriangle, DollarSign, RefreshCw } from "lucide-react";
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
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

interface ListingItem {
  id: string;
  title: string;
  price?: number;
  thumbnail?: string;
  status?: string;
  sku?: string;
  date_created?: string;
  catalog_listing?: boolean;
  permalink?: string;
}

interface AnunciosProps {
  listings: ListingItem[];
  selectedOwnerId: string;
  onRefresh: () => void;
}

export function Anuncios({ listings, selectedOwnerId, onRefresh }: AnunciosProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ListingItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPrice, setEditPrice] = useState("");
  
  // Checkbox filters
  const [showCatalog, setShowCatalog] = useState(false);
  const [showActive, setShowActive] = useState(false);
  const [showRecent, setShowRecent] = useState(false);
  const [showPriceMismatch, setShowPriceMismatch] = useState(false);
  const [showUnpriced, setShowUnpriced] = useState(false);
  const [showPriced, setShowPriced] = useState(false);
  
  const [searchQuery, setSearchQuery] = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<ListingItem | null>(null);

  // Filter listings
  const filteredListings = listings.filter((item) => {
    // Search filter
    const matchesSearch =
      !searchQuery ||
      item.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.id?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.sku?.toLowerCase().includes(searchQuery.toLowerCase());

    // Checkbox filters
    const matchesCatalog = !showCatalog || item.catalog_listing === true;
    const matchesActive = !showActive || item.status === "active";
    const matchesRecent = !showRecent || (() => {
      if (!item.date_created) return false;
      const itemDate = new Date(item.date_created);
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      return itemDate >= sevenDaysAgo;
    })();
    
    const hasPricing = item.price !== undefined && item.price !== null;
    const matchesUnpriced = !showUnpriced || !hasPricing;
    const matchesPriced = !showPriced || hasPricing;

    return (
      matchesSearch &&
      matchesCatalog &&
      matchesActive &&
      matchesRecent &&
      matchesUnpriced &&
      matchesPriced
    );
  });

  const handleEdit = (item: ListingItem) => {
    setSelectedItem(item);
    setEditTitle(item.title);
    setEditPrice(item.price?.toString() || "");
    setEditDialogOpen(true);
  };

  const handleDelete = (item: ListingItem) => {
    setItemToDelete(item);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!itemToDelete) return;

    setLoading(true);
    try {
      const { data, error } = await invokeFunction("ml-delete-item", {
        body: {
          owner_id: selectedOwnerId,
          item_id: itemToDelete.id,
        },
      });

      if (error) throw error;

      toast({
        title: "Anúncio excluído",
        description: `${itemToDelete.title} foi excluído com sucesso.`,
      });

      onRefresh();
    } catch (error: any) {
      console.error("Error deleting item:", error);
      toast({
        title: "Erro ao excluir anúncio",
        description: error.message || "Ocorreu um erro ao excluir o anúncio",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setDeleteDialogOpen(false);
      setItemToDelete(null);
    }
  };

  const handlePause = async (item: ListingItem) => {
    setLoading(true);
    try {
      const { data, error } = await invokeFunction("ml-pause-item", {
        body: {
          owner_id: selectedOwnerId,
          item_id: item.id,
        },
      });

      if (error) throw error;

      toast({
        title: "Anúncio pausado",
        description: `${item.title} foi pausado com sucesso.`,
      });

      onRefresh();
    } catch (error: any) {
      console.error("Error pausing item:", error);
      toast({
        title: "Erro ao pausar anúncio",
        description: error.message || "Ocorreu um erro ao pausar o anúncio",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleActivate = async (item: ListingItem) => {
    setLoading(true);
    try {
      const { data, error } = await invokeFunction("ml-activate-item", {
        body: {
          owner_id: selectedOwnerId,
          item_id: item.id,
        },
      });

      if (error) throw error;

      toast({
        title: "Anúncio ativado",
        description: `${item.title} foi ativado com sucesso.`,
      });

      onRefresh();
    } catch (error: any) {
      console.error("Error activating item:", error);
      toast({
        title: "Erro ao ativar anúncio",
        description: error.message || "Ocorreu um erro ao ativar o anúncio",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!selectedItem) return;

    setLoading(true);
    try {
      const { data, error } = await invokeFunction("ml-edit-item", {
        body: {
          owner_id: selectedOwnerId,
          item_id: selectedItem.id,
          title: editTitle,
          price: parseFloat(editPrice),
        },
      });

      if (error) throw error;

      toast({
        title: "Anúncio editado",
        description: `${editTitle} foi editado com sucesso.`,
      });

      setEditDialogOpen(false);
      onRefresh();
    } catch (error: any) {
      console.error("Error editing item:", error);
      toast({
        title: "Erro ao editar anúncio",
        description: error.message || "Ocorreu um erro ao editar o anúncio",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };


  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Anúncios ({filteredListings.length})</span>
            <Button
              variant="outline"
              size="sm"
              onClick={onRefresh}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* Filters */}
          <div className="mb-6 space-y-4">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Pesquisar por MLB ou SKU..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium">Filtros Combinados</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="catalog"
                    checked={showCatalog}
                    onCheckedChange={(checked) => setShowCatalog(checked as boolean)}
                  />
                  <label htmlFor="catalog" className="text-sm cursor-pointer">
                    Catálogo
                  </label>
                </div>
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="active"
                    checked={showActive}
                    onCheckedChange={(checked) => setShowActive(checked as boolean)}
                  />
                  <label htmlFor="active" className="text-sm cursor-pointer">
                    Ativos
                  </label>
                </div>
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="recent"
                    checked={showRecent}
                    onCheckedChange={(checked) => setShowRecent(checked as boolean)}
                  />
                  <label htmlFor="recent" className="text-sm cursor-pointer">
                    Mais Recentes
                  </label>
                </div>
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="unpriced"
                    checked={showUnpriced}
                    onCheckedChange={(checked) => setShowUnpriced(checked as boolean)}
                  />
                  <label htmlFor="unpriced" className="text-sm cursor-pointer">
                    Não Precificados
                  </label>
                </div>
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="priced"
                    checked={showPriced}
                    onCheckedChange={(checked) => setShowPriced(checked as boolean)}
                  />
                  <label htmlFor="priced" className="text-sm cursor-pointer">
                    Precificados
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Listings Grid */}
          {filteredListings.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              Nenhum anúncio encontrado
            </div>
          ) : (
            <div className="grid gap-4">
              {filteredListings.map((item) => (
                <Card key={item.id} className="overflow-hidden">
                  <CardContent className="p-4">
                    <div className="flex gap-4">
                      {item.thumbnail && (
                        <img
                          src={item.thumbnail}
                          alt={item.title}
                          className="w-24 h-24 object-cover rounded-md"
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <h3 className="font-medium truncate">{item.title}</h3>
                            <p className="text-sm text-muted-foreground">
                              {item.id} {item.sku && `• SKU: ${item.sku}`}
                            </p>
                          </div>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => handleEdit(item)}>
                                <Edit className="mr-2 h-4 w-4" />
                                Editar
                              </DropdownMenuItem>
                              {item.status === "active" ? (
                                <DropdownMenuItem onClick={() => handlePause(item)}>
                                  <Pause className="mr-2 h-4 w-4" />
                                  Pausar
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem onClick={() => handleActivate(item)}>
                                  <Play className="mr-2 h-4 w-4" />
                                  Ativar
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem
                                onClick={() => handleDelete(item)}
                                className="text-destructive"
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Excluir
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          {item.price && (
                            <Badge variant="secondary">
                              {new Intl.NumberFormat("pt-BR", {
                                style: "currency",
                                currency: "BRL",
                              }).format(item.price)}
                            </Badge>
                          )}
                          <Badge
                            variant={item.status === "active" ? "default" : "secondary"}
                          >
                            {item.status === "active" ? "Ativo" : "Pausado"}
                          </Badge>
                          {item.catalog_listing && (
                            <Badge variant="outline">Catálogo</Badge>
                          )}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Dialog */}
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
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSaveEdit} disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir o anúncio "{itemToDelete?.title}"? Esta
              ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
