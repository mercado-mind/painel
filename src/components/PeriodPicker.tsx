import { useState } from "react";
import { ptBR } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Datas como "AAAA-MM-DD" (dia local, sem fuso). */
export interface Period { from: string; to: string }
export interface PeriodPreset { label: string; period: Period; hint?: string }
export interface PeriodMarks {
  /** Dia de início do contrato: aparece destacado no calendário. */
  contractStart?: string | null;
  /** Os 30 dias antes de o cliente entrar: aparecem marcados no calendário. */
  beforeWindow?: Period | null;
}

const toDate = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
export const toIso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const addDaysIso = (iso: string, days: number) => { const d = toDate(iso); d.setDate(d.getDate() + days); return toIso(d); };
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export const periodLabel = (p: Period) => (p.from === p.to ? br(p.from) : `${br(p.from)} a ${br(p.to)}`);
export const periodDays = (p: Period) => Math.round((toDate(p.to).getTime() - toDate(p.from).getTime()) / 86_400_000) + 1;

/** Mês do calendário (1º ao último dia) que contém a data. */
export function calendarMonth(iso: string, offset = 0): Period {
  const d = toDate(iso);
  const first = new Date(d.getFullYear(), d.getMonth() + offset, 1);
  const last = new Date(d.getFullYear(), d.getMonth() + offset + 1, 0);
  return { from: toIso(first), to: toIso(last) };
}

export function PeriodPicker({ label, value, onChange, presets = [], marks, maxDate, className, tone = "slate" }: {
  label: string;
  value: Period;
  onChange: (period: Period) => void;
  presets?: PeriodPreset[];
  marks?: PeriodMarks;
  /** Último dia que pode ser escolhido (ex.: ontem). */
  maxDate?: string;
  className?: string;
  tone?: "slate" | "blue";
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();
  const selected: DateRange = draft ?? { from: toDate(value.from), to: toDate(value.to) };
  const max = maxDate ? toDate(maxDate) : undefined;

  const modifiers = {
    contractStart: marks?.contractStart ? [toDate(marks.contractStart)] : [],
    beforeWindow: marks?.beforeWindow ? [{ from: toDate(marks.beforeWindow.from), to: toDate(marks.beforeWindow.to) }] : [],
  };

  const pick = (range: DateRange | undefined) => {
    setDraft(range);
    if (range?.from && range?.to) {
      onChange({ from: toIso(range.from), to: toIso(range.to) });
      setDraft(undefined);
      setOpen(false);
    }
  };

  return (
    <div className={cn("space-y-1", className)}>
      <p className={cn("text-[11px] font-bold uppercase tracking-widest", tone === "blue" ? "text-blue-700" : "text-slate-500")}>{label}</p>
      <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setDraft(undefined); }}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="h-10 w-full justify-start gap-2 bg-background px-3 font-normal">
            <CalendarDays className="h-4 w-4 shrink-0 text-slate-500" />
            <span className="truncate">{periodLabel(value)}</span>
            <span className="ml-auto shrink-0 pl-2 text-xs text-slate-400">{periodDays(value)} dias</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto max-w-[calc(100vw-2rem)] p-0" align="start">
          <div className="flex flex-col sm:flex-row">
            {presets.length > 0 && (
              <div className="flex flex-col gap-1 border-b p-2 sm:w-[210px] sm:border-b-0 sm:border-r">
                {presets.map((preset) => {
                  const active = preset.period.from === value.from && preset.period.to === value.to;
                  return (
                    <button key={preset.label} type="button" onClick={() => { onChange(preset.period); setDraft(undefined); setOpen(false); }}
                      className={cn("rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100", active && "bg-blue-50 font-semibold text-blue-800")}>
                      {preset.label}
                      <span className="block text-[11px] font-normal text-slate-500">{preset.hint || periodLabel(preset.period)}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <div>
              <Calendar
                mode="range"
                locale={ptBR}
                numberOfMonths={2}
                defaultMonth={toDate(addDaysIso(value.to, -31))}
                selected={selected}
                onSelect={pick}
                disabled={max ? { after: max } : undefined}
                modifiers={modifiers}
                modifiersClassNames={{
                  contractStart: "!ring-2 !ring-emerald-600 !ring-inset font-extrabold text-emerald-800",
                  beforeWindow: "bg-amber-100 text-amber-900 rounded-none",
                }}
              />
              {(marks?.contractStart || marks?.beforeWindow) && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 border-t px-3 py-2 text-[11px] text-slate-600">
                  {marks.contractStart && <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm ring-2 ring-inset ring-emerald-600" /> Início do contrato ({br(marks.contractStart)})</span>}
                  {marks.beforeWindow && <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-amber-100" /> 30 dias antes de entrar</span>}
                </div>
              )}
              <p className="px-3 pb-3 text-[11px] text-slate-500">{draft?.from && !draft?.to ? "Agora clique no último dia." : "Clique no primeiro e no último dia."}</p>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
