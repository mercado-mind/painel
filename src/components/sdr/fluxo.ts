import type { Chegou, Ctx, Row, SdrData } from "@/pages/ComercialSdr";

/** Dia de hoje em Brasília (UTC-3 fixo). */
export const brDay = (t: number = Date.now()) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10);
export const primeiroNome = (n: string) => n.trim().split(/\s+/)[0] || "";
const TIER: Record<string, number> = { "100k+": 3, "Grupo A": 2, "Sem dado": 1, "Grupo B": 0 };
const FIM = ["reuniao", "perdido", "venda"];

/** Um lead na linha de trabalho do Henrique, venha ele da lista do dia ou de "Acabou de chegar". */
export type Item = {
  id: string; name: string; fat: string; group: string; createdAt: string | null; novo: boolean; stage: string;
  row?: Row; chegou?: Chegou; ctx?: Ctx; tags: string[];
  /** Hora em que a janela de 24 h do WhatsApp fecha (só se o lead já respondeu). */
  janelaAte: number | null;
  contatado: boolean; respondeu: boolean; encerrado: boolean; aprovado: boolean;
};

export type Fluxo = { primeiro: Item[]; aguardando: Item[]; respondeu: Item[]; todos: Item[] };

/** Separa os leads em três filas: ainda sem contato hoje, contatados sem resposta, e quem respondeu. */
export function montarFluxo(rows: Row[], d: SdrData): Fluxo {
  const hoje = brDay();
  const msgHoje = new Set(d.metrics.activity?.[d.metrics.activity.length - 1]?.leadIds || []);
  const fila = new Set(rows.map((r) => r.id));
  const janela = (c?: Ctx, ch?: Chegou): number | null => {
    const at = ch?.lastIn?.at || (c?.lastFrom === "lead" ? c.lastAt : null);
    return at ? Date.parse(at) + 86_400_000 : null;
  };
  const resHoje = (id: string) => { const x = d.results?.[id]; return !!x && brDay(Date.parse(x.at)) === hoje; };
  const doRow = (r: Row): Item => {
    const ch = (d.chegando || []).find((c) => c.leadId === r.id);
    return { id: r.id, name: r.n, fat: r.fat, group: r.g, createdAt: null, novo: false, stage: r.para, row: r, chegou: ch, ctx: r.c2, tags: r.tags,
      janelaAte: janela(r.c2, ch), contatado: r.st !== "aligar" || !!r.call?.done || msgHoje.has(r.id), respondeu: r.tags.includes("Respondeu") || r.c2?.lastFrom === "lead",
      encerrado: FIM.includes(r.st), aprovado: !!r.ap?.done };
  };
  const doNovo = (c: Chegou): Item => ({ id: c.leadId, name: c.name, fat: c.revenue, group: c.group, createdAt: c.createdAt, novo: true, stage: "NOVO LEAD", chegou: c, ctx: d.context?.[c.leadId], tags: [],
    janelaAte: janela(d.context?.[c.leadId], c), contatado: !!c.firstContactAt || resHoje(c.leadId) || msgHoje.has(c.leadId), respondeu: !!c.lastIn,
    encerrado: !!d.results?.[c.leadId] && FIM.includes(d.results[c.leadId].result), aprovado: false });
  const novos = (d.chegando || []).filter((c) => !fila.has(c.leadId)).map(doNovo)
    .sort((a, b) => (TIER[b.group] ?? 0) - (TIER[a.group] ?? 0) || String(b.createdAt).localeCompare(String(a.createdAt)));
  const todos = [...novos, ...rows.map(doRow)];
  const ativos = todos.filter((i) => !i.encerrado && !i.aprovado);
  return {
    primeiro: ativos.filter((i) => !i.contatado && !i.respondeu),
    aguardando: ativos.filter((i) => i.contatado && !i.respondeu),
    respondeu: ativos.filter((i) => i.respondeu),
    todos,
  };
}

/** Quando o relógio começa: chegou no expediente = na hora; fora dele = no próximo início do expediente (seg a sex, se for o caso). */
export function relogioDesde(createdAt: string, ini: string, fim: string, dias: string) {
  const t = Date.parse(createdAt), br = new Date(t - 3 * 3600_000); // relógio de Brasília em UTC
  const toMin = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + (b || 0); };
  const m = br.getUTCHours() * 60 + br.getUTCMinutes(), iniM = toMin(ini), fimM = toMin(fim), soUteis = /sexta/i.test(dias);
  const util = (d: Date) => !soUteis || (d.getUTCDay() >= 1 && d.getUTCDay() <= 5);
  if (util(br) && m >= iniM && m < fimM) return { at: t, fora: false };
  const d = new Date(br); if (m >= fimM || !util(br)) d.setUTCDate(d.getUTCDate() + 1);
  while (!util(d)) d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCHours(Math.floor(iniM / 60), iniM % 60, 0, 0);
  return { at: d.getTime() + 3 * 3600_000, fora: true };
}

/** Horários oferecidos para reunião/ligação: o que resta do dia (se for dia útil) e o próximo dia útil. Padrão até a agenda do Kaue ser ligada. */
export const HORARIOS_PADRAO: [number, number][] = [[9, 0], [10, 0], [11, 0], [14, 0], [15, 0], [16, 0], [17, 0]];
export function horariosDisponiveis(now = Date.now()): { hoje: number[]; proximo: number[]; proximoDia: number } {
  const br = (t: number) => new Date(t - 3 * 3600_000);
  const at = (dias: number, h: number, m: number) => { const b = br(now); b.setUTCDate(b.getUTCDate() + dias); return Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate(), h, m) + 3 * 3600_000; };
  const util = (t: number) => { const w = br(t).getUTCDay(); return w >= 1 && w <= 5; };
  const hoje = util(now) ? HORARIOS_PADRAO.map(([h, m]) => at(0, h, m)).filter((t) => t > now + 20 * 60_000) : [];
  let d = 1; while (!util(at(d, 12, 0))) d++;
  return { hoje, proximo: HORARIOS_PADRAO.map(([h, m]) => at(d, h, m)), proximoDia: at(d, 12, 0) };
}
export const horaCurta = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
export const diaCurto = (t: number) => new Date(t).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
