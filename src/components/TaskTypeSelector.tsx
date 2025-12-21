import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Package, Search, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface TaskTypeSelectorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectAnuncio: () => void;
  onSelectPesquisa: () => void;
  isMarketResearchEnabled?: boolean;
}

export function TaskTypeSelector({ open, onOpenChange, onSelectAnuncio, onSelectPesquisa, isMarketResearchEnabled = true }: TaskTypeSelectorProps) {
  const getNextMonday = () => {
    const now = new Date();
    const daysUntilMonday = (8 - now.getDay()) % 7 || 7;
    const nextMonday = new Date(now);
    nextMonday.setDate(now.getDate() + daysUntilMonday);
    return nextMonday.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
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
            className="h-auto justify-start gap-4 p-6"
            onClick={() => {
              onOpenChange(false);
              onSelectAnuncio();
            }}
          >
            <Package className="h-8 w-8 shrink-0" />
            <div className="text-left flex-1">
              <div className="font-semibold text-base mb-1">Anúncio</div>
              <div className="text-sm text-muted-foreground">Criar tarefa de anúncio</div>
            </div>
          </Button>
          <Button
            variant="outline"
            className="h-auto justify-start gap-4 p-6"
            onClick={() => {
              if (isMarketResearchEnabled) {
                onOpenChange(false);
                onSelectPesquisa();
              }
            }}
            disabled={!isMarketResearchEnabled}
          >
            <Search className={`h-8 w-8 shrink-0 ${!isMarketResearchEnabled ? 'opacity-40' : ''}`} />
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
                  : `Disponível apenas às segundas-feiras. Próxima liberação: ${getNextMonday()}`
                }
              </div>
            </div>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
