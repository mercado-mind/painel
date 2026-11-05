import { useState } from "react";
import { Check, Copy, Link2, Loader2 } from "lucide-react";
import { apiPost } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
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

type PlanType = "market_research" | "management" | "advertising";
type ContractFormat = "TCV" | "MRR";

const today = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
/** Fim padrão: 6 meses depois do início, menos 1 dia (contrato mínimo de 6 meses). */
function sixMonthsAfter(start: string) {
  const d = new Date(`${start}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCMonth(d.getUTCMonth() + 6);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dateBr = (d: string) => d.split("-").reverse().join("/");

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Erro inesperado";
}

interface GeneratedForm {
  form_url: string;
  plan_label: string;
  contract_label: string;
  expires_at: string;
  market_research_quantity: number;
  advertising_quantity: number;
  contract_format: ContractFormat;
  contract_value: number;
  contract_start: string;
  contract_end: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGenerated?: () => void;
}

export function GenerateClientOnboardingDialog({ open, onOpenChange, onGenerated }: Props) {
  const { toast } = useToast();
  const [planType, setPlanType] = useState<PlanType>("management");
  const [contractFormat, setContractFormat] = useState<ContractFormat>("MRR");
  const [contractValue, setContractValue] = useState("");
  const [contractStart, setContractStart] = useState(today);
  const [contractEnd, setContractEnd] = useState(() => sixMonthsAfter(today()));
  const [marketResearchQuantity, setMarketResearchQuantity] = useState("0");
  const [advertisingQuantity, setAdvertisingQuantity] = useState("0");
  const [generating, setGenerating] = useState(false);
  const [generatedForm, setGeneratedForm] = useState<GeneratedForm | null>(null);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !generating) setGeneratedForm(null);
    onOpenChange(nextOpen);
  };

  const generateForm = async () => {
    const researchQuantity = Number(marketResearchQuantity);
    const adsQuantity = Number(advertisingQuantity);
    if (!Number.isInteger(researchQuantity) || researchQuantity < 0 || !Number.isInteger(adsQuantity) || adsQuantity < 0) {
      toast({ title: "Quantidades inválidas", description: "Informe números inteiros maiores ou iguais a zero.", variant: "destructive" });
      return;
    }
    if (planType === "market_research" && researchQuantity <= 0) {
      toast({ title: "Quantidade obrigatória", description: "Pesquisa de mercado exige ao menos uma pesquisa.", variant: "destructive" });
      return;
    }
    if (planType === "advertising" && adsQuantity <= 0) {
      toast({ title: "Quantidade obrigatória", description: "Publicidade exige ao menos um anúncio.", variant: "destructive" });
      return;
    }
    if (planType === "management" && (researchQuantity <= 0 || adsQuantity <= 0)) {
      toast({ title: "Quantidades obrigatórias", description: "Gestão exige pesquisas e anúncios maiores que zero.", variant: "destructive" });
      return;
    }
    const value = Number(contractValue.replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(value) || value <= 0) {
      toast({ title: "Valor do contrato", description: contractFormat === "TCV" ? "Informe o valor total do contrato." : "Informe o valor da mensalidade.", variant: "destructive" });
      return;
    }
    if (!contractStart || !contractEnd || contractEnd <= contractStart) {
      toast({ title: "Datas do contrato", description: "Informe o início e um fim depois do início.", variant: "destructive" });
      return;
    }
    setGenerating(true);
    try {
      const result = await apiPost("/api/client-onboarding/forms", {
        plan_type: planType,
        contract_format: contractFormat,
        contract_value: value,
        contract_start: contractStart,
        contract_end: contractEnd,
        market_research_quantity: researchQuantity,
        advertising_quantity: adsQuantity,
      });
      setGeneratedForm(result);
      onGenerated?.();
      toast({ title: "Formulário gerado", description: "O link ficará válido por 24 horas." });
    } catch (error: unknown) {
      toast({ title: "Erro ao gerar formulário", description: errorMessage(error), variant: "destructive" });
    } finally {
      setGenerating(false);
    }
  };

  const copyLink = async () => {
    if (!generatedForm) return;
    await navigator.clipboard.writeText(generatedForm.form_url);
    toast({ title: "Link copiado!" });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Gerar formulário de cliente</DialogTitle>
          <DialogDescription>
            Escolha o plano e informe o contrato antes de gerar. O cliente não poderá alterar nada disso, e o link expira em 24 horas.
          </DialogDescription>
        </DialogHeader>

        {generatedForm ? (
          <div className="space-y-4 py-2">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-center gap-2 font-semibold text-emerald-800">
                <Check className="h-5 w-5" /> Link pronto
              </div>
              <p className="mt-1 text-sm text-emerald-700">Plano: {generatedForm.plan_label}</p>
              <p className="text-sm text-emerald-700">
                Contrato: {generatedForm.contract_format} · {brl(generatedForm.contract_value)}{generatedForm.contract_format === "MRR" ? "/mês" : " total"} · {dateBr(generatedForm.contract_start)} a {dateBr(generatedForm.contract_end)}
              </p>
              <p className="text-sm text-emerald-700">Pesquisas: {generatedForm.market_research_quantity}</p>
              <p className="text-sm text-emerald-700">Anúncios: {generatedForm.advertising_quantity}</p>
              <p className="text-xs text-emerald-700">
                Expira em {new Date(generatedForm.expires_at).toLocaleString("pt-BR")}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="generated-onboarding-link">Link público</Label>
              <div className="flex gap-2">
                <Input id="generated-onboarding-link" value={generatedForm.form_url} readOnly />
                <Button type="button" size="icon" onClick={copyLink} aria-label="Copiar link do formulário">
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Plano contratado</Label>
              <Select value={planType} onValueChange={(value) => setPlanType(value as PlanType)}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o plano" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="market_research">Pesquisa de mercado</SelectItem>
                  <SelectItem value="management">Gestão</SelectItem>
                  <SelectItem value="advertising">Publicidade</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Formato do contrato</Label>
                <Select value={contractFormat} onValueChange={(value) => setContractFormat(value as ContractFormat)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o formato" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MRR">MRR (mensal)</SelectItem>
                    <SelectItem value="TCV">TCV (pagamento único)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="contract-value">{contractFormat === "TCV" ? "Valor total do contrato (R$)" : "Valor da mensalidade (R$)"}</Label>
                <Input id="contract-value" inputMode="decimal" placeholder={contractFormat === "TCV" ? "Ex.: 13.800" : "Ex.: 2.800"} value={contractValue} onChange={(event) => setContractValue(event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="contract-start">Início do contrato</Label>
                <Input id="contract-start" type="date" value={contractStart} onChange={(event) => { setContractStart(event.target.value); setContractEnd(sixMonthsAfter(event.target.value)); }} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="contract-end">Fim do contrato</Label>
                <Input id="contract-end" type="date" value={contractEnd} onChange={(event) => setContractEnd(event.target.value)} />
              </div>
            </div>
            <p className="text-xs text-slate-500">Quando o cliente enviar o formulário, o painel cria o cliente e, em seguida, o contrato em Jurídico › Contratos.</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="market-research-quantity">Qntd. pesquisas de mercado</Label>
                <Input id="market-research-quantity" type="number" min="0" step="1" value={marketResearchQuantity} onChange={(event) => setMarketResearchQuantity(event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="advertising-quantity">Qntd. anúncios</Label>
                <Input id="advertising-quantity" type="number" min="0" step="1" value={advertisingQuantity} onChange={(event) => setAdvertisingQuantity(event.target.value)} />
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={generating}>
            Fechar
          </Button>
          {!generatedForm ? (
            <Button type="button" onClick={generateForm} disabled={generating}>
              {generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Link2 className="mr-2 h-4 w-4" />}
              Gerar link
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
