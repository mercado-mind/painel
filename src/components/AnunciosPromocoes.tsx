import { useState, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { MoreVertical, Copy, Edit, Trash2, Pause, Play, Search, Plus, Calendar, Package, TrendingUp, Users, Loader2, AlertTriangle, DollarSign } from "lucide-react";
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
import { DuplicarCampanha } from "@/components/DuplicarCampanha";
import { ErrorDetailsDialog } from "./ErrorDetailsDialog";
import { AddToCampaignsDialog } from "./AddToCampaignsDialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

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

interface AnunciosPromocoesProps {
  listings: ListingItem[];
  selectedOwnerId: string;
  onRefresh: () => void;
}

export function AnunciosPromocoes({ listings, selectedOwnerId, onRefresh }: AnunciosPromocoesProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ListingItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [listingsWithPrices, setListingsWithPrices] = useState<ListingItem[]>(listings);
  
  const [activeTab, setActiveTab] = useState<"anuncios" | "promocoes">("anuncios");
  const [duplicateCampaignOpen, setDuplicateCampaignOpen] = useState(false);
  
  // Checkbox filters
  const [showCatalog, setShowCatalog] = useState(false);
  const [showActive, setShowActive] = useState(false);
  const [showRecent, setShowRecent] = useState(false);
  const [showPriceMismatch, setShowPriceMismatch] = useState(false);
  const [showUnpriced, setShowUnpriced] = useState(false);
  const [showPriced, setShowPriced] = useState(false);
  
  const [searchQuery, setSearchQuery] = useState("");
  const [skuMatchIds, setSkuMatchIds] = useState<Set<string>>(new Set());
  const [skuLoading, setSkuLoading] = useState(false);
  
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateNewTitle, setDuplicateNewTitle] = useState("");
  const [duplicateSku, setDuplicateSku] = useState("");
  const [duplicateLongTail, setDuplicateLongTail] = useState("");
  const [itemToDuplicate, setItemToDuplicate] = useState<ListingItem | null>(null);
  const [skuInputs, setSkuInputs] = useState<Array<{id: string | number, name: string, sku?: string}>>([]);
  const [hasVariations, setHasVariations] = useState(false);
  const [variationSkus, setVariationSkus] = useState<Record<string, string>>({});
  const [loadingItemDetails, setLoadingItemDetails] = useState(false);
  
  const [addToCampaignDialogOpen, setAddToCampaignDialogOpen] = useState(false);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [selectedCampaign, setSelectedCampaign] = useState("");
  const [campaignPrice, setCampaignPrice] = useState("");
  const [itemToAddToCampaign, setItemToAddToCampaign] = useState<ListingItem | null>(null);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  
  const [successDialogOpen, setSuccessDialogOpen] = useState(false);
  const [successData, setSuccessData] = useState<{ mlb: string; permalink: string } | null>(null);
  
  // Error details dialog
  const [errorDialogOpen, setErrorDialogOpen] = useState(false);
  const [errorDetails, setErrorDetails] = useState<{
    title: string;
    message: string;
    details: Array<{
      code: string;
      user_friendly_message: string;
      suggested_action: string;
    }>;
    canRetry: boolean;
  } | null>(null);
  
  // Campaigns state
  const [allCampaigns, setAllCampaigns] = useState<any[]>([]);
  const [campaignsWithStats, setCampaignsWithStats] = useState<any[]>([]);
  const [loadingAllCampaigns, setLoadingAllCampaigns] = useState(false);
  const [selectedCampaignToDuplicate, setSelectedCampaignToDuplicate] = useState<any>(null);
  
  // Create campaign dialog states
  const [createCampaignDialogOpen, setCreateCampaignDialogOpen] = useState(false);
  const [newCampaignName, setNewCampaignName] = useState("");
  const [newCampaignStartDate, setNewCampaignStartDate] = useState("");
  const [newCampaignEndDate, setNewCampaignEndDate] = useState("");
  const [creatingCampaign, setCreatingCampaign] = useState(false);
  
  // Delete campaign states
  const [deletingCampaignId, setDeletingCampaignId] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [campaignToDelete, setCampaignToDelete] = useState<any>(null);
  
  // Candidate items dialog
  const [candidateItemsDialogOpen, setCandidateItemsDialogOpen] = useState(false);
  const [selectedCampaignForCandidates, setSelectedCampaignForCandidates] = useState<any>(null);
  const [candidateItems, setCandidateItems] = useState<any[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [candidatePrices, setCandidatePrices] = useState<Record<string, string>>({});
  
  // Active items dialog
  const [activeItemsDialogOpen, setActiveItemsDialogOpen] = useState(false);
  const [selectedCampaignForActive, setSelectedCampaignForActive] = useState<any>(null);
  const [activeItems, setActiveItems] = useState<any[]>([]);
  const [loadingActive, setLoadingActive] = useState(false);
  const [editingActiveItemPrice, setEditingActiveItemPrice] = useState<string | null>(null);
  const [editingActiveItemPriceValue, setEditingActiveItemPriceValue] = useState("");
  const [removingActiveItem, setRemovingActiveItem] = useState<string | null>(null);
  
  // Price validation states
  const [addToCampaignPriceValidation, setAddToCampaignPriceValidation] = useState<any>(null);
  const [candidatePriceValidations, setCandidatePriceValidations] = useState<Record<string, any>>({});
  
  // Pricing dialog states
  const [pricingDialogOpen, setPricingDialogOpen] = useState(false);
  const [selectedItemForPricing, setSelectedItemForPricing] = useState<ListingItem | null>(null);
  const [pricingCost, setPricingCost] = useState("");
  const [pricingProductPrice, setPricingProductPrice] = useState("");
  const [pricingMargin, setPricingMargin] = useState<number | null>(null);
  const [pricingMlFee, setPricingMlFee] = useState(0);
  const [pricingTaxAmount, setPricingTaxAmount] = useState(0);
  const [pricingShippingCost, setPricingShippingCost] = useState(0);
  const [pricingProfit, setPricingProfit] = useState(0);
  const [calculatingPricing, setCalculatingPricing] = useState(false);
  const [savingPricing, setSavingPricing] = useState(false);
  
  // Inline cost editing
  const [editingCostItemId, setEditingCostItemId] = useState<string | null>(null);
  const [editingCostValue, setEditingCostValue] = useState("");
  
  // Saved pricing data from DB
  const [itemPricingData, setItemPricingData] = useState<Record<string, any>>({});
  const [currentAccount, setCurrentAccount] = useState<any>(null);

  // Add to campaigns dialog states
  const [addToCampaignsDialogOpen, setAddToCampaignsDialogOpen] = useState(false);
  const [addToCampaignsMode, setAddToCampaignsMode] = useState<'individual' | 'sku' | null>(null);
  const [selectedItemsForCampaigns, setSelectedItemsForCampaigns] = useState<ListingItem[]>([]);
  const [selectedCampaignsIds, setSelectedCampaignsIds] = useState<string[]>([]);
  const [addingToCampaigns, setAddingToCampaigns] = useState(false);
  const [campaignsForSelection, setCampaignsForSelection] = useState<any[]>([]);

  // Bulk pricing by SKU dialog states
  const [skuPricingDialogOpen, setSkuPricingDialogOpen] = useState(false);
  const [skuPricingInput, setSkuPricingInput] = useState("");
  const [skuPricingItems, setSkuPricingItems] = useState<ListingItem[]>([]);
  const [skuPricingSelectedItems, setSkuPricingSelectedItems] = useState<Set<string>>(new Set());
  const [skuPricingMainItem, setSkuPricingMainItem] = useState<string | null>(null);
  const [skuPricingStep, setSkuPricingStep] = useState<'input' | 'select' | 'pricing'>('input');
  const [skuPricingLoading, setSkuPricingLoading] = useState(false);
  
  // SKU pricing calculation states
  const [skuPricingCost, setSkuPricingCost] = useState("");
  const [skuPricingFinalPrice, setSkuPricingFinalPrice] = useState("");
  const [skuPricingResult, setSkuPricingResult] = useState<any>(null);
  const [skuPricingCalculating, setSkuPricingCalculating] = useState(false);

  // Load current account and pricing data
  useEffect(() => {
    loadCurrentAccount();
    loadItemPricingData();
  }, [selectedOwnerId]);

  // Fetch real prices when listings change
  useEffect(() => {
    const fetchPrices = async () => {
      if (listings.length > 0 && selectedOwnerId) {
        const updatedListings = await fetchRealPrices(listings, selectedOwnerId);
        setListingsWithPrices(updatedListings);
      } else {
        setListingsWithPrices(listings);
      }
    };
    fetchPrices();
  }, [listings, selectedOwnerId]);

  const fetchRealPrices = async (items: ListingItem[], ownerId: string): Promise<ListingItem[]> => {
    try {
      const pricePromises = items.map((item) =>
        invokeFunction("ml-get-item-price", {
          body: { owner_id: ownerId, item_id: item.id },
        }).then(({ data }) => {
          const prices = (data as any)?.full_data?.prices as any[] | undefined;
          
          // Find the lowest amount from all prices
          let lowestPrice = item.price;
          
          if (Array.isArray(prices) && prices.length > 0) {
            const amounts = prices
              .map(p => p.amount)
              .filter(amount => typeof amount === 'number' && amount > 0);
            
            if (amounts.length > 0) {
              lowestPrice = Math.min(...amounts);
            }
          }

          return {
            itemId: item.id,
            price: lowestPrice ?? item.price,
          };
        })
      );

      const prices = await Promise.all(pricePromises);
      const priceMap = new Map(
        prices.map((p) => [p.itemId, p.price])
      );

      return items.map((item) => {
        const price = priceMap.get(item.id);
        return {
          ...item,
          price: price ?? item.price,
        };
      });
    } catch (error) {
      console.error("Error fetching real prices:", error);
      return items;
    }
  };

  const logAction = async (actionType: string, actionDetails: any) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || !selectedOwnerId) return;

      const { data: userData } = await supabase
        .from('user_roles')
        .select('user_name')
        .eq('user_id', session.user.id)
        .single();

      await supabase.from('action_logs').insert({
        owner_id: selectedOwnerId,
        user_id: session.user.id,
        user_name: userData?.user_name || session.user.email || 'Usuário',
        action_type: actionType,
        action_details: actionDetails
      });
    } catch (error) {
      console.error('Error logging action:', error);
    }
  };

  // Load campaigns when switching to Promoções tab
  useEffect(() => {
    if (activeTab === "promocoes" && allCampaigns.length === 0) {
      loadAllCampaigns();
    }
  }, [activeTab]);

  // Remote SKU search (debounced)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) { setSkuMatchIds(new Set()); return; }
    const handler = setTimeout(async () => {
      try {
        setSkuLoading(true);
        const { data, error } = await invokeFunction('ml-search-sku', {
          body: { owner_id: selectedOwnerId, sku: q }
        });
        if (!error && Array.isArray(data?.item_ids)) {
          setSkuMatchIds(new Set<string>(data.item_ids));
        }
      } catch (e) {
        console.error('SKU search error:', e);
      } finally {
        setSkuLoading(false);
      }
    }, 400);
    return () => clearTimeout(handler);
  }, [searchQuery, selectedOwnerId]);

  const loadCurrentAccount = async () => {
    try {
      console.log('[pricing] Loading account for owner_id:', selectedOwnerId);
      const { data, error } = await supabase.functions.invoke('ml-get-all-accounts');

      if (error) throw error;

      const account = data?.accounts?.find((a: any) => a.owner_id === selectedOwnerId) || null;
      console.log('[pricing] Total accounts:', data?.accounts?.length, 'Found account:', !!account, 'Tax rate:', account?.tax_rate);
      
      setCurrentAccount(account);
    } catch (error) {
      console.error("Error loading account:", error);
      toast({
        title: "Erro ao carregar conta",
        description: "Não foi possível carregar os dados do cliente",
        variant: "destructive"
      });
    }
  };

  const loadItemPricingData = async () => {
    try {
      const { data, error } = await supabase
        .from('item_pricing')
        .select('*')
        .eq('owner_id', selectedOwnerId);

      if (error) throw error;

      const pricingMap: Record<string, any> = {};
      data?.forEach((item) => {
        pricingMap[item.item_id] = item;
      });
      setItemPricingData(pricingMap);
    } catch (error) {
      console.error("Error loading pricing data:", error);
    }
  };

  const loadAllCampaigns = async () => {
    setLoadingAllCampaigns(true);
    try {
      const { data, error } = await invokeFunction("ml-get-all-campaigns", {
        body: { owner_id: selectedOwnerId }
      });

      if (error) throw error;

      if (data?.campaigns) {
        setAllCampaigns(data.campaigns);
        // Load stats for each campaign
        await loadCampaignsStats(data.campaigns);
      }
    } catch (error: any) {
      console.error("Error loading campaigns:", error);
      toast({
        title: "Erro ao carregar campanhas",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoadingAllCampaigns(false);
    }
  };

  const loadCampaignsStats = async (campaigns: any[]) => {
    const statsPromises = campaigns.map(async (campaign) => {
      try {
        const { data, error } = await supabase.functions.invoke("ml-get-campaign-items", {
          body: { 
            owner_id: selectedOwnerId,
            campaign_id: campaign.id 
          }
        });

        if (error || !data?.items) {
          return {
            ...campaign,
            totalItems: 0,
            activeItems: 0,
            candidateItems: 0
          };
        }

        const items = data.items;
        const totalItems = items.length;
        const activeItems = items.filter((item: any) => 
          item.status === 'started' || item.status === 'pending'
        ).length;
        const candidateItems = items.filter((item: any) => 
          item.status === 'candidate'
        ).length;

        return {
          ...campaign,
          totalItems,
          activeItems,
          candidateItems
        };
      } catch (error) {
        console.error(`Error loading stats for campaign ${campaign.id}:`, error);
        return {
          ...campaign,
          totalItems: 0,
          activeItems: 0,
          candidateItems: 0
        };
      }
    });

    const campaignsWithData = await Promise.all(statsPromises);
    setCampaignsWithStats(campaignsWithData);
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return "N/A";
    const date = new Date(dateString);
    return date.toLocaleDateString("pt-BR");
  };

  const handleDuplicateCampaignClick = (campaign: any) => {
    setSelectedCampaignToDuplicate(campaign);
    setDuplicateCampaignOpen(true);
  };

  const handleCreateCampaign = async () => {
    if (!newCampaignName || !newCampaignStartDate || !newCampaignEndDate) {
      toast({
        title: "Campos obrigatórios",
        description: "Por favor, preencha todos os campos",
        variant: "destructive"
      });
      return;
    }

    setCreatingCampaign(true);
    try {
      const { data, error } = await invokeFunction('ml-create-campaign', {
        body: {
          owner_id: selectedOwnerId,
          name: newCampaignName,
          start_date: newCampaignStartDate,
          finish_date: newCampaignEndDate
        }
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      toast({
        title: "Campanha criada!",
        description: `Campanha "${newCampaignName}" criada com sucesso`
      });

      setCreateCampaignDialogOpen(false);
      setNewCampaignName("");
      setNewCampaignStartDate("");
      setNewCampaignEndDate("");
      
      // Reload campaigns
      await loadAllCampaigns();
    } catch (error: any) {
      console.error("Error creating campaign:", error);
      toast({
        title: "Erro ao criar campanha",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setCreatingCampaign(false);
    }
  };

  const handleDeleteCampaignClick = (campaign: any) => {
    setCampaignToDelete(campaign);
    setDeleteConfirmOpen(true);
  };

  const handleDeleteCampaign = async () => {
    if (!campaignToDelete) return;

    setDeletingCampaignId(campaignToDelete.id);
    try {
      const { data, error } = await invokeFunction('ml-delete-campaign', {
        body: {
          owner_id: selectedOwnerId,
          campaign_id: campaignToDelete.id
        }
      });

      if (error) throw error;

      toast({
        title: "Campanha excluída!",
        description: `Campanha "${campaignToDelete.name}" foi excluída com sucesso`
      });

      setDeleteConfirmOpen(false);
      setCampaignToDelete(null);
      
      // Reload campaigns
      await loadAllCampaigns();
    } catch (error: any) {
      console.error("Error deleting campaign:", error);
      toast({
        title: "Erro ao excluir campanha",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setDeletingCampaignId(null);
    }
  };

  const handleViewCandidateItems = async (campaign: any) => {
    setSelectedCampaignForCandidates(campaign);
    setCandidateItemsDialogOpen(true);
    setLoadingCandidates(true);
    
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-campaign-items", {
        body: {
          owner_id: selectedOwnerId,
          campaign_id: campaign.id,
        },
      });

      if (error) throw error;

      if (data?.items) {
        const candidates = data.items.filter((item: any) => item.status === 'candidate');
        setCandidateItems(candidates);
        
        // Initialize prices with current item prices
        const initialPrices: Record<string, string> = {};
        candidates.forEach((item: any) => {
          initialPrices[item.id] = item.price?.toString() || '';
        });
        setCandidatePrices(initialPrices);
        
        // Fetch validation for each candidate item
        const validations: Record<string, any> = {};
        for (const item of candidates) {
          try {
            const { data: validationData } = await supabase.functions.invoke("ml-get-promotion-validation", {
              body: {
                owner_id: selectedOwnerId,
                promotion_id: campaign.id,
                promotion_type: campaign.type || 'SELLER_CAMPAIGN'
              }
            });
            if (validationData?.validations?.[item.id]) {
              validations[item.id] = validationData.validations[item.id];
            }
          } catch (err) {
            console.error(`Error fetching validation for item ${item.id}:`, err);
          }
        }
        setCandidatePriceValidations(validations);
      }
    } catch (error: any) {
      toast({
        title: "Erro ao carregar itens candidatos",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoadingCandidates(false);
    }
  };

  const handleViewActiveItems = async (campaign: any) => {
    setSelectedCampaignForActive(campaign);
    setActiveItemsDialogOpen(true);
    setLoadingActive(true);
    
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-campaign-items", {
        body: {
          owner_id: selectedOwnerId,
          campaign_id: campaign.id,
        },
      });

      if (error) throw error;

      if (data?.items) {
        const active = data.items.filter((item: any) => 
          item.status === 'started' || item.status === 'pending'
        );
        setActiveItems(active);
      }
    } catch (error: any) {
      toast({
        title: "Erro ao carregar itens ativos",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoadingActive(false);
    }
  };

  const handleRemoveItemFromCampaign = async (item: any) => {
    if (!selectedCampaignForActive) return;

    setRemovingActiveItem(item.id);
    try {
      const { data, error } = await supabase.functions.invoke("ml-remove-item-from-campaign", {
        body: {
          owner_id: selectedOwnerId,
          item_id: item.id,
          promotion_id: selectedCampaignForActive.id,
          promotion_type: selectedCampaignForActive.type || selectedCampaignForActive.promotion_type || 'SELLER_CAMPAIGN',
        },
      });

      if (error) throw error;

      toast({
        title: "Item removido com sucesso",
        description: `O item ${item.id} foi removido da campanha`,
      });

      // Reload active items
      await handleViewActiveItems(selectedCampaignForActive);
    } catch (error: any) {
      toast({
        title: "Erro ao remover item",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setRemovingActiveItem(null);
    }
  };

  const handleUpdateItemPriceInCampaign = async (item: any) => {
    if (!selectedCampaignForActive || !editingActiveItemPriceValue) return;

    const newPrice = parseFloat(editingActiveItemPriceValue);
    if (isNaN(newPrice) || newPrice <= 0) {
      toast({
        title: "Erro",
        description: "Por favor, insira um preço válido",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    try {
      const type = (selectedCampaignForActive.type || selectedCampaignForActive.promotion_type || '').toUpperCase();
      if (!['DEAL','SELLER_CAMPAIGN'].includes(type)) {
        toast({
          title: "Tipo de campanha não suportado para editar preço",
          description: `Use apenas campanhas DEAL ou SELLER_CAMPAIGN (atual: ${type || 'desconhecido'})`,
          variant: "destructive",
        });
        return;
      }

      const { data, error } = await supabase.functions.invoke("ml-update-item-price-in-campaign", {
        body: {
          owner_id: selectedOwnerId,
          item_id: item.id,
          deal_price: newPrice,
          promotion_id: selectedCampaignForActive.id,
          promotion_type: type,
        },
      });

      if (error) throw error;

      toast({
        title: "Preço atualizado com sucesso",
        description: `O preço do item ${item.id} foi atualizado para R$ ${newPrice.toFixed(2)}`,
      });

      setEditingActiveItemPrice(null);
      setEditingActiveItemPriceValue("");

      // Reload active items
      await handleViewActiveItems(selectedCampaignForActive);
    } catch (error: any) {
      toast({
        title: "Erro ao atualizar preço",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleAddCandidateToCapaign = async (item: any) => {
    const price = candidatePrices[item.id];
    if (!price || parseFloat(price) <= 0) {
      toast({
        title: "Erro",
        description: "Por favor, insira um preço válido",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    try {
      const promotion_type = selectedCampaignForCandidates.type || 'SELLER_CAMPAIGN';

      // Try to fetch offer_id for this item
      let offerId: string | undefined;
      try {
        const { data: validationData } = await supabase.functions.invoke("ml-get-promotion-validation", {
          body: { owner_id: selectedOwnerId, promotion_id: selectedCampaignForCandidates.id, promotion_type }
        });
        const v = (validationData as any);
        if (v?.validations && v.validations[item.id]?.offer_id) {
          offerId = v.validations[item.id].offer_id;
        } else if (Array.isArray(v?.results)) {
          const found = v.results.find((r: any) => r.id === item.id);
          offerId = found?.offer_id;
        }
      } catch {}

      const body: any = {
        owner_id: selectedOwnerId,
        campaign_id: selectedCampaignForCandidates.id,
        promotion_type,
        item_id: item.id,
        price: parseFloat(price),
      };
      if (offerId) body.offer_id = offerId;

      const { data, error } = await supabase.functions.invoke("ml-add-items-to-campaign", {
        body,
      });

      if (error) throw error;

      toast({
        title: "Sucesso!",
        description: `Item ${item.id} adicionado à campanha com sucesso`,
      });

      // Remove item from candidate list
      setCandidateItems(prev => prev.filter(i => i.id !== item.id));
      
      // Reload campaign stats
      await loadCampaignsStats(allCampaigns);

    } catch (error: any) {
      console.error("Error adding item to campaign:", error);
      toast({
        title: "Erro ao adicionar item",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const filteredListings = listingsWithPrices
    .filter((item) => {
      // Search filter
      const q = searchQuery.toLowerCase();
      const matchesSearch = searchQuery === "" || 
        item.id.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        (item.sku && item.sku.toLowerCase().includes(q)) ||
        skuMatchIds.has(item.id);

      // Catalog filter
      if (showCatalog && !item.catalog_listing) return false;

      // Active filter
      if (showActive && item.status !== 'active') return false;

      // Pricing filters
      const pricingInfo = itemPricingData[item.id];
      
      // Price mismatch filter (Preço diferente de Preço Final)
      if (showPriceMismatch) {
        if (!pricingInfo || !item.price) return false;
        const hasPriceMismatch = Math.abs(pricingInfo.final_price - item.price) > 0.01;
        if (!hasPriceMismatch) return false;
      }

      // Unpriced filter
      if (showUnpriced && pricingInfo) return false;

      // Priced filter
      if (showPriced && !pricingInfo) return false;

      return matchesSearch;
    })
    .sort((a, b) => {
      // Recent sort
      if (showRecent && a.date_created && b.date_created) {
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

      const { error } = await invokeFunction("ml-edit-item", {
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
      const { error } = await invokeFunction("ml-delete-item", {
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
      const { error } = await invokeFunction("ml-pause-item", {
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
      const { error } = await invokeFunction("ml-activate-item", {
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


  const openEditDialog = (item: ListingItem) => {
    setSelectedItem(item);
    setEditTitle(item.title);
    setEditPrice(item.price?.toString() || "");
    setEditDialogOpen(true);
  };

  const openDuplicateDialog = async (item: ListingItem) => {
    setItemToDuplicate(item);
    setDuplicateNewTitle(`Cópia de ${item.title}`);
    setDuplicateSku("");
    setDuplicateLongTail("");
    setSkuInputs([]);
    setHasVariations(false);
    setVariationSkus({});
    setDuplicateDialogOpen(true);
    
    // Load item details to get variations and SKU info
    setLoadingItemDetails(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-item-details", {
        body: {
          owner_id: selectedOwnerId,
          item_id: item.id,
        },
      });

      if (error) throw error;

      // Process the new sku_inputs structure
      if (data?.sku_inputs && data?.has_variations !== undefined) {
        setSkuInputs(data.sku_inputs);
        setHasVariations(data.has_variations);
        
        if (data.has_variations) {
          // Automatically use SKUs from API for variations
          const skuMap: Record<string, string> = {};
          data.sku_inputs.forEach((input: any) => {
            skuMap[input.id] = input.sku || "";
          });
          setVariationSkus(skuMap);
          setDuplicateSku(""); // Clear single SKU field
        } else {
          // Use existing SKU from item (no input needed)
          setVariationSkus({});
          setDuplicateSku(data.sku_inputs[0]?.sku || "");
        }
      }
    } catch (error: any) {
      console.error("Error loading item details:", error);
      toast({
        title: "Erro ao carregar detalhes do item",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoadingItemDetails(false);
    }
  };

  const handleDuplicate = async (retryWithoutGtin = false) => {
    if (!itemToDuplicate || !duplicateNewTitle) return;
    
    setLoading(true);
    try {
      const requestBody: any = {
        owner_id: selectedOwnerId,
        item_id: itemToDuplicate.id,
        new_title: duplicateNewTitle,
        long_tail: duplicateLongTail,
        ignore_gtin: retryWithoutGtin,
      };

      // If item has variations, send variation SKUs
      if (hasVariations) {
        requestBody.variation_skus = variationSkus;
      } else {
        // If no variations, send single SKU
        requestBody.custom_sku = duplicateSku;
      }

      const { data, error } = await supabase.functions.invoke("ml-duplicate-item", {
        body: requestBody,
      });

      if (error) throw error;

      setDuplicateDialogOpen(false);
      setErrorDialogOpen(false);
      
      // Log action
      await logAction('anuncio_duplicado', {
        original_item_id: itemToDuplicate.id,
        new_item_id: data.new_item_id,
        sku: hasVariations ? Object.values(variationSkus).join(', ') : duplicateSku,
        new_title: duplicateNewTitle
      });
      
      // Show success dialog with MLB and permalink
      setSuccessData({
        mlb: data.new_item_id,
        permalink: data.permalink || `https://www.mercadolivre.com.br/p/${data.new_item_id}`
      });
      setSuccessDialogOpen(true);
      
      // Don't call onRefresh() here - let user close dialog first
    } catch (error: any) {
      console.error('Duplicate error:', error);
      
      // Parse the error from the edge function
      let errorData = error;
      
      // If error has a message that's JSON, try to parse it
      if (typeof error.message === 'string') {
        try {
          errorData = JSON.parse(error.message);
        } catch {
          // Not JSON, use as is
        }
      }
      
      // Check if we have structured error data from Mercado Livre
      if (errorData.details && Array.isArray(errorData.details)) {
        // Build user-friendly error message
        let errorMessage = `❌ ${errorData.mercadolivre_error || 'Erro ao duplicar anúncio'}\n\n`;
        
        if (errorData.variation_errors > 0) {
          errorMessage += `⚠️  Foram encontrados ${errorData.variation_errors} erro(s) relacionado(s) a variações:\n\n`;
        }
        
        const errorList = errorData.details.map((detail: any) => {
          let msg = '';
          if (detail.variation_index) {
            msg = `• Variação #${detail.variation_index}: ${detail.message}`;
          } else {
            msg = `• ${detail.message}`;
          }
          if (detail.code && detail.code !== 'N/A') {
            msg += ` (${detail.code})`;
          }
          return msg;
        }).join('\n');
        
        errorMessage += errorList;
        
        if (errorData.total_errors > errorData.details.length) {
          errorMessage += `\n\n... e mais ${errorData.total_errors - errorData.details.length} erro(s)`;
        }
        
        // Show detailed error dialog
        setErrorDetails({
          title: "Erro ao duplicar anúncio",
          message: errorMessage,
          details: errorData.details.map((detail: any) => ({
            code: detail.code,
            user_friendly_message: detail.message,
            suggested_action: detail.path || ''
          })),
          canRetry: false
        });
        setErrorDialogOpen(true);
      } else if (errorData.details || errorData.user_friendly_message) {
        // Old format (still supported for backward compatibility)
        setErrorDetails({
          title: errorData.error || "Erro ao duplicar anúncio",
          message: errorData.user_friendly_message || errorData.message || "Ocorreu um erro ao tentar duplicar o anúncio",
          details: errorData.details || [],
          canRetry: errorData.can_retry || false
        });
        setErrorDialogOpen(true);
      } else {
        // Fallback to simple toast for generic errors
        toast({
          title: "Erro ao duplicar anúncio",
          description: errorData.mercadolivre_error || errorData.message || error.message || "Ocorreu um erro desconhecido",
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const openAddToCampaignDialog = async (item: ListingItem) => {
    setItemToAddToCampaign(item);
    setCampaignPrice(item.price?.toString() || "");
    setSelectedCampaign("");
    setAddToCampaignPriceValidation(null);
    setAddToCampaignDialogOpen(true);
    
    // Load campaigns
    setLoadingCampaigns(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-campaigns", {
        body: { owner_id: selectedOwnerId },
      });

      if (error) throw error;

      setCampaigns(data?.campaigns || []);
    } catch (error: any) {
      toast({
        title: "Erro ao carregar campanhas",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoadingCampaigns(false);
    }
  };

  // Load price validation when campaign is selected
  useEffect(() => {
    if (selectedCampaign && itemToAddToCampaign) {
      const loadPriceValidation = async () => {
        try {
          const campaign = campaigns.find(c => c.id === selectedCampaign);
          if (!campaign) return;

          const { data } = await supabase.functions.invoke("ml-get-promotion-validation", {
            body: { 
              owner_id: selectedOwnerId, 
              promotion_id: selectedCampaign, 
              promotion_type: campaign.type || 'SELLER_CAMPAIGN'
            }
          });

          const v = (data as any);
          if (v?.validations && v.validations[itemToAddToCampaign.id]) {
            setAddToCampaignPriceValidation(v.validations[itemToAddToCampaign.id]);
          } else if (Array.isArray(v?.results)) {
            const found = v.results.find((r: any) => r.id === itemToAddToCampaign.id);
            if (found) setAddToCampaignPriceValidation(found);
          }
        } catch (error) {
          console.error('Erro ao carregar validação de preço:', error);
        }
      };
      loadPriceValidation();
    }
  }, [selectedCampaign, itemToAddToCampaign, campaigns, selectedOwnerId]);

  const isPriceDefinedByML = (campaignType: string) => {
    return ['MARKETPLACE_CAMPAIGN', 'VOLUME', 'SMART', 'PRICE_MATCHING'].includes(campaignType);
  };

  const getPriceWarningForDialog = (validation: any, price: number, campaignType: string) => {
    if (!validation) return null;

    const warnings: string[] = [];

    // Check min/max range
    if (validation.min_discounted_price !== undefined && validation.max_discounted_price !== undefined) {
      if (price < validation.min_discounted_price || price > validation.max_discounted_price) {
        const suggested = validation.suggested_discounted_price || validation.min_discounted_price;
        warnings.push(
          `Valor fora do intervalo R$ ${validation.min_discounted_price.toFixed(2)} - R$ ${validation.max_discounted_price.toFixed(2)}. Valor sugerido: R$ ${suggested.toFixed(2)}`
        );
      }
    }

    // Check if campaign has different price and ML defines it
    if (isPriceDefinedByML(campaignType)) {
      if (validation.price !== undefined && Math.abs(validation.price - price) > 0.01) {
        warnings.push(
          `Atenção: Esta campanha do tipo ${campaignType} tem preço definido pelo ML (R$ ${validation.price.toFixed(2)}). Seu preço é R$ ${price.toFixed(2)}.`
        );
      }
    }

    return warnings.length > 0 ? warnings.join('\n\n') : null;
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
      toast({
        title: "Atualizado com sucesso",
        description: "Os anúncios foram recarregados",
      });
    } catch (error: any) {
      toast({
        title: "Erro ao atualizar",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setRefreshing(false);
    }
  };

  const openPricingDialog = async (item: ListingItem) => {
    setSelectedItemForPricing(item);
    const savedData = itemPricingData[item.id];
    setPricingCost(savedData?.cost_price?.toString() || "");
    setPricingProductPrice(savedData?.final_price?.toString() || "");
    setPricingMargin(null);
    setPricingMlFee(0);
    setPricingTaxAmount(0);
    setPricingShippingCost(0);
    setPricingProfit(0);
    
    // Load account if not already loaded
    if (!currentAccount) {
      await loadCurrentAccount();
    }
    
    setPricingDialogOpen(true);
  };

  // SKU Pricing handlers
  const openSkuPricingDialog = () => {
    setSkuPricingDialogOpen(true);
    setSkuPricingStep('input');
    setSkuPricingInput("");
    setSkuPricingItems([]);
    setSkuPricingSelectedItems(new Set());
    setSkuPricingMainItem(null);
    setSkuPricingCost("");
    setSkuPricingFinalPrice("");
    setSkuPricingResult(null);
  };

  const handleSearchSkuForPricing = async () => {
    if (!skuPricingInput.trim()) {
      toast({
        title: "Erro",
        description: "Por favor, insira um SKU",
        variant: "destructive"
      });
      return;
    }

    setSkuPricingLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('ml-get-items-by-sku', {
        body: {
          owner_id: selectedOwnerId,
          sku: skuPricingInput.trim()
        }
      });

      if (error) throw error;

      const activeItems = (data.items || []).filter((item: any) => item.status === 'active');

      if (activeItems.length === 0) {
        toast({
          title: "Nenhum item encontrado",
          description: "Não foram encontrados itens ativos com este SKU",
          variant: "destructive"
        });
        return;
      }

      setSkuPricingItems(activeItems);
      // Select all items by default
      setSkuPricingSelectedItems(new Set(activeItems.map((item: any) => item.id)));
      setSkuPricingStep('select');
    } catch (error: any) {
      console.error("Error searching SKU:", error);
      toast({
        title: "Erro ao buscar SKU",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setSkuPricingLoading(false);
    }
  };

  const handleToggleSkuPricingItem = (itemId: string) => {
    setSkuPricingSelectedItems(prev => {
      const newSet = new Set(prev);
      if (newSet.has(itemId)) {
        newSet.delete(itemId);
      } else {
        newSet.add(itemId);
      }
      return newSet;
    });
  };

  const handleContinueToSkuPricing = () => {
    if (skuPricingSelectedItems.size === 0) {
      toast({
        title: "Erro",
        description: "Selecione pelo menos um item",
        variant: "destructive"
      });
      return;
    }

    if (!skuPricingMainItem) {
      toast({
        title: "Erro",
        description: "Selecione o item principal",
        variant: "destructive"
      });
      return;
    }

    setSkuPricingStep('pricing');
  };

  const handleCalculateSkuPricing = async () => {
    if (!skuPricingMainItem || !skuPricingCost || !skuPricingFinalPrice) {
      toast({
        title: "Erro",
        description: "Por favor, preencha o custo e o preço de venda",
        variant: "destructive"
      });
      return;
    }

    setSkuPricingCalculating(true);
    try {
      const { data: calcData, error: calcError } = await supabase.functions.invoke('ml-calculate-pricing', {
        body: {
          item_id: skuPricingMainItem,
          owner_id: selectedOwnerId,
          promotional_price: parseFloat(skuPricingFinalPrice),
          cost_price: parseFloat(skuPricingCost)
        }
      });

      if (calcError) throw calcError;

      setSkuPricingResult(calcData);

      toast({
        title: "Cálculo realizado",
        description: "Precificação calculada com sucesso"
      });
    } catch (error: any) {
      console.error("Error calculating pricing:", error);
      toast({
        title: "Erro ao calcular",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setSkuPricingCalculating(false);
    }
  };

  const handleApplySkuPricing = async () => {
    if (!skuPricingResult) {
      toast({
        title: "Erro",
        description: "Por favor, calcule a precificação primeiro",
        variant: "destructive"
      });
      return;
    }

    setSkuPricingLoading(true);
    try {
      let successCount = 0;
      let failCount = 0;

      const selectedItemsList = skuPricingItems.filter(item => 
        skuPricingSelectedItems.has(item.id)
      );

      for (const item of selectedItemsList) {
        try {
          const { error } = await supabase
            .from('item_pricing')
            .upsert({
              item_id: item.id,
              owner_id: selectedOwnerId,
              cost_price: parseFloat(skuPricingCost),
              final_price: parseFloat(skuPricingFinalPrice),
              ml_fee: skuPricingResult.ml_fee,
              tax_amount: skuPricingResult.tax_amount,
              shipping_cost: skuPricingResult.shipping_cost,
              profit: skuPricingResult.profit,
              profit_margin: skuPricingResult.profit_margin
            }, {
              onConflict: 'item_id,owner_id'
            });

          if (error) throw error;

          successCount++;
        } catch (error: any) {
          console.error(`Error pricing item ${item.id}:`, error);
          failCount++;
        }

        await new Promise(resolve => setTimeout(resolve, 100));
      }

      await loadItemPricingData();

      if (successCount > 0) {
        toast({
          title: "Sucesso!",
          description: `${successCount} item(ns) precificado(s) com sucesso`,
        });
      }

      if (failCount > 0) {
        toast({
          title: "Atenção",
          description: `${failCount} item(ns) falharam`,
          variant: "destructive"
        });
      }

      setSkuPricingDialogOpen(false);
    } catch (error: any) {
      console.error("Error applying SKU pricing:", error);
      toast({
        title: "Erro ao aplicar precificação",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setSkuPricingLoading(false);
    }
  };

  const handleCalculatePricing = async () => {
    if (!selectedItemForPricing || !pricingCost || !pricingProductPrice) {
      toast({
        title: "Erro",
        description: "Por favor, preencha o custo e o preço do produto",
        variant: "destructive"
      });
      return;
    }

    setCalculatingPricing(true);
    try {
      const { data: calcData, error: calcError } = await supabase.functions.invoke('ml-calculate-pricing', {
        body: {
          item_id: selectedItemForPricing.id,
          owner_id: selectedOwnerId,
          promotional_price: parseFloat(pricingProductPrice),
          cost_price: parseFloat(pricingCost)
        }
      });

      if (calcError) throw calcError;

      console.log('[pricing] Calculation result:', calcData);
      setPricingMlFee(calcData.ml_fee);
      setPricingTaxAmount(calcData.tax_amount);
      setPricingShippingCost(calcData.shipping_cost);
      setPricingProfit(calcData.profit);
      setPricingMargin(calcData.profit_margin);
    } catch (error: any) {
      console.error("Error calculating pricing:", error);
      toast({
        title: "Erro ao calcular",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setCalculatingPricing(false);
    }
  };

  const handleQuickUpdatePrice = async (item: ListingItem, newPrice: string) => {
    if (!newPrice || parseFloat(newPrice) <= 0) {
      toast({
        title: "Erro",
        description: "Insira um preço válido",
        variant: "destructive"
      });
      return;
    }

    try {
      const savedData = itemPricingData[item.id];
      if (!savedData?.cost_price) {
        toast({
          title: "Erro",
          description: "Custo não encontrado. Use o diálogo de precificação completo.",
          variant: "destructive"
        });
        return;
      }

      // Recalculate with new price
      const { data: calcData, error: calcError } = await supabase.functions.invoke('ml-calculate-pricing', {
        body: {
          item_id: item.id,
          owner_id: selectedOwnerId,
          promotional_price: parseFloat(newPrice),
          cost_price: savedData.cost_price
        }
      });

      if (calcError) throw calcError;

      // Save updated pricing with calculated values
      const { error } = await supabase
        .from('item_pricing')
        .upsert({
          item_id: item.id,
          owner_id: selectedOwnerId,
          cost_price: savedData.cost_price,
          final_price: parseFloat(newPrice),
          ml_fee: calcData.ml_fee,
          tax_amount: calcData.tax_amount,
          shipping_cost: calcData.shipping_cost,
          profit: calcData.profit,
          profit_margin: calcData.profit_margin
        }, {
          onConflict: 'item_id,owner_id'
        });

      if (error) throw error;

      await loadItemPricingData();
      setEditingCostItemId(null);
      
      toast({
        title: "Sucesso!",
        description: "Preço atualizado e margem recalculada"
      });
    } catch (error: any) {
      console.error("Error updating price:", error);
      toast({
        title: "Erro ao atualizar",
        description: error.message,
        variant: "destructive"
      });
    }
  };

  const handleSavePricing = async () => {
    if (!selectedItemForPricing || !pricingCost || !pricingProductPrice || pricingMargin === null) return;

    setSavingPricing(true);
    try {
      const { error } = await supabase
        .from('item_pricing')
        .upsert({
          item_id: selectedItemForPricing.id,
          owner_id: selectedOwnerId,
          cost_price: parseFloat(pricingCost),
          final_price: parseFloat(pricingProductPrice),
          ml_fee: pricingMlFee,
          tax_amount: pricingTaxAmount,
          shipping_cost: pricingShippingCost,
          profit: pricingProfit,
          profit_margin: pricingMargin
        }, {
          onConflict: 'item_id,owner_id'
        });

      if (error) throw error;

      await loadItemPricingData();
      
      // Log action
      await logAction('precificacao', {
        item_id: selectedItemForPricing.id,
        final_price: parseFloat(pricingProductPrice),
        cost_price: parseFloat(pricingCost),
        profit: pricingProfit,
        profit_margin: pricingMargin
      });
      
      toast({
        title: "Sucesso!",
        description: "Precificação salva com sucesso"
      });

      setPricingDialogOpen(false);
    } catch (error: any) {
      console.error("Error saving pricing:", error);
      toast({
        title: "Erro ao salvar",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setSavingPricing(false);
    }
  };

  const openAddToCampaignsDialog = () => {
    setAddToCampaignsDialogOpen(true);
    setAddToCampaignsMode(null);
    setSelectedCampaignsIds([]);
  };

  const handleSelectMode = async (mode: 'individual' | 'sku') => {
    setAddToCampaignsMode(mode);
    setAddingToCampaigns(true);

    try {
      console.log('[AddToCampaigns] Mode selected:', mode);
      console.log('[AddToCampaigns] Selected item:', selectedItemForPricing?.id);

      let itemsToAdd: any[] = [];

      if (mode === 'sku' && selectedItemForPricing) {
        // Get item details directly to ensure we have SKU
        const { data: itemDetailsData, error: itemDetailsError } = await supabase.functions.invoke('ml-get-item-details', {
          body: {
            owner_id: selectedOwnerId,
            item_id: selectedItemForPricing.id
          }
        });

        if (itemDetailsError) throw itemDetailsError;

        const attributes = itemDetailsData?.attributes || [];
        const skuAttribute = attributes.find((attr: any) => attr.id === 'SELLER_SKU');
        const sku = skuAttribute?.value_name;

        console.log('[AddToCampaigns] SKU found:', sku);

        if (!sku) {
          toast({
            title: "Erro",
            description: "Item não possui SKU",
            variant: "destructive"
          });
          setAddingToCampaigns(false);
          setAddToCampaignsDialogOpen(false);
          return;
        }

        // Get all items with same SKU
        console.log('[AddToCampaigns] Fetching items by SKU:', sku);
        const { data: skuData, error: skuError } = await supabase.functions.invoke('ml-get-items-by-sku', {
          body: {
            owner_id: selectedOwnerId,
            sku: sku
          }
        });

        if (skuError) throw skuError;

        console.log('[AddToCampaigns] Items found by SKU:', skuData.items?.length || 0);
        
        // Filter only active items
        const activeItems = (skuData.items || []).filter((item: any) => item.status === 'active');
        console.log('[AddToCampaigns] Active items:', activeItems.length);

        if (activeItems.length === 0) {
          toast({
            title: "Aviso",
            description: "Nenhum item ativo encontrado com este SKU",
            variant: "destructive"
          });
          setAddingToCampaigns(false);
          setAddToCampaignsDialogOpen(false);
          return;
        }

        itemsToAdd = activeItems;
        setSelectedItemsForCampaigns(activeItems);
      } else if (selectedItemForPricing) {
        itemsToAdd = [selectedItemForPricing];
        setSelectedItemsForCampaigns([selectedItemForPricing]);
      }

      // Load campaigns for selection com os itens corretos
      await loadCampaignsForSelection(itemsToAdd);
    } catch (error: any) {
      console.error("[AddToCampaigns] Error:", error);
      toast({
        title: "Erro",
        description: error.message,
        variant: "destructive"
      });
      setAddingToCampaigns(false);
      setAddToCampaignsDialogOpen(false);
    } finally {
      setAddingToCampaigns(false);
    }
  };

  const loadCampaignsForSelection = async (itemsToCheck: any[]) => {
    try {
      console.log('[LoadCampaigns] ====== STARTING CAMPAIGN LOAD ======');
      console.log('[LoadCampaigns] Mode:', addToCampaignsMode);
      console.log('[LoadCampaigns] Selected items count:', itemsToCheck.length);
      console.log('[LoadCampaigns] Selected item IDs:', itemsToCheck.map(i => i.id));

      if (itemsToCheck.length === 0) {
        console.error('[LoadCampaigns] No items selected!');
        toast({
          title: "Erro",
          description: "Nenhum item selecionado",
          variant: "destructive"
        });
        setCampaignsForSelection([]);
        return;
      }

      // Step 1: Para cada item selecionado, buscar suas promoções disponíveis
      console.log('[LoadCampaigns] Fetching promotions for each item...');
      
      const itemPromotionsMap = new Map<string, Set<string>>(); // item_id -> Set of campaign_ids where it's candidate
      const campaignInfoById = new Map<string, any>(); // campaign_id -> campaign info from item endpoint
      
      for (const item of itemsToCheck) {
        console.log(`\n[LoadCampaigns] === Fetching promotions for item ${item.id} ===`);
        
        try {
          const { data: promotionsData, error: promotionsError } = await supabase.functions.invoke('ml-get-item-promotions', {
            body: {
              owner_id: selectedOwnerId,
              item_id: item.id
            }
          });

          if (promotionsError) {
            console.error(`[LoadCampaigns] Error fetching promotions for item ${item.id}:`, promotionsError);
            itemPromotionsMap.set(item.id, new Set());
            continue;
          }

          const promotions = promotionsData?.promotions || [];
          console.log(`[LoadCampaigns] Item ${item.id} has ${promotions.length} total promotions`);
          
          // Filtrar apenas as que estão com status 'candidate'
          const candidatePromotions = promotions.filter((p: any) => {
            const status = p.status?.toLowerCase();
            const hasId = !!p.id;
            const isCandidate = status === 'candidate' && hasId;
            console.log(`[LoadCampaigns]   - Campaign ${p.id ?? '(no-id)'} (${p.name || p.type || ''}): status=${p.status} ${isCandidate ? '✅ CANDIDATE' : hasId ? '❌ not candidate' : '❌ skipped (no id)'}`);
            return isCandidate;
          });

          // Registrar info da campanha a partir do item endpoint
          for (const p of candidatePromotions) {
            if (p.id && !campaignInfoById.has(p.id)) {
              campaignInfoById.set(p.id, {
                id: p.id,
                name: p.name || p.type || 'Sem nome',
                type: p.type,
                status: p.status,
                start_date: p.start_date || '',
                end_date: p.finish_date || p.end_date || '',
              });
            }
          }
          
          const candidateCampaignIds = new Set<string>(candidatePromotions.map((p: any) => p.id as string));
          itemPromotionsMap.set(item.id, candidateCampaignIds);
          
          console.log(`[LoadCampaigns] Candidate campaign IDs for item ${item.id}:`, Array.from(candidateCampaignIds));

        } catch (error) {
          console.error(`[LoadCampaigns] Exception fetching promotions for item ${item.id}:`, error);
          itemPromotionsMap.set(item.id, new Set());
        }
      }

      // Step 2: Encontrar campanhas onde TODOS os itens selecionados são candidate
      console.log('\n[LoadCampaigns] === Finding campaigns where ALL items are candidate ===');
      
      // Coletar todas as campanhas únicas mencionadas
      const allCampaignIds = new Set<string>();
      for (const campaignSet of itemPromotionsMap.values()) {
        campaignSet.forEach(id => allCampaignIds.add(id));
      }
      
      console.log(`[LoadCampaigns] Total unique campaigns found across all items: ${allCampaignIds.size}`);
      console.log(`[LoadCampaigns] Campaign IDs:`, Array.from(allCampaignIds));

      // Para cada campanha, verificar se TODOS os itens são candidate
      const eligibleCampaignIds = new Set<string>();
      
      for (const campaignId of allCampaignIds) {
        console.log(`\n[LoadCampaigns] Checking campaign ${campaignId}...`);
        
        const allItemsAreCandidate = itemsToCheck.every(item => {
          const itemCampaigns = itemPromotionsMap.get(item.id) || new Set();
          const isCandidate = itemCampaigns.has(campaignId);
          console.log(`[LoadCampaigns]   - Item ${item.id}: ${isCandidate ? '✅ IS candidate' : '❌ NOT candidate'}`);
          return isCandidate;
        });

        console.log(`[LoadCampaigns] Campaign ${campaignId}: All items candidate? ${allItemsAreCandidate ? '✅✅✅ YES' : '❌❌❌ NO'}`);
        
        if (allItemsAreCandidate) {
          eligibleCampaignIds.add(campaignId);
        }
      }

      console.log(`\n[LoadCampaigns] Eligible campaign IDs (${eligibleCampaignIds.size}):`, Array.from(eligibleCampaignIds));

      // Step 3: Buscar detalhes das campanhas elegíveis
      if (eligibleCampaignIds.size === 0) {
        console.log('[LoadCampaigns] No eligible campaigns found');
        toast({
          title: "Aviso",
          description: "Não há campanhas disponíveis onde todos os itens selecionados sejam candidatos",
        });
        setCampaignsForSelection([]);
        return;
      }

      // Step 3: Montar as campanhas elegíveis diretamente do endpoint de item (sem buscar todas as campanhas)
      if (eligibleCampaignIds.size === 0) {
        console.log('[LoadCampaigns] No eligible campaigns found');
        toast({
          title: "Aviso",
          description: "Não há campanhas disponíveis onde todos os itens selecionados sejam candidatos",
        });
        setCampaignsForSelection([]);
        return;
      }

      const eligibleCampaigns = Array.from(eligibleCampaignIds)
        .map((id) => {
          const info = campaignInfoById.get(id);
          if (!info) {
            console.warn('[LoadCampaigns] Missing campaign info for id:', id);
            return null;
          }
          return {
            ...info,
            candidateCount: itemsToCheck.length,
          };
        })
        .filter(Boolean) as any[];

      console.log('\n[LoadCampaigns] ====== FINAL RESULTS ======');
      console.log('[LoadCampaigns] Eligible campaigns:', eligibleCampaigns.length);
      console.log('[LoadCampaigns] Campaign details:', eligibleCampaigns.map((c: any) => `${c.id} - ${c.name} (${c.type})`));

      setCampaignsForSelection(eligibleCampaigns);

    } catch (error: any) {
      console.error('[LoadCampaigns] FATAL ERROR:', error);
      toast({
        title: "Erro ao carregar campanhas",
        description: error.message,
        variant: "destructive"
      });
      setCampaignsForSelection([]);
    }
  };

  const toggleCampaignSelection = (campaignId: string) => {
    setSelectedCampaignsIds(prev => {
      if (prev.includes(campaignId)) {
        // Remove campaign from selection
        return prev.filter(id => id !== campaignId);
      } else {
        // Add campaign only if limit not reached
        if (prev.length >= 3) {
          toast({
            title: "Limite atingido",
            description: "Você pode selecionar no máximo 3 campanhas por vez",
            variant: "destructive"
          });
          return prev;
        }
        return [...prev, campaignId];
      }
    });
  };

  const handleAddItemsToCampaigns = async () => {
    if (selectedCampaignsIds.length === 0 || selectedItemsForCampaigns.length === 0) {
      toast({
        title: "Erro",
        description: "Selecione pelo menos uma campanha",
        variant: "destructive"
      });
      return;
    }

    if (selectedCampaignsIds.length > 3) {
      toast({
        title: "Erro",
        description: "Você pode adicionar em no máximo 3 campanhas por vez",
        variant: "destructive"
      });
      return;
    }

    setAddingToCampaigns(true);
    console.log('[AddItemsToCampaigns] Starting addition...');
    console.log('[AddItemsToCampaigns] Items:', selectedItemsForCampaigns.map(i => i.id));
    console.log('[AddItemsToCampaigns] Campaigns:', selectedCampaignsIds);
    console.log('[AddItemsToCampaigns] Price:', pricingProductPrice);

    try {
      const price = parseFloat(pricingProductPrice);

      if (!price || price <= 0) {
        throw new Error("Preço inválido");
      }

      // Get campaign details for each selected campaign
      const campaignsWithDetails = campaignsForSelection.filter(c => 
        selectedCampaignsIds.includes(c.id)
      );

      let totalSuccess = 0;
      let totalFail = 0;
      const results: any[] = [];

      // Process each campaign
      for (const campaign of campaignsWithDetails) {
        const campaignResult: any = {
          campaign_id: campaign.id,
          campaign_name: campaign.name,
          items_added: [],
          items_failed: []
        };

        // Process each item for this campaign
        for (const item of selectedItemsForCampaigns) {
          try {
            // Get item promotions to find offer_id
            const { data: promotionsData } = await supabase.functions.invoke('ml-get-item-promotions', {
              body: {
                owner_id: selectedOwnerId,
                item_id: item.id
              }
            });

            const promotions = promotionsData?.promotions || [];
            const candidatePromotion = promotions.find((p: any) => 
              p.id === campaign.id && p.status === 'candidate'
            );

            if (!candidatePromotion) {
              campaignResult.items_failed.push({
                item_id: item.id,
                error: 'Item não é candidato desta campanha'
              });
              totalFail++;
              continue;
            }

            const payload: any = {
              owner_id: selectedOwnerId,
              campaign_id: campaign.id,
              promotion_type: campaign.type,
              item_id: item.id,
              price: price,
            };

            if (candidatePromotion.offer_id) {
              payload.offer_id = candidatePromotion.offer_id;
            }

            console.log('[Adicionando item] Payload:', JSON.stringify(payload, null, 2));

            const { data, error } = await supabase.functions.invoke('ml-add-items-to-campaign', {
              body: payload
            });

            if (error) throw error;

            if (data?.error) {
              campaignResult.items_failed.push({
                item_id: item.id,
                error: data.error
              });
              totalFail++;
            } else {
              campaignResult.items_added.push({
                item_id: item.id,
                price: price
              });
              totalSuccess++;
              
              // Log action
              await logAction('item_campanha_adicionado', {
                item_id: item.id,
                campaign_id: campaign.id,
                campaign_name: campaign.name,
                price: price
              });
            }

            // Small delay between requests
            await new Promise(resolve => setTimeout(resolve, 300));

          } catch (error: any) {
            console.error(`[AddItemsToCampaigns] Error adding item ${item.id} to campaign ${campaign.id}:`, error);
            campaignResult.items_failed.push({
              item_id: item.id,
              error: error.message || 'Erro desconhecido'
            });
            totalFail++;
          }
        }

        results.push(campaignResult);

        // Show notification for this campaign
        const successCount = campaignResult.items_added.length;
        const failCount = campaignResult.items_failed.length;

        if (successCount > 0) {
          toast({
            title: `✓ ${campaign.name}`,
            description: `${successCount} item(ns) adicionado(s) com sucesso`,
          });
        }

        if (failCount > 0) {
          const failedItems = campaignResult.items_failed || [];
          const errorMessages = failedItems.map((f: any) => f.error).join(', ');
          toast({
            title: `✗ ${campaign.name}`,
            description: `${failCount} item(ns) falharam: ${errorMessages}`,
            variant: "destructive"
          });
        }
      }

      console.log(`[AddItemsToCampaigns] Final: ${totalSuccess} success, ${totalFail} failed`);

      // Close dialog if at least one item was added successfully
      if (totalSuccess > 0) {
        setAddToCampaignsDialogOpen(false);
        setSelectedCampaignsIds([]);
        
        // Refresh campaigns if on promocoes tab
        if (activeTab === "promocoes") {
          await loadAllCampaigns();
        }
      }
    } catch (error: any) {
      console.error("[AddItemsToCampaigns] Error:", error);
      toast({
        title: "Erro ao adicionar às campanhas",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setAddingToCampaigns(false);
    }
  };

  const translateErrorMessage = (message: string): string => {
    const translations: { [key: string]: string } = {
      "Is not possible to activate an item without stock.": "Não é possível ativar um item sem estoque.",
      "Item already in campaign": "Item já está na campanha selecionada.",
      "Invalid campaign": "Campanha inválida.",
      "Campaign not found": "Campanha não encontrada.",
    };
    
    return translations[message] || message;
  };

  const handleAddToCampaign = async () => {
    if (!itemToAddToCampaign || !selectedCampaign || !campaignPrice) return;
    
    setLoading(true);
    try {
      // Get campaign details for promotion_type
      const campaign = campaigns.find(c => c.id === selectedCampaign);
      if (!campaign) throw new Error("Campanha não encontrada");

      const promotion_type = campaign.type || 'SELLER_CAMPAIGN';

      // Add item to campaign
      // Try to fetch offer_id for this item in the target campaign (when required)
      let offerId: string | undefined;
      try {
        const { data: validationData } = await supabase.functions.invoke("ml-get-promotion-validation", {
          body: { owner_id: selectedOwnerId, promotion_id: selectedCampaign, promotion_type }
        });
        const v = (validationData as any);
        // Support both map and array shapes
        if (v?.validations && v.validations[itemToAddToCampaign.id]?.offer_id) {
          offerId = v.validations[itemToAddToCampaign.id].offer_id;
        } else if (Array.isArray(v?.results)) {
          const found = v.results.find((r: any) => r.id === itemToAddToCampaign.id);
          offerId = found?.offer_id;
        }
      } catch {}

      const body: any = {
        owner_id: selectedOwnerId,
        campaign_id: selectedCampaign,
        promotion_type,
        item_id: itemToAddToCampaign.id,
        price: parseFloat(campaignPrice),
      };
      if (offerId) body.offer_id = offerId;

      const { data, error } = await supabase.functions.invoke("ml-add-items-to-campaign", {
        body,
      });

      if (error) throw error;

      // Check if backend returned error
      if (data?.error) {
        throw new Error(data.error);
      }

      // Log action
      await logAction('item_campanha_adicionado', {
        item_id: itemToAddToCampaign.id,
        campaign_id: selectedCampaign,
        campaign_name: campaigns.find(c => c.id === selectedCampaign)?.name,
        price: parseFloat(campaignPrice)
      });

      // Success
      toast({
        title: "Sucesso!",
        description: data?.message || "Item adicionado à campanha com sucesso",
      });
      
      setAddToCampaignDialogOpen(false);
      onRefresh();
    } catch (error: any) {
      toast({
        title: "Erro ao adicionar item à campanha",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as "anuncios" | "promocoes")} className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="anuncios">
            Anúncios ({filteredListings.length})
          </TabsTrigger>
          <TabsTrigger value="promocoes">Promoções</TabsTrigger>
        </TabsList>

        <TabsContent value="anuncios" className="space-y-4">
          <div className="flex gap-4 mb-4 items-start flex-wrap">
            {/* Filter Checkboxes */}
            <Card className="p-4">
              <h3 className="text-sm font-semibold mb-3">Filtros Combinados</h3>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showCatalog}
                    onChange={(e) => setShowCatalog(e.target.checked)}
                    className="rounded border-border"
                  />
                  <span className="text-sm">Catálogo</span>
                </label>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showActive}
                    onChange={(e) => setShowActive(e.target.checked)}
                    className="rounded border-border"
                  />
                  <span className="text-sm">Ativos</span>
                </label>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showRecent}
                    onChange={(e) => setShowRecent(e.target.checked)}
                    className="rounded border-border"
                  />
                  <span className="text-sm">Mais Recentes</span>
                </label>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPriceMismatch}
                    onChange={(e) => setShowPriceMismatch(e.target.checked)}
                    className="rounded border-border"
                  />
                  <span className="text-sm">Preço ≠ Final</span>
                </label>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showUnpriced}
                    onChange={(e) => setShowUnpriced(e.target.checked)}
                    className="rounded border-border"
                  />
                  <span className="text-sm">Não Precificados</span>
                </label>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPriced}
                    onChange={(e) => setShowPriced(e.target.checked)}
                    className="rounded border-border"
                  />
                  <span className="text-sm">Precificados</span>
                </label>
              </div>
            </Card>

            {/* Search */}
            <div className="relative flex-1">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Pesquisar por MLB ou SKU..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8"
              />
              {skuLoading && (
                <span className="absolute right-2 top-2.5 text-xs text-muted-foreground">
                  Buscando SKU...
                </span>
              )}
            </div>

            {/* SKU Pricing Button */}
            <Button
              variant="default"
              onClick={openSkuPricingDialog}
              className="whitespace-nowrap"
            >
              <DollarSign className="mr-2 h-4 w-4" />
              Precificar por SKU
            </Button>

            {/* Refresh Button */}
            <Button
              variant="outline"
              size="icon"
              onClick={handleRefresh}
              disabled={refreshing}
              title="Atualizar anúncios"
            >
              {refreshing ? (
                <span className="animate-spin">⟳</span>
              ) : (
                "⟳"
              )}
            </Button>
          </div>
          <div className="grid gap-4">
            {filteredListings.map((item) => (
              <Card key={item.id} className="p-4 relative overflow-hidden">
                {/* Status color bar */}
                <div className={`absolute left-0 top-0 bottom-0 w-1 ${
                  item.status === 'active' ? 'bg-green-500' :
                  item.status === 'paused' ? 'bg-yellow-500' :
                  item.status === 'closed' ? 'bg-red-500' :
                  'bg-gray-300'
                }`} />
                
                <div className="flex items-center gap-4 pl-2">
                  {item.thumbnail && (
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      className="w-16 h-16 object-cover rounded"
                    />
                  )}
                  <div className="flex-1">
                    <a 
                      href={item.permalink || `https://produto.mercadolivre.com.br/MLB-${item.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:underline hover:text-primary transition-colors"
                    >
                      <h3 className="font-semibold text-sm">{item.title}</h3>
                    </a>
                    <div className="flex flex-wrap gap-2 mt-1">
                      <span className="text-xs text-muted-foreground">MLB: {item.id}</span>
                      {item.sku && (
                        <span className="text-xs text-muted-foreground">SKU: {item.sku}</span>
                      )}
                      {item.catalog_listing !== undefined && (
                        <span className={`text-xs px-2 py-0.5 rounded ${item.catalog_listing ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'}`}>
                          {item.catalog_listing ? 'Catálogo' : 'Não Catálogo'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 mt-2">
                      {item.price && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">Preço:</span>
                          <span className="text-sm font-medium">R$ {item.price.toFixed(2)}</span>
                        </div>
                      )}
                      {itemPricingData[item.id] && (
                        <div className="flex flex-wrap gap-3 items-center">
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">Preço Final:</span>
                            {editingCostItemId === item.id ? (
                              <div className="flex items-center gap-1">
                                <Input
                                  type="number"
                                  step="0.01"
                                  value={editingCostValue}
                                  onChange={(e) => setEditingCostValue(e.target.value)}
                                  className="h-6 w-20 text-xs"
                                  autoFocus
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      handleQuickUpdatePrice(item, editingCostValue);
                                    } else if (e.key === 'Escape') {
                                      setEditingCostItemId(null);
                                    }
                                  }}
                                />
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 w-6 p-0"
                                  onClick={() => handleQuickUpdatePrice(item, editingCostValue)}
                                >
                                  ✓
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 w-6 p-0"
                                  onClick={() => setEditingCostItemId(null)}
                                >
                                  ✕
                                </Button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1">
                                <span 
                                  className={`text-sm font-bold cursor-pointer hover:text-primary transition-colors ${
                                    item.price && 
                                    Math.abs(itemPricingData[item.id].final_price - item.price) > 0.01
                                      ? 'text-yellow-600'
                                      : 'text-green-600'
                                  }`}
                                  onClick={() => {
                                    setEditingCostItemId(item.id);
                                    setEditingCostValue(itemPricingData[item.id].final_price?.toString() || "");
                                  }}
                                  title="Clique para editar"
                                >
                                  R$ {itemPricingData[item.id].final_price?.toFixed(2)}
                                </span>
                                {item.price && 
                                 Math.abs(itemPricingData[item.id].final_price - item.price) > 0.01 && (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <AlertTriangle className="w-3 h-3 text-yellow-600" />
                                      </TooltipTrigger>
                                      <TooltipContent>
                                        <p>Preço diferente do atual: R$ {item.price.toFixed(2)}</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">Custo:</span>
                            <span className="text-sm font-medium">
                              R$ {itemPricingData[item.id].cost_price?.toFixed(2) || '0.00'}
                            </span>
                          </div>
                          {itemPricingData[item.id].profit !== null && itemPricingData[item.id].profit !== undefined && (
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-muted-foreground">Margem R$:</span>
                              <span className={`text-sm font-semibold ${
                                itemPricingData[item.id].profit > 0 ? 'text-green-600' : 'text-orange-600'
                              }`}>
                                R$ {itemPricingData[item.id].profit.toFixed(2)}
                              </span>
                            </div>
                          )}
                          {itemPricingData[item.id].profit_margin !== null && itemPricingData[item.id].profit_margin !== undefined && (
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-muted-foreground">Margem %:</span>
                              <span className={`text-sm font-semibold ${
                                itemPricingData[item.id].profit_margin > 10 ? 'text-green-600' : 'text-orange-600'
                              }`}>
                                {itemPricingData[item.id].profit_margin.toFixed(1)}%
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon">
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => openAddToCampaignDialog(item)}>
                        <Plus className="mr-2 h-4 w-4" />
                        Adicionar à campanha
                      </DropdownMenuItem>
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
                      <DropdownMenuItem onClick={() => openPricingDialog(item)}>
                        <DollarSign className="mr-2 h-4 w-4" />
                        Precificação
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
          <div className="flex justify-between items-center mb-4">
            <Button
              onClick={() => setCreateCampaignDialogOpen(true)}
              className="gap-2"
            >
              <Plus className="h-4 w-4" />
              Criar Campanha
            </Button>
            
            <Button
              variant="outline"
              size="icon"
              onClick={async () => {
                setRefreshing(true);
                try {
                  await loadAllCampaigns();
                  toast({
                    title: "Atualizado com sucesso",
                    description: "As promoções foram recarregadas",
                  });
                } catch (error: any) {
                  toast({
                    title: "Erro ao atualizar",
                    description: error.message,
                    variant: "destructive",
                  });
                } finally {
                  setRefreshing(false);
                }
              }}
              disabled={refreshing}
              title="Atualizar promoções"
            >
              {refreshing ? (
                <span className="animate-spin">⟳</span>
              ) : (
                "⟳"
              )}
            </Button>
          </div>
          {loadingAllCampaigns ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : campaignsWithStats.length === 0 ? (
            <Card className="p-8">
              <div className="text-center text-muted-foreground">
                <Package className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>Nenhuma campanha encontrada</p>
              </div>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {campaignsWithStats.map((campaign) => (
                <Card key={campaign.id} className="overflow-hidden hover:shadow-lg transition-shadow">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <CardTitle className="text-lg mb-1">{campaign.name}</CardTitle>
                        <Badge variant="secondary" className="text-xs">
                          {campaign.promotion_type || "Tradicional"}
                        </Badge>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteCampaignClick(campaign)}
                        disabled={deletingCampaignId === campaign.id}
                        className="h-8 w-8"
                      >
                        {deletingCampaignId === campaign.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4 text-destructive" />
                        )}
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-2 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground flex items-center gap-2">
                          <Calendar className="h-4 w-4" />
                          Início:
                        </span>
                        <span className="font-medium">{formatDate(campaign.start_date)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground flex items-center gap-2">
                          <Calendar className="h-4 w-4" />
                          Término:
                        </span>
                        <span className="font-medium">{formatDate(campaign.finish_date || campaign.deadline_date || campaign.end_date)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground flex items-center gap-2">
                          <Package className="h-4 w-4" />
                          Itens:
                        </span>
                        <span className="font-semibold text-lg">{campaign.totalItems}</span>
                      </div>
                      <div 
                        className="flex items-center justify-between hover:bg-muted/50 rounded-md p-2 -m-2 cursor-pointer transition-colors"
                        onClick={() => campaign.activeItems > 0 && handleViewActiveItems(campaign)}
                      >
                        <span className="text-muted-foreground flex items-center gap-2">
                          <TrendingUp className="h-4 w-4" />
                          Itens ativados:
                        </span>
                        <span className="font-medium text-green-600">{campaign.activeItems}</span>
                      </div>
                      <div 
                        className="flex items-center justify-between hover:bg-muted/50 rounded-md p-2 -m-2 cursor-pointer transition-colors"
                        onClick={() => campaign.candidateItems > 0 && handleViewCandidateItems(campaign)}
                      >
                        <span className="text-muted-foreground flex items-center gap-2">
                          <Users className="h-4 w-4" />
                          Itens programados:
                        </span>
                        <span className="font-medium text-amber-600">{campaign.candidateItems}</span>
                      </div>
                    </div>
                    <Button 
                      onClick={() => handleDuplicateCampaignClick(campaign)}
                      className="w-full mt-4"
                      variant="outline"
                    >
                      <Copy className="h-4 w-4 mr-2" />
                      Duplicar Campanha
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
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

      <Dialog open={activeItemsDialogOpen} onOpenChange={setActiveItemsDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Itens Ativos - {selectedCampaignForActive?.name}</DialogTitle>
            <DialogDescription>
              Gerencie os itens ativos nesta campanha
            </DialogDescription>
          </DialogHeader>
          
          {loadingActive ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : activeItems.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              Nenhum item ativo encontrado
            </div>
          ) : (
            <div className="space-y-4">
              {activeItems.map((item) => (
                <Card key={item.id}>
                  <CardContent className="p-4">
                    <div className="flex items-start gap-4">
                      {item.thumbnail && (
                        <img 
                          src={item.thumbnail} 
                          alt={item.title} 
                          className="w-20 h-20 object-cover rounded"
                        />
                      )}
                      <div className="flex-1 space-y-2">
                        <div>
                          <p className="font-medium">{item.id}</p>
                          <p className="text-sm text-muted-foreground">{item.title}</p>
                        </div>
                        <div className="flex items-center gap-4 flex-wrap">
                          {editingActiveItemPrice === item.id ? (
                            <div className="flex items-center gap-2">
                              <Label htmlFor={`edit-price-${item.id}`} className="text-xs text-muted-foreground">Novo Preço:</Label>
                              <Input
                                id={`edit-price-${item.id}`}
                                type="number"
                                step="0.01"
                                value={editingActiveItemPriceValue}
                                onChange={(e) => setEditingActiveItemPriceValue(e.target.value)}
                                className="w-32"
                                placeholder="0.00"
                              />
                              <Button 
                                size="sm"
                                onClick={() => handleUpdateItemPriceInCampaign(item)}
                                disabled={loading}
                              >
                                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}
                              </Button>
                              <Button 
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setEditingActiveItemPrice(null);
                                  setEditingActiveItemPriceValue("");
                                }}
                              >
                                Cancelar
                              </Button>
                            </div>
                          ) : (
                            <>
                              <div>
                                <span className="text-xs text-muted-foreground">Preço: </span>
                                <span className="text-sm font-medium">R$ {item.price?.toFixed(2) || '0.00'}</span>
                              </div>
                              <Badge variant={item.status === 'started' ? 'default' : 'secondary'}>
                                {item.status === 'started' ? 'Ativo' : item.status === 'pending' ? 'Pendente' : item.status}
                              </Badge>
                              <div className="flex gap-2 ml-auto">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setEditingActiveItemPrice(item.id);
                                    setEditingActiveItemPriceValue(item.price?.toString() || "");
                                  }}
                                >
                                  <Edit className="h-4 w-4 mr-1" />
                                  Editar Preço
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => handleRemoveItemFromCampaign(item)}
                                  disabled={removingActiveItem === item.id}
                                >
                                  {removingActiveItem === item.id ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <>
                                      <Trash2 className="h-4 w-4 mr-1" />
                                      Remover
                                    </>
                                  )}
                                </Button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={candidateItemsDialogOpen} onOpenChange={setCandidateItemsDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Itens Programados - {selectedCampaignForCandidates?.name}</DialogTitle>
            <DialogDescription>
              Adicione itens candidatos à campanha com preços personalizados
            </DialogDescription>
          </DialogHeader>
          
          {loadingCandidates ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : candidateItems.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              Nenhum item candidato encontrado
            </div>
          ) : (
            <div className="space-y-4">
              {candidateItems.map((item) => (
                <Card key={item.id}>
                  <CardContent className="p-4">
                    <div className="flex items-start gap-4">
                      {item.thumbnail && (
                        <img 
                          src={item.thumbnail} 
                          alt={item.title} 
                          className="w-20 h-20 object-cover rounded"
                        />
                      )}
                       <div className="flex-1 space-y-2">
                        <div>
                          <p className="font-medium">{item.id}</p>
                          <p className="text-sm text-muted-foreground">{item.title}</p>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-2">
                              <Label htmlFor={`price-${item.id}`}>Preço na Campanha</Label>
                              {candidatePriceValidations[item.id] && candidatePrices[item.id] && (() => {
                                const warning = getPriceWarningForDialog(
                                  candidatePriceValidations[item.id], 
                                  parseFloat(candidatePrices[item.id]),
                                  selectedCampaignForCandidates?.type || ''
                                );
                                if (warning) {
                                  return (
                                    <TooltipProvider>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <AlertTriangle className="w-4 h-4 text-yellow-500 flex-shrink-0" />
                                        </TooltipTrigger>
                                        <TooltipContent className="max-w-xs whitespace-pre-wrap">
                                          <p>{warning}</p>
                                        </TooltipContent>
                                      </Tooltip>
                                    </TooltipProvider>
                                  );
                                }
                                return null;
                              })()}
                            </div>
                            <Input
                              id={`price-${item.id}`}
                              type="number"
                              step="0.01"
                              value={candidatePrices[item.id] || ''}
                              onChange={(e) => setCandidatePrices(prev => ({
                                ...prev,
                                [item.id]: e.target.value
                              }))}
                              placeholder="Digite o preço"
                            />
                          </div>
                          <Button 
                            onClick={() => handleAddCandidateToCapaign(item)}
                            disabled={loading}
                            className="mt-6"
                          >
                            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
                            Adicionar
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={duplicateCampaignOpen} onOpenChange={setDuplicateCampaignOpen}>
        <DialogContent className="max-w-7xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="sr-only">
            <DialogTitle>Duplicar Campanha</DialogTitle>
            <DialogDescription>
              Copie produtos de uma campanha para outra
            </DialogDescription>
          </DialogHeader>
          <DuplicarCampanha
            selectedOwnerId={selectedOwnerId}
            onClose={() => setDuplicateCampaignOpen(false)}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={duplicateDialogOpen} onOpenChange={setDuplicateDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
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

            {loadingItemDetails && (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="h-6 w-6 animate-spin" />
                <span className="ml-2 text-sm text-muted-foreground">Carregando detalhes do item...</span>
              </div>
            )}

            <div>
              <Label htmlFor="longTail">Calda Longa</Label>
              <Input
                id="longTail"
                placeholder="Digite a calda longa (MODEL ou LINE)"
                value={duplicateLongTail}
                onChange={(e) => setDuplicateLongTail(e.target.value)}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Será usado para preencher MODEL ou LINE (prioridade MODEL)
              </p>
            </div>
            <Button 
              onClick={() => handleDuplicate(false)} 
              disabled={loading || !duplicateNewTitle || loadingItemDetails}
              className="w-full"
            >
              {loading ? "Duplicando..." : "Duplicar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={addToCampaignDialogOpen} onOpenChange={setAddToCampaignDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar à Campanha</DialogTitle>
            <DialogDescription>
              Escolha a campanha e defina o preço promocional
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {itemToAddToCampaign && (
              <div className="p-3 bg-muted rounded-lg">
                <p className="text-sm font-medium">{itemToAddToCampaign.title}</p>
                <p className="text-xs text-muted-foreground mt-1">MLB: {itemToAddToCampaign.id}</p>
              </div>
            )}
            <div>
              <Label htmlFor="campaign">Campanha</Label>
              <Select value={selectedCampaign} onValueChange={setSelectedCampaign}>
                <SelectTrigger id="campaign">
                  <SelectValue placeholder={loadingCampaigns ? "Carregando..." : "Selecione a campanha"} />
                </SelectTrigger>
                <SelectContent>
                  {campaigns.map((campaign) => (
                    <SelectItem key={campaign.id} value={campaign.id}>
                      {campaign.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Label htmlFor="campaignPrice">Preço Promocional</Label>
                {addToCampaignPriceValidation && campaignPrice && (() => {
                  const campaign = campaigns.find(c => c.id === selectedCampaign);
                  const warning = getPriceWarningForDialog(
                    addToCampaignPriceValidation, 
                    parseFloat(campaignPrice),
                    campaign?.type || ''
                  );
                  if (warning) {
                    return (
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <AlertTriangle className="w-4 h-4 text-yellow-500 flex-shrink-0" />
                          </TooltipTrigger>
                          <TooltipContent className="max-w-xs whitespace-pre-wrap">
                            <p>{warning}</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    );
                  }
                  return null;
                })()}
              </div>
              <Input
                id="campaignPrice"
                type="number"
                step="0.01"
                value={campaignPrice}
                onChange={(e) => setCampaignPrice(e.target.value)}
              />
            </div>
            <Button 
              onClick={handleAddToCampaign} 
              disabled={loading || !selectedCampaign || !campaignPrice}
              className="w-full"
            >
              {loading ? "Adicionando..." : "Adicionar à Campanha"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={successDialogOpen} onOpenChange={setSuccessDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-center text-2xl text-green-600">✓ SUCESSO</DialogTitle>
            <DialogDescription className="text-center">
              Anúncio duplicado com sucesso!
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {successData && (
              <>
                <div className="p-4 bg-muted rounded-lg space-y-2">
                  <div>
                    <p className="text-sm font-semibold text-muted-foreground">MLB do novo produto:</p>
                    <p className="text-lg font-bold">{successData.mlb}</p>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-muted-foreground">Link do anúncio:</p>
                    <a 
                      href={successData.permalink} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-sm text-primary hover:underline break-all"
                    >
                      {successData.permalink}
                    </a>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button 
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(successData.permalink);
                      toast({
                        title: "Link copiado!",
                        description: "O link foi copiado para a área de transferência",
                      });
                    }}
                    className="flex-1"
                  >
                    Copiar Link
                  </Button>
                  <Button 
                    onClick={() => {
                      window.open(successData.permalink, '_blank');
                    }}
                    className="flex-1"
                  >
                    Abrir Anúncio
                  </Button>
                </div>
              </>
            )}
            <Button 
              variant="outline"
              onClick={() => {
                setSuccessDialogOpen(false);
                onRefresh(); // Refresh after user closes dialog
              }}
              className="w-full"
            >
              Fechar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <ErrorDetailsDialog
        open={errorDialogOpen}
        onOpenChange={setErrorDialogOpen}
        title={errorDetails?.title || "Erro"}
        message={errorDetails?.message || ""}
        details={errorDetails?.details || []}
        canRetry={errorDetails?.canRetry || false}
        onRetry={() => handleDuplicate(true)}
      />

      <AddToCampaignsDialog
        open={addToCampaignsDialogOpen}
        onOpenChange={setAddToCampaignsDialogOpen}
        mode={addToCampaignsMode}
        onSelectMode={handleSelectMode}
        items={selectedItemsForCampaigns}
        campaigns={campaignsForSelection}
        selectedCampaignIds={selectedCampaignsIds}
        onToggleCampaign={toggleCampaignSelection}
        onConfirm={handleAddItemsToCampaigns}
        loading={addingToCampaigns}
        pricingInfo={pricingCost && pricingProductPrice && pricingMargin !== null ? {
          cost: pricingCost,
          price: pricingProductPrice,
          margin: pricingMargin
        } : undefined}
      />

      <Dialog open={pricingDialogOpen} onOpenChange={setPricingDialogOpen}>
        <DialogContent className="max-w-[95vw] sm:max-w-md md:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base sm:text-lg">Precificação - {selectedItemForPricing?.title}</DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              Cliente: {currentAccount?.client_name || currentAccount?.ml_user_data?.nickname || 'Sem nome'} | Imposto: {currentAccount?.tax_rate || 0}%
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="pricingCost" className="text-sm">Custo do produto</Label>
              <Input
                id="pricingCost"
                type="number"
                step="0.01"
                value={pricingCost}
                onChange={(e) => {
                  setPricingCost(e.target.value);
                  // Auto-recalculate when both fields have values
                  if (e.target.value && pricingProductPrice) {
                    // Debounce or trigger on blur instead
                  }
                }}
                placeholder="0.00"
                className="text-sm"
              />
            </div>

            <div>
              <Label htmlFor="pricingProductPrice" className="text-sm">Preço do produto</Label>
              <Input
                id="pricingProductPrice"
                type="number"
                step="0.01"
                value={pricingProductPrice}
                onChange={(e) => setPricingProductPrice(e.target.value)}
                placeholder="0.00"
                className="text-sm"
              />
            </div>

            <Button 
              onClick={handleCalculatePricing} 
              disabled={calculatingPricing || !pricingCost || !pricingProductPrice}
              className="w-full"
            >
              {calculatingPricing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Calcular
            </Button>

            {pricingMargin !== null && (
              <div className="space-y-3">
                <div className="space-y-2 p-3 sm:p-4 rounded-lg bg-muted/50">
                  <div className="flex justify-between items-center text-xs sm:text-sm">
                    <span className="text-muted-foreground">Custo do produto</span>
                    <span className="font-medium">R$ {parseFloat(pricingCost).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs sm:text-sm">
                    <span className="text-muted-foreground">Taxa ML</span>
                    <span className="font-medium">R$ {pricingMlFee.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs sm:text-sm">
                    <span className="text-muted-foreground">Imposto ({currentAccount?.tax_rate || 0}%)</span>
                    <span className="font-medium">R$ {pricingTaxAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs sm:text-sm">
                    <span className="text-muted-foreground">Frete</span>
                    <span className="font-medium">R$ {pricingShippingCost.toFixed(2)}</span>
                  </div>
                  <div className="border-t pt-2 mt-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm sm:text-base font-semibold text-destructive">Custos totais</span>
                      <span className="font-bold text-destructive text-base sm:text-lg">
                        R$ {(parseFloat(pricingCost) + pricingMlFee + pricingTaxAmount + pricingShippingCost).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 p-3 sm:p-4 rounded-lg bg-muted/50">
                  <div className="flex justify-between items-center text-xs sm:text-sm">
                    <span className="text-muted-foreground">Preço de venda</span>
                    <span className="font-medium">R$ {parseFloat(pricingProductPrice).toFixed(2)}</span>
                  </div>
                  <div className="border-t pt-2 mt-2">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-sm sm:text-base font-semibold text-green-600">Margem de contribuição</span>
                      <span className="font-bold text-green-600 text-base sm:text-lg">
                        R$ {pricingProfit.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-xs sm:text-sm text-muted-foreground">Margem %</span>
                      <span className={`text-sm sm:text-base font-semibold ${pricingMargin > 10 ? 'text-green-600' : 'text-orange-600'}`}>
                        {pricingMargin.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button variant="outline" onClick={() => setPricingDialogOpen(false)} className="w-full sm:w-auto">
              Cancelar
            </Button>
            <Button 
              onClick={handleSavePricing} 
              disabled={savingPricing || pricingMargin === null}
              className="w-full sm:w-auto"
            >
              {savingPricing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salvar Precificação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SKU Pricing Dialog */}
      <Dialog open={skuPricingDialogOpen} onOpenChange={setSkuPricingDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Precificar por SKU</DialogTitle>
            <DialogDescription>
              {skuPricingStep === 'input' && "Insira o SKU para buscar todos os itens relacionados"}
              {skuPricingStep === 'select' && "Selecione os itens e escolha o item principal"}
              {skuPricingStep === 'pricing' && "Configure a precificação"}
            </DialogDescription>
          </DialogHeader>

          {skuPricingStep === 'input' && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="skuInput">SKU</Label>
                <Input
                  id="skuInput"
                  value={skuPricingInput}
                  onChange={(e) => setSkuPricingInput(e.target.value)}
                  placeholder="Digite o SKU"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleSearchSkuForPricing();
                    }
                  }}
                />
              </div>
              <Button 
                onClick={handleSearchSkuForPricing}
                disabled={skuPricingLoading}
                className="w-full"
              >
                {skuPricingLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Buscar Itens
              </Button>
            </div>
          )}

          {skuPricingStep === 'select' && (
            <div className="space-y-4">
              <div className="p-3 bg-muted rounded-lg">
                <p className="text-sm font-medium">
                  {skuPricingItems.length} item(ns) encontrado(s) com o SKU: {skuPricingInput}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Selecione os itens que deseja precificar e escolha qual será o item principal
                </p>
              </div>

              <div className="space-y-2 max-h-[400px] overflow-y-auto">
                {skuPricingItems.map((item) => (
                  <Card key={item.id} className="p-3">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={skuPricingSelectedItems.has(item.id)}
                        onChange={() => handleToggleSkuPricingItem(item.id)}
                        className="mt-1"
                      />
                      {item.thumbnail && (
                        <img 
                          src={item.thumbnail} 
                          alt={item.title} 
                          className="w-16 h-16 object-cover rounded"
                        />
                      )}
                      <div className="flex-1">
                        <p className="text-sm font-medium">{item.title}</p>
                        <p className="text-xs text-muted-foreground">MLB: {item.id}</p>
                        {item.price && (
                          <p className="text-xs font-semibold text-green-600">Preço: R$ {item.price.toFixed(2)}</p>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant={skuPricingMainItem === item.id ? "default" : "outline"}
                        onClick={() => setSkuPricingMainItem(item.id)}
                      >
                        {skuPricingMainItem === item.id ? "Item Principal" : "Definir como Principal"}
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>

              <div className="flex gap-2">
                <Button 
                  variant="outline"
                  onClick={() => setSkuPricingStep('input')}
                  className="flex-1"
                >
                  Voltar
                </Button>
                <Button 
                  onClick={handleContinueToSkuPricing}
                  disabled={skuPricingSelectedItems.size === 0 || !skuPricingMainItem}
                  className="flex-1"
                >
                  Continuar
                </Button>
              </div>
            </div>
          )}

          {skuPricingStep === 'pricing' && (
            <div className="space-y-4">
              <div className="p-3 bg-muted rounded-lg">
                <p className="text-sm font-medium">
                  {skuPricingSelectedItems.size} item(ns) selecionado(s)
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  A precificação será baseada no item principal
                </p>
              </div>

              <div>
                <Label htmlFor="skuCost">Custo do produto</Label>
                <Input
                  id="skuCost"
                  type="number"
                  step="0.01"
                  value={skuPricingCost}
                  onChange={(e) => setSkuPricingCost(e.target.value)}
                  placeholder="0.00"
                />
              </div>

              <div>
                <Label htmlFor="skuPrice">Preço de venda</Label>
                <Input
                  id="skuPrice"
                  type="number"
                  step="0.01"
                  value={skuPricingFinalPrice}
                  onChange={(e) => setSkuPricingFinalPrice(e.target.value)}
                  placeholder="0.00"
                />
              </div>

              <Button 
                onClick={handleCalculateSkuPricing}
                disabled={skuPricingCalculating || !skuPricingCost || !skuPricingFinalPrice}
                className="w-full"
              >
                {skuPricingCalculating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Calcular Precificação
              </Button>

              {skuPricingResult && (
                <div className="space-y-3">
                  <div className="space-y-2 p-4 rounded-lg bg-muted/50">
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-muted-foreground">Custo do produto</span>
                      <span className="font-medium">R$ {parseFloat(skuPricingCost).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-muted-foreground">Taxa ML</span>
                      <span className="font-medium">R$ {skuPricingResult.ml_fee.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-muted-foreground">Imposto ({currentAccount?.tax_rate || 0}%)</span>
                      <span className="font-medium">R$ {skuPricingResult.tax_amount.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-muted-foreground">Frete</span>
                      <span className="font-medium">R$ {skuPricingResult.shipping_cost.toFixed(2)}</span>
                    </div>
                    <div className="border-t pt-2 mt-2">
                      <div className="flex justify-between items-center">
                        <span className="font-semibold text-destructive">Custos totais</span>
                        <span className="font-bold text-destructive text-lg">
                          R$ {(parseFloat(skuPricingCost) + skuPricingResult.ml_fee + skuPricingResult.tax_amount + skuPricingResult.shipping_cost).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 p-4 rounded-lg bg-muted/50">
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-muted-foreground">Preço de venda</span>
                      <span className="font-medium">R$ {parseFloat(skuPricingFinalPrice).toFixed(2)}</span>
                    </div>
                    <div className="border-t pt-2 mt-2">
                      <div className="flex justify-between items-center mb-2">
                        <span className="font-semibold text-green-600">Margem de contribuição</span>
                        <span className="font-bold text-green-600 text-lg">
                          R$ {skuPricingResult.profit.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-muted-foreground">Margem %</span>
                        <span className={`text-base font-semibold ${skuPricingResult.profit_margin > 10 ? 'text-green-600' : 'text-orange-600'}`}>
                          {skuPricingResult.profit_margin.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex gap-2">
                <Button 
                  variant="outline"
                  onClick={() => setSkuPricingStep('select')}
                  className="flex-1"
                >
                  Voltar
                </Button>
                <Button 
                  onClick={handleApplySkuPricing}
                  disabled={skuPricingLoading || !skuPricingResult}
                  className="flex-1"
                >
                  {skuPricingLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Aplicar Precificação
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={createCampaignDialogOpen} onOpenChange={setCreateCampaignDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Criar Nova Campanha</DialogTitle>
            <DialogDescription>
              Preencha os dados da nova campanha de promoção
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="campaignName">Nome da Campanha</Label>
              <Input
                id="campaignName"
                value={newCampaignName}
                onChange={(e) => setNewCampaignName(e.target.value)}
                placeholder="Ex: Black Friday 2024"
              />
            </div>
            <div>
              <Label htmlFor="startDate">Data de Início</Label>
              <Input
                id="startDate"
                type="date"
                value={newCampaignStartDate}
                onChange={(e) => setNewCampaignStartDate(e.target.value)}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Horário será definido automaticamente
              </p>
            </div>
            <div>
              <Label htmlFor="endDate">Data de Término</Label>
              <Input
                id="endDate"
                type="date"
                value={newCampaignEndDate}
                onChange={(e) => setNewCampaignEndDate(e.target.value)}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Horário será definido automaticamente
              </p>
            </div>
            <DialogFooter>
              <Button 
                variant="outline"
                onClick={() => setCreateCampaignDialogOpen(false)}
                disabled={creatingCampaign}
              >
                Cancelar
              </Button>
              <Button 
                onClick={handleCreateCampaign}
                disabled={creatingCampaign || !newCampaignName || !newCampaignStartDate || !newCampaignEndDate}
              >
                {creatingCampaign && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Criar Campanha
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir a campanha "{campaignToDelete?.name}"? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteCampaign}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
