import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Package, Search, Lock, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface TaskTypeSelectorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectAnuncio: () => void;
  onSelectPesquisa: () => void;
  onSelectGeral: () => void;
  isMarketResearchEnabled?: boolean;
  plano?: string | null;
}

export function TaskTypeSelector({
  open,
  onOpenChange,
  onSelectAnuncio,
  onSelectPesquisa,
  onSelectGeral,
  isMarketResearchEnabled = true,
  plano
}: TaskTypeSelectorProps) {
  const getNextAvailability = () => {
    const now = new Date();
    const today = now.getDay();
    // Target is Friday (5)
    // If disabled, today is 1 (Mon), 2 (Tue), 3 (Wed) or 4 (Thu)

    let daysUntilFriday = (5 - today + 7) % 7;

    const nextFriday = new Date(now);
    nextFriday.setDate(now.getDate() + daysUntilFriday);
    return nextFriday.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[95vw]">
        <DialogHeader>
          <DialogTitle>Selecione o tipo de tarefa</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <Button
            variant="outline"
            className="h-auto justify-start gap-4 p-6 hover:border-blue-500 hover:bg-blue-50/50 transition-colors"
            onClick={() => {
              onOpenChange(false);
              onSelectAnuncio();
            }}
          >
            <Package className="h-8 w-8 shrink-0 text-blue-600" />
            <div className="text-left flex-1">
              <div className="font-semibold text-base mb-1">Anúncio</div>
              <div className="text-sm text-muted-foreground">Criar tarefa de anúncio</div>
            </div>
          </Button>

          {plano?.toLowerCase() !== "publicidade" && (
            <Button
              variant="outline"
              className="h-auto justify-start gap-4 p-6 hover:border-emerald-500 hover:bg-emerald-50/50 transition-colors"
              onClick={() => {
                if (isMarketResearchEnabled) {
                  onOpenChange(false);
                  onSelectPesquisa();
                }
              }}
              disabled={!isMarketResearchEnabled}
            >
              <Search className={`h-8 w-8 shrink-0 ${!isMarketResearchEnabled ? 'opacity-40' : 'text-emerald-600'}`} />
              <div className="text-left flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-semibold text-base">Pesquisa de Mercado</span>
                  {!isMarketResearchEnabled && (
                    <Badge variant="secondary" className="text-xs bg-muted">
                      <Lock className="h-3 w-3 mr-1" />
                      Bloqueado
                    </Badge>
                  )}
                </div>
                <div className="text-sm text-muted-foreground">
                  {isMarketResearchEnabled
                    ? "Criar tarefa de pesquisa"
                    : `Disponível de sexta a domingo. Próxima liberação: ${getNextAvailability()}`
                  }
                </div>
              </div>
            </Button>
          )}

          <Button
            variant="outline"
            className="h-auto justify-start gap-4 p-6 hover:border-blue-500 hover:bg-blue-50/50 transition-colors"
            onClick={() => {
              onOpenChange(false);
              onSelectGeral();
            }}
          >
            <FileText className="h-8 w-8 shrink-0 text-blue-600" />
            <div className="text-left flex-1">
              <div className="font-semibold text-base mb-1">Gerais</div>
              <div className="text-sm text-muted-foreground">Demandas gerais do dia a dia</div>
            </div>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
