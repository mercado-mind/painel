import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/api";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

interface OnboardingQualificationModalProps {
  readonly open: boolean;
  readonly onCompleted: () => void;
  readonly onSaveAnswers?: (answers: Record<string, string>) => Promise<void>;
}

const fields = [
  {
    id: "business",
    label: "Qual é o seu nicho ou principal categoria de produtos?",
    type: "text",
    placeholder: "Ex.: moda, casa e decoração",
  },
  {
    id: "monthly_revenue",
    label: "Qual é o seu faturamento mensal no Mercado Livre?",
    type: "select",
    placeholder: "Selecione uma opção",
    options: [
      "Até R$ 10.000",
      "R$ 10.000 - R$ 30.000",
      "R$ 30.000 - R$ 50.000",
      "R$ 50.000 - R$ 100.000",
      "R$ 100.000 - R$ 300.000",
      "R$ 300.000 - R$ 500.000",
      "Acima de R$ 500.000",
    ],
  },
  {
    id: "goal",
    label: "Qual é o seu principal objetivo?",
    type: "select",
    placeholder: "Selecione uma opção",
    options: [
      "Ter uma equipe cuidando da conta",
      "Escalar as vendas no Mercado Livre",
      "Crescer com margem",
      "Reduzir custo na publicidade",
    ],
  },
  {
    id: "experience",
    label: "Qual é o seu nível de conhecimento em tráfego pago?",
    type: "select",
    placeholder: "Selecione uma opção",
    options: ["Não sei nada ainda", "Básico", "Intermediário", "Avançado"],
  },
] as const;

export function OnboardingQualificationModal({ open, onCompleted, onSaveAnswers }: OnboardingQualificationModalProps) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const setAnswer = (id: string, value: string) => {
    setAnswers((current) => ({ ...current, [id]: value }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (fields.some(({ id }) => !answers[id]?.trim())) {
      toast.error("Responda todas as perguntas para continuar.");
      return;
    }
    setSaving(true);
    try {
      if (onSaveAnswers) {
        await onSaveAnswers(answers);
      } else {
        await apiRequest("/api/auth/onboarding", { method: "PUT", body: JSON.stringify({ answers }) });
      }
      onCompleted();
      toast.success("Perfil qualificado com sucesso.");
    } catch (error: any) {
      toast.error(error.message || "Não foi possível salvar suas respostas.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} modal>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl [&>button]:hidden" onInteractOutside={(event) => event.preventDefault()} onEscapeKeyDown={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Vamos preparar seu painel</DialogTitle>
          <DialogDescription>Responda ao questionário para liberar os recursos da sua conta.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-5">
          {fields.map((field) => (
            <div key={field.id} className="space-y-2">
              <Label htmlFor={`onboarding-${field.id}`}>{field.label}</Label>
              {field.type === "text" ? (
                <Input
                  id={`onboarding-${field.id}`}
                  value={answers[field.id] || ""}
                  placeholder={field.placeholder}
                  onChange={(event) => setAnswer(field.id, event.target.value)}
                  required
                />
              ) : (
                <Select value={answers[field.id] || ""} onValueChange={(value) => setAnswer(field.id, value)} required>
                  <SelectTrigger id={`onboarding-${field.id}`}>
                    <SelectValue placeholder={field.placeholder} />
                  </SelectTrigger>
                  <SelectContent>
                    {field.options.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          ))}
          <Button type="submit" className="w-full" disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Liberar meu painel
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
