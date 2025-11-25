import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Search } from "lucide-react";

interface CreateMarketResearchDialogProps {
  listId: string;
  onTaskCreated?: () => void;
}

type ResearchType = "catalogo" | "individual" | "marca";

export default function CreateMarketResearchDialog({ listId, onTaskCreated }: CreateMarketResearchDialogProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [researchType, setResearchType] = useState<ResearchType>("catalogo");
  const [files, setFiles] = useState<File[]>([]);
  const { toast } = useToast();

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    quantidade: "",
    linkReferencia: "",
    precoCusto: "",
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setFiles(Array.from(e.target.files));
    }
  };

  const removeFile = (index: number) => {
    setFiles(files.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.name.trim()) {
      toast({
        title: "Erro",
        description: "Nome da tarefa é obrigatório",
        variant: "destructive",
      });
      return;
    }

    // Validate based on research type
    if (researchType === "catalogo" && !formData.quantidade) {
      toast({
        title: "Erro",
        description: "Quantidade é obrigatória para pesquisa de catálogo",
        variant: "destructive",
      });
      return;
    }

    if (researchType === "individual" && (!formData.linkReferencia || !formData.precoCusto)) {
      toast({
        title: "Erro",
        description: "Link de referência e Preço de Custo são obrigatórios para pesquisa individual",
        variant: "destructive",
      });
      return;
    }

    if (researchType === "marca" && !formData.linkReferencia) {
      toast({
        title: "Erro",
        description: "Link de referência é obrigatório para pesquisa por marca",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);

    try {
      const formDataToSend = new FormData();
      formDataToSend.append('listId', listId);
      formDataToSend.append('name', formData.name);
      formDataToSend.append('description', formData.description);
      formDataToSend.append('researchType', researchType);

      // Add fields based on research type
      if (researchType === "catalogo") {
        formDataToSend.append('quantidade', formData.quantidade);
        // Files for catalog
        files.forEach((file) => {
          formDataToSend.append('files', file);
        });
      } else if (researchType === "individual") {
        formDataToSend.append('linkReferencia', formData.linkReferencia);
        formDataToSend.append('precoCusto', formData.precoCusto);
      } else if (researchType === "marca") {
        formDataToSend.append('linkReferencia', formData.linkReferencia);
      }

      const { data, error } = await supabase.functions.invoke('clickup-create-market-research', {
        body: formDataToSend,
      });

      if (error) throw error;

      toast({
        title: "Sucesso",
        description: "Tarefa de pesquisa de mercado criada com sucesso!",
      });

      // Reset form
      setFormData({
        name: "",
        description: "",
        quantidade: "",
        linkReferencia: "",
        precoCusto: "",
      });
      setFiles([]);
      setResearchType("catalogo");
      setOpen(false);
      onTaskCreated?.();
    } catch (error) {
      console.error('Error creating market research task:', error);
      toast({
        title: "Erro",
        description: "Erro ao criar tarefa de pesquisa de mercado",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Search className="h-4 w-4" />
          Criar Tarefa Pesquisa de Mercado
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Criar Tarefa de Pesquisa de Mercado</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Nome da Tarefa *</Label>
            <Input
              id="name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="Nome da pesquisa de mercado"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Descrição</Label>
            <Textarea
              id="description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Descrição detalhada da pesquisa"
              rows={3}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="researchType">Tipo de Pesquisa *</Label>
            <Select value={researchType} onValueChange={(value) => setResearchType(value as ResearchType)}>
              <SelectTrigger>
                <SelectValue placeholder="Selecione o tipo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="catalogo">Catálogo</SelectItem>
                <SelectItem value="individual">Individual</SelectItem>
                <SelectItem value="marca">Marca</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Campos específicos por tipo */}
          {researchType === "catalogo" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="quantidade">Quantidade *</Label>
                <Input
                  id="quantidade"
                  type="number"
                  value={formData.quantidade}
                  onChange={(e) => setFormData({ ...formData, quantidade: e.target.value })}
                  placeholder="Quantidade de produtos"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="files">Catálogo Completo</Label>
                <Input
                  id="files"
                  type="file"
                  onChange={handleFileChange}
                  multiple
                  accept="*/*"
                />
                {files.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {files.map((file, index) => (
                      <div key={index} className="flex items-center justify-between text-sm p-2 bg-muted rounded">
                        <span className="truncate flex-1">{file.name}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeFile(index)}
                        >
                          Remover
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {researchType === "individual" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="linkReferencia">Link de Referência *</Label>
                <Input
                  id="linkReferencia"
                  value={formData.linkReferencia}
                  onChange={(e) => setFormData({ ...formData, linkReferencia: e.target.value })}
                  placeholder="https://..."
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="precoCusto">Preço de Custo *</Label>
                <Input
                  id="precoCusto"
                  type="number"
                  step="0.01"
                  value={formData.precoCusto}
                  onChange={(e) => setFormData({ ...formData, precoCusto: e.target.value })}
                  placeholder="0.00"
                  required
                />
              </div>
            </>
          )}

          {researchType === "marca" && (
            <div className="space-y-2">
              <Label htmlFor="linkReferencia">Link de Referência *</Label>
              <Input
                id="linkReferencia"
                value={formData.linkReferencia}
                onChange={(e) => setFormData({ ...formData, linkReferencia: e.target.value })}
                placeholder="https://..."
                required
              />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={loading}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Criando...
                </>
              ) : (
                'Criar Tarefa'
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
