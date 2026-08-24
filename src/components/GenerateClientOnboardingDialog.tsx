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
type ContractType = "d0" | "monthly";

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Erro inesperado";
}

interface GeneratedForm {
  form_url: string;
  plan_label: string;
  contract_label: string;
  expires_at: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function GenerateClientOnboardingDialog({ open, onOpenChange }: Props) {
  const { toast } = useToast();
  const [planType, setPlanType] = useState<PlanType>("management");
  const [contractType, setContractType] = useState<ContractType>("monthly");
  const [generating, setGenerating] = useState(false);
  const [generatedForm, setGeneratedForm] = useState<GeneratedForm | null>(null);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !generating) setGeneratedForm(null);
    onOpenChange(nextOpen);
  };

  const generateForm = async () => {
    setGenerating(true);
    try {
      const result = await apiPost("/api/client-onboarding/forms", {
        plan_type: planType,
        contract_type: contractType,
      });
      setGeneratedForm(result);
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
            Escolha o plano antes de gerar. O cliente não poderá alterá-lo e o link expirará em 24 horas.
          </DialogDescription>
        </DialogHeader>

        {generatedForm ? (
          <div className="space-y-4 py-2">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-center gap-2 font-semibold text-emerald-800">
                <Check className="h-5 w-5" /> Link pronto
              </div>
              <p className="mt-1 text-sm text-emerald-700">Plano: {generatedForm.plan_label}</p>
              <p className="text-sm text-emerald-700">Tipo: {generatedForm.contract_label}</p>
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
            <div className="space-y-2">
              <Label>Formato do contrato</Label>
              <Select value={contractType} onValueChange={(value) => setContractType(value as ContractType)}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o formato" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="d0">D0</SelectItem>
                  <SelectItem value="monthly">Mensal</SelectItem>
                </SelectContent>
              </Select>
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
