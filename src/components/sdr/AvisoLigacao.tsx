import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Phone, MessageCircle, AlarmClock } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useFicha } from "./LeadFicha";
import { useEspera, tempoUtil, quandoTxt } from "./espera";
import { toast } from "sonner";
import { apiPost } from "@/lib/api";
import type { Row, SdrData } from "@/pages/ComercialSdr";
import { montarFluxo, relogioDesde } from "./fluxo";

type Item = { id: number; lead_id: string; lead_name: string | null; at: string; status: string; conversa?: { direction: string | null; lastInboundAt: string | null } | null };
const hhmm = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const cont = (ms: number) => { const a = Math.abs(ms) / 1000, m = Math.floor(a / 60), s = Math.floor(a % 60); return `${m}:${String(s).padStart(2, "0")}`; };

/**
 * Aviso no topo da tela quando uma ligação agendada está chegando (30 min antes até 15 min depois).
 * Também vira notificação do navegador e muda o título da aba, para o Henrique ver mesmo em outra janela.
 */
export function AvisoLigacao({ d, rows, verTodos }: { d: SdrData; rows: Row[]; verTodos?: () => void }) {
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

  // Leads que pedem ação agora: novo no expediente (ligar), atrasado (passou da meta) e quem respondeu e espera.
  const cfg = d.config, metaS = (cfg.speed || 5) * 60;
  const fluxo = montarFluxo(rows, d);
  const alertas = [
    ...fluxo.primeiro.filter((i) => i.novo && i.chegou).map((i) => {
      const r = relogioDesde(i.chegou!.createdAt, cfg.ini, cfg.fim, cfg.dias), espera = Math.floor((now - r.at) / 1000);
      return { key: `novo-${i.id}`, nivel: espera < 0 ? 9 : espera > metaS ? 0 : 1, id: i.id, name: i.name, espera, tipo: espera < 0 ? "fora" : espera > metaS ? "atraso" : "novo" };
    }).filter((a) => a.tipo !== "fora"),
    ...fluxo.respondeu.filter((i) => i.ctx?.lastFrom === "lead" || i.chegou?.lastIn).map((i) => {
      const quando = Date.parse(i.chegou?.lastIn?.at || i.ctx?.lastAt || "") || 0;
      return { key: `resp-${i.id}-${quando}`, nivel: 2, id: i.id, name: i.name, espera: Math.floor((now - quando) / 1000), tipo: "resp" };
    }).filter((a) => a.espera < 12 * 3600), // só resposta recente; mensagem antiga não vira alarme
  ].sort((a, b) => a.nivel - b.nivel || b.espera - a.espera);
  const top = alertas[0];
  // TODOS que escreveram por último e ainda não tiveram resposta de uma pessoa (importantes primeiro; "ok/obrigado" num grupo mais leve, mas nunca escondido).
  const esp = useEspera(d, rows), esperandoTodos = esp.lista;
  const fmtEsp = (at: number) => tempoUtil(cfg, at, now);
  const foraExpediente = relogioDesde(new Date(now).toISOString(), cfg.ini, cfg.fim, cfg.dias).fora; // fim de semana e fora do horário: sem apito
  const soou = useRef(new Set<string>());
  useEffect(() => {
    const novos = alertas.filter((a) => !soou.current.has(a.key));
    if (!novos.length || foraExpediente) return;
    novos.forEach((a) => soou.current.add(a.key));
    if (soou.current.size === novos.length) return; // primeira carga: não apita pelos que já estavam lá
    try {
      const ac = new (window.AudioContext || (window as any).webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain();
      o.connect(g); g.connect(ac.destination); o.frequency.value = 880; g.gain.value = 0.15; o.start(); o.stop(ac.currentTime + 0.25); setTimeout(() => ac.close(), 500);
    } catch { /* navegador bloqueou o som */ }
    const a = novos[0];
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try { new Notification(a.tipo === "resp" ? `${a.name} respondeu` : a.tipo === "atraso" ? `Você se atrasou: ligue para ${a.name}` : `Novo lead: ligue para ${a.name}`, { tag: a.key }); } catch { /* sem notificação */ }
    }
  });

  useEffect(() => {
    if (!p) { document.title = top ? `(${alertas.length}) ${top.tipo === "resp" ? "RESPONDEU" : "LIGAR"} · ${top.name}` : titulo.current; return; }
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

  if (!p) {
    if (!top && !esperandoTodos.length) return null;
    if (esperandoTodos.length && (!top || top.tipo === "resp")) {
      const imp = esp.importantes, cor = esp.cortesias, a = imp[0] || cor[0], soCortesia = !imp.length;
      const txt = a.text ? `“${a.text.length > 70 ? `${a.text.slice(0, 70)}…` : a.text}” · ` : "";
      return <div role="alert" className={cn("flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5", soCortesia ? "border-slate-300 bg-slate-50" : "border-blue-300 bg-blue-50")}>
        <div className="flex min-w-0 items-center gap-3"><MessageCircle className={cn("h-5 w-5 shrink-0", soCortesia ? "text-slate-500" : "text-blue-700")} />
          <div className="min-w-0"><p className="truncate text-sm font-extrabold text-slate-900">{soCortesia ? `${cor.length} ${cor.length > 1 ? "leads responderam só com “ok”/“obrigado”" : "lead respondeu só com “ok”/“obrigado”"}` : `${a.name}${imp.length > 1 ? ` e mais ${imp.length - 1} esperam a sua resposta` : " espera a sua resposta"}`}</p>
            <p className="truncate text-xs text-slate-600">{txt}{quandoTxt(a.at, now)}{fmtEsp(a.at) !== "agora" ? ` · há ${fmtEsp(a.at)} de expediente` : ""}{!soCortesia && cor.length ? ` · +${cor.length} só com “ok”` : ""}</p></div></div>
        <div className="flex items-center gap-2">
          {perm === "default" && <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => Notification.requestPermission().then(setPerm)} title="Receber aviso mesmo com outra aba aberta"><Bell className="mr-1 h-3.5 w-3.5" />Avisar fora da aba</Button>}
          {(imp.length + cor.length) > 1 && verTodos && <Button size="sm" variant="outline" className="h-8" onClick={verTodos}>Ver todos ({imp.length + cor.length})</Button>}
          <Button size="sm" className="h-8" onClick={() => abrirFicha({ id: a.id, name: a.name })}>{soCortesia ? "Abrir" : "Responder"}</Button>
        </div>
      </div>;
    }
    if (!top) return null;
    const atraso = top.tipo === "atraso", resp = top.tipo === "resp";
    const mm = Math.floor(top.espera / 60), hh = mm >= 60 ? `${Math.floor(mm / 60)} h ${mm % 60} min` : `${mm} min`;
    return <div role="alert" className={cn("flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 px-4 py-3", atraso ? "animate-pulse border-red-400 bg-red-50" : resp ? "border-blue-300 bg-blue-50" : "border-emerald-400 bg-emerald-50")}>
      <div className="flex items-center gap-3">{resp ? <MessageCircle className="h-6 w-6 text-blue-700" /> : atraso ? <AlarmClock className="h-6 w-6 text-red-600" /> : <Phone className="h-6 w-6 text-emerald-700" />}
        <div><p className="text-base font-extrabold text-slate-900">{resp ? `${top.name} respondeu e está esperando` : atraso ? `Você se atrasou: ligue para ${top.name}` : `Novo lead: ligue para ${top.name}`}</p>
          <p className="text-sm text-slate-600">{resp ? `Respondeu há ${hh}` : `Chegou há ${hh}`}{alertas.length > 1 ? ` · mais ${alertas.length - 1} precisam de você` : ""}{esperandoTodos.length ? ` · ${esperandoTodos.length} esperando resposta` : ""}</p></div></div>
      <div className="flex items-center gap-2">
        {perm === "default" && <Button size="sm" variant="outline" className="h-9" onClick={() => Notification.requestPermission().then(setPerm)}><Bell className="mr-1 h-4 w-4" />Avisar também fora desta aba</Button>}
        <Button size="sm" className="h-9" onClick={() => abrirFicha({ id: top.id, name: top.name })}>{resp ? "Abrir e responder" : "Abrir e ligar"}</Button>
      </div>
    </div>;
  }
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
