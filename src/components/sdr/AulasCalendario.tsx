import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ImagePlus, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost, apiPut, apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Ajuda } from "./Ajuda";

type Aula = { data: string; hora: string; tema: string; descricao: string; imagem: string; semAula?: boolean; cadastrada: boolean };
const inp = "w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm disabled:bg-slate-50";
const DIA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const rot = (d: string) => `${DIA[new Date(`${d}T12:00:00Z`).getUTCDay()]}, ${d.slice(8, 10)}/${d.slice(5, 7)}`;

function Linha({ a, ro, daSemana }: { a: Aula; ro: boolean; daSemana: boolean }) {
  const qc = useQueryClient();
  const [f, setF] = useState(a);
  useEffect(() => setF(a), [JSON.stringify(a)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  const arq = useRef<HTMLInputElement>(null);
  const dirty = f.tema !== a.tema || f.hora !== a.hora || f.descricao !== a.descricao || f.imagem !== a.imagem || !!f.semAula !== !!a.semAula;
  const salvar = async (x = f) => {
    setBusy(true);
    try { await apiPut("/api/comercial/sdr/aulas", x); toast.success(`Aula de ${rot(x.data)} salva.`); await qc.invalidateQueries({ queryKey: ["sdr-aulas"] }); }
    catch (e: any) { toast.error(e?.message || "Não foi possível salvar."); } finally { setBusy(false); }
  };
  const subir = async (file: File) => {
    if (file.size > 3 * 1024 * 1024) { toast.error("Imagem maior que 3 MB."); return; }
    setBusy(true);
    try {
      const base64 = await new Promise<string>((ok, err) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = err; r.readAsDataURL(file); });
      const r = (await apiPost("/api/comercial/sdr/aulas/imagem", { base64, tipo: file.type, data: f.data })) as { url: string };
      const novo = { ...f, imagem: r.url };
      setF(novo); await salvar(novo);
    } catch (e: any) { toast.error(e?.message || "Não foi possível subir a imagem."); } finally { setBusy(false); }
  };
  return <div className={cn("grid gap-3 rounded-lg border p-3 lg:grid-cols-[120px_1fr_150px]", f.semAula ? "border-dashed border-slate-200 bg-slate-50 opacity-70" : daSemana ? "border-blue-200 bg-blue-50/40" : "border-slate-200 bg-white")}>
    <div>
      <div className="text-sm font-bold text-slate-900">{rot(a.data)}</div>
      {daSemana && <div className="mt-0.5 text-[11px] font-bold text-blue-700">aula desta semana</div>}
      {a.semAula ? <div className="mt-0.5 text-[11px] font-bold text-slate-500">sem aula</div> : !a.tema && !daSemana && <div className="mt-0.5 text-[11px] text-amber-700">sem tema ainda</div>}
      <input className={cn(inp, "mt-2")} disabled={ro || f.semAula} value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} placeholder="14h" aria-label="Horário" />
      <label className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-600"><input type="checkbox" disabled={ro} checked={!!f.semAula} onChange={(e) => setF({ ...f, semAula: e.target.checked })} />Sem aula</label>
    </div>
    <div className="space-y-2">
      <input className={inp} disabled={ro} value={f.tema} onChange={(e) => setF({ ...f, tema: e.target.value })} placeholder="Tema da aula" />
      <textarea rows={2} className={inp} disabled={ro} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Descrição: o que a pessoa vai aprender (a IA usa para convidar)" />
      {!ro && dirty && <Button size="sm" disabled={busy} onClick={() => salvar()}>{busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Salvar esta aula</Button>}
    </div>
    <div className="flex flex-col items-start gap-2">
      {f.imagem ? <div className="relative"><a href={f.imagem} target="_blank" rel="noreferrer"><img src={f.imagem} alt={`Banner da aula de ${rot(a.data)}`} className="h-24 w-36 rounded-md border border-slate-200 object-cover" /></a>
        {!ro && <button type="button" onClick={() => { const n = { ...f, imagem: "" }; setF(n); salvar(n); }} className="absolute -right-2 -top-2 rounded-full bg-white p-0.5 text-slate-500 shadow hover:text-red-600" title="Tirar banner"><X className="h-3.5 w-3.5" /></button>}</div>
        : <div className="flex h-24 w-36 items-center justify-center rounded-md border border-dashed border-slate-200 text-[11px] text-slate-400">sem banner</div>}
      {!ro && <><input ref={arq} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const x = e.target.files?.[0]; if (x) subir(x); e.target.value = ""; }} />
        <Button size="sm" variant="outline" disabled={busy} onClick={() => arq.current?.click()}><ImagePlus className="mr-1 h-3.5 w-3.5" />{f.imagem ? "Trocar banner" : "Subir banner"}</Button></>}
    </div>
  </div>;
}

/** Calendário das aulas ao vivo (02/12): tema, horário, descrição e banner de cada quinta. */
export function AulasCalendario({ ro }: { ro: boolean }) {
  const q = useQuery<{ aulas: Aula[]; daSemana: Aula | null }>({ queryKey: ["sdr-aulas"], queryFn: () => apiRequest("/api/comercial/sdr/aulas", { noCache: true }) as Promise<any>, retry: false, refetchOnWindowFocus: false });
  const d = q.data;
  return <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
    <div className="flex items-center gap-1"><h3 className="text-sm font-bold text-slate-900">Calendário das aulas ao vivo</h3>
      <Ajuda titulo="Para que serve">O tema e o horário da aula da semana entram sozinhos nos templates da cadência (C3 e convite A1) e a IA cita a próxima aula ao oferecer a comunidade. A descrição ajuda a IA a convidar. O banner fica guardado aqui para o post e para o grupo. Quinta sem tema cadastrado: a cadência usa o horário padrão e o convite da aula não sai.</Ajuda></div>
    {q.isLoading ? <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</div>
      : !d ? <p className="text-sm text-amber-800">Não foi possível carregar as aulas.</p>
      : <>
        {!d.daSemana && <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">A aula desta semana ainda não tem tema: o C3 e o convite da aula (A1) não saem até você preencher.</p>}
        <div className="space-y-2">{d.aulas.map((a) => <Linha key={a.data} a={a} ro={ro} daSemana={d.daSemana?.data === a.data} />)}</div>
      </>}
  </section>;
}
