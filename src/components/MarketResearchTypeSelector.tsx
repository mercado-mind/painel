import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FileText, User, Building } from "lucide-react";

interface MarketResearchTypeSelectorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectType: (type: "catalogo" | "individual" | "marca") => void;
}

export function MarketResearchTypeSelector({ open, onOpenChange, onSelectType }: MarketResearchTypeSelectorProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Selecione o tipo de pesquisa</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <Button
            variant="outline"
            className="h-20 justify-start gap-4"
            onClick={() => {
              onOpenChange(false);
              onSelectType("catalogo");
            }}
          >
            <FileText className="h-6 w-6" />
            <div className="text-left">
              <div className="font-semibold">Catálogo</div>
              <div className="text-sm text-muted-foreground">Pesquisa de catálogo completo</div>
            </div>
          </Button>
          <Button
            variant="outline"
            className="h-20 justify-start gap-4"
            onClick={() => {
              onOpenChange(false);
              onSelectType("individual");
            }}
          >
            <User className="h-6 w-6" />
            <div className="text-left">
              <div className="font-semibold">Individual</div>
              <div className="text-sm text-muted-foreground">Pesquisa de produto individual</div>
            </div>
          </Button>
          <Button
            variant="outline"
            className="h-20 justify-start gap-4"
            onClick={() => {
              onOpenChange(false);
              onSelectType("marca");
            }}
          >
            <Building className="h-6 w-6" />
            <div className="text-left">
              <div className="font-semibold">Marca</div>
              <div className="text-sm text-muted-foreground">Pesquisa por marca</div>
            </div>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
