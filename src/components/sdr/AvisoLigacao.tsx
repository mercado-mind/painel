import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell, Phone } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useFicha } from "./LeadFicha";

type Item = { id: number; lead_id: string; lead_name: string | null; at: string; status: string };
const hhmm = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const cont = (ms: number) => { const a = Math.abs(ms) / 1000, m = Math.floor(a / 60), s = Math.floor(a % 60); return `${m}:${String(s).padStart(2, "0")}`; };

/**
 * Aviso no topo da tela quando uma ligação agendada está chegando (30 min antes até 15 min depois).
 * Também vira notificação do navegador e muda o título da aba, para o Henrique ver mesmo em outra janela.
 */
export function AvisoLigacao() {
  const abrirFicha = useFicha();
  const q = useQuery<{ items: Item[] }>({ queryKey: ["sdr-agenda"], queryFn: () => apiRequest("/api/comercial/sdr/agenda", { noCache: true }) as Promise<{ items: Item[] }>, refetchInterval: 30_000, retry: false, refetchOnWindowFocus: false });
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const avisados = useRef(new Set<string>());
  const titulo = useRef<string>(typeof document !== "undefined" ? document.title : "");
  const [perm, setPerm] = useState<string>(typeof Notification !== "undefined" ? Notification.permission : "unsupported");

  const now = Date.now();
  const proximas = (q.data?.items || []).filter((i) => i.status === "agendada").map((i) => ({ ...i, ms: Date.parse(i.at) - now }))
    .filter((i) => i.ms < 30 * 60_000 && i.ms > -15 * 60_000).sort((a, b) => a.ms - b.ms);
  const p = proximas[0];

  useEffect(() => {
    if (!p) { if (document.title !== titulo.current) document.title = titulo.current; return; }
    const agora = p.ms <= 60_000;
    document.title = `${agora ? "LIGAR AGORA" : `Ligar em ${Math.ceil(p.ms / 60_000)} min`} · ${p.lead_name || "lead"}`;
    const chave = (n: number) => `${p.id}-${n}`;
    const marco = p.ms <= 60_000 ? 0 : p.ms <= 10 * 60_000 ? 10 : null;
    if (marco != null && !avisados.current.has(chave(marco))) {
      avisados.current.add(chave(marco));
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try { new Notification(marco === 0 ? `Hora de ligar: ${p.lead_name || "lead"}` : `Ligação em ${Math.ceil(p.ms / 60_000)} min: ${p.lead_name || "lead"}`, { tag: chave(marco) }); } catch { /* sem notificação */ }
      }
    }
  });
  useEffect(() => () => { document.title = titulo.current; }, []);

  if (!p) return perm === "default" ? null : null;
  const agora = p.ms <= 60_000, atrasada = p.ms < -2 * 60_000;
  return <div role="alert" className={cn("flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 px-4 py-3", agora ? "animate-pulse border-red-400 bg-red-50" : "border-amber-300 bg-amber-50")}>
    <div className="flex items-center gap-3"><Phone className={cn("h-6 w-6", agora ? "text-red-600" : "text-amber-700")} />
      <div><p className="text-base font-extrabold text-slate-900">{atrasada ? "Ligação atrasada" : agora ? "Hora de ligar" : "Ligação chegando"}: {p.lead_name || "lead"}</p>
        <p className="text-sm text-slate-600">Marcada para {hhmm(Date.parse(p.at))} · {p.ms >= 0 ? `faltam ${cont(p.ms)}` : `há ${cont(p.ms)}`}{proximas.length > 1 ? ` · mais ${proximas.length - 1} logo depois` : ""}</p></div></div>
    <div className="flex items-center gap-2">
      {perm === "default" && <Button size="sm" variant="outline" className="h-9" onClick={() => Notification.requestPermission().then(setPerm)}><Bell className="mr-1 h-4 w-4" />Avisar também fora desta aba</Button>}
      <Button size="sm" className="h-9" onClick={() => abrirFicha({ id: p.lead_id, name: p.lead_name || "Lead" })}>Abrir ficha e ligar</Button>
    </div>
  </div>;
}
