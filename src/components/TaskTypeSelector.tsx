import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Package, Search } from "lucide-react";

interface TaskTypeSelectorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectAnuncio: () => void;
  onSelectPesquisa: () => void;
}

export function TaskTypeSelector({ open, onOpenChange, onSelectAnuncio, onSelectPesquisa }: TaskTypeSelectorProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Selecione o tipo de tarefa</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <Button
            variant="outline"
            className="h-20 justify-start gap-4"
            onClick={() => {
              onOpenChange(false);
              onSelectAnuncio();
            }}
          >
            <Package className="h-6 w-6" />
            <div className="text-left">
              <div className="font-semibold">Anúncio</div>
              <div className="text-sm text-muted-foreground">Criar tarefa de anúncio</div>
            </div>
          </Button>
          <Button
            variant="outline"
            className="h-20 justify-start gap-4"
            onClick={() => {
              onOpenChange(false);
              onSelectPesquisa();
            }}
          >
            <Search className="h-6 w-6" />
            <div className="text-left">
              <div className="font-semibold">Pesquisa de Mercado</div>
              <div className="text-sm text-muted-foreground">Criar tarefa de pesquisa</div>
            </div>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
