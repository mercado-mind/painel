import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { invokeFunction } from "@/lib/supabaseClient";

interface CreateTaskDialogProps {
  onTaskCreated?: () => void;
}

const DEMANDA_ANUNCIO_LIST_ID = "901314674304";

export function CreateTaskDialog({ onTaskCreated }: CreateTaskDialogProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    tempoGarantia: "",
    flexAtivo: "",
    linkReferencia: "",
    precoCusto: "",
    qntdProduto: "",
    qntdEstoque: "",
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
      toast.error("Nome da tarefa é obrigatório");
      return;
    }

    setLoading(true);
    
    try {
      const formDataToSend = new FormData();
      formDataToSend.append("listId", DEMANDA_ANUNCIO_LIST_ID);
      formDataToSend.append("name", formData.name);
      formDataToSend.append("description", formData.description);
      formDataToSend.append("tempoGarantia", formData.tempoGarantia);
      formDataToSend.append("flexAtivo", formData.flexAtivo);
      formDataToSend.append("linkReferencia", formData.linkReferencia);
      formDataToSend.append("precoCusto", formData.precoCusto);
      formDataToSend.append("qntdProduto", formData.qntdProduto);
      formDataToSend.append("qntdEstoque", formData.qntdEstoque);
      
      files.forEach((file) => {
        formDataToSend.append("files", file);
      });

      const { data, error } = await invokeFunction("clickup-create-task", {
        body: formDataToSend,
      });

      if (error) {
        throw error;
      }

      toast.success("Tarefa criada com sucesso!");
      setOpen(false);
      setFormData({
        name: "",
        description: "",
        tempoGarantia: "",
        flexAtivo: "",
        linkReferencia: "",
        precoCusto: "",
        qntdProduto: "",
        qntdEstoque: "",
      });
      setFiles([]);
      
      if (onTaskCreated) {
        onTaskCreated();
      }
    } catch (error: any) {
      console.error("Error creating task:", error);
      toast.error(error.message || "Erro ao criar tarefa");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 h-4 w-4" />
          Criar Tarefa Anúncio
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Criar Nova Tarefa de Anúncio</DialogTitle>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Nome da Tarefa *</Label>
            <Input
              id="name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="Digite o nome da tarefa"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Descrição</Label>
            <Textarea
              id="description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Digite a descrição da tarefa"
              rows={4}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="tempoGarantia">Tempo de Garantia (dias)</Label>
              <Input
                id="tempoGarantia"
                type="number"
                value={formData.tempoGarantia}
                onChange={(e) => setFormData({ ...formData, tempoGarantia: e.target.value })}
                placeholder="0"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="flexAtivo">Flex Ativo?</Label>
              <Select
                value={formData.flexAtivo}
                onValueChange={(value) => setFormData({ ...formData, flexAtivo: value })}
              >
                <SelectTrigger id="flexAtivo">
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="de777803-58aa-405d-ac9a-16adf509e7b6">Sim</SelectItem>
                  <SelectItem value="fbd49de8-d9d4-41e1-a2ba-6e69f1b373b3">Não</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="linkReferencia">Link de Referência</Label>
            <Input
              id="linkReferencia"
              type="url"
              value={formData.linkReferencia}
              onChange={(e) => setFormData({ ...formData, linkReferencia: e.target.value })}
              placeholder="https://..."
            />
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="precoCusto">Preço de Custo (R$)</Label>
              <Input
                id="precoCusto"
                type="number"
                step="0.01"
                value={formData.precoCusto}
                onChange={(e) => setFormData({ ...formData, precoCusto: e.target.value })}
                placeholder="0.00"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="qntdProduto">Qntd de Produto</Label>
              <Input
                id="qntdProduto"
                type="number"
                value={formData.qntdProduto}
                onChange={(e) => setFormData({ ...formData, qntdProduto: e.target.value })}
                placeholder="0"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="qntdEstoque">Qntd em Estoque</Label>
              <Input
                id="qntdEstoque"
                type="number"
                value={formData.qntdEstoque}
                onChange={(e) => setFormData({ ...formData, qntdEstoque: e.target.value })}
                placeholder="0"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="files">Anexar Arquivos</Label>
            <div className="flex items-center gap-2">
              <Input
                id="files"
                type="file"
                multiple
                onChange={handleFileChange}
                className="flex-1"
              />
              <Upload className="h-4 w-4 text-muted-foreground" />
            </div>
            
            {files.length > 0 && (
              <div className="mt-2 space-y-2">
                {files.map((file, index) => (
                  <div key={index} className="flex items-center justify-between bg-muted p-2 rounded text-sm">
                    <span className="truncate flex-1">{file.name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeFile(index)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Criando..." : "Criar Tarefa"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
