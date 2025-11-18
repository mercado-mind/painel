import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { invokeFunction } from "@/lib/supabaseClient";
import { useToast } from "@/hooks/use-toast";
import { Loader2, AlertCircle, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PriceMismatch {
  item_id: string;
  item_title: string;
  current_price: number;
  final_price: number;
  difference: number;
  difference_percentage: number;
  owner_id: string;
  client_name: string;
  permalink: string;
  thumbnail: string;
  sku: string;
}

interface PrecosDiferentesProps {
  selectedOwnerId: string;
}

export function PrecosDiferentes({ selectedOwnerId }: PrecosDiferentesProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [mismatches, setMismatches] = useState<PriceMismatch[]>([]);

  useEffect(() => {
    if (selectedOwnerId) {
      fetchPriceMismatches();
    }
  }, [selectedOwnerId]);

  const fetchPriceMismatches = async () => {
    setLoading(true);
    try {
      const { data, error } = await invokeFunction("ml-get-price-mismatches", {
        body: { owner_id: selectedOwnerId },
      });

      if (error) {
        console.error("Error fetching price mismatches:", error);
        toast({
          title: "Erro ao buscar preços diferentes",
          description: error.message || "Ocorreu um erro ao buscar os itens",
          variant: "destructive",
        });
        return;
      }

      setMismatches(data?.mismatches || []);
    } catch (error: any) {
      console.error("Error fetching price mismatches:", error);
      toast({
        title: "Erro ao buscar preços diferentes",
        description: error.message || "Ocorreu um erro ao buscar os itens",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(value);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (mismatches.length === 0) {
    return (
      <Card>
        <CardContent className="py-12">
          <div className="text-center text-muted-foreground">
            <AlertCircle className="mx-auto h-12 w-12 mb-4" />
            <p className="text-lg font-medium">Nenhum item com preço diferente encontrado</p>
            <p className="text-sm mt-2">
              Todos os itens estão com os preços sincronizados corretamente.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-warning" />
            Preços Diferentes ({mismatches.length})
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Itens com discrepância entre o preço atual e o preço final registrado
          </p>
        </CardHeader>
      </Card>

      <div className="grid gap-4">
        {mismatches.map((item) => (
          <Card key={item.item_id} className="overflow-hidden">
            <CardContent className="p-4">
              <div className="flex gap-4">
                {item.thumbnail && (
                  <img
                    src={item.thumbnail}
                    alt={item.item_title}
                    className="w-24 h-24 object-cover rounded-md"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-sm truncate mb-1">
                        {item.item_title}
                      </h3>
                      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                        <span>MLB: {item.item_id}</span>
                        {item.sku && <span>SKU: {item.sku}</span>}
                      </div>
                    </div>
                    {item.permalink && (
                      <Button
                        variant="ghost"
                        size="sm"
                        asChild
                      >
                        <a
                          href={item.permalink}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </Button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs">
                        {item.client_name}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-muted-foreground text-xs">Preço Atual</p>
                        <p className="font-medium">{formatCurrency(item.current_price)}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground text-xs">Preço Final</p>
                        <p className="font-medium">{formatCurrency(item.final_price)}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge 
                        variant={item.difference > 0 ? "destructive" : "default"}
                        className="text-xs"
                      >
                        Diferença: {formatCurrency(Math.abs(item.difference))} 
                        ({item.difference_percentage.toFixed(2)}%)
                      </Badge>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}