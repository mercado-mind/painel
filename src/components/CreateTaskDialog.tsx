import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Upload, X, Loader2, CheckCircle2 } from "lucide-react";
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

type RequiredField = { id: string; name: string; value: string; fromReference: boolean };
type Reference = {
  reference: {
    title: string | null; description: string | null; brand: string | null;
    price: number | null; categoryPath: string[];
    specs: { id: string | null; name: string; value: string }[];
    pictures: string[];
  };
  category: { id: string | null; path: string[]; requiredFields: RequiredField[]; otherFieldsCount: number };
  raw: unknown;
};

const EMPTY = {
  name: "", description: "", tempoGarantia: "", flexAtivo: "", linkReferencia: "",
  precoCusto: "", qntdEstoque: "", altura: "", peso: "", largura: "", comprimento: "",
};

export function CreateTaskDialog({ listId, onTaskCreated, open, onOpenChange, ownerId }: CreateTaskDialogProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [loading, setLoading] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [formData, setFormData] = useState({ ...EMPTY });
  const [ref, setRef] = useState<Reference | null>(null);
  const [required, setRequired] = useState<RequiredField[]>([]);

  const reset = () => {
    setStep(1); setFormData({ ...EMPTY }); setFiles([]); setRef(null); setRequired([]);
  };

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

  const removeFile = (index: number) => setFiles(files.filter((_, i) => i !== index));

  // Passo 1 -> 2: puxa o anúncio de referência pelo Scavio + campos obrigatórios da categoria.
  const avancar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) return toast.error("Nome do produto é obrigatório");
    if (!formData.linkReferencia.trim()) return toast.error("Informe o link de referência para avançar");
    setLoading(true);
    try {
      const { apiPost } = await import("@/lib/api");
      const data: Reference = await apiPost("/api/ad-draft/reference", {
        link: formData.linkReferencia.trim(),
        owner_id: ownerId,
      });
      setRef(data);
      setRequired(data.category?.requiredFields ?? []);
      setStep(2);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Não foi possível puxar o link de referência");
    } finally {
      setLoading(false);
    }
  };

  // Passo 2: grava o rascunho confirmado e cria a tarefa (como hoje).
  const concluir = async () => {
    const faltando = required.filter((f) => !f.value.trim());
    if (faltando.length) {
      return toast.error(`Preencha os campos obrigatórios: ${faltando.map((f) => f.name).join(", ")}`);
    }
    setLoading(true);
    try {
      const { apiPost, apiPostMultipart } = await import("@/lib/api");

      // 1) Grava o rascunho confirmado (alimenta a automação). Não pode travar a criação da tarefa.
      const draft = await apiPost("/api/ad-draft", {
        owner_id: ownerId,
        list_id: listId,
        product_name: formData.name,
        reference_link: formData.linkReferencia,
        category_id: ref?.category?.id ?? null,
        category_path: ref?.category?.path ?? null,
        reference: ref?.reference ?? null,
        scavio_raw: ref?.raw ?? null,
        confirmed_specs: required.map((f) => ({ id: f.id, name: f.name, value: f.value })),
        dimensions: { altura: formData.altura, largura: formData.largura, comprimento: formData.comprimento, peso: formData.peso },
        cost: formData.precoCusto || null,
        stock: formData.qntdEstoque || null,
        warranty_days: formData.tempoGarantia || null,
        flex: formData.flexAtivo || null,
        description: formData.description || null,
      }).catch(() => null);

      // 2) Cria a tarefa no ClickUp, exatamente como hoje.
      const formDataToSend = new FormData();
      formDataToSend.append("listId", listId);
      if (ownerId) formDataToSend.append("owner_id", ownerId);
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
      if (draft && (draft as { id?: string }).id) formDataToSend.append("adDraftId", (draft as { id: string }).id);
      files.forEach((file) => formDataToSend.append("files", file));
      await apiPostMultipart("/api/clickup/create-task", formDataToSend);

      toast.success("Anúncio confirmado e tarefa criada!");
      onOpenChange(false);
      reset();
      onTaskCreated?.();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Erro ao concluir");
    } finally {
      setLoading(false);
    }
  };

  const setReqValue = (id: string, value: string) =>
    setRequired((prev) => prev.map((f) => (f.id === id ? { ...f, value } : f)));

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{step === 1 ? "Criar Nova Tarefa de Anúncio" : "Conferir dados do anúncio"}</DialogTitle>
        </DialogHeader>

        {step === 1 && (
          <form onSubmit={avancar} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nome do produto *</Label>
              <Input id="name" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} placeholder="Digite o nome do produto" required />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Descrição</Label>
              <Textarea id="description" value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} placeholder="Digite a descrição da tarefa" rows={4} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="tempoGarantia">Tempo de Garantia (dias)</Label>
                <Input id="tempoGarantia" type="number" value={formData.tempoGarantia} onChange={(e) => setFormData({ ...formData, tempoGarantia: e.target.value })} placeholder="0" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="flexAtivo">Flex Ativo?</Label>
                <Select value={formData.flexAtivo} onValueChange={(value) => setFormData({ ...formData, flexAtivo: value })}>
                  <SelectTrigger id="flexAtivo"><SelectValue placeholder="Selecione" /></SelectTrigger>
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
                <div className="space-y-2"><Label htmlFor="altura">Altura (cm) *</Label><Input id="altura" type="number" min="0.01" step="0.01" required value={formData.altura} onChange={(e) => setFormData({ ...formData, altura: e.target.value })} placeholder="Ex.: 20" /></div>
                <div className="space-y-2"><Label htmlFor="largura">Largura (cm) *</Label><Input id="largura" type="number" min="0.01" step="0.01" required value={formData.largura} onChange={(e) => setFormData({ ...formData, largura: e.target.value })} placeholder="Ex.: 15" /></div>
                <div className="space-y-2"><Label htmlFor="comprimento">Comprimento (cm) *</Label><Input id="comprimento" type="number" min="0.01" step="0.01" required value={formData.comprimento} onChange={(e) => setFormData({ ...formData, comprimento: e.target.value })} placeholder="Ex.: 30" /></div>
                <div className="space-y-2"><Label htmlFor="peso">Peso (kg) *</Label><Input id="peso" type="text" inputMode="decimal" pattern="[0-9]+([,.][0-9]+)?" required value={formData.peso} onChange={(e) => setFormData({ ...formData, peso: e.target.value })} placeholder="Ex.: 1,5" /></div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="linkReferencia">Link de Referência *</Label>
              <Input id="linkReferencia" type="url" value={formData.linkReferencia} onChange={(e) => setFormData({ ...formData, linkReferencia: e.target.value })} placeholder="https://..." required />
              <p className="text-xs text-muted-foreground">Ao avançar, puxamos a ficha e a categoria desse anúncio para você conferir.</p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label htmlFor="precoCusto">Preço de Custo (R$)</Label><Input id="precoCusto" type="number" step="0.01" value={formData.precoCusto} onChange={(e) => setFormData({ ...formData, precoCusto: e.target.value })} placeholder="0.00" /></div>
              <div className="space-y-2"><Label htmlFor="qntdEstoque">Qntd em Estoque</Label><Input id="qntdEstoque" type="number" value={formData.qntdEstoque} onChange={(e) => setFormData({ ...formData, qntdEstoque: e.target.value })} placeholder="0" /></div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="files">Anexar arquivos ou fotos</Label>
              <p className="text-xs text-muted-foreground">O conjunto de fotos deve ter até 5 MB.</p>
              <div className="flex items-center gap-2">
                <Input id="files" type="file" multiple onChange={handleFileChange} className="flex-1" />
                <Upload className="h-4 w-4 text-muted-foreground" />
              </div>
              {files.length > 0 && (
                <div className="mt-2 space-y-2">
                  {files.map((file, index) => (
                    <div key={index} className="flex items-center justify-between bg-muted p-2 rounded text-sm">
                      <span className="truncate flex-1">{file.name}</span>
                      <Button type="button" variant="ghost" size="sm" onClick={() => removeFile(index)}><X className="h-4 w-4" /></Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button type="submit" disabled={loading}>
                {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Buscando…</> : "Avançar"}
              </Button>
            </div>
          </form>
        )}

        {step === 2 && ref && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <p className="text-sm font-semibold text-slate-900">{ref.reference.title || formData.name}</p>
              <p className="mt-1 text-xs text-slate-500">
                Categoria: {ref.category.path?.join(" › ") || ref.category.id || "não identificada"}
                {ref.reference.price != null ? ` · referência R$ ${ref.reference.price.toLocaleString("pt-BR")}` : ""}
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">Ficha técnica obrigatória</p>
                <p className="text-xs text-slate-500">Confira os campos que a categoria exige. Os marcados vieram do anúncio de referência.</p>
              </div>
              {required.length === 0 && <p className="text-sm text-slate-500">Esta categoria não retornou campos obrigatórios.</p>}
              {required.map((f) => (
                <div key={f.id} className="space-y-1">
                  <Label htmlFor={`req-${f.id}`} className="flex items-center gap-1.5">
                    {f.name} *
                    {f.fromReference && <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600"><CheckCircle2 className="h-3 w-3" /> da referência</span>}
                  </Label>
                  <Input id={`req-${f.id}`} value={f.value} onChange={(e) => setReqValue(f.id, e.target.value)} placeholder={`Informe ${f.name.toLowerCase()}`} />
                </div>
              ))}
            </div>

            {ref.reference.specs.length > 0 && (
              <details className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer text-sm font-medium text-slate-700">Ficha completa do anúncio de referência ({ref.reference.specs.length})</summary>
                <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {ref.reference.specs.map((s, i) => (
                    <div key={`${s.name}-${i}`} className="flex justify-between gap-2 border-b border-slate-100 py-1 text-xs">
                      <span className="text-slate-500">{s.name}</span>
                      <span className="text-right font-medium text-slate-800">{s.value}</span>
                    </div>
                  ))}
                </div>
              </details>
            )}

            {ref.reference.pictures.length > 0 && (
              <div>
                <p className="mb-2 text-xs text-slate-500">Fotos do anúncio de referência ({ref.reference.pictures.length})</p>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {ref.reference.pictures.slice(0, 12).map((u) => (
                    <img key={u} src={u} alt="" className="aspect-square w-full rounded border border-slate-100 object-contain" />
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-between gap-2 pt-4">
              <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={loading}>Voltar</Button>
              <Button type="button" onClick={concluir} disabled={loading}>
                {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Concluindo…</> : "Concluir"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
