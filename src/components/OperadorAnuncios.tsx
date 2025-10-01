import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, TrendingUp, Gift, Copy } from "lucide-react";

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
}

interface OperadorAnunciosProps {
  isLoading: boolean;
  listings: ListingItem[];
  itemPromotions: Map<string, ItemPromotion[]>;
  loadingItemPromotions: boolean;
  onOpenDuplicateDialog: (itemId: string, itemTitle: string) => void;
  onViewCampaigns: (itemId: string) => void;
}

export const OperadorAnuncios = ({
  isLoading,
  listings,
  itemPromotions,
  loadingItemPromotions,
  onOpenDuplicateDialog,
  onViewCampaigns,
}: OperadorAnunciosProps) => {
  return (
    <div className="space-y-4 animate-fade-in">
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : listings.length > 0 ? (
        <div className="grid gap-4">
          {listings.map((item) => {
            const promotions = itemPromotions.get(item.id) || [];
            
            return (
              <Card key={item.id} className="overflow-hidden hover:shadow-medium transition-all duration-300">
                <CardContent className="p-6">
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-2 flex-1 min-w-0">
                        <h3 className="font-semibold text-lg leading-tight">{item.title}</h3>
                        <Badge variant="secondary" className="font-mono text-xs">
                          {item.id}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onOpenDuplicateDialog(item.id, item.title)}
                          className="hover:bg-primary hover:text-primary-foreground transition-colors"
                        >
                          <Copy className="mr-2 h-4 w-4" />
                          Duplicar
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onViewCampaigns(item.id)}
                          className="hover:bg-primary hover:text-primary-foreground transition-colors"
                        >
                          <TrendingUp className="mr-2 h-4 w-4" />
                          Campanhas
                        </Button>
                      </div>
                    </div>

                    <div className="border-t pt-4">
                      <h4 className="text-sm font-semibold mb-3 flex items-center gap-2">
                        <Gift className="h-4 w-4 text-primary" />
                        Campanhas ativas
                      </h4>
                      {loadingItemPromotions ? (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Carregando...
                        </div>
                      ) : promotions.length > 0 ? (
                        <div className="grid gap-2">
                          {promotions.map((promotion) => (
                            <div
                              key={promotion.id}
                              className="p-3 bg-accent/50 rounded-lg border border-border"
                            >
                              <div className="flex items-center justify-between mb-2">
                                <span className="font-medium text-sm">{promotion.name}</span>
                                <Badge variant={promotion.status === "active" ? "default" : "secondary"}>
                                  {promotion.status}
                                </Badge>
                              </div>
                              <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>Tipo: {promotion.type}</span>
                                <span>
                                  {new Date(promotion.start_date).toLocaleDateString()} - {new Date(promotion.end_date).toLocaleDateString()}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">Nenhuma campanha ativa</p>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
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
