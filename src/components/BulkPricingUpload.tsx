import { useState } from "react";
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
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Upload } from "lucide-react";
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

interface IdType {
  type: "SKU" | "ITEM_ID";
}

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
  const [idType, setIdType] = useState<IdType["type"]>("SKU");
  const [processing, setProcessing] = useState(false);
  const [sheetData, setSheetData] = useState<any[]>([]);
  const [skusNotFound, setSkusNotFound] = useState<string[]>([]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    setFile(selectedFile);
    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: "binary", raw: true });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];

        // Parse with raw values to preserve numbers
        const data = XLSX.utils.sheet_to_json(ws, {
          header: 1,
          raw: false,  // Changed to false to get string values
          defval: ''
        });

        if (data.length > 0) {
          const headers = data[0] as string[];
          setColumns(headers);
          setSheetData(data.slice(1)); // Store data without headers

          console.log("Planilha carregada:", {
            headers,
            totalRows: data.length - 1,
            firstRow: data[1]
          });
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
      toast({
        title: "Selecione uma planilha",
        variant: "destructive",
      });
      return;
    }

    if (step === 2) {
      if (!mapping.id || !mapping.final_price || !mapping.cost_price) {
        toast({
          title: "Preencha todos os campos obrigatórios",
          description: "ID, Preço de venda e Preço de custo são obrigatórios",
          variant: "destructive",
        });
        return;
      }
    }

    setStep(step + 1);
  };

  const handleProcess = async () => {
    setProcessing(true);
    try {
      const idIndex = columns.indexOf(mapping.id);
      const finalPriceIndex = columns.indexOf(mapping.final_price);
      const costPriceIndex = columns.indexOf(mapping.cost_price);
      const extraCostIndex = mapping.extra_cost ? columns.indexOf(mapping.extra_cost) : -1;

      const items = sheetData
        .filter((row) => {
          const hasId = row[idIndex] != null && row[idIndex] !== '';
          const hasFinalPrice = row[finalPriceIndex] != null && row[finalPriceIndex] !== '';
          const hasCostPrice = row[costPriceIndex] != null && row[costPriceIndex] !== '';
          return hasId && hasFinalPrice && hasCostPrice;
        })
        .map((row) => {
          const id = String(row[idIndex]).trim();

          // Clean and parse price values - handle both comma and dot as decimal separator
          const finalPriceStr = String(row[finalPriceIndex]).trim().replace(/\s/g, '').replace(',', '.');
          const costPriceStr = String(row[costPriceIndex]).trim().replace(/\s/g, '').replace(',', '.');
          const extraCostStr = extraCostIndex !== -1 ? String(row[extraCostIndex] || '0').trim().replace(/\s/g, '').replace(',', '.') : '0';

          const finalPrice = parseFloat(finalPriceStr);
          const costPrice = parseFloat(costPriceStr);
          const extraCost = parseFloat(extraCostStr) || 0;

          console.log("Item processado:", {
            id,
            finalPriceStr,
            costPriceStr,
            finalPrice,
            costPrice,
            isValidFinalPrice: !isNaN(finalPrice),
            isValidCostPrice: !isNaN(costPrice)
          });

          return {
            id,
            final_price: finalPrice,
            cost_price: costPrice,
            extra_cost: extraCost,
          };
        })
        .filter(item => !isNaN(item.final_price) && !isNaN(item.cost_price)); // Remove items with invalid prices

      if (items.length === 0) {
        toast({
          title: "Nenhum item válido encontrado",
          description: "Verifique se a planilha contém dados válidos",
          variant: "destructive",
        });
        return;
      }

      console.log("Total de itens a processar:", items.length);

      const { apiPost } = await import("@/lib/api");
      const data = await apiPost("/api/ml/prices/bulk-process", {
        owner_id: clientOwnerId,
        items,
        id_type: idType,
      });

      const successCount = data?.results?.filter((r: any) => r.success).length || 0;
      const failCount = data?.results?.filter((r: any) => !r.success).length || 0;
      const notFoundSkus = data?.results?.filter((r: any) => !r.success && r.error?.includes("not found")).map((r: any) => r.id) || [];

      // Count total items processed across all SKUs
      const totalItemsProcessed = data?.results?.reduce((sum: number, r: any) =>
        sum + (r.processed_count || 0), 0) || 0;

      setSkusNotFound(notFoundSkus);

      console.log("Resultado do processamento:", { successCount, failCount, notFoundSkus, totalItemsProcessed });

      toast({
        title: "Processamento concluído",
        description: `${successCount} SKUs processados (${totalItemsProcessed} itens no total)${failCount > 0 ? `, ${failCount} falharam` : ''}${notFoundSkus.length > 0 ? `. SKUs não encontrados: ${notFoundSkus.join(', ')}` : ''}`,
      });

      if (successCount > 0) {
        onOpenChange(false);
        resetState();
      }
    } catch (error: any) {
      console.error("Error processing bulk pricing:", error);
      toast({
        title: "Erro ao processar precificação",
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
    setSheetData([]);
    setSkusNotFound([]);
  };

  const handleClose = () => {
    onOpenChange(false);
    resetState();
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Upload de Planilha para Precificação</DialogTitle>
          <DialogDescription>
            Cliente: {clientName} - Faça upload de uma planilha com os preços dos produtos
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="file">Selecione a planilha (Excel ou CSV)</Label>
              <Input
                id="file"
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileSelect}
              />
              {file && (
                <p className="text-sm text-muted-foreground">
                  Arquivo selecionado: {file.name}
                </p>
              )}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Tipo de Identificador</Label>
              <Select value={idType} onValueChange={(value) => setIdType(value as IdType["type"])}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SKU">SKU</SelectItem>
                  <SelectItem value="ITEM_ID">MLB (Item ID)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Coluna do Identificador *</Label>
              <Select value={mapping.id} onValueChange={(value) => setMapping({ ...mapping, id: value })}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione a coluna" />
                </SelectTrigger>
                <SelectContent>
                  {columns.map((col) => (
                    <SelectItem key={col} value={col}>
                      {col}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Coluna do Preço de Venda *</Label>
              <Select
                value={mapping.final_price}
                onValueChange={(value) => setMapping({ ...mapping, final_price: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione a coluna" />
                </SelectTrigger>
                <SelectContent>
                  {columns.map((col) => (
                    <SelectItem key={col} value={col}>
                      {col}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Coluna do Preço de Custo *</Label>
              <Select
                value={mapping.cost_price}
                onValueChange={(value) => setMapping({ ...mapping, cost_price: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione a coluna" />
                </SelectTrigger>
                <SelectContent>
                  {columns.map((col) => (
                    <SelectItem key={col} value={col}>
                      {col}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Coluna do Custo Extra (Opcional)</Label>
              <Select
                value={mapping.extra_cost}
                onValueChange={(value) => setMapping({ ...mapping, extra_cost: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione a coluna (opcional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhuma</SelectItem>
                  {columns.map((col) => (
                    <SelectItem key={col} value={col}>
                      {col}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <p className="text-sm text-muted-foreground">
              * Campos obrigatórios
            </p>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4 py-4">
            <div className="rounded-lg border p-4 space-y-2">
              <h4 className="font-semibold">Resumo da Importação</h4>
              <div className="space-y-1 text-sm">
                <p>
                  <span className="font-medium">Arquivo:</span> {file?.name}
                </p>
                <p>
                  <span className="font-medium">Tipo de ID:</span> {idType}
                </p>
                <p>
                  <span className="font-medium">Identificador:</span> {mapping.id}
                </p>
                <p>
                  <span className="font-medium">Preço de Venda:</span> {mapping.final_price}
                </p>
                <p>
                  <span className="font-medium">Preço de Custo:</span> {mapping.cost_price}
                </p>
                {mapping.extra_cost && mapping.extra_cost !== 'none' && (
                  <p>
                    <span className="font-medium">Custo Extra:</span> {mapping.extra_cost}
                  </p>
                )}
                <p>
                  <span className="font-medium">Total de linhas:</span> {sheetData.length}
                </p>
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={processing}>
            Cancelar
          </Button>
          {step < 3 && (
            <Button onClick={handleNext}>
              Avançar
            </Button>
          )}
          {step === 3 && (
            <Button onClick={handleProcess} disabled={processing}>
              {processing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Processar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
