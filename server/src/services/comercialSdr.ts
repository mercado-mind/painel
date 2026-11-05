/**
 * Operação SDR (Comercial › Operação SDR): fila do dia do Henrique, configurações e o loop Claude ↔ Henrique.
 * Tudo fica em crm_config (chave/valor), sem tabela nova. Nada aqui escreve no DataCrazy nem manda mensagem a lead.
 */
import type { Business, Lead, StageEvent } from "./comercialMetrics";

export const SDR_KEYS = { config: "sdr_config", history: "sdr_config_history", corrections: "sdr_corrections", results: "sdr_results", rounds: "sdr_rounds", toggles: "sdr_toggles" } as const;

export type SdrConfig = {
  fila: number; lig: number; reun: number; vendas: number; meta: number; super: number;
  ini: string; agora: string; fim: string; dias: string; aula: string; rot: string;
  speed: number; alerta: number; avisos: string; parado: number; cad: string; sumiu: number;
  teto: number; tetoal: number; tok: number; manual: number;
  apfluxo: string; apaprend: string; apsinal: string;
  ordem: string[]; grupos: Record<string, boolean>;
};

export const DEFAULT_SDR_CONFIG: SdrConfig = {
  fila: 20, lig: 20, reun: 1, vendas: 5, meta: 80000, super: 100000,
  ini: "08:00", agora: "08:15", fim: "17:30", dias: "Segunda a sexta", aula: "Quinta 14:00", rot: "07:36 · 09:45 · 16:05",
  speed: 3, alerta: 10, avisos: "30 e 5", parado: 3, cad: "1, 2, 3, 5, 7", sumiu: 1,
  teto: 500, tetoal: 80, tok: 30, manual: 12,
  apfluxo: "Kaue", apaprend: "Kaue", apsinal: "Automático, Henrique revisa",
  ordem: ["Horário combinado para hoje", "Lead novo do quiz (menos de 24 h)", "Respondeu e está sem retorno", "100k+", "Cadência D1 a D7, do mais antigo"],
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
export const ADMIN_ONLY_KEYS = ["apfluxo", "apaprend", "apsinal"];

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

/** Grupo do lead pela faixa de faturamento do quiz (Grupo A = acima de R$ 10 mil). */
export function leadGroup(revenue: string | null | undefined): "100k+" | "Grupo A" | "Grupo B" | "Sem dado" {
  const r = String(revenue || "").toLowerCase();
  if (r.startsWith("100k")) return "100k+";
  if (/^(10|30|50)\D/.test(r)) return "Grupo A";
  if (r.startsWith("até") || r.includes("não fatura")) return "Grupo B";
  return "Sem dado";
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
export function buildFila(leads: (Lead & { tags?: unknown })[], businesses: Business[], events: StageEvent[], cfg: SdrConfig, now = Date.now()): FilaItem[] {
  const byLead = new Map(leads.map((l) => [String(l.id), l]));
  const dayStart = new Date(now - 3 * 3600_000); dayStart.setUTCHours(3, 0, 0, 0); // 00h de Brasília
  const todayIso = dayStart.toISOString();
  const lastEvent = new Map<string, StageEvent>();
  for (const e of events) if (e.observed_at >= todayIso && (!lastEvent.get(e.business_id) || e.observed_at > lastEvent.get(e.business_id)!.observed_at)) lastEvent.set(e.business_id, e);
  const rank = (key: string) => { const i = cfg.ordem.indexOf(key); return i < 0 ? 99 : i; };
  const items: (FilaItem & { _p: number; _t: number })[] = [];
  for (const b of businesses) {
    if (b.pipeline_name !== "Leads Tráfego" || b.status !== "in_process" || !QUEUE_STAGES.includes(b.stage_name ?? "")) continue;
    const l = byLead.get(String(b.lead_id)); if (!l) continue;
    const group = leadGroup(l.revenue);
    if (!cfg.grupos[group]) continue;
    const ageH = (now - Date.parse(l.created_at)) / 3600_000;
    const ev = lastEvent.get(b.id);
    let reason = "Cadência D1 a D7, do mais antigo";
    if (group === "100k+") reason = "100k+";
    if (ageH < 24 || b.stage_name === "NOVO LEAD") reason = "Lead novo do quiz (menos de 24 h)";
    const tags = Array.isArray((l as any).tags) ? ((l as any).tags as unknown[]).map((t: any) => String(t?.name ?? t).slice(0, 40)).filter(Boolean).slice(0, 6) : [];
    items.push({
      leadId: String(l.id), businessId: b.id, name: l.name || b.lead_name || "Sem nome", revenue: l.revenue || "Não informado", group,
      ad: l.ad ?? null, campaign: l.campaign ?? null, stage: b.stage_name ?? "", fromStage: ev?.from_stage ?? null, movedToday: !!ev,
      createdAt: l.created_at, lastMovedAt: b.last_moved_at, tags, reason,
      _p: rank(reason), _t: Date.parse(reason === "Lead novo do quiz (menos de 24 h)" ? l.created_at : b.last_moved_at || l.created_at),
    });
  }
  items.sort((a, b) => a._p - b._p || (a.reason.startsWith("Lead novo") ? b._t - a._t : a._t - b._t));
  return items.slice(0, cfg.fila).map(({ _p, _t, ...it }) => it);
}

export type SdrResult = "naoatendeu" | "atendeu" | "reuniao" | "perdido";
export const RESULTS: SdrResult[] = ["naoatendeu", "atendeu", "reuniao", "perdido"];
export const LOSS_REASONS = ["Sem caixa", "Fora do perfil", "Sumiu", "Decisor ausente", "Escolheu concorrente"];
export const ROUND_SCOPES: Record<string, string> = {
  geral: "Rodada completa", correcoes: "Só as correções do Henrique", cards: "Só cards (etapas e tags)", fila: "Só a fila do dia", metricas: "Só métricas e custos",
};
export const ROUND_STAGES = ["NOVO LEAD", "D1", "D2", "D3", "D5", "D7", "100k+"];

/** Dia de Brasília (AAAA-MM-DD) para separar os resultados por dia. */
export const brDay = (now = Date.now()) => new Date(now - 3 * 3600_000).toISOString().slice(0, 10);

export type Round = { id: string; at: string; by: string; scope: string; label: string; status: "pedido" | "andamento" | "pronta" | "erro"; summary?: string };
/** Regras do botão Atualizar: uma rodada por vez, intervalo mínimo de 10 min, limite diário da configuração. */
export function canRequestRound(rounds: Round[], cfg: SdrConfig, now = Date.now()): { ok: true } | { ok: false; error: string } {
  const open = rounds.find((r) => (r.status === "pedido" || r.status === "andamento") && now - Date.parse(r.at) < 30 * 60_000);
  if (open) return { ok: false, error: "Já tem uma rodada em andamento." };
  const last = rounds.at(-1);
  if (last && now - Date.parse(last.at) < 10 * 60_000) return { ok: false, error: "Espere 10 minutos entre uma rodada e outra." };
  const today = brDay(now);
  const manualToday = rounds.filter((r) => r.by !== "Automática" && brDay(Date.parse(r.at)) === today).length;
  if (manualToday >= cfg.manual) return { ok: false, error: "Limite de rodadas manuais de hoje atingido." };
  return { ok: true };
}

/** Mantém só as N entradas mais recentes de um mapa { id: { at } } (R4: chaves não crescem sem limite). */
export function pruneByAt<T extends { at: string }>(map: Record<string, T>, max: number): Record<string, T> {
  const entries = Object.entries(map);
  if (entries.length <= max) return map;
  return Object.fromEntries(entries.sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, max));
}
