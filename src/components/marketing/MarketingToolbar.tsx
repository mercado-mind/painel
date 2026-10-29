import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, ChevronDown, ChevronsUpDown, ListFilter, Loader2, Plus, RefreshCw, X } from "lucide-react";
import { apiPost } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export const PRESETS = ["7", "14", "30", "90"] as const;
export type RangeState = { preset: string; since: string; until: string };
export const today = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const shiftDay = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const rangeParams = (r: RangeState): Record<string, string> => {
  if (r.preset === "custom") return { since: r.since, until: r.until };
  if (r.preset === "today") return { since: today(), until: today() };
  if (r.preset === "yesterday") { const y = shiftDay(today(), -1); return { since: y, until: y }; }
  return { days: r.preset };
};

/** Faixas de faturamento em ordem (as mesmas do servidor). */
export const REVENUE_BUCKETS = ["Não fatura", "Até 10k", "10–30k", "30–50k", "50–100k", "100k+", "Não informado"];

/** "Atualizado há X min" discreto. */
export function UpdatedAgo({ at }: { at: string | null | undefined }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(id); }, []);
  if (!at) return null;
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60_000));
  const label = minutes < 1 ? "agora" : minutes < 60 ? `há ${minutes} min` : minutes < 1440 ? `há ${Math.round(minutes / 60)} h` : `há ${Math.round(minutes / 1440)} dias`;
  return <span className="text-xs text-slate-400">Atualizado {label}</span>;
}

/** Botão "Atualizar" da aba: 1 vez por minuto (o servidor confere), com contagem regressiva. */
export function RefreshButton({ tab, range, availableIn, endpoint = "/api/marketing/refresh", queryKey = "marketing" }: { tab: string; range?: RangeState; availableIn?: number; endpoint?: string; queryKey?: string }) {
  const queryClient = useQueryClient();
  const [until, setUntil] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { if (availableIn && availableIn > 0) setUntil((u) => Math.max(u, Date.now() + availableIn * 1000)); }, [availableIn]);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(id); }, []);
  const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  const refresh = async () => {
    setBusy(true); setError(null);
    try {
      const result = await apiPost(endpoint, { tab, ...(range ? rangeParams(range) : {}) }) as { refreshAvailableIn?: number };
      setUntil(Date.now() + (result.refreshAvailableIn || 60) * 1000);
      await queryClient.invalidateQueries({ queryKey: [queryKey] });
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Não foi possível atualizar.";
      const seconds = Number(/(\d+)\s*s/.exec(message)?.[1]);
      if (seconds) setUntil(Date.now() + seconds * 1000);
      setError(message);
    } finally { setBusy(false); }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <Button type="button" variant="outline" size="sm" className="h-9" disabled={busy || left > 0} onClick={refresh} title="Busca de novo os dados desta aba (no máximo 1 vez por minuto)">
        {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1.5 h-4 w-4" />}
        {left > 0 ? `Atualizar (${left}s)` : "Atualizar"}
      </Button>
      {error && left === 0 && <span className="text-xs text-amber-700">{error}</span>}
    </span>
  );
}

const PERIOD_LABELS: Record<string, string> = { today: "Hoje", yesterday: "Ontem", "7": "Últimos 7 dias", "14": "Últimos 14 dias", "30": "Últimos 30 dias", "90": "Últimos 90 dias" };

/** Período num dropdown só: Hoje, Ontem, 7/14/30/90 dias e Personalizado. */
export function PeriodPicker({ value, onChange }: { value: RangeState; onChange: (r: RangeState) => void }) {
  const [open, setOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [draft, setDraft] = useState({ since: value.since, until: value.until });
  const short = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
  const label = value.preset === "custom" ? `${short(value.since)} – ${short(value.until)}` : PERIOD_LABELS[value.preset] || "Período";
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setCustomOpen(false); }}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Período" className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">
          <CalendarDays className="h-4 w-4 text-slate-400" />{label}<ChevronDown className="h-4 w-4 text-slate-400" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-1">
        {Object.entries(PERIOD_LABELS).map(([k, text]) => (
          <button key={k} type="button" onClick={() => { onChange({ ...value, preset: k }); setOpen(false); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100">
            <Check className={cn("h-4 w-4", value.preset === k ? "opacity-100" : "opacity-0")} />{text}
          </button>
        ))}
        <button type="button" onClick={() => setCustomOpen((v) => !v)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100">
          <Check className={cn("h-4 w-4", value.preset === "custom" ? "opacity-100" : "opacity-0")} />Personalizado
        </button>
        {customOpen && <div className="space-y-2 border-t p-2">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <label className="flex flex-col gap-1 text-slate-600">De<input type="date" className="h-9 rounded-md border border-slate-200 px-2" value={draft.since} max={draft.until} onChange={(e) => setDraft({ ...draft, since: e.target.value })} /></label>
            <label className="flex flex-col gap-1 text-slate-600">Até<input type="date" className="h-9 rounded-md border border-slate-200 px-2" value={draft.until} min={draft.since} max={today()} onChange={(e) => setDraft({ ...draft, until: e.target.value })} /></label>
          </div>
          <Button type="button" size="sm" className="w-full" disabled={!draft.since || !draft.until || draft.since > draft.until} onClick={() => { onChange({ preset: "custom", ...draft }); setOpen(false); }}>Aplicar</Button>
        </div>}
      </PopoverContent>
    </Popover>
  );
}

export type FilterField = { key: string; label: string; options: Array<{ id: string; name: string }> };
export type FilterValue = Record<string, string[]>;
const SAVED_KEY = "marketing.savedFilters";
const loadSaved = (): Array<{ name: string; value: FilterValue }> => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"); } catch { return []; } };

/** Filtros estilo ClickUp: ícone com contador, "Adicionar filtro", linhas removíveis, filtros salvos. */
export function FilterButton({ fields, value, onChange }: { fields: FilterField[]; value: FilterValue; onChange: (v: FilterValue) => void }) {
  const [saved, setSaved] = useState(loadSaved);
  const [adding, setAdding] = useState(false);
  const active = Object.entries(value).filter(([, v]) => v.length);
  const shown = Object.keys(value).filter((k) => fields.some((f) => f.key === k));
  const set = (key: string, ids: string[]) => onChange({ ...value, [key]: ids });
  const remove = (key: string) => { const next = { ...value }; delete next[key]; onChange(next); };
  const persist = (list: typeof saved) => { setSaved(list); try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch { /* sem storage */ } };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Filtros" className={cn("relative inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm hover:bg-slate-50", active.length ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700")}>
          <ListFilter className="h-4 w-4" />Filtros
          {active.length > 0 && <span className="rounded-full bg-blue-600 px-1.5 text-xs font-semibold text-white">{active.length}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(34rem,94vw)] space-y-3 p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-900">Filtros</p>
          {saved.length > 0 && <select aria-label="Filtros salvos" className="h-8 rounded-md border border-slate-200 px-2 text-xs" value="" onChange={(e) => { const f = saved.find((x) => x.name === e.target.value); if (f) onChange(f.value); }}>
            <option value="">Filtros salvos</option>{saved.map((f) => <option key={f.name}>{f.name}</option>)}
          </select>}
        </div>
        {shown.length === 0 && <p className="text-xs text-slate-500">Nenhum filtro. Clique em "Adicionar filtro".</p>}
        {shown.map((key) => {
          const field = fields.find((f) => f.key === key)!;
          return (
            <div key={key} className="flex items-center gap-2">
              <span className="w-28 shrink-0 text-sm text-slate-600">{field.label}</span>
              <MultiSearch label={field.label} options={field.options} value={value[key] || []} onChange={(ids) => set(key, ids)} />
              <button type="button" aria-label={`Remover filtro ${field.label}`} onClick={() => remove(key)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
            </div>
          );
        })}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
          <div className="relative">
            <button type="button" onClick={() => setAdding((v) => !v)} className="inline-flex items-center gap-1 rounded px-2 py-1 text-sm text-slate-700 hover:bg-slate-100"><Plus className="h-4 w-4" />Adicionar filtro</button>
            {adding && <div className="absolute left-0 z-10 mt-1 w-48 rounded-md border bg-white p-1 shadow-md">
              {fields.filter((f) => !shown.includes(f.key)).map((f) => <button key={f.key} type="button" onClick={() => { onChange({ ...value, [f.key]: [] }); setAdding(false); }} className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100">{f.label}</button>)}
              {fields.every((f) => shown.includes(f.key)) && <p className="px-2 py-1.5 text-xs text-slate-400">Todos os filtros já estão na lista.</p>}
            </div>}
          </div>
          <div className="flex items-center gap-1">
            {active.length > 0 && <button type="button" onClick={() => { const name = window.prompt("Nome do filtro salvo:"); if (name?.trim()) persist([...saved.filter((x) => x.name !== name.trim()), { name: name.trim(), value }]); }} className="rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100">Salvar filtro</button>}
            {shown.length > 0 && <button type="button" onClick={() => onChange({})} className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50">Limpar tudo</button>}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Multi-seleção com busca (usada dentro dos filtros). */
export function MultiSearch({ label, options, value, onChange }: { label: string; options: Array<{ id: string; name: string }>; value: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const names = options.filter((o) => value.includes(o.id)).map((o) => o.name);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`Valores de ${label}`} className="inline-flex h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">
          <span className="truncate">{names.length ? names.join(", ") : <span className="text-slate-400">Selecionar...</span>}</span><ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(24rem,90vw)] p-0">
        <Command>
          <CommandInput placeholder={`Buscar ${label.toLowerCase()}...`} />
          <CommandList>
            <CommandEmpty>Nada encontrado.</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem key={o.id} value={`${o.name} ${o.id}`} onSelect={() => toggle(o.id)}>
                  <Check className={cn("mr-2 h-4 w-4", value.includes(o.id) ? "opacity-100" : "opacity-0")} /><span className="truncate">{o.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Select com busca (campanha, anúncio). */
export function SearchSelect({ label, value, options, onChange, allLabel }: { label: string; value: string; options: Array<{ id: string; name: string }>; onChange: (id: string) => void; allLabel: string }) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} className="inline-flex h-9 min-w-0 max-w-full items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 sm:w-56">
          <span className="truncate"><span className="text-slate-400">{label}: </span>{current?.name || allLabel}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(22rem,90vw)] p-0">
        <Command>
          <CommandInput placeholder={`Buscar ${label.toLowerCase()}...`} />
          <CommandList>
            <CommandEmpty>Nada encontrado.</CommandEmpty>
            <CommandGroup>
              <CommandItem value={`__all__ ${allLabel}`} onSelect={() => { onChange(""); setOpen(false); }}><Check className={cn("mr-2 h-4 w-4", !value ? "opacity-100" : "opacity-0")} />{allLabel}</CommandItem>
              {options.map((o) => (
                <CommandItem key={o.id} value={`${o.name} ${o.id}`} onSelect={() => { onChange(o.id); setOpen(false); }}>
                  <Check className={cn("mr-2 h-4 w-4", value === o.id ? "opacity-100" : "opacity-0")} /><span className="truncate">{o.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Controle segmentado. */
export function Segmented({ label, value, options, onChange }: { label: string; value: string; options: Array<[string, string]>; onChange: (v: string) => void }) {
  return (
    <div className="inline-flex items-center gap-2">
      <span className="text-xs text-slate-500">{label}</span>
      <div role="group" aria-label={label} className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
        {options.map(([v, text]) => (
          <button key={v} type="button" onClick={() => onChange(v)} className={cn("h-8 rounded px-2.5 text-sm", value === v ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>{text}</button>
        ))}
      </div>
    </div>
  );
}

/** Multi-seleção com chips (faturamento). */
export function MultiChips({ label, options, value, onChange }: { label: string; options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (o: string) => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o]);
  return (
    <div className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" aria-label={label} className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">
            <span className="text-slate-400">{label}:</span>{value.length ? `${value.length} selecionada(s)` : "Todas"}<ChevronsUpDown className="h-4 w-4 text-slate-400" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-56 p-1">
          {options.map((o) => (
            <button key={o} type="button" onClick={() => toggle(o)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100">
              <Check className={cn("h-4 w-4", value.includes(o) ? "opacity-100" : "opacity-0")} />{o}
            </button>
          ))}
          {value.length > 0 && <button type="button" onClick={() => onChange([])} className="mt-1 w-full rounded px-2 py-1.5 text-left text-xs text-slate-500 hover:bg-slate-100">Limpar seleção</button>}
        </PopoverContent>
      </Popover>
      {value.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-800">{v}<button type="button" aria-label={`Remover ${v}`} onClick={() => toggle(v)}><X className="h-3 w-3" /></button></span>
      ))}
    </div>
  );
}
