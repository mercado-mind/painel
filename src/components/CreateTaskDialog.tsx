import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Upload, X } from "lucide-react";
import { toast } from "sonner";

const MAX_UPLOAD_BYTES = 4.5 * 1024 * 1024;
const IMAGE_LIMIT_MESSAGE = "Limite de imagem atingido. Adicione fotos com até 5 MB.";

interface CreateTaskDialogProps {
  listId: string;
  onTaskCreated?: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownerId?: string;
}

export function CreateTaskDialog({ listId, onTaskCreated, open, onOpenChange, ownerId }: CreateTaskDialogProps) {
  const [loading, setLoading] = useState(false);
  const [files, setFiles] = useState<File[]>([]);

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    tempoGarantia: "",
    flexAtivo: "",
    linkReferencia: "",
    precoCusto: "",
    qntdEstoque: "",
    altura: "",
    peso: "",
    largura: "",
    comprimento: "",
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selectedFiles = Array.from(e.target.files);
      const totalBytes = selectedFiles.reduce((total, file) => total + file.size, 0);
      if (totalBytes > MAX_UPLOAD_BYTES) {
        toast.error(IMAGE_LIMIT_MESSAGE);
        e.target.value = "";
        setFiles([]);
        return;
      }
      setFiles(selectedFiles);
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
      formDataToSend.append("listId", listId);
      if (ownerId) {
        formDataToSend.append("owner_id", ownerId);
      }
      formDataToSend.append("name", `Criação de anúncio - ${formData.name}`);
      formDataToSend.append("description", formData.description);
      formDataToSend.append("tempoGarantia", formData.tempoGarantia);
      formDataToSend.append("flexAtivo", formData.flexAtivo);
      formDataToSend.append("linkReferencia", formData.linkReferencia);
      formDataToSend.append("precoCusto", formData.precoCusto);
      formDataToSend.append("qntdEstoque", formData.qntdEstoque);
      formDataToSend.append("altura", formData.altura);
      formDataToSend.append("peso", formData.peso);
      formDataToSend.append("largura", formData.largura);
      formDataToSend.append("comprimento", formData.comprimento);

      files.forEach((file) => {
        formDataToSend.append("files", file);
      });

      const { apiPostMultipart } = await import("@/lib/api");
      await apiPostMultipart("/api/clickup/create-task", formDataToSend);

      toast.success("Tarefa criada com sucesso!");
      onOpenChange(false);
      setFormData({
        name: "",
        description: "",
        tempoGarantia: "",
        flexAtivo: "",
        linkReferencia: "",
        precoCusto: "",
        qntdEstoque: "",
        altura: "",
        peso: "",
        largura: "",
        comprimento: "",
      });
      setFiles([]);

      if (onTaskCreated) {
        onTaskCreated();
      }
    } catch (error: unknown) {
      console.error("Error creating task:", error);
      toast.error(error instanceof Error ? error.message : "Erro ao criar tarefa");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Criar Nova Tarefa de Anúncio</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Nome do produto *</Label>
            <Input
              id="name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="Digite o nome do produto"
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

          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div>
              <p className="text-sm font-semibold text-slate-900">Dimensões da embalagem</p>
              <p className="text-xs text-slate-500">Informe as medidas do produto já embalado para envio.</p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="altura">Altura (cm) *</Label>
                <Input id="altura" type="number" min="0.01" step="0.01" required value={formData.altura} onChange={(e) => setFormData({ ...formData, altura: e.target.value })} placeholder="Ex.: 20" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="largura">Largura (cm) *</Label>
                <Input id="largura" type="number" min="0.01" step="0.01" required value={formData.largura} onChange={(e) => setFormData({ ...formData, largura: e.target.value })} placeholder="Ex.: 15" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="comprimento">Comprimento (cm) *</Label>
                <Input id="comprimento" type="number" min="0.01" step="0.01" required value={formData.comprimento} onChange={(e) => setFormData({ ...formData, comprimento: e.target.value })} placeholder="Ex.: 30" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="peso">Peso (kg) *</Label>
                <Input id="peso" type="text" inputMode="decimal" pattern="[0-9]+([,.][0-9]+)?" required value={formData.peso} onChange={(e) => setFormData({ ...formData, peso: e.target.value })} placeholder="Ex.: 1,5" />
              </div>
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

          <div className="grid grid-cols-2 gap-4">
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
            <Label htmlFor="files">Anexar arquivos ou fotos</Label>
            <p className="text-xs text-muted-foreground">O conjunto de fotos deve ter até 5 MB.</p>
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
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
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
