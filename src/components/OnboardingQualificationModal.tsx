import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

interface OnboardingQualificationModalProps {
  readonly open: boolean;
  readonly onCompleted: () => void;
  readonly onSaveAnswers?: (answers: Record<string, string>) => Promise<void>;
}

const questions = [
  { id: "business", label: "Qual e o seu nicho ou principal categoria de produtos?", placeholder: "Ex.: moda, casa e decoracao" },
  { id: "monthly_ads", label: "Quanto voce investe por mes em anuncios?", placeholder: "Ex.: R$ 2.000" },
  { id: "goal", label: "Qual e o seu principal objetivo com os anuncios?", placeholder: "Ex.: vender mais com margem" },
  { id: "experience", label: "Como voce avalia sua experiencia com trafego pago?", placeholder: "Ex.: iniciante, intermediario ou avancado" },
];

export function OnboardingQualificationModal({ open, onCompleted, onSaveAnswers }: OnboardingQualificationModalProps) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (questions.some(({ id }) => !answers[id]?.trim())) {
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
      toast.error(error.message || "Nao foi possivel salvar suas respostas.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} modal>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl [&>button]:hidden" onInteractOutside={(event) => event.preventDefault()} onEscapeKeyDown={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Vamos preparar seu painel</DialogTitle>
          <DialogDescription>Responda ao questionario para liberar os recursos da sua conta.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-5">
          {questions.map((question) => (
            <div key={question.id} className="space-y-2">
              <Label htmlFor={`onboarding-${question.id}`}>{question.label}</Label>
              <Input id={`onboarding-${question.id}`} value={answers[question.id] || ""} placeholder={question.placeholder} onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))} required />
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