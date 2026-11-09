import { useState } from "react";
import { ptBR } from "date-fns/locale";
import { CalendarDays, Info } from "lucide-react";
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

/** O período cabe entre o primeiro dia com dados e o último dia permitido? */
export const periodAllowed = (p: Period, minDate?: string | null, maxDate?: string | null) =>
  p.from <= p.to && (!minDate || p.from >= minDate) && (!maxDate || p.to <= maxDate);

type Draft = { from: string; to?: string };

/**
 * Calendário de período: clique no primeiro dia e no último (ou só em um, para um dia) e confirme em "Aplicar".
 * Nada muda na tela antes do "Aplicar". Datas antes do primeiro dia com dados ficam bloqueadas.
 * Com `fixedLength`, o período tem sempre esse número de dias: basta clicar no primeiro dia.
 */
export function PeriodPicker({ label, value, onChange, presets = [], marks, minDate, maxDate, fixedLength, className, tone = "slate" }: {
  label: string;
  value: Period;
  onChange: (period: Period) => void;
  presets?: PeriodPreset[];
  marks?: PeriodMarks;
  /** Primeiro dia com dados: antes dele, tudo bloqueado. */
  minDate?: string | null;
  /** Último dia que pode ser escolhido (ex.: ontem). */
  maxDate?: string | null;
  /** Tamanho obrigatório do período, em dias. */
  fixedLength?: number;
  className?: string;
  tone?: "slate" | "blue";
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [month, setMonth] = useState<Date>(() => toDate(addDaysIso(value.to, -31)));

  const openChange = (next: boolean) => {
    setOpen(next);
    setDraft(next ? { ...value } : null);
    if (next) setMonth(toDate(addDaysIso(value.to, -31)));
  };

  const fixedFrom = (day: string): Draft => {
    const n = fixedLength!;
    let from = day;
    if (maxDate && addDaysIso(from, n - 1) > maxDate) from = addDaysIso(maxDate, -(n - 1));
    if (minDate && from < minDate) from = minDate;
    return { from, to: addDaysIso(from, n - 1) };
  };

  const clickDay = (date: Date, modifiers: Record<string, boolean>) => {
    if (modifiers.disabled) return;
    const day = toIso(date);
    if (fixedLength) return setDraft(fixedFrom(day));
    // 1º clique: começa um período novo. 2º clique: fecha (em qualquer ordem). Depois disso, recomeça.
    if (!draft || draft.to) return setDraft({ from: day });
    return setDraft(day < draft.from ? { from: day, to: draft.from } : { from: draft.from, to: day });
  };

  const draftPeriod: Period | null = draft ? { from: draft.from, to: draft.to || draft.from } : null;
  const fits = (p: Period) => periodAllowed(p, minDate, maxDate) && (!fixedLength || periodDays(p) === fixedLength);
  const canApply = !!draftPeriod && fits(draftPeriod);
  const apply = () => { if (draftPeriod && canApply) { onChange(draftPeriod); openChange(false); } };

  const modifiers = {
    contractStart: marks?.contractStart ? [toDate(marks.contractStart)] : [],
    beforeWindow: marks?.beforeWindow ? [{ from: toDate(marks.beforeWindow.from), to: toDate(marks.beforeWindow.to) }] : [],
  };
  const disabled = [
    ...(minDate ? [{ before: toDate(minDate) }] : []),
    ...(maxDate ? [{ after: toDate(maxDate) }] : []),
  ];

  return (
    <div className={cn("space-y-1", className)}>
      <p className={cn("text-[11px] font-bold uppercase tracking-widest", tone === "blue" ? "text-blue-700" : "text-slate-500")}>{label}</p>
      <Popover open={open} onOpenChange={openChange}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="h-10 w-full justify-start gap-2 bg-background px-3 font-normal">
            <CalendarDays className="h-4 w-4 shrink-0 text-slate-500" />
            <span className="truncate">{periodLabel(value)}</span>
            <span className="ml-auto shrink-0 pl-2 text-xs text-slate-400">{periodDays(value)} {periodDays(value) === 1 ? "dia" : "dias"}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto max-w-[calc(100vw-2rem)] p-0" align="start">
          <div className="flex flex-col sm:flex-row">
            {presets.length > 0 && (
              <div className="flex flex-col gap-1 border-b p-2 sm:w-[220px] sm:border-b-0 sm:border-r">
                {presets.map((preset) => {
                  const ok = fits(preset.period);
                  const active = !!draftPeriod && preset.period.from === draftPeriod.from && preset.period.to === draftPeriod.to;
                  return (
                    <button key={preset.label} type="button" disabled={!ok} onClick={() => { setDraft({ ...preset.period }); setMonth(toDate(addDaysIso(preset.period.to, -31))); }}
                      title={ok ? undefined : minDate && preset.period.from < minDate ? `Sem dados antes de ${br(minDate)}` : "Fora do período permitido"}
                      className={cn("rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent", active && "bg-blue-50 font-semibold text-blue-800")}>
                      {preset.label}
                      <span className="block text-[11px] font-normal text-slate-500">{ok ? (preset.hint || periodLabel(preset.period)) : minDate && preset.period.from < minDate ? "Sem dados nesse período" : periodLabel(preset.period)}</span>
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
                month={month}
                onMonthChange={setMonth}
                selected={draftPeriod ? { from: toDate(draftPeriod.from), to: draft?.to ? toDate(draft.to) : undefined } : undefined}
                onDayClick={clickDay}
                disabled={disabled}
                fromDate={minDate ? toDate(calendarMonth(minDate).from) : undefined}
                toDate={maxDate ? toDate(calendarMonth(maxDate).to) : undefined}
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
              {minDate && (
                <p className="flex items-start gap-1.5 px-3 pt-2 text-[11px] text-amber-800">
                  <Info className="mt-px h-3 w-3 shrink-0" /> Temos dados a partir de {br(minDate)}. Datas anteriores ficam bloqueadas.
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3 pt-2">
                <p className="text-[11px] text-slate-500">
                  {fixedLength
                    ? `Clique no primeiro dia: o período tem ${fixedLength} ${fixedLength === 1 ? "dia" : "dias"}, igual à base.`
                    : draft && !draft.to ? "Clique no último dia (ou aplique para um dia só)." : "Clique no primeiro e no último dia."}
                  {draftPeriod && <span className="ml-1 font-semibold text-slate-700">{periodLabel(draftPeriod)} · {periodDays(draftPeriod)} {periodDays(draftPeriod) === 1 ? "dia" : "dias"}</span>}
                </p>
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => openChange(false)}>Cancelar</Button>
                  <Button type="button" size="sm" disabled={!canApply} onClick={apply}>Aplicar</Button>
                </div>
              </div>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
