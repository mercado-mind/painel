/** Regras puras da cadência D1–D7 (sem banco): janelas de entrada, elegibilidade, custo. O robô e a tela usam as mesmas. */
export type CadenciaCfg = { modo: "simulacao" | "real"; janelas: string[]; dias: number[]; teto: number; custo: number; orcamento: number; aula: boolean; idadeMaxDias: number };
export const CADENCIA_CFG_PADRAO: CadenciaCfg = { modo: "simulacao", janelas: ["10:00", "15:00"], dias: [1, 2, 3, 4, 5], teto: 15, custo: 0.35, orcamento: 500, aula: true, idadeMaxDias: 7 };
export const TAG_ATIVA = "Cadência D1-D7 ativa";
/** Tags que impedem a entrada (ou mostram que o lead já passou/está noutro caminho). */
export const TAGS_BLOQUEIAM = [TAG_ATIVA, "De molho 15d", "Revisar retorno à cadência", "Não contatar", "Ligação agendada"]; // "Presencial 100k+" deixou de bloquear em 09/11 (decisão do Kaue: se não é o primeiro contato, entra)

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export function cleanCadenciaCfg(raw: any): CadenciaCfg {
  const d = CADENCIA_CFG_PADRAO;
  const janelas = Array.isArray(raw?.janelas) ? [...new Set<string>(raw.janelas.map(String).filter((h: string) => HHMM.test(h)))].sort().slice(0, 4) : d.janelas;
  const dias = Array.isArray(raw?.dias) ? [...new Set<number>(raw.dias.map(Number).filter((n: number) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : d.dias;
  const num = (v: any, min: number, max: number, def: number) => (Number.isFinite(Number(v)) && v !== "" && v != null ? Math.min(max, Math.max(min, Number(v))) : def);
  return {
    modo: raw?.modo === "real" ? "real" : "simulacao",
    janelas: janelas.length ? janelas : d.janelas,
    dias: dias.length ? dias : d.dias,
    teto: Math.round(num(raw?.teto, 1, 60, d.teto)),
    custo: num(raw?.custo, 0, 5, d.custo),
    orcamento: num(raw?.orcamento, 0, 100000, d.orcamento),
    aula: raw?.aula === false ? false : true,
    idadeMaxDias: Math.round(num(raw?.idadeMaxDias, 1, 60, d.idadeMaxDias)),
  };
}

/** Hora e dia da semana em Brasília. */
export function brParts(now: number) {
  const t = new Date(now - 3 * 3600_000);
  return { dow: t.getUTCDay(), min: t.getUTCHours() * 60 + t.getUTCMinutes(), dia: t.toISOString().slice(0, 10) };
}
const toMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
/** A janela que está aberta agora (os 10 primeiros minutos depois do horário, só nos dias escolhidos), ou null. */
export function janelaAberta(cfg: CadenciaCfg, now: number): string | null {
  const p = brParts(now);
  if (!cfg.dias.includes(p.dow)) return null;
  return cfg.janelas.find((j) => p.min >= toMin(j) && p.min < toMin(j) + 10) || null;
}
/** Próxima janela de entrada (para a tela dizer "próximo lote: ..."). */
export function proximaJanela(cfg: CadenciaCfg, now: number): { dia: string; hora: string; emMin: number } | null {
  for (let k = 0; k < 8; k++) {
    const base = now + k * 86_400_000, p = brParts(base);
    if (!cfg.dias.includes(p.dow)) continue;
    for (const j of cfg.janelas) {
      const alvo = base + (toMin(j) - p.min) * 60_000;
      if (alvo > now) return { dia: p.dia, hora: j, emMin: Math.round((alvo - now) / 60_000) };
    }
  }
  return null;
}

export type LeadCand = { id: string; tags: string[]; temTelefone: boolean; ultimaRespostaAt: number | null; jaEntrou: boolean; emAgenda: boolean };
/** Pode entrar no lote? Motivo da recusa (para a pré-visualização mostrar por que ficou de fora). */
export function motivoFora(l: LeadCand, now: number): string | null {
  if (l.jaEntrou) return "já passou pela cadência";
  const bloq = (l.tags || []).find((t) => TAGS_BLOQUEIAM.some((b) => b.toLowerCase() === t.toLowerCase()));
  if (bloq) return `tag “${bloq}”`;
  if (!l.temTelefone) return "sem telefone";
  if (l.emAgenda) return "tem ligação marcada";
  if (l.ultimaRespostaAt && now - l.ultimaRespostaAt < 48 * 3600_000) return "respondeu nas últimas 48 h (está em Em contato)";
  return null;
}

/** Quantas mensagens a cadência já mandou a um lead: uma por dia de 24 h, até 7, e para no dia da resposta. */
export function enviosEstimados(entrouEm: number, now: number, respondeuEm?: number | null, saiuEm?: number | null): number {
  const fim = Math.min(now, respondeuEm ?? Infinity, saiuEm ?? Infinity);
  return Math.max(0, Math.min(7, Math.floor((fim - entrouEm) / 86_400_000)));
}

export const TAG_AULA_QUARTA = "Convite aula quarta";
export const TAG_AULA_QUINTA = "Convite aula quinta";
/** Horário do convite da aula (quarta, véspera da aula de quinta): entre os dois lotes, para não coincidir com os envios dos passos. */
export const AULA_HORA = "12:30";
/** Este lead recebe o convite da aula agora? Só na quarta, nos 15 min depois das 12:30, com pelo menos 1 dia de cadência e uma única vez. */
export function conviteAulaAgora(entrouEm: number, now: number, jaConvidado: boolean, cfg: Pick<CadenciaCfg, "aula">, dow = 3): boolean {
  if (!cfg.aula || jaConvidado) return false;
  const p = brParts(now);
  if (p.dow !== dow) return false;
  const ini = toMin(AULA_HORA);
  if (p.min < ini || p.min >= ini + 15) return false;
  return now - entrouEm >= 86_400_000;
}

/** Mensagens do fluxo, em ordem: uma a cada 24 h depois da entrada (o D5 é o convite da aula, que tem fluxo próprio). */
export const PASSOS = ["D1", "D2", "D3", "D4", "D6", "D7"];
/** Quantos disparos do fluxo caem HOJE (Brasília) e em que passo cada lead ativo está. `entradas` = hora de entrada de cada lead ativo. */
export function cadenciaHoje(entradas: number[], now: number) {
  const ini = Date.parse(brParts(now).dia + "T00:00:00Z") + 3 * 3600_000, fim = ini + 86_400_000;
  const hoje = PASSOS.map((passo) => ({ passo, total: 0, enviados: 0 }));
  const porPasso = PASSOS.map((passo) => ({ passo, leads: 0 }));
  for (const e of entradas) {
    for (let k = 0; k < PASSOS.length; k++) { const t = e + k * 86_400_000; if (t >= ini && t < fim) { hoje[k].total++; if (t <= now) hoje[k].enviados++; } }
    const idade = Math.floor((now - e) / 86_400_000);
    if (idade >= 0) porPasso[Math.min(idade, PASSOS.length - 1)].leads++;
  }
  return { hoje, porPasso };
}

/** O BullMQ recusa ":" (e qualquer caractere fora de letras, números, "_" e "-") no jobId; o lote usa chaves como "2026-11-09 10:00". */
export const jobIdSeguro = (k: string) => String(k).replace(/[^A-Za-z0-9_-]+/g, "");
