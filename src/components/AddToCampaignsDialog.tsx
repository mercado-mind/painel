import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, Package } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

interface ListingItem {
  id: string;
  title: string;
  price?: number;
  thumbnail?: string;
  status?: string;
  sku?: string;
}

interface Campaign {
  id: string;
  name: string;
  promotion_type?: string;
  candidateCount?: number;
}

interface AddToCampaignsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'individual' | 'sku' | null;
  onSelectMode: (mode: 'individual' | 'sku') => void;
  items: ListingItem[];
  campaigns: Campaign[];
  selectedCampaignIds: string[];
  onToggleCampaign: (campaignId: string) => void;
  onConfirm: () => void;
  loading: boolean;
  pricingInfo?: {
    cost: string;
    price: string;
    margin: number;
  };
}

export function AddToCampaignsDialog({
  open,
  onOpenChange,
  mode,
  onSelectMode,
  items,
  campaigns,
  selectedCampaignIds,
  onToggleCampaign,
  onConfirm,
  loading,
  pricingInfo
}: AddToCampaignsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Adicionar na Campanha</DialogTitle>
          <DialogDescription>
            Escolha como adicionar os itens nas campanhas
          </DialogDescription>
        </DialogHeader>

        {!mode ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Deseja adicionar apenas este item ou todos os itens com o mesmo SKU?
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Button
                variant="outline"
                onClick={() => onSelectMode('individual')}
                className="h-auto p-6 flex flex-col items-center gap-2"
              >
                <Package className="h-8 w-8" />
                <div className="font-semibold">Individual</div>
                <div className="text-xs text-muted-foreground">Adicionar apenas este item</div>
              </Button>
              <Button
                variant="outline"
                onClick={() => onSelectMode('sku')}
                className="h-auto p-6 flex flex-col items-center gap-2"
              >
                <Package className="h-8 w-8" />
                <div className="font-semibold">Por SKU</div>
                <div className="text-xs text-muted-foreground">Adicionar todos itens com mesmo SKU</div>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : (
              <>
                <div>
                  <Label className="text-sm font-semibold mb-2 block">
                    Itens selecionados ({items.length})
                  </Label>
                  <div className="max-h-32 overflow-y-auto space-y-2">
                    {items.map((item) => (
                      <Card key={item.id}>
                        <CardContent className="p-3 flex items-center gap-3">
                          {item.thumbnail && (
                            <img src={item.thumbnail} alt={item.title} className="w-12 h-12 object-cover rounded" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{item.title}</p>
                            <p className="text-xs text-muted-foreground">MLB: {item.id}</p>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>

                {pricingInfo && (
                  <Card>
                    <CardContent className="p-4">
                      <Label className="text-sm font-semibold mb-2 block">Precificação</Label>
                      <div className="grid grid-cols-3 gap-2 text-sm">
                        <div>
                          <span className="text-muted-foreground">Custo:</span>
                          <p className="font-medium">R$ {parseFloat(pricingInfo.cost).toFixed(2)}</p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Preço:</span>
                          <p className="font-medium">R$ {parseFloat(pricingInfo.price).toFixed(2)}</p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Margem:</span>
                          <p className={`font-medium ${pricingInfo.margin > 10 ? 'text-green-600' : 'text-orange-600'}`}>
                            {pricingInfo.margin.toFixed(1)}%
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                <div>
                  <Label className="text-sm font-semibold mb-2 block">
                    Selecione as campanhas
                  </Label>
                  {campaigns.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      Nenhuma campanha elegível encontrada
                    </p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto space-y-2">
                      {campaigns.map((campaign) => (
                        <Card key={campaign.id} className="cursor-pointer hover:bg-muted/50" onClick={() => onToggleCampaign(campaign.id)}>
                          <CardContent className="p-3 flex items-center gap-3">
                            <Checkbox
                              checked={selectedCampaignIds.includes(campaign.id)}
                              onCheckedChange={() => onToggleCampaign(campaign.id)}
                            />
                            <div className="flex-1">
                              <p className="text-sm font-medium">{campaign.name}</p>
                              <div className="flex items-center gap-2 mt-1">
                                <Badge variant="secondary" className="text-xs">
                                  {campaign.promotion_type || 'Tradicional'}
                                </Badge>
                                {campaign.candidateCount !== undefined && (
                                  <span className="text-xs text-muted-foreground">
                                    {campaign.candidateCount} item(ns) elegível(is)
                                  </span>
                                )}
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </div>

                <DialogFooter>
                  <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
                    Cancelar
                  </Button>
                  <Button
                    onClick={onConfirm}
                    disabled={loading || selectedCampaignIds.length === 0}
                  >
                    {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Adicionar em {selectedCampaignIds.length} campanha(s)
                  </Button>
                </DialogFooter>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
