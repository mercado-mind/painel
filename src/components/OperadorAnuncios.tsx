import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, Copy, MoreVertical, Package } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface ListingItem {
  id: string;
  title: string;
}

interface ItemPromotion {
  id: string;
  name: string;
  type: string;
  status: string;
  start_date: string;
  end_date: string;
  price?: number;
  original_price?: number;
}

interface OperadorAnunciosProps {
  isLoading: boolean;
  listings: ListingItem[];
  itemPromotions: Map<string, ItemPromotion[]>;
  loadingItemPromotions: boolean;
  joiningCampaigns: Set<string>;
  onOpenDuplicateDialog: (itemId: string, itemTitle: string) => void;
  onViewCampaigns: (itemId: string) => void;
  onJoinCampaign: (itemId: string, campaignId: string) => void;
}

export const OperadorAnuncios = ({
  isLoading,
  listings,
  itemPromotions,
  loadingItemPromotions,
  joiningCampaigns,
  onOpenDuplicateDialog,
  onViewCampaigns,
  onJoinCampaign,
}: OperadorAnunciosProps) => {
  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(value);
  };

  const calculateDiscount = (originalPrice: number, finalPrice: number) => {
    const discount = ((originalPrice - finalPrice) / originalPrice) * 100;
    return Math.round(discount);
  };

  const getPromotionRows = () => {
    const rows: Array<{
      item: ListingItem;
      promotion: ItemPromotion | null;
      isFirstPromotion: boolean;
      promotionCount: number;
    }> = [];

    listings.forEach((item) => {
      const promotions = itemPromotions.get(item.id) || [];
      
      if (promotions.length === 0) {
        rows.push({
          item,
          promotion: null,
          isFirstPromotion: true,
          promotionCount: 0,
        });
      } else {
        promotions.forEach((promotion, index) => {
          rows.push({
            item,
            promotion,
            isFirstPromotion: index === 0,
            promotionCount: promotions.length,
          });
        });
      }
    });

    return rows;
  };

  return (
    <div className="space-y-4 animate-fade-in">
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : listings.length > 0 ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="w-[35%] font-semibold">Anúncio</TableHead>
                  <TableHead className="w-[20%] font-semibold">Promoção</TableHead>
                  <TableHead className="w-[15%] font-semibold">Estado e vigência</TableHead>
                  <TableHead className="w-[12%] font-semibold">Desconto</TableHead>
                  <TableHead className="w-[12%] font-semibold">Preço final</TableHead>
                  <TableHead className="w-[6%]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loadingItemPromotions ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-12">
                      <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" />
                    </TableCell>
                  </TableRow>
                ) : (
                  getPromotionRows().map((row, index) => {
                    const showItemInfo = row.isFirstPromotion;
                    const rowSpan = row.isFirstPromotion ? row.promotionCount || 1 : 0;
                    
                    return (
                      <TableRow key={`${row.item.id}-${row.promotion?.id || 'no-promo'}-${index}`} className="hover:bg-muted/30 transition-colors">
                        {showItemInfo && (
                          <TableCell rowSpan={rowSpan} className="align-top border-r">
                            <div className="flex items-start gap-3 py-2">
                              <div className="h-16 w-16 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
                                <Package className="h-8 w-8 text-muted-foreground" />
                              </div>
                              <div className="space-y-1 flex-1 min-w-0">
                                <h4 className="font-medium text-sm leading-tight line-clamp-2">
                                  {row.item.title}
                                </h4>
                                <p className="text-xs text-muted-foreground font-mono">
                                  #{row.item.id}
                                </p>
                                <div className="flex items-center gap-2 pt-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => onOpenDuplicateDialog(row.item.id, row.item.title)}
                                    className="h-7 text-xs hover:text-primary"
                                  >
                                    <Copy className="mr-1 h-3 w-3" />
                                    Duplicar
                                  </Button>
                                </div>
                              </div>
                            </div>
                          </TableCell>
                        )}
                        
                        {row.promotion ? (
                          <>
                            <TableCell className="align-middle">
                              <div className="space-y-1">
                                <p className="font-medium text-sm">{row.promotion.name}</p>
                                <p className="text-xs text-muted-foreground">{row.promotion.type}</p>
                              </div>
                            </TableCell>
                            <TableCell className="align-middle">
                              <div className="space-y-1">
                                <p className="text-sm">
                                  {formatDate(row.promotion.start_date)} a {formatDate(row.promotion.end_date)}
                                </p>
                                {(row.promotion.status === 'active' || row.promotion.status === 'started') && (
                                  <Badge variant="default" className="bg-green-500 text-xs">
                                    ATIVA
                                  </Badge>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="align-middle">
                              {row.promotion.price && row.promotion.original_price ? (
                                <p className="text-sm font-medium text-green-600">
                                  -{calculateDiscount(row.promotion.original_price, row.promotion.price)}%
                                </p>
                              ) : (
                                <p className="text-sm text-muted-foreground">-</p>
                              )}
                            </TableCell>
                            <TableCell className="align-middle">
                              {row.promotion.price ? (
                                <p className="text-sm font-semibold">
                                  {formatCurrency(row.promotion.price)}
                                </p>
                              ) : (
                                <p className="text-sm text-muted-foreground">-</p>
                              )}
                            </TableCell>
                            <TableCell className="align-middle">
                              {row.promotion.status === 'started' || row.promotion.status === 'pending' ? (
                                <Badge variant="secondary" className="w-full justify-center">
                                  Já participando
                                </Badge>
                              ) : (
                                <Button 
                                  size="sm" 
                                  className="w-full"
                                  disabled={joiningCampaigns.has(`${row.item.id}-${row.promotion.id}`)}
                                  onClick={() => onJoinCampaign(row.item.id, row.promotion.id)}
                                >
                                  {joiningCampaigns.has(`${row.item.id}-${row.promotion.id}`) ? (
                                    <>
                                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                      Participando...
                                    </>
                                  ) : (
                                    'Participar'
                                  )}
                                </Button>
                              )}
                            </TableCell>
                          </>
                        ) : (
                          <>
                            <TableCell colSpan={4} className="align-middle text-center">
                              <p className="text-sm text-muted-foreground">Nenhuma promoção ativa</p>
                            </TableCell>
                            <TableCell className="align-middle">
                              <Button
                                variant="outline"
                                size="icon"
                                onClick={() => onViewCampaigns(row.item.id)}
                              >
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </>
                        )}
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-muted-foreground">Nenhum anúncio ativo encontrado</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
