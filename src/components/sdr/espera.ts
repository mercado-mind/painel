import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { montarFluxo } from "./fluxo";
import type { Row, SdrData } from "@/pages/ComercialSdr";

/** "Ok", "obrigado", "👍" e os botões de horário ("À tarde", "9h"): respostas curtas que o sistema já tratou ou que não pedem conversa. Nunca são escondidas: só ficam num grupo mais leve, porque podem ser a resposta a uma pergunta ("posso te ligar?"). */
export const ehCortesia = (t?: string | null) => !!t && t.trim().length <= 24 && /^(ok(ay)?|oks|blz|beleza|certo|combinado|obrigad[oa]s?|valeu|show|top|perfeito|tudo bem|t[aá] bom|t[aá] certo|de nada|tmj|pode ser agora|em \d horas?|\d{1,2}\s*h(\d{2})?|logo cedo|fim da (manh[ãa]|tarde)|[àa] tarde|mais tarde hoje|amanh[ãa]|👍|🙏|👌|✅)[\s.!,😀-🙏👍🙏👌✅]*$/iu.test(t.trim());
/** A nossa última mensagem pedia uma resposta? Então até um "ok" do lead é resposta de verdade. */
export const eraPergunta = (t?: string | null) => !!t && /\?|\b(posso|podemos|pode|quer|consigo|combinado|confirma|confirmar)\b/i.test(t);

export type Esp = { id: string; name: string; at: number; text: string | null; out: string | null; cortesia: boolean; importante: boolean };
export type AgendaItemMin = { id: number; lead_id: string; lead_name: string | null; at: string; status: string; conversa?: { direction: string | null; lastInboundAt: string | null; lastText?: string | null; lastOutText?: string | null; janelaAberta?: boolean } | null };
export type AgendaResp = { items: AgendaItemMin[]; vistos?: Record<string, string>; textos?: Record<string, { lastIn: string | null; lastInAt: string | null; lastOut: string | null }> };

export const useAgendaQuery = () => useQuery<AgendaResp>({ queryKey: ["sdr-agenda"], queryFn: () => apiRequest("/api/comercial/sdr/agenda", { noCache: true }) as Promise<AgendaResp>, refetchInterval: 30_000, retry: false, refetchOnWindowFocus: false });

/** Todos os leads que escreveram por último e ainda não foram respondidos por uma pessoa (e não foram marcados como "já vi"). Importantes primeiro, depois as cortesias. */
export function montarEspera(respondeu: ReturnType<typeof montarFluxo>["respondeu"], agenda: AgendaResp | undefined): Esp[] {
  const map = new Map<string, Esp>();
  const vistos = agenda?.vistos || {}, textos = agenda?.textos || {};
  const add = (id: string, name: string, at: number, textIn?: string | null, textOut?: string | null) => {
    if (!at || map.has(id)) return;
    if (vistos[id] && Date.parse(vistos[id]) >= at) return; // já vi
    const text = textIn ?? textos[id]?.lastIn ?? null, out = textOut ?? textos[id]?.lastOut ?? null;
    const cortesia = ehCortesia(text), importante = !cortesia || eraPergunta(out);
    map.set(id, { id, name, at, text, out, cortesia, importante });
  };
  for (const i of respondeu) { const at = Date.parse(i.chegou?.lastIn?.at || i.ctx?.lastAt || ""); if (i.ctx?.lastFrom === "lead" || i.chegou?.lastIn) add(i.id, i.name, at, i.chegou?.lastIn?.text, i.chegou?.lastOut?.text); }
  for (const i of agenda?.items || []) if (i.status === "agendada" && i.conversa?.direction === "lead" && i.conversa.lastInboundAt) add(i.lead_id, i.lead_name || "Lead", Date.parse(i.conversa.lastInboundAt), i.conversa.lastText, i.conversa.lastOutText);
  return [...map.values()].sort((a, b) => Number(b.importante) - Number(a.importante) || b.at - a.at);
}

/** Números para os selos das abas e do aviso global. */
export function useEspera(d: SdrData | undefined, rows: Row[]) {
  const q = useAgendaQuery();
  const respondeu = d ? montarFluxo(rows, d).respondeu : [];
  const lista = montarEspera(respondeu, q.data);
  const now = Date.now();
  const abertas = (q.data?.items || []).filter((i) => i.status === "agendada");
  const pendentesAgenda = abertas.filter((i) => Date.parse(i.at) < now + 24 * 3600_000 && Date.parse(i.at) > now - 24 * 3600_000 * 3).length;
  return { lista, importantes: lista.filter((e) => e.importante), cortesias: lista.filter((e) => !e.importante), pendentesAgenda, agenda: q.data };
}

/**
 * Minutos de EXPEDIENTE entre dois instantes (fim de semana e fora do horário não contam), para o Henrique não ver "atraso"
 * de um lead que escreveu sábado à noite. `dias` vem das Configurações ("seg a sex" etc.).
 */
export function minUteis(de: number, ate: number, ini: string, fim: string, dias: string): number {
  if (!(ate > de)) return 0;
  const toMin = (h: string) => { const [a, b] = h.split(":").map(Number); return (a || 0) * 60 + (b || 0); };
  const iniM = toMin(ini), fimM = toMin(fim), soUteis = /sexta/i.test(dias);
  const off = 3 * 3600_000; // Brasília
  let total = 0;
  let dia = Math.floor((de - off) / 86_400_000);
  const ultimo = Math.floor((ate - off) / 86_400_000);
  for (let k = 0; dia <= ultimo && k < 90; dia++, k++) {
    const w = new Date(dia * 86_400_000).getUTCDay();
    if (soUteis && (w === 0 || w === 6)) continue;
    const a = dia * 86_400_000 + off + iniM * 60_000, b = dia * 86_400_000 + off + fimM * 60_000;
    total += Math.max(0, Math.min(ate, b) - Math.max(de, a)) / 60_000;
  }
  return Math.round(total);
}
/** "12 min", "3 h", "2 d" em tempo de expediente (um dia = uma jornada). */
export function fmtUtil(min: number, ini = "08:00", fim = "18:00") {
  const toMin = (h: string) => { const [a, b] = h.split(":").map(Number); return (a || 0) * 60 + (b || 0); };
  const jornada = Math.max(60, toMin(fim) - toMin(ini));
  return min < 1 ? "agora" : min < 60 ? `${min} min` : min < jornada ? `${Math.floor(min / 60)} h` : `${Math.floor(min / jornada)} d`;
}
export const tempoUtil = (cfg: Record<string, any>, at: number, now = Date.now()) => fmtUtil(minUteis(at, now, cfg.ini, cfg.fim, cfg.dias), cfg.ini, cfg.fim);
/** "hoje 11:50", "ontem 09:10", "sáb. 08/11 19:20": o instante real, para não confundir quando o tempo de expediente é zero (fim de semana). */
export function quandoTxt(at: number, now = Date.now()) {
  const dia = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10);
  const hh = new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  if (dia(at) === dia(now)) return `hoje ${hh}`;
  if (dia(at) === dia(now - 86_400_000)) return `ontem ${hh}`;
  return `${new Date(at).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })} ${hh}`;
}
