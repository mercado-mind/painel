import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useWhiteLabelTasks } from "@/hooks/useWhiteLabelTasks";
import { Loader2, Send } from "lucide-react";

interface CreateWhiteLabelTaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateWhiteLabelTaskDialog({ open, onOpenChange }: CreateWhiteLabelTaskDialogProps) {
  const { createTask, isCreating } = useWhiteLabelTasks();
  const [formData, setFormData] = useState<{
    title: string;
    description: string;
    priority: 'media' | 'baixa' | 'alta';
  }>({
    title: "",
    description: "",
    priority: "media"
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createTask(formData, {
      onSuccess: () => {
        onOpenChange(false);
        setFormData({ title: "", description: "", priority: "media" });
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Nova Solicitação</DialogTitle>
          <DialogDescription>
            Descreva a tarefa ou ajuste que você precisa. Seu gestor será notificado.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          <div className="space-y-2">
            <Label htmlFor="title">Título da Tarefa</Label>
            <Input
              id="title"
              placeholder="Ex: Ajustar preço do SKU-123"
              value={formData.title}
              onChange={(e) => setFormData(p => ({ ...p, title: e.target.value }))}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="priority">Prioridade</Label>
            <Select
              value={formData.priority}
              onValueChange={(val) => setFormData(p => ({ ...p, priority: val }))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Selecione a prioridade" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="baixa">Baixa</SelectItem>
                <SelectItem value="media">Média</SelectItem>
                <SelectItem value="alta">Alta</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Descrição / Detalhes</Label>
            <Textarea
              id="description"
              placeholder="Explique detalhadamente o que precisa ser feito..."
              className="min-h-[100px]"
              value={formData.description}
              onChange={(e) => setFormData(p => ({ ...p, description: e.target.value }))}
            />
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isCreating}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isCreating} className="bg-primary text-primary-foreground font-bold px-6">
              {isCreating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Enviando...
                </>
              ) : (
                <>
                  <Send className="mr-2 h-4 w-4" />
                  Enviar Solicitação
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
