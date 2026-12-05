import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Upload, X, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AttributeCombobox } from "@/components/AttributeCombobox";

const MAX_UPLOAD_BYTES = 4.5 * 1024 * 1024;
const IMAGE_LIMIT_MESSAGE = "Limite de imagem atingido. Adicione fotos com até 5 MB.";

const FICHA_PAGE_SIZE = 5;
// Normaliza (sem acento, minúsculo) para comparar nomes de campo.
const normFieldName = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
// "Modelo" e "Linha" são editados internamente pela equipe — não entram na conferência do cliente.
const isInternalField = (f: { id: string; name: string }) =>
  ["MODEL", "LINE"].includes((f.id || "").toUpperCase()) || ["modelo", "linha"].includes(normFieldName(f.name));

interface CreateTaskDialogProps {
  listId: string;
  onTaskCreated?: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownerId?: string;
}

type Option = { id: string; name: string };
type RequiredField = {
  id: string; name: string; value: string; valueId: string | null;
  fromReference: boolean; required: boolean;
  valueType: string; options: Option[]; allowedUnits: Option[]; allowOther: boolean;
};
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
  const [ficha, setFicha] = useState(0); // página atual da conferência (5 itens por vez)

  const reset = () => {
    setStep(1); setFormData({ ...EMPTY }); setFiles([]); setRef(null); setRequired([]); setFicha(0);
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
      setFicha(0);
      setStep(2);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Não foi possível puxar o link de referência");
    } finally {
      setLoading(false);
    }
  };

  // Passo 2: grava o rascunho confirmado e cria a tarefa (como hoje).
  const concluir = async () => {
    const faltando = required.filter((f) => f.required && !isInternalField(f) && !f.value.trim());
    if (faltando.length) {
      return toast.error(`Preencha os campos obrigatórios: ${faltando.map((f) => f.name).join(", ")}`);
    }
    setLoading(true);
    try {
      const { apiPost, apiPostMultipart } = await import("@/lib/api");

      // Ficha confirmada (só o que o cliente vê): id do atributo + nome + valor + value_id.
      const ficha = required
        .filter((f) => !isInternalField(f))
        .map((f) => ({ id: f.id, name: f.name, value: f.value, valueId: f.valueId }));
      const categoriaPath = ref?.category?.path?.join(" › ") || "";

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
        confirmed_specs: ficha,
        dimensions: { altura: formData.altura, largura: formData.largura, comprimento: formData.comprimento, peso: formData.peso },
        cost: formData.precoCusto || null,
        stock: formData.qntdEstoque || null,
        warranty_days: formData.tempoGarantia || null,
        flex: formData.flexAtivo || null,
        description: formData.description || null,
      }).catch(() => null);

      // 2) Cria a tarefa no ClickUp. A ficha vai estruturada na descrição (o próximo agente de IA lê daqui).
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
      formDataToSend.append("fichaTecnica", JSON.stringify(ficha));
      if (ref?.category?.id) formDataToSend.append("categoriaId", ref.category.id);
      if (categoriaPath) formDataToSend.append("categoriaPath", categoriaPath);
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

  // Texto livre / número: guarda o valor digitado (sem value_id).
  const setReqText = (id: string, value: string) =>
    setRequired((prev) => prev.map((f) => (f.id === id ? { ...f, value, valueId: null } : f)));

  // Escolha/edição de um valor (nome + value_id quando veio de uma opção da lista).
  const setReqChoose = (id: string, name: string, valueId: string | null) =>
    setRequired((prev) => prev.map((f) => (f.id === id ? { ...f, value: name, valueId } : f)));

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="w-[95vw] max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

        {step === 2 && ref && (() => {
          // Campos para o cliente conferir: exclui Modelo/Linha (editados internamente), em páginas de 5.
          const confirmFields = required.filter((f) => !isInternalField(f));
          const totalPaginas = Math.max(1, Math.ceil(confirmFields.length / FICHA_PAGE_SIZE));
          const paginaAtual = Math.min(ficha, totalPaginas - 1);
          const itensDaPagina = confirmFields.slice(paginaAtual * FICHA_PAGE_SIZE, paginaAtual * FICHA_PAGE_SIZE + FICHA_PAGE_SIZE);
          const ultimaPagina = paginaAtual >= totalPaginas - 1;
          const semItens = confirmFields.length === 0;

          const splitNumUnit = (val: string, units: Option[]): [string, string] => {
            const m = String(val || "").trim().match(/^([0-9]+(?:[.,][0-9]+)?)\s*(.*)$/);
            const num = m ? m[1] : "";
            const unit = (m && m[2]) ? m[2] : (units[0]?.name || "");
            return [num, unit];
          };
          const joinNumUnit = (num: string, unit: string) => `${num || ""}${num && unit ? " " : ""}${unit || ""}`.trim();

          const NA = "Não se aplica";
          const renderField = (f: RequiredField) => {
            const isNA = f.value === NA;
            const label = <Label htmlFor={`req-${f.id}`}>{f.name}{f.required ? " *" : ""}</Label>;
            // Regra do Mercado Livre (value_type):
            //  - list / boolean  => SÓ valores pré-definidos (dropdown fechado, sem digitar).
            //  - string / number => texto livre (com sugestões do ML, se houver).
            //  - number_unit     => número livre + unidade da lista.
            const isClosed = (f.valueType === "list" || f.valueType === "boolean") && f.options.length > 0;

            // Checkbox "Não se aplica" (igual à criação de anúncio manual): marca o campo como N/A
            // e desabilita o input. Ao desmarcar, limpa o valor para o cliente preencher.
            const toggleNA = (
              <label className="flex items-center gap-1.5 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 cursor-pointer"
                  checked={isNA}
                  onChange={(e) => setReqText(f.id, e.target.checked ? NA : "")}
                />
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tight">Não se aplica</span>
              </label>
            );

            // Número + unidade (ex.: 10 cm): número livre + unidade (lista fechada), ambos abrindo embaixo.
            if (f.valueType === "number_unit" && f.allowedUnits.length > 0) {
              const [numPart, unitPart] = splitNumUnit(isNA ? "" : f.value, f.allowedUnits);
              return (
                <div key={f.id} className="space-y-1">
                  {label}
                  <div className="flex gap-2">
                    <Input id={`req-${f.id}`} inputMode="decimal" value={numPart} disabled={isNA} onChange={(e) => setReqText(f.id, joinNumUnit(e.target.value, unitPart))} placeholder={isNA ? "N/A" : "0"} className="flex-1" />
                    <div className="w-32 shrink-0">
                      <AttributeCombobox value={unitPart} options={f.allowedUnits} allowCustom={false} disabled={isNA} placeholder="Unidade" onChange={(u) => setReqText(f.id, joinNumUnit(numPart, u))} />
                    </div>
                  </div>
                  {toggleNA}
                </div>
              );
            }

            // Texto/número livre SEM sugestões: campo simples de digitar.
            if (!isClosed && f.options.length === 0) {
              return (
                <div key={f.id} className="space-y-1">
                  {label}
                  <Input
                    id={`req-${f.id}`}
                    inputMode={f.valueType === "number" ? "decimal" : undefined}
                    value={isNA ? "" : f.value}
                    disabled={isNA}
                    onChange={(e) => setReqText(f.id, e.target.value)}
                    placeholder={isNA ? "N/A" : `Informe ${f.name.toLowerCase()}`}
                  />
                  {toggleNA}
                </div>
              );
            }

            // list/boolean = lista fechada (não digita). string/number = pode digitar (com sugestões).
            // Ambos usam o mesmo combobox que abre EMBAIXO do campo (igual ao create-zero).
            return (
              <div key={f.id} className="space-y-1">
                {label}
                <AttributeCombobox
                  id={`req-${f.id}`}
                  value={isNA ? "" : f.value}
                  options={f.options}
                  allowCustom={!isClosed}
                  disabled={isNA}
                  placeholder={isNA ? "N/A" : (isClosed ? `Selecione ${f.name.toLowerCase()}` : `Informe ${f.name.toLowerCase()}`)}
                  onChange={(name, valueId) => setReqChoose(f.id, name, valueId)}
                />
                {toggleNA}
              </div>
            );
          };

          return (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-sm font-semibold text-slate-900">{ref.reference.title || formData.name}</p>
                <p className="mt-1 text-xs text-slate-500">
                  Categoria: {ref.category.path?.join(" › ") || ref.category.id || "não identificada"}
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Confira a ficha técnica{!semItens ? ` (${paginaAtual + 1} de ${totalPaginas})` : ""}
                  </p>
                  <p className="text-xs text-slate-500">
                    {semItens ? "Esta categoria não retornou itens para conferir." : "Tem algo para editar aqui? Ajuste se precisar e clique em Avançar."}
                  </p>
                </div>

                {itensDaPagina.map((f) => renderField(f))}
              </div>

              <div className="flex justify-between gap-2 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={loading}
                  onClick={() => (paginaAtual === 0 ? setStep(1) : setFicha(paginaAtual - 1))}
                >
                  Voltar
                </Button>
                {ultimaPagina ? (
                  <Button type="button" onClick={concluir} disabled={loading}>
                    {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Concluindo…</> : "Concluir"}
                  </Button>
                ) : (
                  <Button type="button" onClick={() => setFicha(paginaAtual + 1)} disabled={loading}>Avançar</Button>
                )}
              </div>
            </div>
          );
        })()}
      </DialogContent>
    </Dialog>
  );
}
