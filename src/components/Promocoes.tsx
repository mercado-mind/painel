import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Calendar, TrendingUp, RefreshCw, Loader2 } from "lucide-react";
import { DuplicarCampanha } from "@/components/DuplicarCampanha";

interface PromocoesProps {
  selectedOwnerId: string;
  onRefresh: () => void;
}

export function Promocoes({ selectedOwnerId, onRefresh }: PromocoesProps) {
  const { toast } = useToast();
  const [duplicateCampaignOpen, setDuplicateCampaignOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Promoções
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={onRefresh}
                disabled={loading}
              >
                <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                Atualizar
              </Button>
              <Button
                size="sm"
                onClick={() => setDuplicateCampaignOpen(true)}
              >
                <Calendar className="mr-2 h-4 w-4" />
                Duplicar Campanha
              </Button>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-12 text-muted-foreground">
            <TrendingUp className="mx-auto h-12 w-12 mb-4 opacity-50" />
            <p className="text-lg font-medium">Gerencie suas campanhas promocionais</p>
            <p className="text-sm mt-2">
              Use o botão "Duplicar Campanha" para criar novas promoções
            </p>
          </div>
        </CardContent>
      </Card>

      <DuplicarCampanha
        selectedOwnerId={selectedOwnerId}
        onClose={() => {
          setDuplicateCampaignOpen(false);
          onRefresh();
        }}
      />
      
      {duplicateCampaignOpen && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50">
          <div className="fixed inset-0 flex items-center justify-center p-4">
            <DuplicarCampanha
              selectedOwnerId={selectedOwnerId}
              onClose={() => {
                setDuplicateCampaignOpen(false);
                onRefresh();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
