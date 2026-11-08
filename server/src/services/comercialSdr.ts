/**
 * Operação SDR (Comercial › Operação SDR): fila do dia do Henrique, configurações e o loop Claude ↔ Henrique.
 * Tudo fica em crm_config (chave/valor), sem tabela nova. Nada aqui escreve no DataCrazy nem manda mensagem a lead.
 */
import { indexByLead, leadFacts, median, type Business, type Lead, type Message, type StageEvent } from "./comercialMetrics";

/** Consumo da API do Claude gravado pelo robô (lido pela API do painel, que não carrega o SDK). */
export const SDR_USAGE_KEY = "sdr_usage";
export const SDR_KEYS = { chegando: "sdr_chegando", msgs: "sdr_msgs", unlinked: "sdr_unlinked", learning: "sdr_learning", returned: "sdr_returned", activities: "sdr_activities", context: "sdr_context", fila: "sdr_fila", config: "sdr_config", history: "sdr_config_history", corrections: "sdr_corrections", results: "sdr_results", rounds: "sdr_rounds", flows: "sdr_flows" } as const;

export type SdrConfig = {
  fila: number; lig: number; reun: number; vendas: number; meta: number; super: number;
  ini: string; agora: string; fim: string; dias: string; aula: string; rot: string;
  speed: number; alerta: number; avisos: string; parado: number; cad: string; sumiu: number;
  teto: number; tetoal: number; tok: number; manual: number;
  apfluxo: string; apaprend: string; apsinal: string;
  ordem: string[]; grupos: Record<string, boolean>;
};

export const DEFAULT_SDR_CONFIG: SdrConfig = {
  fila: 20, lig: 20, reun: 1, vendas: 11, meta: 80000, super: 100000,
  ini: "08:00", agora: "08:15", fim: "17:30", dias: "Segunda a sexta", aula: "Quinta 14:00", rot: "07:36 · 09:45 · 16:05",
  speed: 3, alerta: 10, avisos: "30 e 5", parado: 3, cad: "1, 2, 3, 5, 7", sumiu: 1,
  teto: 500, tetoal: 80, tok: 30, manual: 12,
  apfluxo: "Kaue", apaprend: "Kaue", apsinal: "Automático, Henrique revisa",
  ordem: ["Horário combinado para hoje", "Respondeu e está sem retorno", "Lead novo do quiz (menos de 24 h)", "100k+", "Cadência D1 a D7, do mais antigo"],
  grupos: { "Grupo A": true, "100k+": true, "Grupo B": false, "Sem dado": false },
};

export const SDR_LABELS: Record<string, string> = {
  fila: "Leads na fila", lig: "Ligações por dia", reun: "Reuniões por dia", vendas: "Vendas no mês", meta: "Meta do mês", super: "Super meta",
  ini: "Início do expediente", agora: '"Agora" a partir de', fim: "Fim do expediente", dias: "Dias de trabalho", aula: "Aula da comunidade", rot: "Rodadas",
  speed: "Meta de 1º contato", alerta: "Alerta sem ligação", avisos: "Avisos", parado: "Lead parado", cad: "Cadência", sumiu: "Saída da lista",
  teto: "Teto de templates", tetoal: "Alerta do teto", tok: "Limite de tokens", manual: "Rodadas manuais",
  apfluxo: "Aprova fluxo", apaprend: "Aprova aprendizado", apsinal: "Sinal que move etapa", ordem: "Ordem da fila", grupos: "Grupos da fila",
};

const NUM_LIMITS: Record<string, [number, number]> = {
  fila: [5, 60], lig: [0, 200], reun: [0, 20], vendas: [0, 200], meta: [0, 10_000_000], super: [0, 10_000_000],
  speed: [1, 120], alerta: [1, 240], parado: [1, 60], sumiu: [0, 30], teto: [0, 100_000], tetoal: [10, 100], tok: [5, 500], manual: [0, 100],
};
const CHOICES: Record<string, string[]> = {
  dias: ["Segunda a sexta", "Segunda a sábado"],
  apfluxo: ["Kaue", "Pedro", "Kaue e Pedro"], apaprend: ["Kaue", "Pedro", "Kaue e Pedro"],
  apsinal: ["Automático, Henrique revisa", "Henrique confirma antes"],
};
/** Campos de texto validados por formato (vão para a rotina do Claude: nada de texto livre aqui). */
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const TEXT_FORMATS: Record<string, RegExp> = {
  ini: HORA, agora: HORA, fim: HORA,
  aula: /^(Segunda|Terça|Quarta|Quinta|Sexta|Sábado|Domingo) ([01]\d|2[0-3]):[0-5]\d$/,
  rot: /^([01]\d|2[0-3]):[0-5]\d( · ([01]\d|2[0-3]):[0-5]\d){0,5}$/,
  avisos: /^\d{1,3}( e \d{1,3})?$/,
  cad: /^\d{1,2}(, \d{1,2}){0,9}$/,
};
/** Campos que só admin pode mudar (R3 do parecer de segurança). */
export const ADMIN_ONLY_KEYS = ["apfluxo", "apaprend", "apsinal", "tok", "manual", "teto", "tetoal"]; // custo e aprovação: só admin

/** Valida e limpa a configuração enviada pela tela. Campo inválido mantém o valor anterior. */
export function cleanSdrConfig(input: any, base: SdrConfig = DEFAULT_SDR_CONFIG): SdrConfig {
  const out: SdrConfig = { ...base, ordem: [...base.ordem], grupos: { ...base.grupos } };
  const src = input && typeof input === "object" ? input : {};
  for (const [k, [min, max]] of Object.entries(NUM_LIMITS)) {
    if (src[k] === undefined) continue;
    const n = Number(src[k]);
    if (Number.isFinite(n) && n >= min && n <= max) (out as any)[k] = Math.round(n * 2) / 2;
  }
  for (const [k, opts] of Object.entries(CHOICES)) if (opts.includes(src[k])) (out as any)[k] = src[k];
  for (const [k, re] of Object.entries(TEXT_FORMATS)) if (typeof src[k] === "string" && re.test(src[k].trim())) (out as any)[k] = src[k].trim();
  if (Array.isArray(src.ordem)) {
    const known = new Set(DEFAULT_SDR_CONFIG.ordem);
    const ordem = src.ordem.filter((o: unknown) => typeof o === "string" && known.has(o));
    if (ordem.length === known.size && new Set(ordem).size === known.size) out.ordem = ordem;
  }
  if (src.grupos && typeof src.grupos === "object") for (const g of Object.keys(DEFAULT_SDR_CONFIG.grupos)) if (typeof src.grupos[g] === "boolean") out.grupos[g] = src.grupos[g];
  return out;
}

/** Lista o que mudou entre duas configurações, com o nome que aparece na tela. */
export function diffSdrConfig(a: SdrConfig, b: SdrConfig): string[] {
  const out: string[] = [];
  for (const k of Object.keys(SDR_LABELS)) {
    const x = (a as any)[k], y = (b as any)[k];
    if (JSON.stringify(x) === JSON.stringify(y)) continue;
    out.push(k === "ordem" || k === "grupos" ? SDR_LABELS[k] : `${SDR_LABELS[k]}: ${y}`);
  }
  return out;
}

/** Grupo do lead pela faixa de faturamento (texto curto: "10–30k", "Até 10k", "100k+"…). */
export function leadGroup(revenue: string | null | undefined): "100k+" | "Grupo A" | "Grupo B" | "Sem dado" {
  const r = String(revenue || "").toLowerCase();
  if (r.startsWith("100k")) return "100k+";
  if (/^(10|30|50)\D/.test(r)) return "Grupo A";
  if (r.startsWith("até") || r.includes("não fatura")) return "Grupo B";
  return "Sem dado";
}

type LeadExtra = { tags?: unknown; commercial?: unknown };
const tagNames = (l: LeadExtra) => (Array.isArray(l.tags) ? l.tags.map((t: any) => String(t?.name ?? t)) : []);
/** Campo "Faturamento" do formulário, como veio do DataCrazy (ex.: de_r$_10_mil_a_r$_30_mil). */
export function formRevenue(l: LeadExtra): string | null {
  const f = Array.isArray(l.commercial) ? (l.commercial as any[]).find((c) => /faturamento/i.test(String(c?.label || ""))) : null;
  return f?.value ? String(f.value) : null;
}
/** Quiz/formulário abandonado: não entra em nenhuma conta do Comercial (decisão do Kaue, 05/11). */
/** Lead interno do time (ex.: "BRIEFING HENRIQUE (interno)", tag Interno): fora de toda conta e lista. */
/** Lead interno ou de teste: "BRIEFING HENRIQUE (interno)", tag Interno, nome com "teste" ou telefone de um dígito só (11111111111). */
export const isInternalLead = (l: LeadExtra & { name?: string | null; phone_key?: string | null }) =>
  /\binterno\b|^briefing\b|\btest(e|es)?\b/i.test(String(l.name || "")) || tagNames(l).some((t) => /^interno$/i.test(t)) || /^(\d)\1{7,}$/.test(String(l.phone_key || ""));
export const isAbandoned = (l: LeadExtra) => tagNames(l).some((t) => /quiz n[aã]o conclu[ií]do|form(ul[aá]rio)? abandonado|quiz abandonado/i.test(t));
/** Lead de tráfego pago: tem campanha ou anúncio da Meta, ou a etiqueta de tráfego. */
export const isPaidLead = (l: LeadExtra & { campaign?: string | null; ad?: string | null }) => !!(l.campaign || l.ad) || tagNames(l).some((t) => /tr[aá]fego/i.test(t));

/** Peso do faturamento para a prioridade (maior = fatura mais). */
export function revenueTier(l: LeadExtra & { revenue?: string | null }): number {
  const f = (formRevenue(l) || l.revenue || "").toLowerCase().replace(/[_.\s]/g, "");
  if (/(acima)?(de)?r\$(300|500)/.test(f) || /^(acima)?(de)?r\$(300|500)/.test(f)) return 6;
  if (/^(acima)?(de)?r\$100/.test(f) || f.startsWith("100k")) return 5;
  if (/r\$(60|50)/.test(f) || f.startsWith("50")) return 4;
  if (/r\$30/.test(f) || f.startsWith("30")) return 3;
  if (/r\$10/.test(f) || f.startsWith("10")) return 2;
  if (/at[eé]r\$10|at[eé]10/.test(f)) return 1;
  return 0;
}

/** "de_r$_10_mil_a_r$_30_mil" → "R$ 10 mil a R$ 30 mil". */
export const prettyRevenue = (v: string) => v.replace(/_/g, " ").replace(/r\$/gi, "R$").replace(/^./, (c) => c.toUpperCase());
/**
 * Grupo do lead, na ordem de confiança: etiqueta que a rotina das 07:36 aplica no CRM (Grupo A, Presencial 100k+…),
 * depois o campo Faturamento do formulário e, por último, a coluna revenue do espelho (que está errada em parte dos leads).
 */
export function groupOf(l: LeadExtra & { revenue?: string | null }): "100k+" | "Grupo A" | "Grupo B" | "Sem dado" {
  const tags = tagNames(l).map((t) => t.toLowerCase());
  const f = (formRevenue(l) || "").toLowerCase().replace(/[_.\s]/g, "");
  const big = /^(acima)?(de)?r\$(100|300|500)(mil|000)/.test(f); // a faixa começa em R$ 100 mil ou mais
  if (tags.some((t) => t.includes("100k")) || big) return "100k+";
  if (tags.includes("grupo a")) return "Grupo A";
  if (tags.some((t) => t === "grupo b" || t === "grupo c")) return "Grupo B";
  if (f) {
    if (/^(de)?r\$(10|30|50|60)(mil|000)/.test(f)) return "Grupo A";
    if (/at[eé]r\$10|n[aã]ofatur|aindan[aã]o/.test(f)) return "Grupo B";
  }
  return leadGroup(l.revenue);
}

const QUEUE_STAGES = ["NOVO LEAD", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7"];
export type FilaItem = {
  leadId: string; businessId: string; name: string; revenue: string; group: string; ad: string | null; campaign: string | null;
  stage: string; fromStage: string | null; movedToday: boolean; createdAt: string; lastMovedAt: string | null; tags: string[];
  reason: string;
};

/**
 * Fila do dia: negócios abertos no funil Leads Tráfego (NOVO LEAD, D0–D7), só dos grupos ligados na configuração,
 * ordenados pela prioridade da configuração. Limite = cfg.fila.
 */
export function buildFila(leads: (Lead & { tags?: unknown })[], businesses: Business[], events: StageEvent[], cfg: SdrConfig, now = Date.now(), waiting?: Map<string, string>): FilaItem[] {
  const byLead = new Map(leads.map((l) => [String(l.id), l]));
  const dayStart = new Date(now - 3 * 3600_000); dayStart.setUTCHours(3, 0, 0, 0); // 00h de Brasília
  const todayIso = dayStart.toISOString();
  const lastEvent = new Map<string, StageEvent>();
  for (const e of events) if (e.observed_at >= todayIso && (!lastEvent.get(e.business_id) || e.observed_at > lastEvent.get(e.business_id)!.observed_at)) lastEvent.set(e.business_id, e);
  const rank = (key: string) => { const i = cfg.ordem.indexOf(key); return i < 0 ? 99 : i; };
  const items: (FilaItem & { _p: number; _t: number; _r: number })[] = [];
  // Um item por lead: com mais de um negócio aberto no funil, fica o que andou por último.
  const open = new Map<string, Business>();
  for (const b of businesses) {
    if (b.pipeline_name !== "Leads Tráfego" || b.status !== "in_process" || !QUEUE_STAGES.includes(b.stage_name ?? "")) continue;
    const k = String(b.lead_id), cur = open.get(k);
    if (!cur || String(b.last_moved_at ?? "") > String(cur.last_moved_at ?? "")) open.set(k, b);
  }
  for (const b of open.values()) {
    const l = byLead.get(String(b.lead_id)); if (!l || isInternalLead(l as any)) continue;
    const group = groupOf(l as any);
    if (!cfg.grupos[group]) continue;
    const ageH = (now - Date.parse(l.created_at)) / 3600_000;
    if (ageH < 24) continue; // menos de 24 h fica no bloco "Acabou de chegar", fora da lista do dia
    const ev = lastEvent.get(b.id);
    // Motivo (a ordem entre motivos vem das Configurações). Respondeu e espera há 2 h+ vem antes de tudo que é só cadência.
    let reason = "Cadência D1 a D7, do mais antigo";
    if (group === "100k+") reason = "100k+";
    if (ageH < 24 || b.stage_name === "NOVO LEAD") reason = "Lead novo do quiz (menos de 24 h)";
    const w = waiting?.get(String(l.id));
    if (w && now - Date.parse(w) > 2 * 3600_000) reason = "Respondeu e está sem retorno";
    const tags = tagNames(l as any).map((t) => t.slice(0, 40)).filter(Boolean).slice(0, 6);
    items.push({
      leadId: String(l.id), businessId: b.id, name: l.name || b.lead_name || "Sem nome", revenue: formRevenue(l as any) ? prettyRevenue(formRevenue(l as any)!) : l.revenue || "Não informado", group,
      ad: l.ad ?? null, campaign: l.campaign ?? null, stage: b.stage_name ?? "", fromStage: ev?.from_stage ?? null, movedToday: !!ev,
      createdAt: l.created_at, lastMovedAt: b.last_moved_at, tags, reason,
      _p: rank(reason), _t: Date.parse(l.created_at), _r: revenueTier(l as any),
    });
  }
  // Dentro de cada grupo de prioridade: quem fatura mais primeiro e, empatado, quem chegou por último (mais quente).
  // Dentro de cada motivo: quem fatura mais primeiro. Empatado: lead novo = o que chegou por último (mais quente);
  // cadência = o mais antigo (toque mais atrasado).
  items.sort((a, b) => a._p - b._p || b._r - a._r || (a.reason.startsWith("Lead novo") ? b._t - a._t : a._t - b._t));
  return items.slice(0, cfg.fila).map(({ _p, _t, _r, ...it }) => it);
}

export type SdrResult = "naoatendeu" | "atendeu" | "reuniao" | "perdido";
export const RESULTS: SdrResult[] = ["naoatendeu", "atendeu", "reuniao", "perdido"];
export const LIXO = "Lixo / não é lead";
export const LOSS_REASONS = [LIXO, "Sem caixa", "Fora do perfil", "Sumiu", "Decisor ausente", "Escolheu concorrente"];
export const ROUND_SCOPES: Record<string, string> = {
  geral: "Rodada completa", correcoes: "Só as correções do Henrique", cards: "Só cards (etapas e tags)", fila: "Só a fila do dia", metricas: "Só métricas e custos",
};
/** Sobre quem a rodada age. Padrão: os leads da fila de hoje (misturam Grupo A, 100k+…). */
export const ROUND_TARGETS: Record<string, string> = {
  fila: "os leads da fila de hoje", esperando: "quem espera nosso retorno", "grupo-a": "todo o Grupo A", "100k": "todos os 100k+", "grupo-b": "todo o Grupo B", base: "toda a base aberta",
};

/** Dia de Brasília (AAAA-MM-DD) para separar os resultados por dia. */
export const brDay = (now = Date.now()) => new Date(now - 3 * 3600_000).toISOString().slice(0, 10);

export type Round = {
  id: string; at: string; by: string; scope: string; target?: string; label: string; status: "pedido" | "andamento" | "pronta" | "erro" | "cancelada"; summary?: string;
  /** Preenchido por quem processa a rodada (robô no Mac): passo atual, % e quando pegou. */
  progress?: { step: string; pct: number; at: string }; pickedAt?: string; doneAt?: string;
};
/** Regras do botão Atualizar: uma rodada por vez, intervalo mínimo de 10 min, limite diário da configuração. */
export function canRequestRound(rounds: Round[], cfg: SdrConfig, now = Date.now()): { ok: true } | { ok: false; error: string } {
  const open = rounds.find((r) => (r.status === "pedido" || r.status === "andamento") && now - Date.parse(r.at) < 30 * 60_000);
  if (open) return { ok: false, error: "Já tem uma rodada em andamento." };
  const valid = rounds.filter((r) => r.status !== "cancelada"); // pedido cancelado não conta no intervalo nem no limite
  const last = valid.at(-1);
  if (last && now - Date.parse(last.at) < 10 * 60_000) return { ok: false, error: "Espere 10 minutos entre uma rodada e outra." };
  const today = brDay(now);
  const manualToday = valid.filter((r) => r.by !== "Automática" && brDay(Date.parse(r.at)) === today).length;
  if (manualToday >= cfg.manual) return { ok: false, error: "Limite de rodadas manuais de hoje atingido." };
  return { ok: true };
}

/** Mantém só as N entradas mais recentes de um mapa { id: { at } } (R4: chaves não crescem sem limite). */
export function pruneByAt<T extends { at: string }>(map: Record<string, T>, max: number): Record<string, T> {
  const entries = Object.entries(map);
  if (entries.length <= max) return map;
  return Object.fromEntries(entries.sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, max));
}

/* ---------- Números reais da Operação SDR (só o que o banco tem; nada estimado) ---------- */

const brIso = (ms: number) => new Date(ms - 3 * 3600_000).toISOString();
const dayOf = (iso: string) => brIso(Date.parse(iso)).slice(0, 10);
const hourOf = (iso: string) => Number(brIso(Date.parse(iso)).slice(11, 13));
const minOfDay = (iso: string) => { const t = brIso(Date.parse(iso)); return Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16)); };
const hm = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const pctOf = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);

export type SdrResultsByDay = Record<string, Record<string, { result: string; reason: string | null; at: string }>>;
export type SdrPeriodKey = "hoje" | "7d" | "mes";

/** Primeiro dia (Brasília) de cada período. */
export function periodStart(key: SdrPeriodKey, now = Date.now()): string {
  const today = brDay(now);
  if (key === "hoje") return today;
  if (key === "mes") return today.slice(0, 8) + "01";
  return brDay(now - 6 * 86_400_000);
}

/**
 * Funil, velocidade, conversas, placar e custos calculados do CRM espelhado (crm_*), dos registros do Henrique
 * (sdr_results) e do gasto Meta. O que não tem fonte fica null, nunca inventado.
 */
export function sdrMetrics(
  leads: Lead[], businesses: Business[], events: StageEvent[], messages: Message[], results: SdrResultsByDay,
  cfg: SdrConfig, spendMonth: number | null, now = Date.now(), metaNames: Record<string, string> = {},
) {
  const ix = indexByLead(businesses, events, messages);
  const facts = leads.map((l) => ({ l, f: leadFacts(l, ix) }));
  const today = brDay(now), yesterday = brDay(now - 86_400_000);
  const outByLead = new Map<string, string[]>();
  for (const m of messages) if (!m.inbound && m.lead_id) { const a = outByLead.get(m.lead_id) || []; a.push(m.created_at); outByLead.set(m.lead_id, a); }
  const resultsFrom = (since: string) => Object.entries(results).filter(([d]) => d >= since && d <= today).flatMap(([, v]) => Object.values(v));

  const funnel: Record<SdrPeriodKey, { label: string; count: number; detail?: string }[]> = {} as any;
  const periods = {} as Record<SdrPeriodKey, { from: string; to: string; days: number }>;
  const leadShort = (x: { l: Lead }) => String(x.l.name || "Sem nome").split(" ").slice(0, 2).join(" ");
  const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  /** De que mês é o lead de cada reunião ou venda (o funil pega leads do período, e o período de 7 dias pode cruzar o mês). */
  const byMonth = (xs: { l: Lead }[]) => {
    if (!xs.length) return undefined;
    const g = new Map<string, string[]>();
    for (const x of xs) { const k = dayOf(x.l.created_at).slice(0, 7); g.set(k, [...(g.get(k) || []), `${leadShort(x)}, ${dayOf(x.l.created_at).slice(8, 10)}/${dayOf(x.l.created_at).slice(5, 7)}`]); }
    return [...g.entries()].sort().map(([k, v]) => `${v.length} de lead de ${MES[Number(k.slice(5, 7)) - 1]}${k.slice(0, 7) === today.slice(0, 7) ? " (este mês)" : ""}: ${v.join("; ")}`).join(" · ");
  };
  for (const key of ["hoje", "7d", "mes"] as SdrPeriodKey[]) {
    const since = periodStart(key, now);
    const inP = (iso: string | null) => !!iso && dayOf(iso) >= since && dayOf(iso) <= today;
    const cohort = facts.filter((x) => inP(x.l.created_at));
    periods[key] = { from: since, to: today, days: Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${since}T12:00:00Z`)) / 86_400_000) + 1 };
    funnel[key] = [
      { label: "Leads novos (quiz)", count: cohort.length },
      { label: "Receberam mensagem", count: cohort.filter((x) => (outByLead.get(x.l.id) || []).some((t) => t >= x.l.created_at)).length },
      { label: "Responderam", count: cohort.filter((x) => x.f.responded).length },
      { label: "Ligação atendida", count: (() => { const ids = new Set(cohort.map((x) => x.l.id)); return new Set(Object.values(results).flatMap((day) => Object.entries(day)).filter(([id, r]) => ids.has(id) && r.reason !== LIXO && ["atendeu", "reuniao", "perdido"].includes(r.result)).map(([id]) => id)).size; })() },
      // Funil por coorte: só os leads que entraram no período, e até onde chegaram (em qualquer data).
      { label: "Reunião agendada", count: cohort.filter((x) => x.f.meetingAt).length, detail: byMonth(cohort.filter((x) => x.f.meetingAt)) },
      { label: "Venda", count: cohort.filter((x) => x.f.wonAt).length, detail: byMonth(cohort.filter((x) => x.f.wonAt)) },
    ];
  }

  // Velocidade: leads dos últimos 7 dias; expediente pelo horário configurado.
  const since7 = periodStart("7d", now);
  const recent = facts.filter((x) => dayOf(x.l.created_at) >= since7);
  const speedOf = (xs: typeof recent) => xs.map((x) => x.f.speedMinutes).filter((v): v is number => v !== null && v >= 0);
  const ini = hm(cfg.ini), fim = hm(cfg.fim);
  const inShift = (iso: string) => { const m = minOfDay(iso); return m >= ini && m <= fim; };
  const sIn = speedOf(recent.filter((x) => inShift(x.l.created_at))), sOut = speedOf(recent.filter((x) => !inShift(x.l.created_at))), sAll = speedOf(recent);
  const speed = {
    medianShift: median(sIn), medianOff: median(sOut), base: sAll.length,
    underTarget: pctOf(sAll.filter((s) => s <= cfg.speed).length, sAll.length),
    noContact: recent.filter((x) => !(outByLead.get(x.l.id) || []).some((t) => t >= x.l.created_at)).length,
  };

  // Conversas: estado de cada lead pela última mensagem; e mensagens por hora (lead × nós) nos últimos 7 dias.
  const closedByHenrique = new Set(Object.values(results).flatMap((day) => Object.entries(day).filter(([, r]) => r.result === "perdido").map(([id]) => id)));
  const awaitingUs = facts.filter((x) => x.f.state === "aguardando_nos" && x.f.waitingSince && !closedByHenrique.has(x.l.id) && !x.f.won)
    .map((x) => ({ leadId: x.l.id, name: x.l.name || "Sem nome", since: x.f.waitingSince as string }))
    .sort((a, b) => a.since.localeCompare(b.since));
  const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, inbound: 0, outbound: 0 }));
  for (const m of messages) if (!m.auto_site && dayOf(m.created_at) >= since7) { const r = byHour[hourOf(m.created_at)]; if (m.inbound) r.inbound++; else r.outbound++; }
  const conversations = {
    withConversation: recent.filter((x) => x.f.hasConversation).length, responded: recent.filter((x) => x.f.responded).length,
    awaitingLead3d: facts.filter((x) => x.f.state === "aguardando_lead" && x.f.waitingSince && now - Date.parse(x.f.waitingSince) > 3 * 86_400_000).length,
    awaitingUs: awaitingUs.slice(0, 30), awaitingUsTotal: awaitingUs.length, byHour: byHour.filter((r) => r.inbound || r.outbound),
  };

  // Placar do dia e do mês.
  const isCall = (r: { reason: string | null }) => r.reason !== LIXO; // descartar como lixo não é ligação
  const todayRes = Object.values(results[today] || {}).filter(isCall), yRes = Object.values(results[yesterday] || {}).filter(isCall);
  const count = (rs: { result: string }[], ...k: string[]) => rs.filter((r) => k.includes(r.result)).length;
  const monthStart = periodStart("mes", now);
  // Só leads que ENTRARAM no mês contam para reunião, venda e custo (lead de mês anterior fica fora).
  const cohortMonth = facts.filter((x) => dayOf(x.l.created_at) >= monthStart);
  const wonMonth = cohortMonth.filter((x) => x.f.wonAt && dayOf(x.f.wonAt) >= monthStart);
  const meetingsMonth = cohortMonth.filter((x) => x.f.meetingAt && dayOf(x.f.meetingAt) >= monthStart).length;
  // Todas as vendas fechadas no mês (pago e orgânico, lead de qualquer mês) e de onde cada uma veio.
  const allWonMonth = facts.filter((x) => x.f.wonAt && dayOf(x.f.wonAt) >= monthStart);
  const nameOf = (v: string | null | undefined) => (v ? metaNames[v] || v : null);
  const salesOrigin = allWonMonth.map((x) => {
    const l = x.l as Lead & LeadExtra & { source?: string | null };
    const paid = isPaidLead(l);
    const leadThisMonth = dayOf(l.created_at) >= monthStart;
    return {
      leadId: l.id, name: l.name || "Sem nome", value: Number(x.f.wonValue || 0), wonAt: x.f.wonAt as string, leadAt: l.created_at,
      kind: !paid ? "organico" : leadThisMonth ? "pago-mes" : "pago-anterior",
      campaign: nameOf(l.campaign), ad: nameOf(l.ad), source: l.source ?? null, tags: tagNames(l).slice(0, 6),
      days: Math.max(0, Math.round((Date.parse(x.f.wonAt as string) - Date.parse(l.created_at)) / 86_400_000)),
    };
  }).sort((a, b) => b.wonAt.localeCompare(a.wonAt));
  const sumKind = (k: string) => ({ n: salesOrigin.filter((v) => v.kind === k).length, value: salesOrigin.filter((v) => v.kind === k).reduce((s, v) => s + v.value, 0) });
  const salesByKind = { "pago-mes": sumKind("pago-mes"), "pago-anterior": sumKind("pago-anterior"), organico: sumKind("organico") };
  const score = {
    calls: todayRes.length, answered: count(todayRes, "atendeu", "reuniao", "perdido"), meetings: count(todayRes, "reuniao"),
    yesterday: { calls: yRes.length, answered: count(yRes, "atendeu", "reuniao", "perdido"), meetings: count(yRes, "reuniao"), lost: count(yRes, "perdido") },
    wonMonth: allWonMonth.length, wonMonthValue: allWonMonth.reduce((s, x) => s + Number(x.f.wonValue || 0), 0), meetingsMonth,
  };

  // Custos: gasto Meta do mês sobre os leads de TRÁFEGO que entraram no mês (lead de outro mês fica fora; quiz abandonado já saiu antes).
  const traffic = cohortMonth.filter((x) => isPaidLead(x.l as any));
  const tMeetings = traffic.filter((x) => x.f.meetingAt && dayOf(x.f.meetingAt) >= monthStart).length;
  const tWon = traffic.filter((x) => x.f.wonAt && dayOf(x.f.wonAt) >= monthStart);
  const older = allWonMonth.filter((x) => dayOf(x.l.created_at) < monthStart);
  const costs = {
    spendMonth, leadsMonth: traffic.length, meetingsMonth: tMeetings, wonMonth: tWon.length, wonMonthValue: tWon.reduce((s, x) => s + Number(x.f.wonValue || 0), 0),
    perLead: spendMonth != null && traffic.length ? Math.round((spendMonth / traffic.length) * 100) / 100 : null,
    perMeeting: spendMonth != null && tMeetings ? Math.round(spendMonth / tMeetings) : null,
    perSale: spendMonth != null && tWon.length ? Math.round(spendMonth / tWon.length) : null,
    leadToMeeting: pctOf(tMeetings, traffic.length), meetingToSale: pctOf(tWon.length, tMeetings),
    olderWon: older.length, olderWonValue: older.reduce((s, x) => s + Number(x.f.wonValue || 0), 0),
    templates: null as number | null, routines: null as number | null,
  };

  // Perdas registradas pelo Henrique (motivo obrigatório) no mês.
  const lossMap = new Map<string, number>();
  for (const r of resultsFrom(monthStart)) if (r.result === "perdido" && r.reason) lossMap.set(r.reason, (lossMap.get(r.reason) || 0) + 1);
  const losses = [...lossMap.entries()].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n);

  return { funnel, periods, speed, conversations, score, costs, losses, salesOrigin, salesByKind, activity: sdrActivity(messages, now), hours: bestHours(messages, now) };
}

/** Lista do dia fixada por uma rodada: guarda os itens na ordem em que foram escolhidos. */
export type FilaSnapshot = { day: string; at: string; roundId: string; size: number; items: FilaItem[]; fromRoutine?: number; frozenAt?: string };

/**
 * Fila mostrada na tela: se houver lista fixada hoje, ela manda (mesma ordem e tamanho até a próxima rodada),
 * com etapa e "mudou hoje" atualizados do CRM. Sem lista fixada, a fila é calculada na hora.
 */
export function filaForToday(snapshot: FilaSnapshot | null, leads: Lead[], businesses: Business[], events: StageEvent[], cfg: SdrConfig, now = Date.now(), waiting?: Map<string, string>): { items: FilaItem[]; fixedAt: string | null } {
  if (!snapshot || snapshot.day !== brDay(now)) return { items: buildFila(leads, businesses, events, cfg, now, waiting), fixedAt: null };
  const live = new Map(buildFila(leads, businesses, events, { ...cfg, fila: 10_000, grupos: { "Grupo A": true, "100k+": true, "Grupo B": true, "Sem dado": true } }, now).map((f) => [f.leadId, f]));
  const lastBiz = new Map<string, Business>();
  for (const b of businesses) if (b.lead_id && (!lastBiz.get(b.lead_id) || String(b.last_moved_at) > String(lastBiz.get(b.lead_id)!.last_moved_at))) lastBiz.set(b.lead_id, b);
  const items = snapshot.items.map((it) => live.get(it.leadId) || { ...it, stage: lastBiz.get(it.leadId)?.stage_name || it.stage, movedToday: false, reason: it.reason });
  return { items, fixedAt: snapshot.at };
}

/** Situação do lead no CRM, olhando todos os negócios dele (qualquer funil): venda > perdido > reunião. */
export function crmStatusByLead(businesses: Business[]): Map<string, { status: "venda" | "reuniao" | "perdido"; stage: string; at: string | null }> {
  const MEETING = ["Reunião agendada", "Proposta enviada"];
  const rank = { venda: 3, perdido: 2, reuniao: 1 } as const;
  const out = new Map<string, { status: "venda" | "reuniao" | "perdido"; stage: string; at: string | null }>();
  for (const b of businesses) {
    if (!b.lead_id) continue;
    const st = b.status === "won" ? "venda" : b.status === "lost" || b.stage_name === "Perdido" ? "perdido" : MEETING.includes(b.stage_name || "") ? "reuniao" : null;
    if (!st) continue;
    const cur = out.get(b.lead_id);
    if (!cur || rank[st] > rank[cur.status]) out.set(b.lead_id, { status: st, stage: b.stage_name || "", at: b.last_moved_at });
  }
  return out;
}

/** Monta itens da fila para leads escolhidos (ex.: a lista da rotina), em qualquer funil, na ordem dada. */
export function itemsForLeads(ids: string[], leads: (Lead & { tags?: unknown })[], businesses: Business[], events: StageEvent[], reason: string, now = Date.now()): FilaItem[] {
  const byLead = new Map(leads.map((l) => [String(l.id), l]));
  const dayStart = new Date(now - 3 * 3600_000); dayStart.setUTCHours(3, 0, 0, 0);
  const todayIso = dayStart.toISOString();
  const out: FilaItem[] = [];
  for (const id of ids) {
    const l = byLead.get(id); if (!l) continue;
    const deals = businesses.filter((b) => b.lead_id === id);
    const b = deals.find((x) => x.pipeline_name === "Leads Tráfego" && x.status === "in_process")
      || deals.sort((x, y) => String(y.last_moved_at).localeCompare(String(x.last_moved_at)))[0];
    const ev = b ? events.filter((e) => e.business_id === b.id && e.observed_at >= todayIso).sort((x, y) => y.observed_at.localeCompare(x.observed_at))[0] : undefined;
    const fr = formRevenue(l as any);
    out.push({
      leadId: id, businessId: b?.id || "", name: l.name || b?.lead_name || "Sem nome", revenue: fr ? prettyRevenue(fr) : l.revenue || "Não informado",
      group: groupOf(l as any), ad: l.ad ?? null, campaign: l.campaign ?? null, stage: b?.stage_name || "—", fromStage: ev?.from_stage ?? null,
      movedToday: !!ev, createdAt: l.created_at, lastMovedAt: b?.last_moved_at ?? null,
      tags: (Array.isArray((l as any).tags) ? (l as any).tags : []).map((t: any) => String(t?.name ?? t).slice(0, 40)).filter(Boolean).slice(0, 6), reason,
    });
  }
  return out;
}

const DAY_STAGES = ["Reunião agendada", "Proposta enviada", "Fechado", "No-show"];
/** Reuniões, propostas e fechamentos que aconteceram hoje (caminho do closer), com a origem do lead. */
export function closerToday(leads: Lead[], businesses: Business[], events: StageEvent[], now = Date.now()) {
  const day = brDay(now);
  const byLead = new Map(leads.map((l) => [String(l.id), l]));
  const bizById = new Map(businesses.map((b) => [b.id, b]));
  const last = new Map<string, StageEvent>();
  for (const e of events) {
    if (!e.lead_id || !e.to_stage || !DAY_STAGES.includes(e.to_stage) || brDay(Date.parse(e.observed_at)) !== day) continue;
    const cur = last.get(e.lead_id);
    if (!cur || e.observed_at > cur.observed_at) last.set(e.lead_id, e);
  }
  return [...last.values()].map((e) => {
    const l = byLead.get(e.lead_id!) as any, b = bizById.get(e.business_id);
    return {
      leadId: e.lead_id!, name: l?.name || b?.lead_name || "Sem nome", from: e.from_stage, to: e.to_stage!, at: e.observed_at,
      won: b?.status === "won" || e.to_stage === "Fechado", value: b?.status === "won" ? Number(b?.total || 0) : null,
      campaign: l?.campaign ?? null, ad: l?.ad ?? null, createdAt: l?.created_at ?? null, group: l ? groupOf(l) : "Sem dado",
    };
  }).sort((a, b) => b.at.localeCompare(a.at));
}

const CADENCE_STAGES = ["NOVO LEAD", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7"];
/**
 * Resposta por toque: para cada etapa da cadência, quantos leads entraram nela no período, quantos responderam
 * enquanto estavam nela (mensagem do lead entre a entrada e a saída) e quantos saíram dela direto para reunião.
 */
export function responseByStage(businesses: Business[], events: StageEvent[], messages: Message[], since: string, now = Date.now(), untilDay?: string) {
  const inbound = new Map<string, string[]>();
  for (const m of messages) if (m.inbound && !m.auto_site && m.lead_id) { const a = inbound.get(m.lead_id) || []; a.push(m.created_at); inbound.set(m.lead_id, a); }
  const byBiz = new Map<string, StageEvent[]>();
  for (const e of events) { const a = byBiz.get(e.business_id) || []; a.push(e); byBiz.set(e.business_id, a); }
  const rows = new Map<string, { stage: string; entered: number; responded: number; toMeeting: number }>();
  for (const [, evs] of byBiz) {
    evs.sort((a, b) => a.observed_at.localeCompare(b.observed_at));
    evs.forEach((e, i) => {
      if (!e.to_stage || !CADENCE_STAGES.includes(e.to_stage) || dayOf(e.observed_at) < since || (untilDay && dayOf(e.observed_at) > untilDay) || !e.lead_id) return;
      const out = evs[i + 1];
      const until = out?.observed_at || new Date(now).toISOString();
      const r = rows.get(e.to_stage) || { stage: e.to_stage, entered: 0, responded: 0, toMeeting: 0 };
      r.entered++;
      if ((inbound.get(e.lead_id) || []).some((t) => t >= e.observed_at && t <= until)) r.responded++;
      if (out?.to_stage && ["Reunião agendada", "Proposta enviada", "Fechado"].includes(out.to_stage)) r.toMeeting++;
      rows.set(e.to_stage, r);
    });
  }
  return CADENCE_STAGES.map((s) => rows.get(s)).filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => ({ ...r, responseRate: r.entered ? Math.round((r.responded / r.entered) * 1000) / 10 : null }));
}

/**
 * Números de um intervalo de datas (Brasília, de `from` a `to`, inclusivos) para a aba Automações: tudo segue o mesmo filtro.
 * Funil e velocidade: leads que ENTRARAM no intervalo (até onde chegaram, em qualquer data). Resposta por toque: entradas
 * nas etapas dentro do intervalo. Perdas e ligações: resultados marcados no intervalo. Mensagens por hora: enviadas no intervalo.
 */
export function periodMetrics(leads: Lead[], businesses: Business[], events: StageEvent[], messages: Message[], results: SdrResultsByDay, cfg: SdrConfig, from: string, to: string, now = Date.now()) {
  const ix = indexByLead(businesses, events, messages);
  const inP = (iso: string | null | undefined) => !!iso && dayOf(iso) >= from && dayOf(iso) <= to;
  const facts = leads.filter((l) => inP(l.created_at)).map((l) => ({ l, f: leadFacts(l, ix) }));
  const outByLead = new Map<string, string[]>();
  for (const m of messages) if (!m.inbound && m.lead_id) { const a = outByLead.get(m.lead_id) || []; a.push(m.created_at); outByLead.set(m.lead_id, a); }
  const res = Object.entries(results).filter(([d]) => d >= from && d <= to).flatMap(([, v]) => Object.entries(v));
  const ids = new Set(facts.map((x) => x.l.id));
  const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const curMonth = brDay(now).slice(0, 7);
  const byMonth = (xs: typeof facts) => {
    if (!xs.length) return undefined;
    const g = new Map<string, string[]>();
    for (const x of xs) { const d = dayOf(x.l.created_at), k = d.slice(0, 7); g.set(k, [...(g.get(k) || []), `${String(x.l.name || "Sem nome").split(" ").slice(0, 2).join(" ")}, ${d.slice(8, 10)}/${d.slice(5, 7)}`]); }
    return [...g.entries()].sort().map(([k, v]) => `${v.length} de lead de ${MES[Number(k.slice(5, 7)) - 1]}${k === curMonth ? " (este mês)" : ""}: ${v.join("; ")}`).join(" · ");
  };
  const meet = facts.filter((x) => x.f.meetingAt), won = facts.filter((x) => x.f.wonAt);
  const funnel = [
    { label: "Leads novos (quiz)", count: facts.length },
    { label: "Receberam mensagem", count: facts.filter((x) => (outByLead.get(x.l.id) || []).some((t) => t >= x.l.created_at)).length },
    { label: "Responderam", count: facts.filter((x) => x.f.responded).length },
    { label: "Ligação atendida", count: new Set(Object.values(results).flatMap((day) => Object.entries(day)).filter(([id, r]) => ids.has(id) && r.reason !== LIXO && ["atendeu", "reuniao", "perdido"].includes(r.result)).map(([id]) => id)).size },
    { label: "Reunião agendada", count: meet.length, detail: byMonth(meet) },
    { label: "Venda", count: won.length, detail: byMonth(won) },
  ];
  const ini = hm(cfg.ini), fim = hm(cfg.fim);
  const inShift = (iso: string) => { const m = minOfDay(iso); return m >= ini && m <= fim; };
  const sp = (xs: typeof facts) => xs.map((x) => x.f.speedMinutes).filter((v): v is number => v !== null && v >= 0);
  const sAll = sp(facts);
  const speed = {
    medianShift: median(sp(facts.filter((x) => inShift(x.l.created_at)))), medianOff: median(sp(facts.filter((x) => !inShift(x.l.created_at)))),
    base: sAll.length, underTarget: pctOf(sAll.filter((v) => v <= cfg.speed).length, sAll.length),
    noContact: facts.filter((x) => !(outByLead.get(x.l.id) || []).some((t) => t >= x.l.created_at)).length,
  };
  const lossMap = new Map<string, number>();
  for (const [, r] of res) if (r.result === "perdido" && r.reason) lossMap.set(r.reason, (lossMap.get(r.reason) || 0) + 1);
  const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, inbound: 0, outbound: 0 }));
  for (const m of messages) if (!m.auto_site && inP(m.created_at)) { const r = byHour[hourOf(m.created_at)]; if (m.inbound) r.inbound++; else r.outbound++; }
  const days = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;
  return {
    period: { from, to, days }, funnel, speed,
    touch: responseByStage(businesses, events, messages, from, now, to),
    losses: [...lossMap.entries()].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n),
    calls: { total: res.filter(([, r]) => r.reason !== LIXO).length, atendeu: res.filter(([, r]) => ["atendeu", "reuniao"].includes(r.result)).length },
    byHour: byHour.filter((r) => r.inbound || r.outbound),
  };
}

/** Conversas para a aba Conversas: uma linha por lead com conversa nos últimos 30 dias. */
export function conversationList(leads: Lead[], businesses: Business[], messages: Message[], now = Date.now()) {
  const since = new Date(now - 30 * 86_400_000).toISOString();
  const today = brDay(now);
  const byLead = new Map<string, Message[]>();
  for (const m of messages) if (m.lead_id && m.created_at >= since && !m.auto_site) { const a = byLead.get(m.lead_id) || []; a.push(m); byLead.set(m.lead_id, a); }
  const leadById = new Map(leads.map((l) => [String(l.id), l]));
  const stageOf = new Map<string, string>();
  for (const b of [...businesses].sort((a, c) => String(a.last_moved_at).localeCompare(String(c.last_moved_at)))) if (b.lead_id) stageOf.set(b.lead_id, b.stage_name || "—");
  const out = [];
  for (const [id, ms] of byLead) {
    const l = leadById.get(id); if (!l) continue;
    ms.sort((a, b) => a.created_at.localeCompare(b.created_at));
    const last = ms[ms.length - 1];
    let waitingSince: string | null = null;
    if (last.inbound) for (let i = ms.length - 1; i >= 0 && ms[i].inbound; i--) waitingSince = ms[i].created_at;
    const todayMs = ms.filter((m) => brDay(Date.parse(m.created_at)) === today);
    out.push({
      leadId: id, name: l.name || "Sem nome", stage: stageOf.get(id) || "—", group: groupOf(l as any), createdAt: l.created_at,
      lastAt: last.created_at, lastFrom: last.inbound ? "lead" as const : "nos" as const, waitingSince,
      inToday: todayMs.filter((m) => m.inbound).length, outToday: todayMs.filter((m) => !m.inbound).length, total: ms.length,
      responded: ms.some((m) => m.inbound),
    });
  }
  return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt)).slice(0, 400);
}

/** Sinais e objeções lidos pela IA em todos os leads (visões guardadas), agrupados. */
export function signalsSummary(context: Record<string, { ctx?: { sinais: { sinal: string; evidencia: string }[] } }>, names: Map<string, string>) {
  const groups = new Map<string, { sinal: string; n: number; leads: string[] }>();
  for (const [id, c] of Object.entries(context)) for (const s of c.ctx?.sinais || []) {
    const k = s.sinal.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\(.*?\)/g, "").trim().slice(0, 40);
    const g = groups.get(k) || { sinal: s.sinal.replace(/\(.*?\)/g, "").trim(), n: 0, leads: [] };
    g.n++; if (g.leads.length < 5) g.leads.push(names.get(id) || "lead");
    groups.set(k, g);
  }
  return [...groups.values()].sort((a, b) => b.n - a.n).slice(0, 12);
}

/**
 * Atividade do Henrique no WhatsApp, só com leads (conversas de cliente, time e número sem cadastro ficam fora):
 * por dia, mensagens enviadas, leads chamados, leads chamados pela 1ª vez, mensagens recebidas e leads que responderam.
 */
export function sdrActivity(messages: Message[], now = Date.now(), days = 7) {
  const firstOut = new Map<string, string>();
  for (const m of messages) if (!m.inbound && m.lead_id && (!firstOut.get(m.lead_id) || m.created_at < firstOut.get(m.lead_id)!)) firstOut.set(m.lead_id, m.created_at);
  const out: { day: string; sent: number; leadsMessaged: number; newLeads: number; received: number; leadsReplied: number; leadIds: string[] }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = brDay(now - i * 86_400_000);
    const ms = messages.filter((m) => m.lead_id && !m.auto_site && brDay(Date.parse(m.created_at)) === day);
    const sentTo = new Set(ms.filter((m) => !m.inbound && !m.auto_msg).map((m) => m.lead_id!));
    out.push({
      day, sent: ms.filter((m) => !m.inbound).length, leadsMessaged: sentTo.size,
      newLeads: [...sentTo].filter((id) => brDay(Date.parse(firstOut.get(id)!)) === day).length,
      received: ms.filter((m) => m.inbound).length, leadsReplied: new Set(ms.filter((m) => m.inbound).map((m) => m.lead_id!)).size,
      leadIds: [...sentTo],
    });
  }
  return out;
}

/**
 * Melhores horários (14 dias): para cada hora em que mandamos mensagem, quantos leads responderam em até 2 h.
 * Conta por lead e hora (várias mensagens seguidas para o mesmo lead na mesma hora valem uma).
 */
export function bestHours(messages: Message[], now = Date.now()) {
  const since = new Date(now - 14 * 86_400_000).toISOString();
  const inbound = new Map<string, string[]>();
  for (const m of messages) if (m.inbound && !m.auto_site && m.lead_id && m.created_at >= since) { const a = inbound.get(m.lead_id) || []; a.push(m.created_at); inbound.set(m.lead_id, a); }
  const seen = new Set<string>();
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, sent: 0, replied: 0, leadMsgs: 0 }));
  for (const m of messages) {
    if (!m.lead_id || m.created_at < since || m.auto_site) continue;
    const h = Number(new Date(Date.parse(m.created_at) - 3 * 3600_000).toISOString().slice(11, 13));
    if (m.inbound) { hours[h].leadMsgs++; continue; }
    const key = `${m.lead_id}|${m.created_at.slice(0, 13)}`;
    if (seen.has(key)) continue; seen.add(key);
    hours[h].sent++;
    const limit = new Date(Date.parse(m.created_at) + 2 * 3600_000).toISOString();
    if ((inbound.get(m.lead_id) || []).some((t) => t > m.created_at && t <= limit)) hours[h].replied++;
  }
  const rows = hours.filter((r) => r.sent || r.leadMsgs).map((r) => ({ ...r, rate: r.sent ? Math.round((r.replied / r.sent) * 1000) / 10 : null }));
  const best = rows.filter((r) => r.sent >= 5).sort((a, b) => (b.rate || 0) - (a.rate || 0)).slice(0, 3);
  return { rows, best };
}

/** Lead → desde quando ele espera nosso retorno (a última mensagem foi dele). */
export function waitingMap(messages: Message[]): Map<string, string> {
  const last = new Map<string, Message>();
  for (const m of messages) if (m.lead_id && !m.auto_site && (!last.get(m.lead_id) || m.created_at > last.get(m.lead_id)!.created_at)) last.set(m.lead_id, m);
  const out = new Map<string, string>();
  for (const [id, m] of last) if (m.inbound) out.set(id, m.created_at);
  return out;
}

/** Taxas dos últimos 14 dias para a conta de ritmo: contato→atendeu, atendeu→reunião (cliques do Henrique) e reunião→venda (CRM). */
export function rates14(results: SdrResultsByDay, leads: Lead[], businesses: Business[], events: StageEvent[], messages: Message[], now = Date.now()) {
  const since = brDay(now - 13 * 86_400_000);
  const res = Object.entries(results).filter(([d]) => d >= since).flatMap(([, v]) => Object.values(v)).filter((r) => r.reason !== LIXO);
  const called = res.length, answered = res.filter((r) => ["atendeu", "reuniao", "perdido"].includes(r.result)).length, meet = res.filter((r) => r.result === "reuniao").length;
  const ix = indexByLead(businesses, events, []);
  const facts = leads.map((l) => leadFacts(l, ix));
  const sinceIso = new Date(now - 60 * 86_400_000).toISOString();
  const meetings60 = facts.filter((f) => f.meetingAt && f.meetingAt >= sinceIso).length;
  const won60 = facts.filter((f) => f.wonAt && f.wonAt >= sinceIso && f.meetingAt).length;
  const contacted14 = new Set(messages.filter((m) => !m.inbound && m.lead_id && m.created_at >= new Date(now - 14 * 86_400_000).toISOString()).map((m) => m.lead_id)).size;
  return {
    contactToAnswer: called >= 10 ? Math.round((answered / called) * 1000) / 10 : null,
    answerToMeeting: answered >= 5 ? Math.round((meet / answered) * 1000) / 10 : null,
    meetingToSale: meetings60 >= 3 ? Math.round((won60 / meetings60) * 1000) / 10 : null,
    base: { called, answered, meet, meetings60, won60, contacted14 },
  };
}

/* ---------- Aprovação do dia: o que vai mudar no card de cada lead (o Henrique só revisa e aprova) ---------- */

/** Etapas no DataCrazy (IDs lidos da API em 05/11/2026). */
/** Etapas da cadência do funil SDR (Leads Tráfego): só daqui a aprovação move. */
export const SDR_CADENCE_STAGE_IDS = ["517ea189-0e1d-4ac9-9075-a4ee491e4bf8", "107e933c-f066-4552-97cc-bdb183659c9f", "6a1c81b5-ab6a-4243-b77c-eca911a9d01b", "c77ba3c5-9bc5-4fc5-8c4f-536cd4a1b6d4",
  "f80fb442-d705-4b7d-ad24-cdbe0ffcaccb", "ca20d3bc-85e3-4296-9c18-d65ab8e21335", "b6fb284c-9108-4d67-a653-50d8c77051a0", "ddffa4fd-2b94-459b-af87-7d450241cb13", "9c4931dd-708f-43a3-a6d2-81abaf501f91"];
export const STAGE_IDS: Record<string, string> = {
  "NOVO LEAD": "517ea189-0e1d-4ac9-9075-a4ee491e4bf8", D0: "107e933c-f066-4552-97cc-bdb183659c9f", D1: "6a1c81b5-ab6a-4243-b77c-eca911a9d01b",
  D2: "c77ba3c5-9bc5-4fc5-8c4f-536cd4a1b6d4", D3: "f80fb442-d705-4b7d-ad24-cdbe0ffcaccb", D4: "ca20d3bc-85e3-4296-9c18-d65ab8e21335",
  D5: "b6fb284c-9108-4d67-a653-50d8c77051a0", D6: "ddffa4fd-2b94-459b-af87-7d450241cb13", D7: "9c4931dd-708f-43a3-a6d2-81abaf501f91",
  "NÃO RESPONDEU": "82e9cd6c-27bf-4d5c-8c3a-3d01a00e4ce2", "Reunião agendada": "5898ef1a-337d-49f2-945c-ad22e2f8aa74", Perdido: "926744f2-4093-489f-a3c9-e49100bd4469",
};
const NEXT_STAGE: Record<string, string> = { "NOVO LEAD": "D1", D0: "D1", D1: "D2", D2: "D3", D3: "D4", D4: "D5", D5: "D6", D6: "D7", D7: "NÃO RESPONDEU" };

export type Approval = {
  from: string; to: string | null; tags: string[]; note: string; why: string;
  missing: string | null; // o que falta o Henrique fazer antes de aprovar
};

/**
 * Proposta do dia para um lead da lista, pela mesma regra das rotinas (e sem IA):
 * - reunião marcada → "Reunião agendada"; perdido → "Perdido" (com o motivo);
 * - respondeu (mensagem do lead depois que entrou na etapa) → fica na etapa, tag "Respondeu";
 * - contato feito e sem resposta (não atendeu, ligação concluída ou mensagem nossa hoje) → próxima etapa da cadência;
 * - sem contato hoje → nada a aprovar: falta fazer o contato.
 */
export function proposeApproval(i: {
  stage: string; result?: { result: string; reason: string | null } | null; respondedSinceStage: boolean; contactedToday: boolean; crmStatus?: string | null;
}): Approval {
  const from = i.stage, r = i.result?.result, why = (s: string) => s;
  if (i.crmStatus === "venda") return { from, to: null, tags: [], note: "", why: "Venda no CRM", missing: null };
  // Reunião ou perda já registradas em outro negócio do lead (ex.: com o closer): a cadência não anda por aqui.
  if (!r && (i.crmStatus === "reuniao" || i.crmStatus === "perdido")) return { from, to: null, tags: [], note: "", why: `Já está em ${i.crmStatus === "reuniao" ? "reunião" : "perdido"} no CRM`, missing: null };
  if (r === "reuniao") return { from, to: from === "Reunião agendada" ? null : "Reunião agendada", tags: ["Ligação agendada"], note: "Reunião marcada", why: why("Você marcou: reunião"), missing: null };
  if (r === "perdido") return { from, to: from === "Perdido" ? null : "Perdido", tags: [], note: `Perdido · motivo: ${i.result?.reason || "—"}`, why: why(`Você marcou: perdido (${i.result?.reason || "sem motivo"})`), missing: i.result?.reason ? null : "Escolha o motivo da perda" };
  if (i.respondedSinceStage) return { from, to: null, tags: ["Respondeu"], note: r === "atendeu" ? "Atendeu a ligação; conversa em andamento" : "Respondeu; conversa em andamento", why: "O lead respondeu: fica na etapa e você segue a conversa", missing: null };
  if (r === "atendeu") return { from, to: null, tags: [], note: "Atendeu a ligação", why: "Você marcou: atendeu. Fica na etapa", missing: null };
  if (r === "naoatendeu" || i.contactedToday) {
    const to = NEXT_STAGE[from] || null;
    return { from, to, tags: [], note: r === "naoatendeu" ? "Não atendeu" : "Contato feito, sem resposta", why: to ? `Sem resposta: vai para ${to}, que é o toque do próximo dia` : "Sem próxima etapa na cadência", missing: null };
  }
  return { from, to: null, tags: [], note: "", why: "", missing: "Faça o contato e marque o resultado" };
}
