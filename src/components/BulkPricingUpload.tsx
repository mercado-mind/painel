import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle2, Loader2, Upload, XCircle } from "lucide-react";
import * as XLSX from "xlsx";

interface BulkPricingUploadProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientOwnerId: string;
  clientName: string;
}

interface ColumnMapping {
  id: string;
  final_price: string;
  cost_price: string;
  extra_cost: string;
}

type IdType = "SKU" | "ITEM_ID";
type PriceSource = "SHEET" | "ML";

export function BulkPricingUpload({ open, onOpenChange, clientOwnerId, clientName }: BulkPricingUploadProps) {
  const { toast } = useToast();
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [columns, setColumns] = useState<string[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    id: "",
    final_price: "",
    cost_price: "",
    extra_cost: "",
  });
  const [idType, setIdType] = useState<IdType>("SKU");
  const [priceSource, setPriceSource] = useState<PriceSource>("SHEET");
  const [processing, setProcessing] = useState(false);
  const [polling, setPolling] = useState(false);
  const [sheetData, setSheetData] = useState<any[]>([]);
  const [importJobId, setImportJobId] = useState<string | null>(null);
  const [importJob, setImportJob] = useState<any>(null);

  const isImportFinished =
    importJob?.status === "completed" ||
    importJob?.status === "completed_with_errors" ||
    importJob?.status === "failed";

  useEffect(() => {
    if (!importJobId || !polling) return;

    const loadStatus = async () => {
      try {
        const { apiGet } = await import("@/lib/api");
        const data = await apiGet(`/api/ml/prices/bulk-import/${importJobId}`, {
          owner_id: clientOwnerId,
        });
        const job = data?.job;
        if (!job) return;

        setImportJob(job);

        if (job.status === "completed" || job.status === "completed_with_errors" || job.status === "failed") {
          setPolling(false);
          const isFailed = job.status === "failed";
          toast({
            title: isFailed ? "Importacao falhou" : job.status === "completed" ? "Importacao concluida" : "Importacao concluida com avisos",
            description: isFailed
              ? (job.summary?.message || "O processamento parou antes de concluir.")
              : `${job.filled_items_count || 0} anuncio(s) preenchido(s), ${job.not_found_count || 0} nao encontrado(s), ${job.error_count || 0} erro(s).`,
            variant: isFailed ? "destructive" : "default",
          });
        }
      } catch (error) {
        console.error("Error loading pricing import status:", error);
      }
    };

    loadStatus();
    const interval = window.setInterval(loadStatus, 3000);
    return () => window.clearInterval(interval);
  }, [importJobId, polling, clientOwnerId, toast]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    setFile(selectedFile);
    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: "binary", raw: true });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json(ws, {
          header: 1,
          raw: false,
          defval: "",
        });

        if (data.length > 0) {
          setColumns(data[0] as string[]);
          setSheetData(data.slice(1));
        }
      } catch (error: any) {
        toast({
          title: "Erro ao ler planilha",
          description: error.message,
          variant: "destructive",
        });
      }
    };

    reader.readAsBinaryString(selectedFile);
  };

  const handleNext = () => {
    if (step === 1 && !file) {
      toast({ title: "Selecione uma planilha", variant: "destructive" });
      return;
    }

    if (step === 2 && (!mapping.id || !mapping.cost_price || (priceSource === "SHEET" && !mapping.final_price))) {
      toast({
        title: "Preencha todos os campos obrigatorios",
        description: priceSource === "SHEET"
          ? "Identificador, preco de venda e custo do produto sao obrigatorios."
          : "Identificador e custo do produto sao obrigatorios.",
        variant: "destructive",
      });
      return;
    }

    setStep(step + 1);
  };

  const parseMoney = (value: any) => {
    return parseFloat(String(value || "").trim().replace(/\s/g, "").replace(",", "."));
  };

  const handleProcess = async () => {
    setProcessing(true);
    try {
      const idIndex = columns.indexOf(mapping.id);
      const finalPriceIndex = columns.indexOf(mapping.final_price);
      const costPriceIndex = columns.indexOf(mapping.cost_price);
      const extraCostIndex = mapping.extra_cost && mapping.extra_cost !== "none" ? columns.indexOf(mapping.extra_cost) : -1;

      const items = sheetData
        .map((row, index) => ({
          id: String(row[idIndex] || "").trim(),
          final_price: priceSource === "SHEET" ? parseMoney(row[finalPriceIndex]) : undefined,
          cost_price: parseMoney(row[costPriceIndex]),
          extra_cost: extraCostIndex !== -1 ? parseMoney(row[extraCostIndex]) || 0 : 0,
          row_number: index + 2,
          price_source: priceSource,
        }))
        .filter(item => item.id && !isNaN(item.cost_price) && (priceSource === "ML" || !isNaN(Number(item.final_price))));

      if (items.length === 0) {
        toast({
          title: "Nenhum item valido encontrado",
          description: "Verifique se a planilha contem dados validos.",
          variant: "destructive",
        });
        return;
      }

      const { apiPost } = await import("@/lib/api");
      const data = await apiPost("/api/ml/prices/bulk-import", {
        owner_id: clientOwnerId,
        items,
        id_type: idType,
        price_source: priceSource,
      });

      setImportJobId(data.job_id);
      setImportJob({
        ...data,
        summary: data.error ? { message: data.error } : data.summary,
      });
      setPolling(data.status !== "failed");

      toast({
        title: data.status === "failed" ? "Importacao falhou" : "Importacao iniciada",
        description: data.status === "failed"
          ? (data.error || "Nao foi possivel iniciar o worker.")
          : `${data.valid_rows} linha(s) valida(s), divididas em ${data.total_batches} lote(s).`,
        variant: data.status === "failed" ? "destructive" : "default",
      });
    } catch (error: any) {
      console.error("Error processing bulk pricing:", error);
      toast({
        title: "Erro ao iniciar importacao",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setProcessing(false);
    }
  };

  const resetState = () => {
    setStep(1);
    setFile(null);
    setColumns([]);
    setMapping({ id: "", final_price: "", cost_price: "", extra_cost: "" });
    setIdType("SKU");
    setPriceSource("SHEET");
    setSheetData([]);
    setImportJobId(null);
    setImportJob(null);
    setPolling(false);
  };

  const handleClose = () => {
    if (processing || polling) return;
    onOpenChange(false);
    resetState();
  };

  const errorResults = Array.isArray(importJob?.results)
    ? importJob.results.filter((result: any) => !result.success).slice(0, 20)
    : [];

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Upload de Planilha para Precificacao</DialogTitle>
          <DialogDescription>
            Cliente: {clientName} - envie uma planilha e mapeie as colunas de custo e venda.
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="file">Selecione a planilha (Excel ou CSV)</Label>
              <Input id="file" type="file" accept=".xlsx,.xls,.csv" onChange={handleFileSelect} />
              {file && <p className="text-sm text-muted-foreground">Arquivo selecionado: {file.name}</p>}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Tipo de Identificador</Label>
              <Select value={idType} onValueChange={(value) => setIdType(value as IdType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="SKU">SKU</SelectItem>
                  <SelectItem value="ITEM_ID">MLB (Item ID)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {[
              { key: "id", label: "Coluna do Identificador *" },
              { key: "cost_price", label: "Coluna do Custo do Produto *" },
            ].map(field => (
              <div className="space-y-2" key={field.key}>
                <Label>{field.label}</Label>
                <Select
                  value={(mapping as any)[field.key]}
                  onValueChange={(value) => setMapping({ ...mapping, [field.key]: value })}
                >
                  <SelectTrigger><SelectValue placeholder="Selecione a coluna" /></SelectTrigger>
                  <SelectContent>
                    {columns.map((col) => <SelectItem key={col} value={col}>{col}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ))}

            <div className="space-y-2">
              <Label>Origem do Preco de Venda</Label>
              <Select value={priceSource} onValueChange={(value) => setPriceSource(value as PriceSource)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="SHEET">Coluna da planilha</SelectItem>
                  <SelectItem value="ML">Buscar do ML</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {priceSource === "SHEET" && (
              <div className="space-y-2">
                <Label>Coluna do Preco de Venda *</Label>
                <Select
                  value={mapping.final_price}
                  onValueChange={(value) => setMapping({ ...mapping, final_price: value })}
                >
                  <SelectTrigger><SelectValue placeholder="Selecione a coluna" /></SelectTrigger>
                  <SelectContent>
                    {columns.map((col) => <SelectItem key={col} value={col}>{col}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label>Coluna do Custo Extra (Opcional)</Label>
              <Select value={mapping.extra_cost} onValueChange={(value) => setMapping({ ...mapping, extra_cost: value })}>
                <SelectTrigger><SelectValue placeholder="Selecione a coluna (opcional)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhuma</SelectItem>
                  {columns.map((col) => <SelectItem key={col} value={col}>{col}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4 py-4">
            <div className="rounded-lg border p-4 space-y-2">
              <h4 className="font-semibold">Resumo da Importacao</h4>
              <div className="space-y-1 text-sm">
                <p><span className="font-medium">Arquivo:</span> {file?.name}</p>
                <p><span className="font-medium">Tipo de ID:</span> {idType}</p>
                <p><span className="font-medium">Identificador:</span> {mapping.id}</p>
                <p><span className="font-medium">Preco de venda:</span> {priceSource === "ML" ? "Buscar do ML" : mapping.final_price}</p>
                <p><span className="font-medium">Custo do produto:</span> {mapping.cost_price}</p>
                {mapping.extra_cost && mapping.extra_cost !== "none" && (
                  <p><span className="font-medium">Custo extra:</span> {mapping.extra_cost}</p>
                )}
                <p><span className="font-medium">Total de linhas:</span> {sheetData.length}</p>
              </div>
            </div>

            {importJob && (
              <div className="rounded-lg border p-4 space-y-3">
                <div className="flex items-center gap-2 font-semibold">
                  {importJob.status === "failed" ? (
                    <XCircle className="h-4 w-4 text-red-600" />
                  ) : isImportFinished ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                  )}
                  Status: {importJob.status}
                </div>
                {importJob.summary?.message && (
                  <p className={importJob.status === "failed" ? "text-sm text-red-600" : "text-sm text-muted-foreground"}>
                    {importJob.summary.message}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <p>Lotes: {importJob.completed_batches || 0}/{importJob.total_batches || 0}</p>
                  <p>Linhas validas: {importJob.valid_rows || 0}</p>
                  <p>Identificadores encontrados: {importJob.successful_identifiers || 0}</p>
                  <p>Anuncios preenchidos: {importJob.filled_items_count || 0}</p>
                  <p>Nao encontrados: {importJob.not_found_count || 0}</p>
                  <p>Erros: {importJob.error_count || 0}</p>
                </div>
                {errorResults.length > 0 && (
                  <div className="max-h-40 overflow-y-auto rounded-md bg-muted/40 p-3 text-xs space-y-2">
                    {errorResults.map((result: any, index: number) => (
                      <div key={`${result.id}-${index}`} className="flex gap-2">
                        <XCircle className="h-3.5 w-3.5 shrink-0 text-red-500" />
                        <span>Linha {result.row_number || "-"} - {result.id}: {result.not_found ? "nao encontrado" : result.error || "erro"}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={processing || polling}>
            {isImportFinished ? "Fechar" : "Cancelar"}
          </Button>
          {step < 3 && <Button onClick={handleNext}>Avancar</Button>}
          {step === 3 && !importJob && (
            <Button onClick={handleProcess} disabled={processing}>
              {processing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              Processar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
