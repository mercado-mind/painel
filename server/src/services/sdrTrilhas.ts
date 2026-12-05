/**
 * Cadência por trilha (27/11): o lead entra numa trilha pelo faturamento do quiz e recebe os templates dela, um por vez.
 * - Publicidade (R$ 30 mil ou mais, ou faturamento em branco): ligação primeiro; templates cobrem quem não atendeu; fim = molho 15 d.
 * - Comunidade (fatura até R$ 30 mil): comunidade R$ 47,90 e depois a ação gratuita de 48 h.
 * - Curso (não fatura): curso R$ 97,90 e depois R$ 49,90 por 48 h.
 * Sai da trilha na hora quando: respondeu (a IA assume), entrou no grupo da comunidade, comprou no Hubla, tag "Não contatar"
 * ou alguém do time tirou pelo painel. O painel decide o passo e a hora; quem manda o template é o DataCrazy (modo real).
 * Modo simulação (padrão): registra o que mandaria, sem enviar nada.
 */
import { FATURAMENTO_PUBLICIDADE, faturamentoDoQuiz } from "./sdrIa";

export type Trilha = "publicidade" | "comunidade" | "curso";
export type Var = "nome" | "faturamento" | "ads" | "tema" | "prazo" | "hora" | "material" | "link";
export type Passo = {
  cod: string; tpl: string; trilha: Trilha; dia: number; titulo: string; vars: Var[];
  /** D0: P0a só em horário de ligação, P0b só fora; P1 só se ninguém falou com o lead. */
  quando?: "em_horario" | "fora_horario";
  /** Minutos depois da entrada (só D0). */
  depoisMin?: number;
  /** Este passo abre o prazo de 48 h que o passo seguinte encerra ("termina hoje às 23:59"). */
  abrePrazo?: boolean;
  /** Este passo fala "hoje é o último dia": só sai no dia do prazo. */
  ultimoDia?: boolean;
};

export const PASSOS_TRILHA: Passo[] = [
  { cod: "P0a", tpl: "mm_pub_p0a_v1", trilha: "publicidade", dia: 0, depoisMin: 0, quando: "em_horario", titulo: "Boas-vindas: vamos te ligar em minutos", vars: ["nome", "faturamento", "ads"] },
  { cod: "P0b", tpl: "mm_pub_p0b_v1", trilha: "publicidade", dia: 0, depoisMin: 0, quando: "fora_horario", titulo: "Boas-vindas: ligamos a partir das 8h", vars: ["nome", "faturamento", "ads"] },
  { cod: "P1", tpl: "mm_pub_p1_v1", trilha: "publicidade", dia: 0, depoisMin: 120, titulo: "Tentamos te ligar", vars: ["nome"] },
  { cod: "P2", tpl: "mm_pub_p2_v1", trilha: "publicidade", dia: 1, titulo: "Dica: os 3 parâmetros", vars: ["nome"] },
  { cod: "P3", tpl: "mm_pub_p3_v1", trilha: "publicidade", dia: 2, titulo: "Case do Lucas", vars: ["nome"] },
  { cod: "P4", tpl: "mm_pub_p4_v1", trilha: "publicidade", dia: 3, titulo: "Instagram do Kaue", vars: ["nome"] },
  { cod: "P5", tpl: "mm_pub_p5_v1", trilha: "publicidade", dia: 4, titulo: "Análise gratuita", vars: ["nome"] },
  { cod: "P6", tpl: "mm_pub_p6_v1", trilha: "publicidade", dia: 5, titulo: "Última chamada da análise", vars: ["nome"] },
  { cod: "P7", tpl: "mm_pub_p7_v1", trilha: "publicidade", dia: 6, titulo: "Comunidade de presente", vars: ["nome"] },
  { cod: "C1", tpl: "mm_com_c1_v1", trilha: "comunidade", dia: 0, depoisMin: 0, titulo: "Ainda não apto + comunidade R$ 47,90", vars: ["nome", "faturamento", "ads"] },
  { cod: "C2", tpl: "mm_com_c2_v1", trilha: "comunidade", dia: 1, titulo: "Dica: conversão de 4%", vars: ["nome"] },
  { cod: "C3", tpl: "mm_com_c3_v1", trilha: "comunidade", dia: 2, titulo: "Tema da aula da semana", vars: ["nome", "tema"] },
  { cod: "C4", tpl: "mm_com_c4_v1", trilha: "comunidade", dia: 4, abrePrazo: true, titulo: "Ação: grátis por 48 h", vars: ["nome", "prazo"] },
  { cod: "C5", tpl: "mm_com_c5_v1", trilha: "comunidade", dia: 5, ultimoDia: true, titulo: "Ação termina hoje", vars: ["nome"] },
  { cod: "I1", tpl: "mm_cur_i1_v1", trilha: "curso", dia: 0, depoisMin: 0, titulo: "Ainda não apto + curso R$ 97,90", vars: ["nome"] },
  { cod: "I2", tpl: "mm_cur_i2_v1", trilha: "curso", dia: 1, titulo: "Dica: margem real", vars: ["nome"] },
  { cod: "I3", tpl: "mm_cur_i3_v1", trilha: "curso", dia: 2, titulo: "O método do curso", vars: ["nome"] },
  { cod: "I4", tpl: "mm_cur_i4_v1", trilha: "curso", dia: 3, abrePrazo: true, titulo: "Curso por R$ 49,90 até o prazo", vars: ["nome", "prazo"] },
  { cod: "I5", tpl: "mm_cur_i5_v1", trilha: "curso", dia: 4, ultimoDia: true, titulo: "Último dia dos R$ 49,90", vars: ["nome"] },
];
/** Convite da aula (quarta 12:30), só para quem está na trilha Comunidade; no máximo 2 por lead. */
export const PASSO_AULA: Passo = { cod: "A1", tpl: "mm_aula_a1_v1", trilha: "comunidade", dia: -1, titulo: "Convite da aula de quinta", vars: ["nome", "hora", "tema"] };
export const MAX_CONVITES_AULA = 2;
/** Depois da trilha (segunda leva de templates, 27/11): 14 dias depois de entrar na comunidade, comprar o curso ou terminar a Publicidade. */
export const PASSOS_POS: (Passo & { motivo: RegExp; diasDepois: number })[] = [
  { cod: "M1", tpl: "mm_pos_m1_v1", trilha: "comunidade", dia: 14, diasDepois: 14, motivo: /entrou no grupo|comprou a comunidade/i, titulo: "Check-in: já passou dos R$ 30 mil?", vars: ["nome"] },
  { cod: "K1", tpl: "mm_pos_k1_v1", trilha: "curso", dia: 14, diasDepois: 14, motivo: /comprou o curso/i, titulo: "Próximo degrau: comunidade R$ 47,90", vars: ["nome"] },
  { cod: "R1", tpl: "mm_pos_r1_v1", trilha: "publicidade", dia: 21, diasDepois: 15, motivo: /terminou a trilha \(de molho/i, titulo: "Retomada: análise gratuita", vars: ["nome"] },
];

/**
 * Trilha do Instagram (02/12): quem pega material no Instagram entra na trilha do faturamento, mas com outro começo e outro
 * ritmo. A primeira mensagem entrega o material (em vez do "vi que você preencheu o formulário de gestão"), os toques ficam
 * a cada 2 dias (nunca em dias seguidos, fora o "termina hoje" da ação de 48 h) e a trilha fecha com uma porta aberta no D14.
 * R$ 30 mil ou mais (publicidade) não perde o tempo: o material já vem com a oferta da análise, e a ligação segue valendo.
 */
export const PASSOS_IG: Passo[] = [
  { cod: "G0", tpl: "mm_ig_g0_v1", trilha: "comunidade", dia: 0, depoisMin: 0, titulo: "Instagram: material + maior dificuldade", vars: ["nome", "material", "link"] },
  { cod: "G0D", tpl: "mm_ig_g0d_v1", trilha: "publicidade", dia: 0, depoisMin: 0, titulo: "Instagram: material + análise gratuita", vars: ["nome", "material", "link"] },
  { cod: "GF", tpl: "mm_ig_fim_v1", trilha: "comunidade", dia: 14, titulo: "Instagram: porta aberta", vars: ["nome"] },
];
const ROTEIRO_IG: Record<Trilha, [string, number][]> = {
  publicidade: [["G0D", 0], ["P1", 0], ["P2", 2], ["P3", 4], ["P5", 6], ["P7", 8], ["GF", 14]],
  comunidade: [["G0", 0], ["C2", 2], ["C3", 4], ["C4", 6], ["C5", 7], ["GF", 14]],
  curso: [["G0", 0], ["I2", 2], ["I3", 4], ["I4", 6], ["I5", 7], ["GF", 14]],
};
/** 04/12: reativação de lead antigo (pedido do Kaue: "preciso vender"). Dois toques; quem responder, a IA conduz no X1. */
export const PASSOS_REATIVA: Passo[] = [
  { cod: "RA1", tpl: "mm_reativa_v1", trilha: "comunidade", dia: 0, titulo: "Reativação: como estão as vendas", vars: ["nome"] },
  { cod: "RA2", tpl: "mm_reativa2_v1", trilha: "comunidade", dia: 3, titulo: "Reativação: faz sentido conversar", vars: ["nome"] },
];
export type Origem = "instagram" | "reativacao" | null | undefined;
/** Passos da trilha na ordem; para o Instagram, o roteiro próprio (com os dias do Instagram). */
export function passosDa(t: Trilha, origem?: Origem): Passo[] {
  if (origem === "reativacao") return PASSOS_REATIVA.map((p) => ({ ...p, trilha: t }));
  if (origem !== "instagram") return PASSOS_TRILHA.filter((p) => p.trilha === t);
  return ROTEIRO_IG[t].map(([cod, dia]) => {
    const p = [...PASSOS_IG, ...PASSOS_TRILHA].find((x) => x.cod === cod)!;
    return { ...p, trilha: t, dia };
  });
}
/** Todos os passos que existem (para títulos e para a IA saber qual foi a última mensagem). */
export const TODOS_PASSOS = (): Passo[] => [...PASSOS_TRILHA, ...PASSOS_IG, ...PASSOS_REATIVA];

export const NOME_TRILHA: Record<Trilha, string> = { publicidade: "Publicidade", comunidade: "Comunidade", curso: "Curso" };

export type TrilhasCfg = { aulaData?: string;
  ativa: boolean; modo: "simulacao" | "real";
  /** Dias da semana em que sai passo de D1 em diante (0 = domingo). D0 sai na hora, qualquer dia. */
  dias: number[]; janela: string; fimEnvio: string;
  aulaHora: string; aulaTema: string;
  /** Telefones (DDD + número) que entram mesmo com a trilha em teste. Vazio = todos os leads novos. */
  soTelefones: string[];
  /** Teto de gasto do mês com templates das trilhas (R$) e custo de cada envio (R$). Só conta envio real. */
  orcamentoMes: number; custo: number;
};
export const TRILHAS_CFG_KEY = "sdr_trilhas_cfg";
export const TRILHAS_CFG_PADRAO: TrilhasCfg = { ativa: false, modo: "simulacao", dias: [1, 2, 3, 4, 5], janela: "10:00", fimEnvio: "20:00", aulaHora: "20h", aulaTema: "", soTelefones: ["19971188365"], orcamentoMes: 500, custo: 0.35 };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export function cleanTrilhasCfg(raw: any): TrilhasCfg {
  const d = TRILHAS_CFG_PADRAO;
  const dias = Array.isArray(raw?.dias) ? [...new Set<number>(raw.dias.map(Number).filter((n: number) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : d.dias;
  const tels = Array.isArray(raw?.soTelefones) ? [...new Set<string>(raw.soTelefones.map((x: any) => String(x).replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "")).filter((x: string) => x.length >= 10 && x.length <= 11))].slice(0, 10) : d.soTelefones;
  const num = (v: any, min: number, max: number, def: number) => (v !== "" && v != null && Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : def);
  const txt = (v: any, n: number, def: string) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : def);
  return {
    ativa: raw?.ativa === true, modo: raw?.modo === "real" ? "real" : "simulacao",
    dias: dias.length ? dias : d.dias, janela: HHMM.test(raw?.janela) ? raw.janela : d.janela, fimEnvio: HHMM.test(raw?.fimEnvio) ? raw.fimEnvio : d.fimEnvio,
    aulaHora: txt(raw?.aulaHora, 20, d.aulaHora) || d.aulaHora, aulaTema: txt(raw?.aulaTema, 120, d.aulaTema), soTelefones: Array.isArray(raw?.soTelefones) ? tels : d.soTelefones,
    orcamentoMes: num(raw?.orcamentoMes, 0, 100000, d.orcamentoMes), custo: num(raw?.custo, 0, 10, d.custo),
  };
}

/** Trilha pelo faturamento do quiz. Em branco ou ilegível = Publicidade (a ligação faz a triagem). */
export function trilhaDoQuiz(revenue: string | null | undefined): Trilha {
  const f = faturamentoDoQuiz(revenue);
  if (f == null) return "publicidade";
  if (f === 0) return "curso";
  return f >= FATURAMENTO_PUBLICIDADE ? "publicidade" : "comunidade";
}

/* ---------- Horário de Brasília ---------- */
const BR = 3 * 3600_000, DIA = 86_400_000;
const toMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
const brDia = (t: number) => Math.floor((t - BR) / DIA); // dia corrido em Brasília
const inicioDia = (d: number) => d * DIA + BR; // 00:00 de Brasília em UTC
const dow = (d: number) => (d + 4) % 7; // 1970-01-01 foi quinta
/** Hora de ligação (seg a sex, 08h15–17h), a mesma do alerta. */
export function emHorarioDeLigar(t: number): boolean {
  const d = brDia(t), m = Math.floor((t - inicioDia(d)) / 60_000), w = dow(d);
  return w >= 1 && w <= 5 && m >= 8 * 60 + 15 && m < 17 * 60;
}
/** Primeiro instante permitido a partir de t: dia da lista, entre a janela e o fim do envio. */
export function proximoPermitido(t: number, cfg: Pick<TrilhasCfg, "dias" | "janela" | "fimEnvio">): number {
  for (let k = 0; k < 10; k++) {
    const d = brDia(t) + k;
    if (!cfg.dias.includes(dow(d))) continue;
    const ini = inicioDia(d) + toMin(cfg.janela) * 60_000, fim = inicioDia(d) + toMin(cfg.fimEnvio) * 60_000;
    if (k === 0 && t >= fim) continue;
    return Math.max(t, ini);
  }
  return t;
}
/** Entrou fora do horário: as ligações saem a partir das 8h15; o "tentamos te ligar" vai às 10:30 do próximo dia útil. */
function depoisDasLigacoes(t: number): number {
  for (let k = 0; k < 8; k++) {
    const d = brDia(t) + k, alvo = inicioDia(d) + toMin("10:30") * 60_000;
    if (dow(d) >= 1 && dow(d) <= 5 && alvo > t) return alvo;
  }
  return t + DIA;
}
const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
/** "domingo, 30/11, às 23:59": o fim do dia em que o passo seguinte sai. */
export function textoPrazo(t: number): string {
  const d = brDia(t), dt = new Date(inicioDia(d) + BR);
  return `${SEMANA[dow(d)]}, ${String(dt.getUTCDate()).padStart(2, "0")}/${String(dt.getUTCMonth() + 1).padStart(2, "0")}, às 23:59`;
}
export const mesmoDiaBr = (a: number, b: number) => brDia(a) === brDia(b);

export type Envio = { cod: string; at: string; modo: "simulacao" | "real"; erro?: string | null; pulado?: boolean; confirmado?: boolean | null };
export type EstadoTrilha = { trilha: Trilha; entrouEm: number; enviados: Envio[]; prazoAt?: number | null; origem?: Origem };

/**
 * Próximo passo da trilha e quando ele sai (ou null = trilha terminou).
 * D0 sai na hora (P0a/P0b conforme o horário da entrada). P1: 2 h depois se entrou em horário de ligação; senão às 10:30
 * do próximo dia útil (depois das ligações das 8h). Do D1 em diante: no dia N, na janela, e nunca menos de 20 h depois do anterior.
 * Um passo "último dia" que perdeu o dia do prazo é pulado (não promete um prazo que já passou).
 */
export function proximoPasso(e: EstadoTrilha, cfg: Pick<TrilhasCfg, "dias" | "janela" | "fimEnvio">, now: number): { passo: Passo; em: number } | null {
  const feitos = new Set(e.enviados.filter((x) => !x.erro || x.pulado).map((x) => x.cod));
  const emHorario = emHorarioDeLigar(e.entrouEm);
  const ultimoEnvio = Math.max(e.entrouEm, ...e.enviados.filter((x) => !x.erro).map((x) => Date.parse(x.at)));
  for (const p of passosDa(e.trilha, e.origem)) {
    if (feitos.has(p.cod)) continue;
    if (p.quando === "em_horario" && !emHorario) continue;
    if (p.quando === "fora_horario" && emHorario) continue;
    let em: number;
    if (p.dia === 0) {
      if (!p.depoisMin) em = e.entrouEm;
      else if (emHorario) em = e.entrouEm + p.depoisMin * 60_000;
      else em = depoisDasLigacoes(e.entrouEm);
      if (p.depoisMin) em = proximoPermitido(Math.max(em, ultimoEnvio + 60 * 60_000), cfg);
    } else {
      const base = inicioDia(brDia(e.entrouEm) + p.dia) + toMin(cfg.janela) * 60_000;
      em = proximoPermitido(Math.max(base, ultimoEnvio + 20 * 3600_000), cfg);
    }
    if (p.ultimoDia && e.prazoAt) {
      // "Termina hoje": sai no dia do prazo, na janela; se esse dia já passou, o passo é pulado.
      em = proximoPermitido(inicioDia(brDia(e.prazoAt)), cfg);
      if (!mesmoDiaBr(em, e.prazoAt) || now > e.prazoAt) continue;
    }
    return { passo: p, em };
  }
  return null;
}

/** Valores das variáveis do template, na ordem {{1}}, {{2}}, ... */
export function valoresDoPasso(p: Passo, d: { nome: string; faturamento: string | null; ads: string | null; prazo?: string | null; material?: { nome: string; link: string } | null }, cfg: Pick<TrilhasCfg, "aulaHora" | "aulaTema">): { ok: boolean; valores: string[]; falta?: string } {
  const primeiro = (d.nome || "").trim().split(/\s+/)[0] || "tudo bem";
  // Ads em branco não pode travar a boas-vindas do lead de publicidade (30/11: Bianca ficou sem mensagem).
  const m: Record<Var, string | null> = { nome: primeiro, faturamento: d.faturamento, ads: d.ads || "um valor a confirmar", tema: cfg.aulaTema || null, prazo: d.prazo || null, hora: cfg.aulaHora || null, material: d.material?.nome || null, link: d.material?.link || null };
  const falta = p.vars.find((v) => !m[v]);
  if (falta) return { ok: false, valores: [], falta };
  return { ok: true, valores: p.vars.map((v) => String(m[v])) };
}

/** É quarta, 12:30–12:45, e o lead pode receber o convite da aula? */
/** 02/12: o convite da aula (template "amanhã tem aula") sai na quarta às 19h. É também o prazo para desmarcar a aula. */
export const CONVITE_AULA_HORA = "19:00";
/** Lembrete no WhatsApp do dono na quarta: "vai ter aula amanhã? responda sem aula até 19h". */
export const LEMBRETE_AULA_HORA = "15:00";
export function conviteAulaAgora(e: EstadoTrilha, now: number): boolean {
  if (e.trilha !== "comunidade") return false;
  const d = brDia(now), m = (now - inicioDia(d)) / 60_000;
  if (dow(d) !== 3 || m < toMin(CONVITE_AULA_HORA) || m >= toMin(CONVITE_AULA_HORA) + 15) return false;
  // 02/12: quem entrou até 2 h antes já recebe (antes era 24 h e quem chegava na terça/quarta perdia a aula da semana).
  if (now - e.entrouEm < 2 * 3600_000) return false;
  const convites = e.enviados.filter((x) => (x.cod === "A1" || x.cod === "A1h") && !x.erro);
  return convites.length < MAX_CONVITES_AULA && !convites.some((x) => mesmoDiaBr(Date.parse(x.at), now));
}
/** Mensagens comuns pelo número do atendimento (não são template pago): plano B e o convite de quinta de manhã. */
export const SEM_CUSTO = new Set(["B0", "A1h"]);
/**
 * Quinta, 09:00–09:15: quem ficou sem o convite de quarta (entrou depois do meio-dia de quarta) recebe o aviso "hoje tem aula".
 * O template A1 diz "amanhã", então este vai como mensagem comum pelo número do atendimento (sem custo).
 */
export function conviteAulaHoje(e: EstadoTrilha, now: number): boolean {
  if (e.trilha !== "comunidade") return false;
  const d = brDia(now), m = (now - inicioDia(d)) / 60_000;
  if (dow(d) !== 4 || m < toMin("09:00") || m >= toMin("09:15")) return false;
  if (now - e.entrouEm < 3600_000) return false;
  const convites = e.enviados.filter((x) => (x.cod === "A1" || x.cod === "A1h") && !x.erro);
  return convites.length < MAX_CONVITES_AULA && !convites.some((x) => now - Date.parse(x.at) < 36 * 3600_000);
}

/** Mês de Brasília (AAAA-MM) de um instante. */
export const mesBr = (t: number) => new Date(t - BR).toISOString().slice(0, 7);
/** Quantos envios reais (sem erro) saíram no mês de `now`, somando todas as trilhas. */
export function enviosReaisNoMes(linhas: { enviados: Envio[] | null }[], now: number): number {
  const m = mesBr(now);
  return linhas.reduce((n, l) => n + (l.enviados || []).filter((x) => x.modo === "real" && !x.erro && !SEM_CUSTO.has(x.cod) && mesBr(Date.parse(x.at)) === m).length, 0);
}

/* ---------- Resultados por trilha ---------- */
export const CATEGORIAS_SAIDA: [string, RegExp][] = [
  ["Falou por telefone", /falou por telefone|falou com o time/i],
  ["Ligação marcada", /liga[cç][aã]o marcada/i],
  ["Comprou", /comprou/i],
  ["Entrou no grupo", /entrou no grupo/i],
  ["Sem interesse / Não contatar", /interesse|n[aã]o contatar/i],
  ["Terminou a trilha", /terminou a trilha/i],
];
export type Resultado = { trilha: Trilha; entraram: number; naTrilha: number; conversando: number; saidas: Record<string, number>; respondeu: number; enviosReais: number; custo: number };
/** Funil de cada trilha a partir das linhas de sdr_trilhas (respondeu = pausou alguma vez ou saiu depois de conversar). */
export function resultadosPorTrilha(linhas: { trilha: Trilha; saiu_em: string | null; motivo_saida: string | null; pausado_em?: string | null; retomado_em?: string | null; enviados: Envio[] | null }[], custo: number): Resultado[] {
  return (["publicidade", "comunidade", "curso"] as Trilha[]).map((t) => {
    const ls = linhas.filter((l) => l.trilha === t);
    const saidas: Record<string, number> = Object.fromEntries([...CATEGORIAS_SAIDA.map(([n]) => [n, 0]), ["Outro", 0]]);
    for (const l of ls.filter((x) => x.saiu_em)) {
      const cat = CATEGORIAS_SAIDA.find(([, re]) => re.test(l.motivo_saida || ""));
      saidas[cat ? cat[0] : "Outro"]++;
    }
    const envios = ls.reduce((n, l) => n + (l.enviados || []).filter((x) => x.modo === "real" && !x.erro && !x.pulado && !SEM_CUSTO.has(x.cod)).length, 0);
    return {
      trilha: t, entraram: ls.length, naTrilha: ls.filter((l) => !l.saiu_em && !l.pausado_em).length, conversando: ls.filter((l) => !l.saiu_em && l.pausado_em).length,
      saidas, respondeu: ls.filter((l) => l.pausado_em || l.retomado_em).length, enviosReais: envios, custo: Math.round(envios * custo * 100) / 100,
    };
  });
}
