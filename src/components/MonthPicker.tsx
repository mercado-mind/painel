import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const shift = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 15));
  return d.toISOString().slice(0, 7);
};
const label = (month: string) => {
  const t = new Date(`${month}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Seletor de mês (‹ Novembro de 2026 ›): sem o campo nativo, que corta o ícone e muda de largura por navegador. */
export function MonthPicker({ value, onChange, id, className, max }: { value: string; onChange: (month: string) => void; id?: string; className?: string; max?: string }) {
  const nextDisabled = !!max && shift(value, 1) > max;
  return (
    <div id={id} className={cn("inline-flex h-9 items-center rounded-md border border-input bg-background", className)} role="group" aria-label="Mês">
      <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 rounded-r-none" aria-label="Mês anterior" onClick={() => onChange(shift(value, -1))}><ChevronLeft className="h-4 w-4" /></Button>
      <span className="min-w-[9.5rem] select-none px-1 text-center text-sm font-medium tabular-nums text-slate-800" aria-live="polite">{label(value)}</span>
      <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 rounded-l-none" aria-label="Próximo mês" disabled={nextDisabled} onClick={() => onChange(shift(value, 1))}><ChevronRight className="h-4 w-4" /></Button>
    </div>
  );
}
