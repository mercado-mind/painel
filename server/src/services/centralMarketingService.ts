// Central de Marketing do @kaue.fontana: lê os cards da lista "Gestor fontana" no ClickUp
// e o que já saiu no Instagram, e monta a fila do dia, a semana e os alertas.
// Fase 1 sem tabelas novas: o ClickUp é a fonte e as metas ficam no código.

import { createHash } from "node:crypto";
import { criarLimitador, portaoClickup } from "./clickupLimiter";
import { criarFonteSupabase, fonteCentral, tipoMidia, type FonteSupabase } from "./centralSupabaseFonte";

const DAY = 86_400_000;
const TZ_OFFSET = -3 * 3600_000; // America/Sao_Paulo (sem horário de verão)

export const CENTRAL_LIST_ID = process.env.CENTRAL_MKT_CLICKUP_LIST || "901318391679";
// Metas editáveis no painel (evento "[Config] Central"): carregarConfig() atualiza este objeto. Padrão se não houver config.
export const METAS = { feed: 3, reels: 1, stories: 10, caixinhas: 10 };
// Id de card: legado do ClickUp (alfanumérico) ou uuid (card criado direto no banco). O id entra no caminho da API: "../" ou "?" nunca passam.
export const ID_CARD = /^(?:[a-z0-9]{6,15}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
export const idCardValido = (v: unknown): v is string => typeof v === "string" && ID_CARD.test(v);

export type CardState = "revisao" | "standby" | "aprovado" | "programado" | "postado" | "fechado";
export type Formato = "reel" | "story" | "carrossel" | "estatico";
export type Card = {
  id: string; name: string; title: string; status: string; state: CardState; tags: string[];
  due: number | null; day: string | null; hour: string | null; formato: Formato; url: string; thumb: string | null; corrigido: boolean; video?: string | null; tipoStory?: string | null; updated?: number; temVideo?: boolean; gravar?: "gravar" | "confirmar" | null; vouGravar?: boolean;
  igMediaId?: string | null; publicadoEm?: number | null; situacao?: Situacao; // igMediaId undefined = a fonte não informa (modo ClickUp)
};
// Vídeo 3D do mini-Kaue (PRJ-TI-009): fluxo próprio, em stand-by, fora de grade, filas e aba Aprovar. Nunca passa pela aprovação comum.
export const TAG_VIDEO3D = "video-3d";
export const ehVideo3d = (c: { tags: string[] }) => c.tags.includes(TAG_VIDEO3D);
function recusarVideo3d(c: { tags: string[] }) {
  if (ehVideo3d(c)) throw new Error("Vídeo 3D tem fluxo próprio: use Produzir > Vídeos 3D.");
}
export type ChaveSituacao = "publicado" | "agendado" | "revisao" | "aprovado-sem-data" | "atrasado-pode" | "atrasado-nao" | "falha" | "travado" | "publicando" | "sem-arte" | "fora";
export type Situacao = { chave: ChaveSituacao; texto: string; nivel: "ok" | "info" | "atencao" | "critico" };

const clickupKey = () => process.env.CHAVE_CLICKUP?.replace(/['"\r\n]+/g, "").trim() || "";

export function localDay(ms: number) { return new Date(ms + TZ_OFFSET).toISOString().slice(0, 10); }
export function dayStart(day: string) { return Date.parse(`${day}T00:00:00Z`) - TZ_OFFSET; }

export function formatoDe(name: string): Formato {
  const n = name.toLowerCase();
  if (/\bstor(y|ies)\b/.test(n)) return "story";
  if (/\breels?\b|^\s*v[ií]deo\b/.test(n)) return "reel";
  if (/carrossel|cards?\b|\[not[ií]cia\]|cinema em cenas|(aula|ideia) desenhada/.test(n)) return "carrossel";
  return "estatico";
}
// A mídia real manda: vídeo = Reel, imagem = feed. O nome só decide story e card ainda sem mídia.
export function formatoReal(nomeFormato: string, tipos: string[]): Formato {
  const peloNome = formatoDe(nomeFormato);
  if (peloNome === "story") return "story";
  if (tipos.includes("video")) return "reel";
  const imgs = tipos.filter((t) => t === "imagem").length;
  return imgs > 1 ? "carrossel" : imgs === 1 ? "estatico" : peloNome;
}
// Caixinha só com pergunta: "gravar" (ao vivo, ele responde em vídeo) ou "confirmar" (regra a confirmar). Nunca é publicada.
export function gravarDe(tags: string[], desc: string): "gravar" | "confirmar" | null {
  if (tags.includes("gravar")) return "gravar";
  if (tags.includes("confirmar")) return "confirmar";
  const m = String(desc || "").match(/Status:\s*(ao_vivo|confirmar)\b/);
  return m ? (m[1] === "confirmar" ? "confirmar" : "gravar") : /\(só a pergunta/.test(String(desc || "")) ? "gravar" : null;
}

// Tipo do story pelo nome do card ("@kaue.fontana — DD/MM — Story caixinha — tema").
const TIPOS_STORY: Array<[RegExp, string]> = [[/caixinha|pergunta/, "Caixinha"], [/enquete|quiz|vota/, "Enquete"], [/narrativ|hist[oó]ria|sequ[eê]ncia/, "Narrativa"],
  [/bastidor/, "Bastidor"], [/not[ií]cia|radar/, "Notícia"], [/depoimento|case|prova/, "Prova"], [/repost|compartilh/, "Repost"], [/cta|oferta|link|diagn[oó]stico/, "CTA"], [/opini[aã]o|tweet/, "Opinião"]];
export function tipoStory(name: string): string {
  const n = name.toLowerCase();
  return TIPOS_STORY.find(([re]) => re.test(n))?.[1] || "Story";
}
export const ehCaixinha = (c: Card) => c.formato === "story" && (c.tipoStory === "Caixinha" || c.tags.includes("caixinha"));
export function storiesDoDia(cards: Card[], meta = METAS.stories) {
  const stories = cards.filter((c) => c.formato === "story").sort((a, b) => (a.due || 0) - (b.due || 0));
  const ativos = stories.filter((c) => c.state !== "standby" && c.state !== "fechado" && !c.gravar);
  const caixinhas = stories.filter((c) => ehCaixinha(c) && !c.gravar);
  return { meta, stories, caixinhas: { total: caixinhas.length, revisao: caixinhas.filter((c) => c.state === "revisao").length,
    aprovadas: caixinhas.filter((c) => ["aprovado", "programado", "postado"].includes(c.state)).length }, previstos: ativos.length, aprovados: ativos.filter((c) => c.state === "aprovado" || c.state === "programado" || c.state === "postado").length, revisao: ativos.filter((c) => c.state === "revisao").length };
}

export function estadoDe(status: string, tags: string[]): CardState {
  const s = status.toLowerCase();
  if (s === "postado") return "postado";
  if (s === "aprovado") return tags.includes("programado") ? "programado" : "aprovado";
  if (s === "stand-by") return "standby";
  if (s === "revisão" || s === "revisao") return "revisao";
  return "fechado";
}

export function toCard(t: any): Card {
  const tags = (t.tags || []).map((g: any) => String(g.name).toLowerCase());
  const due = t.due_date ? Number(t.due_date) : null;
  const name = String(t.name || "");
  const img = (t.attachments || []).find((a: any) => /^(png|jpe?g|webp)$/i.test(a.extension || ""));
  const vid = (t.attachments || []).find((a: any) => /^(mp4|mov)$/i.test(a.extension || ""));
  const parts = name.split(" — ");
  const midiaTipos: string[] = t.midia_tipos ?? (t.attachments || []).map((a: any) => tipoMidia(String(a.extension || "")));
  const formato = formatoReal(parts[2] || name, midiaTipos);
  const c: Card = {
    id: t.id, name, title: (parts.length >= 4 ? parts.slice(3).join(" — ") : name).replace(/\s*\(\d{1,2}h\d{0,2}\)\s*$/, ""),
    status: t.status?.status || "", state: estadoDe(t.status?.status || "", tags), tags,
    due, day: due ? localDay(due) : null, hour: due ? horaDe(due) : null,
    formato, temVideo: midiaTipos.includes("video"), gravar: tags.includes(TAG_VIDEO3D) ? null : gravarDe(tags, String(t.markdown_description || t.description || "")), vouGravar: tags.includes("vou-gravar"), url: t.url, thumb: img?.thumbnail_large || img?.url || null, corrigido: tags.includes("corrigido"),
    video: vid?.url || null, updated: Number(t.date_updated || 0), tipoStory: formato === "story" ? tipoStory(parts.length >= 4 ? `${parts[2]} ${parts.slice(3).join(" ")}` : name) : null,
    igMediaId: t.ig_media_id === undefined ? undefined : t.ig_media_id || null,
  };
  if (caixinhaProvisoria(c)) c.hour = null; // horário de caixinha só existe depois do sorteio do lote
  c.situacao = situacaoDe(c);
  return c;
}

// ---- Situação do card: a mesma frase em todas as telas. O publicador só usa due_date; o sufixo "(18h)" do nome só serve para conferir. ----
export const JANELA_PUBLICADOR_MIN = 45; // publicador_kaue.py: JANELA_DEPOIS_MIN
export const TRAVADO_MIN = 15; // publicador_kaue.py: TRAVADO_MIN
const ATRASO_AVISO_MIN = 5; // publicador_kaue.py: ATRASO_MIN. Antes disso o publicador pode só estar na rodada dele.
const doisDig = (n: number) => String(n).padStart(2, "0");
const local = (ms: number) => new Date(ms + TZ_OFFSET);
const hhmm = (ms: number) => `${doisDig(local(ms).getUTCHours())}:${doisDig(local(ms).getUTCMinutes())}`;
const ddmm = (ms: number) => `${doisDig(local(ms).getUTCDate())}/${doisDig(local(ms).getUTCMonth() + 1)}`;
const horaDe = (ms: number) => `${doisDig(local(ms).getUTCHours())}h${local(ms).getUTCMinutes() ? doisDig(local(ms).getUTCMinutes()) : ""}`;
const ehAprovado = (c: Card) => c.state === "aprovado" || c.state === "programado";
const jaPublicado = (c: Card) => Boolean(c.igMediaId) || c.tags.includes("publicado-api");
// Caixinha fica em 04:00 (data sem hora, vinda do ClickUp) ou 12:00 (colocarNoDia) até o sorteio, que usa minutos não redondos.
export const caixinhaProvisoria = (c: Card) => ehCaixinha(c) && Boolean(c.due) && (hhmm(c.due!) === "04:00" || hhmm(c.due!) === "12:00");

export function situacaoDe(c: Card, now = Date.now()): Situacao {
  const prov = caixinhaProvisoria(c), quando = c.due ? `${ddmm(c.due)} às ${hhmm(c.due)}` : "";
  if (c.state === "postado" || jaPublicado(c))
    return { chave: "publicado", nivel: "ok", texto: c.publicadoEm ? `Publicado às ${hhmm(c.publicadoEm)}` : c.due && !prov ? `Publicado, previsto ${hhmm(c.due)}` : "Publicado" };
  if (c.gravar) return { chave: "fora", nivel: "info", texto: "Para gravar: não será publicada" };
  if (c.tags.includes("video-3d")) return { chave: "fora", nivel: "info", texto: "Vídeo 3D: fluxo próprio" };
  if (c.state === "standby" && c.tags.includes(TAG_APP)) return { chave: "fora", nivel: "info", texto: "Postar pelo app: aguardando você" };
  if (c.state === "standby") return { chave: "fora", nivel: "info", texto: "Stand-by" };
  if (c.state === "fechado") return { chave: "fora", nivel: "info", texto: "Fechado" };
  if (c.tags.includes("falha-publicacao")) return { chave: "falha", nivel: "critico", texto: "Falha ao publicar" };
  if (c.tags.includes("publicando"))
    return c.updated && now - c.updated > TRAVADO_MIN * 60_000 ? { chave: "travado", nivel: "critico", texto: "Travado" } : { chave: "publicando", nivel: "info", texto: "Publicando agora" };
  if (ehAprovado(c) && c.tags.includes("coringa")) return { chave: "fora", nivel: "info", texto: "Coringa: não sai sozinho" };
  if (ehAprovado(c) && !c.due) return { chave: "aprovado-sem-data", nivel: "critico", texto: "Aprovado sem data: não será publicado" };
  if (c.tags.includes("arte-revisar")) return { chave: "sem-arte", nivel: "critico", texto: "Arte a revisar" };
  if (c.tags.includes("sem-arte")) return { chave: "sem-arte", nivel: "critico", texto: "Sem arte" };
  if (ehAprovado(c)) {
    if (prov && c.day! >= localDay(now)) return { chave: "agendado", nivel: "ok", texto: `Agendado para ${ddmm(c.due!)}: horário sai no sorteio` };
    if (c.due! > now) return { chave: "agendado", nivel: "ok", texto: `Agendado para ${quando}` };
    return now - c.due! <= JANELA_PUBLICADOR_MIN * 60_000 ? { chave: "atrasado-pode", nivel: "atencao", texto: "Atrasado: ainda pode sair" } : { chave: "atrasado-nao", nivel: "critico", texto: "Atrasado: não sai sozinho" };
  }
  if (!c.due) return { chave: "revisao", nivel: ehCaixinha(c) ? "info" : "atencao", texto: ehCaixinha(c) ? "Em revisão: sem data, entra no próximo dia ao aprovar" : "Em revisão: sem data" };
  if (prov) return { chave: "revisao", nivel: "info", texto: `Em revisão: ${ddmm(c.due)}, só publica se aprovar` };
  if (c.due < now) return { chave: "revisao", nivel: "atencao", texto: `Em revisão: ${quando} já passou, troque o horário` };
  return { chave: "revisao", nivel: "info", texto: `Em revisão: ${quando}, só publica se aprovar` };
}
// Hora real: o comentário que o publicador grava ao publicar. Só no modo supabase, onde a leitura em lote é uma consulta só.
const horaPublicada = new Map<string, number>();
export function publicadoEmDe(comments: any[]): number | null {
  const c = (comments || []).find((x: any) => /^Publicado pelo publicador/i.test(String(x.comment_text || "")));
  return c ? Number(c.date) || null : null;
}
async function marcarPublicados(cards: Card[], fetcher: any) {
  const alvo = cards.filter((c) => c.state === "postado" || jaPublicado(c));
  const lote = alvo.length ? await loteDe(fetcher) : null;
  if (!lote) return;
  const falta = alvo.filter((c) => !horaPublicada.has(c.id)).map((c) => c.id);
  if (falta.length) {
    const m = await lote.comentariosEmLote(falta).catch(() => new Map<string, any[]>()); // sem a hora real, a tela mostra a prevista
    for (const [id, cs] of m) { const em = publicadoEmDe(cs); if (em) horaPublicada.set(id, em); }
  }
  for (const c of alvo) { c.publicadoEm = horaPublicada.get(c.id) ?? null; c.situacao = situacaoDe(c); }
}
// Toda listagem que decide algo lê até a última página (ERR-2026-040).
async function todasAsPaginas(base: string, fetcher: any, tam = 100): Promise<any[]> {
  const out = new Map<string, any>();
  for (let page = 0; page < 100; page++) {
    const r = await fetcher(`${base}&page=${page}${tam !== 100 ? `&page_size=${tam}` : ""}`);
    const tasks: any[] = r?.tasks || [], antes = out.size;
    for (const t of tasks) out.set(t.id, t);
    if (r?.last_page === true || tasks.length < tam || out.size === antes) break;
  }
  return [...out.values()];
}

// Todas as chamadas da Central passam pelo limitador (≤ 80/min, fila, 429 com espera, leituras iguais deduplicadas).
const limitador = criarLimitador((path, init) => fetch(`https://api.clickup.com/api/v2${path}`, { ...init, headers: { Authorization: clickupKey(), "Content-Type": "application/json", ...(init.headers || {}) }, signal: AbortSignal.timeout(15000) }),
  { portao: portaoClickup });
// CENTRAL_FONTE=supabase (PRJ-TI-008): tudo vai para as tabelas central_*; nenhuma chamada ao ClickUp. Padrão: clickup.
let fonteSb: FonteSupabase | null = null;
async function fonteSupabase(): Promise<FonteSupabase> {
  if (!fonteSb) {
    const { supabase } = await import("../config/supabase");
    fonteSb = criarFonteSupabase(supabase, { central: CENTRAL_LIST_ID, sistema: SISTEMA_LIST_ID });
  }
  return fonteSb;
}
// Leituras iguais ao mesmo tempo (ex.: Hoje pede o resumo duas vezes) viram uma consulta só.
const lendoSb = new Map<string, Promise<any>>();
async function supabaseFetcher(path: string, init: RequestInit = {}) {
  const f = await fonteSupabase();
  if ((init.method || "GET").toUpperCase() !== "GET") return f(path, init);
  const em = lendoSb.get(path);
  if (em) return em;
  const pr = f(path, init).finally(() => lendoSb.delete(path));
  lendoSb.set(path, pr);
  return pr;
}
// No modo supabase as leituras em lote (comentários, miniaturas) vão direto ao banco, sem o limitador do ClickUp.
async function loteDe(fetcher: any): Promise<FonteSupabase | null> {
  if (typeof fetcher?.comentariosEmLote === "function") return fetcher;
  if (fetcher === clickup && fonteCentral() === "supabase") return fonteSupabase();
  return null;
}
async function clickup(path: string, init: RequestInit = {}) {
  if (fonteCentral() === "supabase") return supabaseFetcher(path, init);
  if (!clickupKey()) throw new Error("ClickUp não configurado no servidor.");
  return limitador.pedir(path, init);
}

const cache = new Map<string, { until: number; cards: Card[] }>();
export async function listCards(fromDay: string, days: number, fetcher = clickup): Promise<Card[]> {
  const key = `${fromDay}:${days}`;
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.cards.map((c) => ({ ...c, situacao: situacaoDe(c) }));
  const gt = dayStart(fromDay) - 1, lt = dayStart(fromDay) + days * DAY;
  const out: Card[] = [];
  const tam = (await loteDe(fetcher)) ? 500 : 100; // Supabase: uma página grande em vez de várias de 100
  for (let page = 0; page < 100; page++) {
    const r = await fetcher(`/list/${CENTRAL_LIST_ID}/task?include_closed=true&subtasks=true&page=${page}&due_date_gt=${gt}&due_date_lt=${lt}&order_by=due_date&reverse=true${tam !== 100 ? `&page_size=${tam}` : ""}`);
    const tasks = r?.tasks || [];
    out.push(...tasks.map(toCard).filter((c: Card) => !ehVideo3d(c))); // vídeo 3D nunca entra em grade, filas nem alertas
    if (r?.last_page === true || tasks.length < tam) break;
  }
  out.sort((a, b) => (a.due || 0) - (b.due || 0));
  await marcarPublicados(out, fetcher);
  cache.set(key, { until: Date.now() + 60_000, cards: out });
  return out;
}

export async function aprovarCard(id: string, fetcher = clickup, opcoes: { paraHoje?: boolean } = {}) {
  if (!idCardValido(id)) throw new Error("Card inválido.");
  const t = await fetcher(`/task/${id}?include_markdown_description=true`);
  if (String(t?.list?.id) !== CENTRAL_LIST_ID) throw new Error("Esse card não é da lista do @kaue.fontana.");
  // Caixinha para gravar: "aprovar" (botão antigo, lote, API) significa só "vou gravar". Nunca vira aprovado.
  const cAprov = toCard(t);
  recusarVideo3d(cAprov); // antes de qualquer outra regra: card de vídeo 3D nunca vira "aprovado" (R4)
  if (cAprov.gravar) return vouGravar(id, fetcher);
  // O publicador nunca publica card com arte pendente: aprovar daria a falsa impressão de que vai sair.
  const arte = motivoArte(cAprov.tags);
  if (arte) throw new Error(`Não dá para aprovar: ${arte} Use "Refazer arte" ou corrija o card.`);
  // Caixinha entra no próximo dia incompleto (fila sem data, Kaue 01/11); a de dia vencido volta a entrar. O resto sai no horário marcado.
  if (ehCaixinha(cAprov) && (cAprov.state === "revisao" || caixinhaVencida(cAprov, localDay(Date.now())))) {
    // Corrigida (Corrigir agora): continua no dia dela. Só o dia encerrado ou vencido segue a regra geral.
    const hojeCx = localDay(Date.now());
    const diaFixo = !opcoes.paraHoje && cAprov.state === "revisao" && cAprov.tags.includes("caixinha-corrigida") && cAprov.day && cAprov.day >= hojeCx
      ? (cAprov.day === hojeCx ? await diaDeHojeCaixinha(fetcher).catch(() => null) : cAprov.day) : null;
    if (diaFixo) {
      await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ status: "aprovado" }) });
      cache.clear(); cacheFila = null;
      return;
    }
    // Gerada ou movida para hoje fica em hoje; se a caixinha do dia já encerrou, segue para o próximo dia.
    const ficaHoje = cAprov.state === "revisao" && cAprov.day === localDay(Date.now()) && cAprov.tags.includes("caixinha-movida");
    const dia = opcoes.paraHoje ? await diaDeHojeCaixinha(fetcher) : ficaHoje ? await diaDeHojeCaixinha(fetcher).catch(() => proximoDiaCaixinha(fetcher)) : await proximoDiaCaixinha(fetcher);
    await colocarNoDia(cAprov, dia, fetcher, { status: "aprovado" });
  } else await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ status: "aprovado" }) });
  cache.clear(); cacheFila = null;
}
// Etiquetas que o publicador do Mac (NAO_PUBLICA) respeita: com elas o card não vai ao ar, mesmo aprovado.
export const TAGS_ARTE_TRAVADA = ["sem-arte", "arte-revisar"];
export const TAG_REFAZER_ARTE = "refazer-arte-pedido";
export function motivoArte(tags: string[]): string | null {
  if (tags.includes("arte-revisar")) return "a arte foi reprovada na conferência e o publicador não publica.";
  if (tags.includes("sem-arte")) return "o card está sem arte e o publicador não publica.";
  return null;
}
// O Mac executa o pedido e, se a arte passar, tira as etiquetas. Enquanto a etiqueta existir a tela mostra "refazendo".
export async function pedirRefazerArte(id: string, fetcher = clickup) {
  const d = await cardDetalhe(id, fetcher);
  if (!motivoArte(d.tags)) throw new Error("Esse card não está com a arte pendente.");
  if (d.state === "postado" || d.state === "fechado") throw new Error("Esse card já saiu da fila.");
  if (!d.tags.includes(TAG_REFAZER_ARTE)) await fetcher(`/task/${id}/tag/${TAG_REFAZER_ARTE}`, { method: "POST" });
  cache.clear(); cacheFila = null;
}
export async function vouGravar(id: string, fetcher = clickup) {
  if (!idCardValido(id)) throw new Error("Card inválido.");
  const t = await fetcher(`/task/${id}?include_markdown_description=true`);
  if (String(t?.list?.id) !== CENTRAL_LIST_ID) throw new Error("Esse card não é da lista do @kaue.fontana.");
  const c = toCard(t);
  recusarVideo3d(c);
  if (!c.gravar) throw new Error("Esse card não é uma caixinha para gravar.");
  await fetcher(`/task/${id}/tag/${c.gravar}`, { method: "POST" });
  await fetcher(`/task/${id}/tag/vou-gravar`, { method: "POST" });
  await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ status: "stand-by" }) });
  cache.clear(); cacheFila = null;
}
// Já gravei: sai da lista sem apagar. Desfazer volta para onde estava.
export const TAG_GRAVEI = "gravei";
async function cardParaGravar(id: string, fetcher: typeof clickup) {
  if (!idCardValido(id)) throw new Error("Card inválido.");
  const t = await fetcher(`/task/${id}?include_markdown_description=true`);
  if (String(t?.list?.id) !== CENTRAL_LIST_ID) throw new Error("Esse card não é da lista do @kaue.fontana.");
  const c = toCard(t);
  if (!c.gravar) throw new Error("Esse card não é uma caixinha para gravar.");
  return c;
}
export async function jaGravei(id: string, fetcher = clickup) {
  const c = await cardParaGravar(id, fetcher);
  if (c.state === "postado") throw new Error("Essa caixinha já saiu da lista.");
  await fetcher(`/task/${id}/tag/${c.gravar}`, { method: "POST" }); // a etiqueta mantém o card como "para gravar" no Desfazer
  await fetcher(`/task/${id}/tag/${TAG_GRAVEI}`, { method: "POST" });
  await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ status: "fechado" }) });
  cache.clear(); cacheFila = null;
}
export async function desfazerGravei(id: string, fetcher = clickup) {
  const c = await cardParaGravar(id, fetcher);
  if (!c.tags.includes(TAG_GRAVEI)) throw new Error("Essa caixinha não está marcada como gravada.");
  await fetcher(`/task/${id}/tag/${TAG_GRAVEI}`, { method: "DELETE" });
  await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ status: c.vouGravar ? "stand-by" : "revisão" }) });
  cache.clear(); cacheFila = null;
}

// ---- Instagram (o que realmente saiu hoje) ----
const igToken = () => process.env.META_IG_TOKEN_PUBLICAR || process.env.INST_API_KEY_KAUE || "";
// Nome no Vercel: META_INSTAGRAM_ACCOUNT_ID; no cofre do Mac: META_IG_ACCOUNT_ID. Os dois valem.
const igAccount = () => process.env.META_INSTAGRAM_ACCOUNT_ID || process.env.META_IG_ACCOUNT_ID || "";
export type IgHoje = { feed: number; reels: number; stories: number; limite: { usado: number; total: number } | null; erro: string | null };

async function graph(path: string, params: Record<string, string>) {
  const url = new URL(`https://graph.facebook.com/v23.0/${path}`);
  url.search = new URLSearchParams(params).toString();
  const res = await fetch(url, { headers: { Authorization: `Bearer ${igToken()}` }, signal: AbortSignal.timeout(12000) });
  const body = await res.json();
  if (!res.ok || body.error) throw new Error(`Meta: ${body.error?.message || res.status}`);
  return body;
}

let igCache: { until: number; data: IgHoje } | null = null;
export async function instagramHoje(day: string, g = graph): Promise<IgHoje> {
  if (igCache && igCache.until > Date.now()) return igCache.data;
  const data: IgHoje = { feed: 0, reels: 0, stories: 0, limite: null, erro: null };
  if (!igToken() || !igAccount()) { data.erro = "Instagram não configurado no servidor."; return data; }
  const start = dayStart(day);
  try {
    const media = await g(`${igAccount()}/media`, { fields: "media_product_type,timestamp", limit: "25" });
    for (const m of media.data || []) {
      if (Date.parse(m.timestamp) < start) continue;
      if (m.media_product_type === "REELS") data.reels++; else data.feed++;
    }
    const stories = await g(`${igAccount()}/stories`, { fields: "timestamp", limit: "50" });
    data.stories = (stories.data || []).filter((s: any) => Date.parse(s.timestamp) >= start).length;
    const lim = await g(`${igAccount()}/content_publishing_limit`, { fields: "quota_usage,config" }).catch(() => null);
    const l = lim?.data?.[0];
    if (l) data.limite = { usado: l.quota_usage ?? 0, total: l.config?.quota_total ?? 50 };
  } catch (e: any) { data.erro = e.message; }
  igCache = { until: Date.now() + 120_000, data };
  return data;
}

// ---- Alertas ----
export type Alerta = { nivel: "critico" | "atencao"; texto: string; detalhe: string; cardId?: string; url?: string };
export function alertas(todos: Card[], ig: IgHoje, now = Date.now()): Alerta[] {
  const hoje = localDay(now), out: Alerta[] = [];
  const cards = todos.filter((c) => !c.gravar); // caixinha para gravar não é publicada: não tem horário a perder
  for (const c of cards.filter((c) => c.day === hoje && c.state === "revisao" && c.due && c.due > now && !caixinhaProvisoria(c))) {
    const h = (c.due! - now) / 3600_000;
    out.push({ nivel: h <= 2 ? "critico" : "atencao", texto: `"${c.title}" aguarda sua aprovação`, detalhe: `Sai às ${c.hour || "hoje"}; faltam ${h < 1 ? Math.round(h * 60) + " min" : h.toFixed(1).replace(".", ",") + " h"}.`, cardId: c.id, url: c.url });
  }
  for (const c of cards.filter((c) => c.day === hoje && c.due && c.due < now && c.state !== "postado" && c.state !== "fechado" && c.state !== "standby" && !caixinhaProvisoria(c))) {
    const naJanela = situacaoDe(c, now).chave === "atrasado-pode";
    out.push(ehAprovado(c)
      ? { nivel: naJanela ? "atencao" : "critico", texto: `"${c.title}" passou do horário e não saiu`, detalhe: naJanela ? `Era para ${c.hour || "hoje"}; o publicador ainda pode pegar até ${JANELA_PUBLICADOR_MIN} min depois do horário. Se sair, ele mesmo marca como postado.` : `Era para ${c.hour || "hoje"}; passou da janela de ${JANELA_PUBLICADOR_MIN} min e o publicador não pega mais. Troque o horário para publicar.`, cardId: c.id, url: c.url }
      : { nivel: "critico", texto: `"${c.title}" passou do horário e não saiu`, detalhe: `Era para ${c.hour || "hoje"}; status: ${c.status}.`, cardId: c.id, url: c.url });
  }
  const hora = new Date(now + TZ_OFFSET).getUTCHours();
  const pendentes = cards.filter((c) => c.day === hoje && c.state === "revisao");
  if (hora >= 15 && pendentes.length)
    out.push({ nivel: "critico", texto: `${pendentes.length} aprovação(ões) de hoje ainda parada(s) depois das 15h`, detalhe: "Aprove ou descarte para o horário não ficar vazio." });
  if (!ig.erro && hora >= 18 && ig.stories < METAS.stories)
    out.push({ nivel: "critico", texto: `Stories abaixo da meta: ${ig.stories} de ${METAS.stories}`, detalhe: "Já passou das 18h. Mostre a operação: tela, reunião, entrega (sem dado de cliente)." });
  else if (!ig.erro && hora >= 16 && ig.stories < 5)
    out.push({ nivel: "atencao", texto: `Poucos stories hoje: ${ig.stories}`, detalhe: "Abaixo de 5 depois das 16h. Sugestão: bastidor da operação, tela de análise, reunião do time." });
  if (ig.limite && ig.limite.usado >= ig.limite.total * 0.8)
    out.push({ nivel: "atencao", texto: `Limite de publicação perto do fim: ${ig.limite.usado} de ${ig.limite.total}`, detalhe: "Limite da Meta nas últimas 24h." });
  if (ig.erro) out.push({ nivel: "atencao", texto: "Não foi possível ler o Instagram agora", detalhe: ig.erro });
  return out.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "critico" ? -1 : 1));
}

// ---- Datas para conferir: o que a tela diz e o que o publicador vai fazer não batem ----
export type AvisoData = { regra: number; nivel: "critico" | "atencao"; cardId: string; titulo: string; formato: Formato; quando: string; problema: string; acao: string };
const INICIO_PUBLICADOR = dayStart("2026-10-31"); // antes disso publicava pelo Metricool: post antigo nunca terá ig_media_id
// Dia e hora escritos no nome. Muito card não tem hora no nome: só confere o que está escrito.
function nomeDiverge(c: Card): string | null {
  if (!c.due) return null;
  const parts = c.name.split(" — ");
  const d = String(parts[1] || "").match(/^(\d{2})\/(\d{2})$/);
  if (d && `${d[1]}/${d[2]}` !== ddmm(c.due)) return `O nome diz ${d[1]}/${d[2]}, mas a data de publicação é ${ddmm(c.due)}.`;
  const h = c.name.match(/\((\d{1,2})h(\d{2})?\)\s*$/);
  if (!h || ehCaixinha(c)) return null; // caixinha: a hora vem do sorteio e o nome não acompanha
  const dt = local(c.due);
  if (Number(h[1]) !== dt.getUTCHours() || (h[2] && Number(h[2]) !== dt.getUTCMinutes())) return `O nome diz ${h[0].trim()}, mas o horário de publicação é ${hhmm(c.due)}.`;
  return null;
}
function regraDoCard(c: Card, now: number): Omit<AvisoData, "cardId" | "titulo" | "formato" | "quando"> | null {
  const aviso = (regra: number, nivel: AvisoData["nivel"], problema: string, acao: string) => ({ regra, nivel, problema, acao });
  const pub = jaPublicado(c), ativo = ehAprovado(c) || c.state === "revisao", trocar = "Abra o card e use Trocar horário.";
  const sit = situacaoDe(c, now), emPublicacao = sit.chave === "falha" || sit.chave === "travado" || sit.chave === "publicando";
  if (ehAprovado(c) && !c.due && !pub) return aviso(1, "critico", "Aprovado sem data: não será publicado.", "Abra o card e escolha dia e hora.");
  if (ehAprovado(c) && c.due && !pub && !emPublicacao && now - c.due > ATRASO_AVISO_MIN * 60_000) {
    if (sit.chave === "atrasado-pode") return aviso(2, "atencao", "Aprovado, passou do horário e ainda não saiu.", `O publicador ainda pode pegar até ${hhmm(c.due + JANELA_PUBLICADOR_MIN * 60_000)}. Se não sair, troque o horário.`);
    return aviso(2, "critico", "Aprovado, passou do horário e não vai sair sozinho.", `${trocar} Sem nova data ele não publica.`);
  }
  if (sit.chave === "falha") return aviso(3, "critico", "O publicador tentou e falhou.", "Veja o motivo no histórico do card, corrija e troque o horário.");
  if (sit.chave === "travado") return aviso(3, "critico", `Travado em "publicando" há mais de ${TRAVADO_MIN} min.`, "Confira no Instagram se saiu antes de publicar de novo.");
  if (ehAprovado(c) && !pub && c.due && c.due > now && c.due - now < DAY && motivoArte(c.tags)) return aviso(4, "critico", `Sai em menos de 24 h, mas ${motivoArte(c.tags)}`, 'Abra o card e use "Refazer arte".');
  if (c.state === "postado") {
    if (c.due && c.due > now) return aviso(5, "atencao", "Marcado como publicado, com data futura.", "Confira no Instagram. Se não saiu, volte o card para revisão; se saiu, corrija a data.");
    if (c.igMediaId === null && !pub && (c.due ?? now) >= INICIO_PUBLICADOR) return aviso(5, "atencao", "Marcado como publicado, sem confirmação do Instagram.", "Confira no Instagram se o post saiu.");
  }
  if (c.state === "revisao" && !ehCaixinha(c) && !pub) { // caixinha em revisão não tem dia até aprovar: é a fila dela
    if (!c.due) return aviso(6, "atencao", "Em revisão e sem data.", "Abra o card e escolha dia e hora antes de aprovar.");
    if (c.due < now) return aviso(6, "atencao", "Em revisão e o horário já passou.", `${trocar} Aprovar sem trocar não publica.`);
  }
  if (pub && c.state !== "postado") return aviso(7, "atencao", `Já foi ao Instagram, mas o status é "${c.status}".`, "Confira o post e deixe o card como postado.");
  const nome = ativo ? nomeDiverge(c) : null;
  if (nome) return aviso(9, "atencao", nome, `Vale o horário de publicação. ${trocar} Ela acerta o nome junto.`);
  if (ativo && c.due && !caixinhaProvisoria(c) && local(c.due).getUTCHours() < 6) return aviso(10, "atencao", `Horário fora do padrão: ${hhmm(c.due)}.`, `Confira se é isso mesmo. ${trocar}`);
  return null;
}
export function avisosDeDatas(todos: Card[], now = Date.now()): AvisoData[] {
  const hoje = localDay(now), out: AvisoData[] = [];
  const quando = (c: Card) => (c.due ? `${ddmm(c.due)} ${caixinhaProvisoria(c) ? "" : hhmm(c.due)}`.trim() : "sem data");
  const unicos = [...new Map(todos.map((c) => [c.id, c])).values()];
  // Fora de tudo: stand-by, caixinha para gravar, vídeo 3D, coringa e caixinha que ainda espera o sorteio do lote.
  const cards = unicos.filter((c) => c.state !== "standby" && !c.gravar && !c.tags.includes("video-3d") && !c.tags.includes("coringa") && !(caixinhaProvisoria(c) && c.day! >= hoje));
  for (const c of cards) {
    if (c.state === "fechado" && !jaPublicado(c)) continue;
    const r = regraDoCard(c, now);
    if (r) out.push({ ...r, cardId: c.id, titulo: c.title, formato: c.formato, quando: quando(c) });
  }
  // Dois cards no mesmo horário: story não disputa com post do feed; caixinha sai em lotes.
  const grupos = new Map<string, Card[]>();
  for (const c of cards) {
    if (!c.due || ehCaixinha(c) || c.state === "fechado" || jaPublicado(c)) continue;
    const k = `${c.formato === "story" ? "s" : "f"}:${Math.floor(c.due / 60_000)}`;
    grupos.set(k, [...(grupos.get(k) || []), c]);
  }
  for (const g of grupos.values()) {
    const ativos = g.filter((c) => c.state !== "postado");
    if (g.length < 2 || !ativos.length) continue;
    const c = ativos[0], outros = g.filter((x) => x !== c).map((x) => `"${x.title}"`).join(", ");
    out.push({ regra: 8, nivel: "atencao", cardId: c.id, titulo: c.title, formato: c.formato, quando: quando(c), problema: `Mesmo horário de ${outros}.`, acao: "Abra o card e use Trocar horário em um deles." });
  }
  return out.sort((a, b) => a.regra - b.regra || a.quando.localeCompare(b.quando));
}
const CACHE_AVISOS = "avisos-datas";
// Janela de -7 a +15 dias, mais o que a janela não pega: aprovado de qualquer data e revisão sem data, com todas as páginas.
export async function cardsDosAvisos(fetcher = clickup, now = Date.now()): Promise<Card[]> {
  const hit = fetcher === clickup ? cache.get(CACHE_AVISOS) : undefined;
  if (hit && hit.until > Date.now()) return hit.cards;
  const lote = await loteDe(fetcher), tam = lote ? 500 : 100;
  const [janela, aprovados, revisao] = await Promise.all([listCards(localDay(now - 7 * DAY), 23, fetcher),
    todasAsPaginas(`/list/${CENTRAL_LIST_ID}/task?statuses[]=aprovado&include_closed=false`, fetcher, tam),
    todasAsPaginas(`/list/${CENTRAL_LIST_ID}/task?statuses[]=${encodeURIComponent("revisão")}&include_closed=false${lote ? "&sem_data=true" : ""}`, fetcher, tam)]);
  const extras = [...aprovados, ...revisao.filter((t: any) => !t.due_date)].map(toCard);
  const cards = [...new Map([...extras, ...janela].map((c) => [c.id, c])).values()];
  if (fetcher === clickup) cache.set(CACHE_AVISOS, { until: Date.now() + 60_000, cards });
  return cards;
}
export async function avisosDatas(fetcher = clickup, now = Date.now()): Promise<AvisoData[]> {
  return avisosDeDatas(await cardsDosAvisos(fetcher, now), now);
}

// ---- Métricas, formatos e orgânico → pago (Instagram, últimos 28 dias) ----
export type PostMetrica = { id: string; data: string; tipo: "carrossel" | "reel" | "foto"; legenda: string; link: string; thumb: string | null;
  alcance: number; views: number; salvos: number; compart: number; coment: number; curtidas: number; salvosMil: number; enviosMil: number };
export type Metricas = { seguidores: number | null; alcanceDia: Array<{ dia: string; alcance: number }>; alcance28: number; posts: PostMetrica[]; erro: string | null; alcanceFonte?: "conta" | "posts" };
// Plano B do gráfico: soma o alcance de cada post no dia em que saiu (quando o insight diário da conta não vem).
export function alcancePorDiaDosPosts(posts: PostMetrica[]) {
  const m = new Map<string, number>();
  for (const p of posts) { const d = localDay(Date.parse(p.data)); m.set(d, (m.get(d) || 0) + p.alcance); }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([dia, alcance]) => ({ dia, alcance }));
}

const tipoDe = (m: any): PostMetrica["tipo"] => m.media_product_type === "REELS" || m.media_type === "VIDEO" ? "reel" : m.media_type === "CAROUSEL_ALBUM" ? "carrossel" : "foto";
const porMil = (n: number, base: number) => base ? Math.round((n / base) * 10000) / 10 : 0;

let metCache: { until: number; data: Metricas } | null = null;
// ---- Melhores horários (Kaue, 07/11): pelos posts do perfil nos últimos 90 dias ----
// O Instagram devolve vazio o "seguidores online" desta conta (testado em 07/11). Então a régua é o próprio histórico:
// alcance de cada post dividido pela mediana do mesmo tipo (reel puxa mais que carrossel), média por hora de publicação.
export type HoraScore = { hora: number; n: number; indice: number; alcanceMedio: number; salvosEnviosMil: number; confianca: "dado" | "sinal" };
export const MIN_HORA = 4;
export function rankHorarios(posts: Array<{ data: string; tipo: string; alcance: number; salvos: number; compart: number }>): HoraScore[] {
  const med = (xs: number[]) => { const o = [...xs].sort((a, b) => a - b); return o.length ? (o.length % 2 ? o[(o.length - 1) / 2] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2) : 0; };
  const porTipo = new Map<string, number>();
  for (const t of new Set(posts.map((x) => x.tipo))) porTipo.set(t, med(posts.filter((x) => x.tipo === t).map((x) => x.alcance)) || 1);
  const grupos = new Map<number, typeof posts>();
  for (const x of posts) { const h = new Date(Date.parse(x.data) + TZ_OFFSET).getUTCHours(); grupos.set(h, [...(grupos.get(h) || []), x]); }
  return [...grupos.entries()].map(([hora, xs]) => {
    const alc = xs.reduce((s, x) => s + x.alcance, 0);
    return { hora, n: xs.length, indice: Math.round((xs.reduce((s, x) => s + x.alcance / (porTipo.get(x.tipo) || 1), 0) / xs.length) * 100) / 100,
      alcanceMedio: Math.round(alc / xs.length), salvosEnviosMil: alc ? Math.round(((xs.reduce((s, x) => s + x.salvos + x.compart, 0)) / alc) * 10000) / 10 : 0, confianca: (xs.length >= MIN_HORA ? "dado" : "sinal") as HoraScore["confianca"] };
  }).sort((a, b) => b.indice - a.indice || b.n - a.n);
}
/** Os n melhores, com pelo menos 2 h entre eles e só horário com amostra mínima; faltando, completa com os de pouca amostra (marcados). */
export function escolherHorarios(rank: HoraScore[], n: number) {
  const ok = (h: number, xs: number[]) => h >= 6 && h <= 23 && xs.every((y) => Math.abs(y - h) >= 2);
  const out: number[] = [];
  for (const pass of ["dado", "sinal"] as const) for (const r of rank) if (out.length < n && r.confianca === pass && ok(r.hora, out)) out.push(r.hora);
  for (const h of [...GRADE_HORAS, ...HORAS_EXTRA_FEED]) if (out.length < n && ok(h, out)) out.push(h);
  for (const h of [...GRADE_HORAS, ...HORAS_EXTRA_FEED]) if (out.length < n && !out.includes(h)) out.push(h); // meta alta: aceita menos de 2 h
  return out.sort((a, b) => a - b);
}
let horCache: { until: number; data: any } | null = null;
/* Cache compartilhado no banco (24/11): na Vercel cada servidor tinha a sua cópia na memória e, a cada reinício, refazia
   ~63 chamadas ao Instagram (métricas) ou ~100 (horários). Agora todos leem a mesma cópia em crm_config. Só vale com a API
   de verdade (nos testes, com graph falso, segue só a memória). */
async function lerCacheBanco<T>(chave: string, g: unknown): Promise<{ until: number; data: T } | null> {
  if (g !== graph || process.env.NODE_ENV === "test") return null;
  try { const { supabase } = await import("../config/supabase"); const { data } = await supabase.from("crm_config").select("value").eq("key", chave).maybeSingle(); const v = data?.value as any; return v && Number(v.until) > Date.now() ? v : null; } catch { return null; }
}
async function gravarCacheBanco(chave: string, valor: { until: number; data: unknown }, g: unknown) {
  if (g !== graph || process.env.NODE_ENV === "test") return;
  try { const { supabase } = await import("../config/supabase"); await supabase.from("crm_config").upsert({ key: chave, value: valor }, { onConflict: "key" }); } catch { /* sem banco: fica só a memória */ }
}
export async function melhoresHorarios(n: unknown, g = graph) {
  const alvo = Math.max(1, Math.min(12, Number(n) || METAS.feed));
  if (!horCache || horCache.until < Date.now()) horCache = await lerCacheBanco("ig_horarios_cache", g);
  if (!horCache || horCache.until < Date.now()) {
    if (!igToken() || !igAccount()) throw new Error("Instagram não configurado no servidor.");
    const desde = Math.floor(Date.now() / 1000) - 90 * 86400;
    const media = await g(`${igAccount()}/media`, { fields: "id,media_type,media_product_type,timestamp", since: String(desde), limit: "100" });
    const lista = (media.data || []).slice(0, 100), posts: Array<{ data: string; tipo: string; alcance: number; salvos: number; compart: number }> = [];
    for (let i = 0; i < lista.length; i += 8) posts.push(...await Promise.all(lista.slice(i, i + 8).map(async (m: any) => {
      const ins = await g(`${m.id}/insights`, { metric: "reach,saved,shares" }).catch(() => ({ data: [] }));
      const v = Object.fromEntries((ins.data || []).map((x: any) => [x.name, x.values?.[0]?.value || 0]));
      return { data: m.timestamp, tipo: tipoDe(m), alcance: v.reach || 0, salvos: v.saved || 0, compart: v.shares || 0 };
    })));
    const datas = posts.map((x) => Date.parse(x.data)).filter(Number.isFinite);
    horCache = { until: Date.now() + 6 * 3600_000, data: { posts: posts.length, de: datas.length ? localDay(Math.min(...datas)) : null, ate: datas.length ? localDay(Math.max(...datas)) : null, rank: rankHorarios(posts.filter((x) => x.alcance > 0)) } };
    await gravarCacheBanco("ig_horarios_cache", horCache, g);
  }
  return { ...horCache.data, sugeridos: escolherHorarios(horCache.data.rank, alvo), alvo };
}

export async function metricas(g = graph): Promise<Metricas> {
  if (metCache && metCache.until > Date.now()) return metCache.data;
  const doBanco = await lerCacheBanco<Metricas>("ig_metricas_cache", g);
  if (doBanco) { metCache = doBanco; return doBanco.data; }
  const out: Metricas = { seguidores: null, alcanceDia: [], alcance28: 0, posts: [], erro: null, alcanceFonte: "conta" };
  if (!igToken() || !igAccount()) { out.erro = "Instagram não configurado no servidor."; return out; }
  try {
    const now = Math.floor(Date.now() / 1000), desde = now - 28 * 86400;
    const [conta, reach, media] = await Promise.all([
      g(igAccount(), { fields: "followers_count" }),
      g(`${igAccount()}/insights`, { metric: "reach", period: "day", since: String(desde), until: String(now) }).catch(() => ({ data: [] })),
      g(`${igAccount()}/media`, { fields: "id,caption,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url,like_count,comments_count", since: String(desde), limit: "100" }),
    ]);
    out.seguidores = conta.followers_count ?? null;
    out.alcanceDia = (reach.data?.[0]?.values || []).map((v: any) => ({ dia: localDay(Date.parse(v.end_time) - DAY), alcance: v.value || 0 }));
    out.alcance28 = out.alcanceDia.reduce((s, d) => s + d.alcance, 0);
    const lista = (media.data || []).slice(0, 60);
    for (let i = 0; i < lista.length; i += 6) {
      const lote = await Promise.all(lista.slice(i, i + 6).map(async (m: any) => {
        const ins = await g(`${m.id}/insights`, { metric: "reach,saved,shares,views" }).catch(() => ({ data: [] }));
        const v = Object.fromEntries((ins.data || []).map((x: any) => [x.name, x.values?.[0]?.value || 0]));
        const alcance = v.reach || 0;
        return { id: m.id, data: m.timestamp, tipo: tipoDe(m), legenda: String(m.caption || "").split("\n")[0].slice(0, 120), link: m.permalink,
          thumb: m.thumbnail_url || (m.media_type === "VIDEO" ? null : m.media_url) || null, alcance, views: v.views || 0, salvos: v.saved || 0, compart: v.shares || 0,
          coment: m.comments_count || 0, curtidas: m.like_count || 0, salvosMil: porMil(v.saved || 0, alcance), enviosMil: porMil(v.shares || 0, alcance) } as PostMetrica;
      }));
      out.posts.push(...lote);
    }
  } catch (e: any) { out.erro = e.message; }
  if (!out.alcanceDia.length && out.posts.length) { out.alcanceDia = alcancePorDiaDosPosts(out.posts); out.alcanceFonte = "posts"; }
  // Erro não fica 30 min no cache (uma falha passageira apagava o gráfico da aba Aprender).
  metCache = { until: Date.now() + (out.erro ? 2 * 60_000 : 30 * 60_000), data: out };
  if (!out.erro) await gravarCacheBanco("ig_metricas_cache", metCache, g);
  return out;
}

export type Formato28 = { tipo: PostMetrica["tipo"]; posts: number; alcanceMedio: number; salvosMil: number; enviosMil: number; leitura: "acima" | "na média" | "abaixo" };
export function porFormato(posts: PostMetrica[]): Formato28[] {
  const total = posts.reduce((s, p) => s + p.alcance, 0) / (posts.length || 1);
  const tipos = [...new Set(posts.map((p) => p.tipo))];
  return tipos.map((tipo) => {
    const ps = posts.filter((p) => p.tipo === tipo), alc = ps.reduce((s, p) => s + p.alcance, 0);
    const media = Math.round(alc / ps.length);
    return { tipo, posts: ps.length, alcanceMedio: media, salvosMil: porMil(ps.reduce((s, p) => s + p.salvos, 0), alc), enviosMil: porMil(ps.reduce((s, p) => s + p.compart, 0), alc),
      leitura: media >= total * 1.3 ? "acima" : media < total * 0.7 ? "abaixo" : "na média" } as Formato28;
  }).sort((a, b) => b.alcanceMedio - a.alcanceMedio);
}

// Candidatos a impulsionar: últimos 14 dias, alcance mínimo, ordenados por salvos + envios por mil.
export function candidatosPago(posts: PostMetrica[], now = Date.now()) {
  const alvo = posts.filter((p) => Date.parse(p.data) > now - 14 * DAY && p.alcance >= 100);
  return alvo.map((p) => ({ ...p, forca: Math.round((p.salvosMil + p.enviosMil) * 10) / 10 })).sort((a, b) => b.forca - a.forca).slice(0, 5);
}

// ---- Aprovação em 1 toque: detalhe do card, validador, correção e troca de horário ----
export const HASHTAGS_BASE = ["#mercadolivre", "#ecommerce", "#marketplace", "#vendasonline"];
const HASHTAGS_AMPLAS = ["#vendas", "#vendasnainternet", "#empreender", "#negociosonline", "#lojavirtual"];
export type Checagem = { regra: string; ok: boolean; detalhe: string };
export type Caixinha = { pergunta: string; resposta: string };
export type CardDetalhe = Card & { capa?: string | null; capaAprovada?: boolean; capaCorrecao?: boolean;  caixinha?: Caixinha | null; legenda: string; notas: string; funil: string | null; pilar: string | null; intencao: string | null; slides: string[]; imagens: string[]; videos: string[]; checagens: Checagem[]; descricao: string };

// Legenda = exatamente o que o publicador do Mac (publicador_kaue.py: legenda_de / FIM_LEGENDA / INTERNO) manda ao Instagram.
// Fontes, instruções e notas para o Kaue ficam fora e nunca contam para o limite de 2.200 caracteres.
export const FIM_LEGENDA = String.raw`\n\s*(?:#{1,6}\s|\*\*|fontes?\b|produzido pela|---|obs\.?:|verificador|notas para o kaue|material do direct)`;
export const INTERNO = /(^|\n)\s*#{1,6}\s|\*\*|\bfontes?\s*:|verificador|acervo \d|\bAH-\d|\bPROV-\d|§|atualizado em \d|anexos s[ãa]o|material do direct|confirmar com|kaue,? responda/i;
const RE_LEGENDA = new RegExp(String.raw`legenda pronta\s*:?\s*\n([\s\S]*?)(?:` + FIM_LEGENDA + "|$)", "i");
export function legendaDe(desc: string): string {
  const m = String(desc || "").match(RE_LEGENDA);
  return m ? m[1].trim() : "";
}
// Tudo o que não vai ao Instagram (cabeçalho, slides, fontes, notas): mostrado à parte como "Notas para você".
export function notasDe(desc: string): string {
  const d = String(desc || "");
  const m = d.match(RE_LEGENDA);
  if (!m || m.index === undefined) return d.trim();
  const ini = m.index, fim = ini + m[0].indexOf(m[1]) + m[1].length;
  return (d.slice(0, ini) + "\n" + d.slice(fim)).replace(/\n{3,}/g, "\n\n").trim();
}
export function secao(desc: string, titulo: RegExp, fim: RegExp) {
  const i = desc.search(titulo);
  if (i < 0) return "";
  const resto = desc.slice(i).replace(titulo, "");
  const j = resto.search(fim);
  return (j < 0 ? resto : resto.slice(0, j)).trim();
}

export function validar(legenda: string): Checagem[] {
  const tags = (legenda.match(/#[\p{L}\d_]+/gu) || []).map((t) => t.toLowerCase());
  const fora = tags.filter((t) => !HASHTAGS_BASE.includes(t) && !HASHTAGS_AMPLAS.includes(t));
  const faltam = HASHTAGS_BASE.filter((t) => !tags.includes(t));
  return [
    { regra: "Legenda presente", ok: legenda.length > 40, detalhe: legenda.length > 40 ? "Legenda encontrada no card." : "Não achei a seção \"Legenda pronta\" no card." },
    { regra: "5 hashtags de alcance (AJ-069)", ok: tags.length === 5 && !fora.length && !faltam.length,
      detalhe: tags.length !== 5 ? `Tem ${tags.length} hashtags; o padrão é 5.` : fora.length ? `Fora do padrão: ${fora.join(" ")}.` : faltam.length ? `Faltam: ${faltam.join(" ")}.` : "Ok." },
    { regra: "Sem \"dono\" (AJ-030)", ok: !/\bdon[oa]s?\b/i.test(legenda), detalhe: /\bdon[oa]s?\b/i.test(legenda) ? "A legenda usa \"dono\"; troque por seller ou vendedor." : "Ok." },
    { regra: "Termina com pergunta ou chamada", ok: /[?]\s*(#|$)|coment[ae]|link na bio|direct/i.test(legenda.replace(/\s*#[\p{L}\d_]+/gu, "").trim().slice(-200)), detalhe: "Confere se o fim da legenda chama a pessoa para agir." },
  ];
}

// Caixinha: "Pergunta: ...\n\nResposta:\n...\n\n## Fontes ..." (gerador caixinhas.py v2). O que vem depois de "## Fontes" é interno.
export function caixinhaDe(desc: string): Caixinha | null {
  const texto = desc.split(/\n\s*#{1,3}\s*Fontes?\b/i)[0];
  const pergunta = texto.match(/Pergunta:\s*([^\n]+)/i)?.[1].trim() || "";
  if (!pergunta) return null;
  const resposta = secao(texto, /Resposta:\s*/i, /\n\s*(Tema:|Fonte)/i).replace(/^\(s[oó] a pergunta[^)]*\)$/i, "");
  return { pergunta, resposta };
}
export function checarCaixinha(cx: Caixinha, temImagem: boolean): Checagem[] {
  const n = cx.resposta.split(/\s+/).filter(Boolean).length;
  return [
    { regra: "Pergunta curta", ok: cx.pergunta.length <= 120, detalhe: `${cx.pergunta.length} caracteres.` },
    { regra: "Resposta de 20 a 90 palavras (ou ao vivo)", ok: !n || (n >= 20 && n <= 90), detalhe: n ? `${n} palavras.` : "Só a pergunta: o Kaue responde ao vivo." },
    { regra: "Sem fonte no texto do story", ok: !/\bSOP\b|fonte:/i.test(`${cx.pergunta}\n${cx.resposta}`), detalhe: "A fonte fica só em \"## Fontes\", nunca no story." },
    { regra: "Imagem anexada", ok: temImagem, detalhe: temImagem ? "Ok." : "O card está sem o PNG da caixinha." },
  ];
}

export function detalhar(t: any): CardDetalhe {
  const c = toCard(t);
  const desc = String(t.markdown_description || t.description || "");
  const cx = c.formato === "story" && (c.tipoStory === "Caixinha" || c.tags.includes("caixinha")) ? caixinhaDe(desc) : null;
  const legenda = legendaDe(desc);
  const slidesTxt = secao(desc, /\n\s*slides\s*\n/i, /\n\s*legenda pronta/i);
  const todasImgs = (t.attachments || []).filter((a: any) => /^(png|jpe?g|webp)$/i.test(a.extension || ""))
    .sort((a: any, b: any) => String(a.title).localeCompare(String(b.title), "pt-BR", { numeric: true }));
  // Capa do Reels (capa_reel.py): imagem com "capa" no nome num card com vídeo. Fica fora dos slides.
  const temVid = (t.attachments || []).some((a: any) => /^(mp4|mov)$/i.test(a.extension || ""));
  const capaA = temVid ? todasImgs.find((a: any) => /capa/i.test(String(a.title))) : null;
  const imagens = todasImgs.filter((a: any) => a !== capaA).map((a: any) => a.url);
  const capaAprovada = c.tags.includes("capa-aprovada");
  const checaCapa: Checagem[] = c.formato === "reel" ? [{ regra: "Capa aprovada (aviso, não trava)", ok: capaAprovada, detalhe: !capaA ? "O editor ainda não mandou a capa; sem ela a Meta usa um quadro do vídeo." : c.tags.includes("capa-correcao") ? "Correção da capa pedida." : "Capa ainda não aprovada." }] : [];
  return { ...c, legenda, notas: notasDe(desc).slice(0, 6000), descricao: desc.slice(0, 6000), funil: desc.match(/Funil:\s*([^·\n]+)/i)?.[1].trim() || null, pilar: desc.match(/Pilar:\s*([^·\n]+)/i)?.[1].trim() || null,
    intencao: desc.match(/Inten[cç][aã]o:\s*([^\n]+)/i)?.[1].trim() || null, slides: ("\n" + slidesTxt).split(/\n\s*\d+\.\s*/).map((s) => s.trim()).filter(Boolean),
    imagens, videos: (t.attachments || []).filter((a: any) => /^(mp4|mov)$/i.test(a.extension || "")).map((a: any) => a.url), checagens: [...validar(legenda), ...checaCapa], capa: capaA?.url || null, capaAprovada, capaCorrecao: c.tags.includes("capa-correcao"),
    ...(cx ? { caixinha: cx, legenda: [cx.pergunta, cx.resposta].filter(Boolean).join("\n\n"), checagens: checarCaixinha(cx, imagens.length > 0) } : {}) };
}

// ---- Histórico de correções do card (comentários do ClickUp) ----
// Pedido: "Correção pedida pela Central…" ou comentário do Kaue que não é nosso. Resposta: "Ajuste aplicado…" / "Correção…".
export const PREFIXOS_NOSSOS = ["Sistema:", "Correção", "Ajuste aplicado", "Programado", "Postado", "Publicado", "Calendário reorganizado", "Descartado", "Capa"];
export type EventoHistorico = { id: string; data: number; autor: string; tipo: "pedido" | "resposta" | "sistema"; texto: string };
export function tipoComentario(texto: string): EventoHistorico["tipo"] {
  const t = texto.trim();
  if (/^Correção pedida pela Central/i.test(t)) return "pedido";
  if (/^(✅|Ajuste aplicado|Correção|Card anterior)/i.test(t)) return "resposta";
  if (/not[ií]cia expirad|^teste\b/i.test(t)) return "sistema";
  if (PREFIXOS_NOSSOS.some((p) => t.startsWith(p))) return "sistema";
  return "pedido";
}
export function historicoDe(comments: any[]): { eventos: EventoHistorico[]; correcoes: number; pendente: boolean } {
  const eventos = (comments || []).map((c: any) => {
    const texto = String(c.comment_text || "").trim();
    return { id: String(c.id), data: Number(c.date || 0), autor: String(c.user?.username || c.user?.email || ""), tipo: tipoComentario(texto),
      texto: texto.replace(/^Correção pedida pela Central de Marketing \([^)]*\):\s*/i, "").slice(0, 1500) };
  }).filter((e) => e.texto).sort((a, b) => a.data - b.data);
  const pedidos = eventos.filter((e) => e.tipo === "pedido");
  const ult = [...eventos].reverse().find((e) => e.tipo !== "sistema");
  return { eventos, correcoes: pedidos.length, pendente: ult?.tipo === "pedido" };
}
export async function historicoCard(id: string, fetcher = clickup) {
  await cardDetalhe(id, fetcher);
  const r = await fetcher(`/task/${id}/comment`);
  return historicoDe(r?.comments || []);
}

// ---- Fila de aprovação (aba Aprovar): classificação, prioridade e correções em lote ----
export type Fila = "aprovar" | "corrigidos" | "aguardando" | "agendados" | "publicados";
export type TipoFila = "feed" | "reels" | "stories" | "caixinhas";
export type ResumoCorrecao = { correcoes: number; pendente: boolean; ultimoPedido: string | null; ultimaResposta: string | null; respostaEm: number | null; pedidoEm: number | null };
export type Urgencia = "atrasado" | "vermelho" | "amarelo" | "normal";
export type ItemFila = Card & ResumoCorrecao & { fila: Fila; tipo: TipoFila; minutos: number | null; urgencia: Urgencia; semHistorico: "" | "desligado" | "carregando" };
export const FILAS: Fila[] = ["aprovar", "corrigidos", "aguardando", "agendados", "publicados"];
export const TIPOS_FILA: TipoFila[] = ["feed", "reels", "stories", "caixinhas"];

export function tipoFila(c: Card): TipoFila {
  if (ehCaixinha(c)) return "caixinhas";
  return c.formato === "story" ? "stories" : c.formato === "reel" ? "reels" : "feed";
}
export function resumoCorrecao(comments: any[]): ResumoCorrecao {
  const h = historicoDe(comments);
  const uteis = h.eventos.filter((e) => e.tipo !== "sistema");
  const ped = [...uteis].reverse().find((e) => e.tipo === "pedido") || null;
  const resp = [...uteis].reverse().find((e) => e.tipo === "resposta") || null;
  return { correcoes: h.correcoes, pendente: h.pendente, ultimoPedido: ped?.texto.slice(0, 400) || null, ultimaResposta: resp?.texto.slice(0, 400) || null, respostaEm: resp?.data || null, pedidoEm: ped?.data || null };
}
export function urgenciaDe(due: number | null, now = Date.now()): { minutos: number | null; urgencia: Urgencia } {
  if (!due) return { minutos: null, urgencia: "normal" };
  const minutos = Math.round((due - now) / 60_000);
  return { minutos, urgencia: minutos < 0 ? "atrasado" : minutos < 120 ? "vermelho" : minutos < 24 * 60 ? "amarelo" : "normal" };
}
// Para aprovar = revisão sem pedido pendente e sem ajuste a conferir; Corrigidos = último comentário útil é o ajuste,
// depois de um pedido; Aguardando = último comentário útil é pedido; Agendados = aprovado com data futura; Publicados = postado nos últimos 7 dias.
export function classificar(c: Card, r: ResumoCorrecao | undefined, now = Date.now()): Fila | null {
  if (c.state === "postado") return c.due && c.due > now - 7 * DAY ? "publicados" : null;
  if (c.state === "aprovado" || c.state === "programado") return c.due && c.due > now ? "agendados" : null;
  if (c.state === "standby" && c.tags.includes(TAG_APP)) return "agendados"; // espera o Kaue postar pelo app: fica à vista
  if (c.state !== "revisao") return null;
  if (r?.pendente) return "aguardando";
  if (r && r.correcoes > 0 && r.respostaEm && (!r.pedidoEm || r.respostaEm >= r.pedidoEm)) return "corrigidos";
  return "aprovar";
}
// Ordem: o que vence primeiro no topo (atrasados primeiro, por serem os menores); publicados do mais recente para trás.
export function ordenarFila(itens: ItemFila[]): ItemFila[] {
  const vence = (i: ItemFila) => i.due ?? Number.MAX_SAFE_INTEGER;
  return [...itens].sort((a, b) => a.fila === "publicados" && b.fila === "publicados" ? (b.due || 0) - (a.due || 0) : vence(a) - vence(b) || a.title.localeCompare(b.title));
}
export function montarFila(cards: Card[], resumos: Map<string, ResumoCorrecao>, now = Date.now(), caixinhasLigadas = true) {
  const itens: ItemFila[] = [];
  for (const c of cards) {
    const r = resumos.get(c.id);
    const fila = classificar(c, r, now);
    if (!fila) continue;
    const u = fila === "publicados" ? { minutos: null, urgencia: "normal" as Urgencia } : urgenciaDe(c.due, now);
    const tipo = tipoFila(c);
    const precisa = c.state === "revisao" || fila === "agendados";
    const semHistorico = r || !precisa ? "" : tipo === "caixinhas" && !caixinhasLigadas ? "desligado" : "carregando";
    itens.push({ ...c, correcoes: 0, pendente: false, ultimoPedido: null, ultimaResposta: null, respostaEm: null, pedidoEm: null, ...(r || {}), fila, tipo, ...u, semHistorico });
  }
  const contagens = Object.fromEntries(FILAS.map((f) => [f, Object.fromEntries(TIPOS_FILA.map((t) => [t, itens.filter((i) => i.fila === f && i.tipo === t).length]))])) as Record<Fila, Record<TipoFila, number>>;
  return { itens: ordenarFila(itens), contagens };
}
// Comentários por card em lote, com cache por versão do card (date_updated) e poucas chamadas simultâneas (limite do ClickUp).
const cacheComentarios = new Map<string, { updated: number; until: number; r: ResumoCorrecao }>();
export function limparCacheComentarios() { cacheComentarios.clear(); }
export async function resumosCorrecao(cards: Card[], fetcher = clickup, paralelo = 4, limite = Infinity): Promise<Map<string, ResumoCorrecao>> {
  const out = new Map<string, ResumoCorrecao>();
  const falta: Card[] = [];
  for (const c of cards) {
    const hit = cacheComentarios.get(c.id);
    if (hit && hit.updated === (c.updated || 0) && hit.until > Date.now()) out.set(c.id, hit.r); else falta.push(c);
  }
  // Teto de leituras por carregamento: primeiro os que vencem antes; o resto completa na próxima chamada (cache).
  const lote = falta.length ? await loteDe(fetcher) : null;
  if (lote) {
    // Supabase: todos os comentários numa consulta (sem teto, sem N chamadas).
    const porCard = await lote.comentariosEmLote(falta.map((c) => c.id));
    for (const c of falta) {
      const r = resumoCorrecao(porCard.get(c.id) || []);
      cacheComentarios.set(c.id, { updated: c.updated || 0, until: Date.now() + 30 * 60_000, r });
      out.set(c.id, r);
    }
    return out;
  }
  falta.sort((a, b) => (a.due ?? Number.MAX_SAFE_INTEGER) - (b.due ?? Number.MAX_SAFE_INTEGER));
  falta.splice(limite);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(paralelo, falta.length) }, async () => {
    while (i < falta.length) {
      const c = falta[i++];
      try {
        const r = resumoCorrecao((await fetcher(`/task/${c.id}/comment`))?.comments || []);
        cacheComentarios.set(c.id, { updated: c.updated || 0, until: Date.now() + 30 * 60_000, r });
        out.set(c.id, r);
      } catch { /* sem comentários: segue sem selo */ }
    }
  }));
  return out;
}
export const LIMITE_COMENTARIOS = 40;
type FilaCache = ReturnType<typeof montarFila> & { geradoEm: number; incompleto: number };
let cacheFila: Map<string, { until: number; v: FilaCache }> | null = null;
// Caixinhas (são ~70) só têm comentários lidos quando o chip Caixinhas está ligado; sem ele elas ficam com "?".
export async function filaAprovacao(fetcher = clickup, now = Date.now(), caixinhas = false, limite = LIMITE_COMENTARIOS) {
  const chave = caixinhas ? "cx" : "sem";
  const hit = cacheFila?.get(chave);
  if (hit && hit.until > Date.now()) return hit.v;
  const cards = await listCards(localDay(now - 7 * DAY), 22, fetcher);
  if (cards.some(esperaApp)) await conferirPostadosApp(cards, fetcher, now).catch(() => null); // 1 leitura dos posts, guardada 60 s
  const precisam = cards.filter((c) => (c.state === "revisao" || ((c.state === "aprovado" || c.state === "programado") && (c.due || 0) > now)) && (caixinhas || !ehCaixinha(c)));
  const base = montarFila(cards, await resumosCorrecao(precisam, fetcher, 4, limite), now, caixinhas);
  const incompleto = base.itens.filter((i) => i.semHistorico === "carregando").length;
  const v = { ...base, geradoEm: now, incompleto };
  if (!cacheFila) cacheFila = new Map();
  cacheFila.set(chave, { until: Date.now() + (incompleto ? 5_000 : 45_000), v });
  return v;
}
export function limparCacheFila() { cacheFila = null; }

// Miniatura real do card: a listagem de tarefas do ClickUp não traz anexos, então lê o card (cache de 1 h).
const thumbCache = new Map<string, { until: number; thumb: string | null; v?: number }>();
export function primeiraImagem(t: any): string | null {
  const imgs = (t?.attachments || []).filter((a: any) => /^(png|jpe?g|webp)$/i.test(a.extension || ""))
    .sort((a: any, b: any) => String(a.title).localeCompare(String(b.title), "pt-BR", { numeric: true }));
  const a = imgs[0];
  return a ? a.thumbnail_medium || a.thumbnail_large || a.thumbnail_small || a.url || null : null;
}
// Supabase: os pedidos de miniatura que chegam juntos (a tela pede uma por card) saem numa consulta e numa assinatura em lote.
// A URL assinada vale 1 h; o cache fica abaixo disso.
type ThumbLote = { lista: string; thumb: string | null; updated: number };
let filaThumb: { lote: FonteSupabase; pedidos: Map<string, Array<(r: ThumbLote | null | Error) => void>> } | null = null;
function pedirThumb(lote: FonteSupabase, id: string): Promise<ThumbLote | null> {
  return new Promise((ok, falha) => {
    if (!filaThumb) {
      const f = (filaThumb = { lote, pedidos: new Map() });
      setTimeout(async () => {
        filaThumb = null;
        try { const m = await f.lote.thumbsEmLote([...f.pedidos.keys()]); for (const [k, cbs] of f.pedidos) cbs.forEach((cb) => cb(m.get(k) || null)); }
        catch (e: any) { for (const cbs of f.pedidos.values()) cbs.forEach((cb) => cb(e instanceof Error ? e : new Error(String(e)))); }
      }, 15);
    }
    const cbs = filaThumb.pedidos.get(id) || [];
    cbs.push((r) => (r instanceof Error ? falha(r) : ok(r)));
    filaThumb.pedidos.set(id, cbs);
  });
}
// v = data de atualização do card (date_updated): mudou o card, a miniatura é relida mesmo dentro do cache.
export async function thumbDoCard(id: string, fetcher = clickup, v = 0): Promise<string | null> {
  if (!idCardValido(id)) throw new Error("Card inválido.");
  const hit = thumbCache.get(id);
  if (hit && hit.until > Date.now() && (!v || (hit.v || 0) >= v)) return hit.thumb;
  const lote = await loteDe(fetcher);
  if (lote) {
    const r = await pedirThumb(lote, id);
    if (!r || r.lista !== CENTRAL_LIST_ID) throw new Error("Esse card não é da lista do @kaue.fontana.");
    thumbCache.set(id, { until: Date.now() + (r.thumb ? 50 : 5) * 60_000, thumb: r.thumb, v: r.updated || v || 0 });
    return r.thumb;
  }
  const t = await fetcher(`/task/${id}`);
  if (String(t?.list?.id) !== CENTRAL_LIST_ID) throw new Error("Esse card não é da lista do @kaue.fontana.");
  const thumb = primeiraImagem(t);
  thumbCache.set(id, { until: Date.now() + (thumb ? 6 * 60 : 5) * 60_000, thumb, v: Number(t?.date_updated || v || 0) });
  if (thumbCache.size > 500) thumbCache.delete(thumbCache.keys().next().value as string);
  return thumb;
}

export async function cardDetalhe(id: string, fetcher = clickup): Promise<CardDetalhe> {
  if (!idCardValido(id)) throw new Error("Card inválido.");
  const t = await fetcher(`/task/${id}?include_markdown_description=true`);
  if (String(t?.list?.id) !== CENTRAL_LIST_ID) throw new Error("Esse card não é da lista do @kaue.fontana.");
  let d = detalhar(t);
  if (esperaApp(d)) {
    const achou = await conferirPostadosApp([d], fetcher).catch(() => 0);
    if (achou) d = detalhar(await fetcher(`/task/${id}?include_markdown_description=true`));
  }
  await marcarPublicados([d], fetcher);
  return d;
}

export async function pedirCorrecao(id: string, texto: string, quem: string, fetcher = clickup) {
  const msg = texto.trim();
  if (msg.length < 3) throw new Error("Escreva o que precisa corrigir.");
  recusarVideo3d(await cardDetalhe(id, fetcher)); // a correção comum cairia no Claude com Bash (R3)
  await fetcher(`/task/${id}/comment`, { method: "POST", body: JSON.stringify({ comment_text: `Correção pedida pela Central de Marketing (${quem}):\n${msg.slice(0, 2000)}`, notify_all: true }) });
  await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ status: "revisão" }) });
  cache.clear(); cacheFila = null; thumbCache.delete(id);
}

export async function trocarHorario(id: string, dia: string, hora: number, fetcher = clickup, minuto = 0) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !Number.isInteger(hora) || hora < 6 || hora > 23 || !Number.isInteger(minuto) || minuto < 0 || minuto > 59) throw new Error("Data ou hora inválida.");
  const d = await cardDetalhe(id, fetcher);
  recusarVideo3d(d);
  const due = dayStart(dia) + hora * 3600_000 + minuto * 60_000;
  const dd = `${dia.slice(8)}/${dia.slice(5, 7)}`, sufixo = `(${hora}h${minuto ? doisDig(minuto) : ""})`;
  let name = d.name.replace(/\(\d{1,2}h\d{0,2}\)\s*$/, sufixo);
  if (!/\(\d{1,2}h\d{0,2}\)\s*$/.test(name)) name = `${name} ${sufixo}`;
  name = name.replace(/^(@[\w.]+ — )\d{2}\/\d{2}( — )/, `$1${dd}$2`);
  await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ due_date: due, due_date_time: true, name }) });
  cache.clear(); cacheFila = null;
}

// ---- Leitura contra a mediana de 28 dias (replicar / ajustar / parar) ----
export function mediana(ns: number[]) { const s = [...ns].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; }
export function selo(valor: number, med: number): "replicar" | "ajustar" | "parar" { return valor >= med * 1.3 ? "replicar" : valor < med * 0.7 ? "parar" : "ajustar"; }

// ---- Publicador próprio: confere cada card aprovado com as mesmas regras do publicador do Mac ----
// O publicador do Mac (publicador_kaue.py) publica de verdade desde 31/10/2026; não há modo simulação.
export const publicadorReal = () => true;
export type PlanoPublicacao = { cardId: string; titulo: string; tipo: "CAROUSEL" | "IMAGE" | "REELS" | "STORIES"; midias: Array<{ url: string; ok: boolean; motivo?: string }>; legenda: string; problemas: string[]; modo: "simulação" | "real" };
export function planejarPublicacao(d: CardDetalhe, anexos: Array<{ url: string; extension: string }>): PlanoPublicacao {
  const midias = anexos.map((a) => {
    const ext = (a.extension || "").toLowerCase();
    if (["jpg", "jpeg"].includes(ext)) return { url: a.url, ok: true };
    if (ext === "mp4" || ext === "mov") return { url: a.url, ok: true };
    // PNG é convertido para JPEG pelo publicador (para_jpeg) antes de ir à Meta: não é problema.
    if (ext === "png") return { url: a.url, ok: true };
    return { url: a.url, ok: false, motivo: `formato ${ext || "desconhecido"}: o publicador só envia JPEG, PNG (convertido) e vídeo MP4/MOV` };
  });
  const video = anexos.some((a) => /^(mp4|mov)$/i.test(a.extension || ""));
  const tipo = d.formato === "story" ? "STORIES" : video ? "REELS" : midias.length > 1 ? "CAROUSEL" : "IMAGE";
  const problemas: string[] = [];
  if (!midias.length) problemas.push("Card sem imagem ou vídeo anexado.");
  if (midias.some((m) => !m.ok)) problemas.push("Há mídia em formato que o publicador não envia (só JPEG, PNG e MP4/MOV).");
  if (tipo === "CAROUSEL" && midias.length > 10) problemas.push("Carrossel com mais de 10 imagens.");
  if (tipo !== "STORIES" && d.legenda.length < 40) problemas.push("Sem legenda pronta no card.");
  if (d.legenda.length > 2200) problemas.push("Legenda passa de 2.200 caracteres.");
  if (tipo !== "STORIES" && INTERNO.test(d.legenda)) problemas.push("Legenda com texto interno (fontes/avisos): o publicador bloqueia.");
  if (d.state !== "aprovado" && d.state !== "programado") problemas.push("O card não está aprovado.");
  if (d.gravar) problemas.push("Caixinha para o Kaue gravar: o publicador nunca publica.");
  if (d.tags.includes("arte-revisar")) problemas.push("Arte reprovada na conferência (etiqueta arte-revisar): o publicador não publica.");
  else if (d.tags.includes("sem-arte")) problemas.push("Card sem arte (etiqueta sem-arte): o publicador não publica.");
  return { cardId: d.id, titulo: d.title, tipo, midias, legenda: d.legenda, problemas, modo: publicadorReal() ? "real" : "simulação" };
}

// O que cada problema do publicador pede (Kaue, 31/10: "não sei se é só simulação ou se tem que corrigir algo").
export type AcaoProblema = { problema: string; onde: "card" | "publicador"; acao: string; correcao: string | null };
export function classificarProblema(problema: string): AcaoProblema {
  const p = problema.trim();
  if (/etiqueta arte-revisar/i.test(p)) return { problema: p, onde: "card", acao: "Abrir o card e usar \"Refazer arte\"", correcao: null };
  if (/etiqueta sem-arte/i.test(p)) return { problema: p, onde: "card", acao: "Abrir o card e usar \"Refazer arte\"", correcao: null };
  if (/sem imagem ou v[ií]deo/i.test(p)) return { problema: p, onde: "card", acao: "Anexar as imagens (ou o vídeo) no card", correcao: "O card está sem imagem/vídeo anexado. Gerar e anexar as artes do post." };
  if (/formato .* n[aã]o (aceit|envia)|publicador n[aã]o envia|Meta n[aã]o aceita/i.test(p)) return { problema: p, onde: "card", acao: "Trocar os anexos por JPEG ou PNG", correcao: "Há anexo em formato que o publicador não envia (ex.: WEBP). Exportar em JPEG ou PNG e trocar os anexos." };
  if (/mais de 10 imagens/i.test(p)) return { problema: p, onde: "card", acao: "Reduzir o carrossel para no máximo 10 slides", correcao: "O carrossel passa de 10 imagens. Reduzir para no máximo 10 slides." };
  if (/sem legenda/i.test(p)) return { problema: p, onde: "card", acao: "Escrever a legenda pronta no card", correcao: "O card está sem a seção \"Legenda pronta\". Escrever a legenda com as 5 hashtags." };
  if (/2\.200|passa de/i.test(p)) return { problema: p, onde: "card", acao: "Encurtar a legenda", correcao: "A legenda passa de 2.200 caracteres. Encurtar mantendo a chamada final e as 5 hashtags." };
  if (/texto interno|bloquead/i.test(p)) return { problema: p, onde: "card", acao: "Tirar o texto interno da legenda", correcao: "A legenda tem texto interno (fontes, notas de produção). Deixar só o texto que vai ao ar." };
  if (/para o Kaue gravar/i.test(p)) return { problema: p, onde: "card", acao: "Gravar a resposta em vídeo; este card não sai sozinho", correcao: null };
  if (/n[aã]o est[aá] aprovado/i.test(p)) return { problema: p, onde: "card", acao: "Aprovar o card", correcao: null };
  return { problema: p, onde: "publicador", acao: "Problema do publicador, não do card: o TI verifica", correcao: null };
}

export async function planoDoCard(id: string, fetcher = clickup) {
  const t = await fetcher(`/task/${id}?include_markdown_description=true`);
  if (String(t?.list?.id) !== CENTRAL_LIST_ID) throw new Error("Esse card não é da lista do @kaue.fontana.");
  const d = detalhar(t);
  const anexos = (t.attachments || []).filter((a: any) => /^(png|jpe?g|webp|mp4|mov)$/i.test(a.extension || ""))
    .sort((a: any, b: any) => String(a.title).localeCompare(String(b.title), "pt-BR", { numeric: true }));
  return planejarPublicacao(d, anexos);
}

// ---- Lista "Central — Sistema": resumo com IA e Radar (gravados pelas rotinas) ----
export const SISTEMA_LIST_ID = process.env.CENTRAL_MKT_SISTEMA_LIST || "1400480000009940";
export type RadarItem = { id: string; titulo: string; tipo: string; fato: string; fonte: string; acao: string; status: string; url: string; criado: number };
// Três rotinas gravam com a etiqueta "resumo": o título separa o que é cada uma.
const RE_SUGESTAO_DIA = /^\s*Sugest[aã]o do dia\b/i, RE_REVISAO_SEMANA = /^\s*Revis[aã]o da semana\b/i;
export const ehResumoDoDia = (nome: unknown) => !RE_SUGESTAO_DIA.test(String(nome)) && !RE_REVISAO_SEMANA.test(String(nome));
const eventosResumo = async (fetcher: typeof clickup) => (await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=resumo&include_markdown_description=true&include_closed=true`))?.tasks || [];
const textoEvento = (t: any) => ({ titulo: String(t.name), texto: String(t.markdown_description || t.description || "").slice(0, 6000), criado: Number(t.date_created || 0) });
export async function revisaoDaSemana(fetcher = clickup) {
  const t = (await eventosResumo(fetcher)).filter((x: any) => RE_REVISAO_SEMANA.test(String(x.name))).sort((a: any, b: any) => Number(b.date_created || 0) - Number(a.date_created || 0))[0];
  return t ? textoEvento(t) : null;
}
export function toRadar(t: any): RadarItem {
  const desc = String(t.markdown_description || t.description || "");
  const tipos = ["plataforma", "formato", "concorrente", "instagram"];
  return { id: t.id, titulo: String(t.name).replace(/^\[Radar\]\s*/i, ""), tipo: (t.tags || []).map((g: any) => g.name).find((n: string) => tipos.includes(n)) || "outro",
    fato: desc.split("\n").find((l) => l.trim() && !/^(Fonte|A[cç][aã]o sugerida):/i.test(l.trim()))?.trim() || "",
    fonte: desc.match(/Fonte:\s*([^\n]+)/i)?.[1].trim() || "", acao: desc.match(/A[cç][aã]o sugerida:\s*([^\n]+)/i)?.[1].trim() || "",
    status: t.status?.status || "", url: t.url, criado: Number(t.date_created || 0) };
}
export async function listRadar(fetcher = clickup): Promise<RadarItem[]> {
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?include_markdown_description=true&include_closed=true`);
  return (r?.tasks || []).filter((t: any) => /^\[Radar\]/i.test(t.name)).map(toRadar).sort((a: RadarItem, b: RadarItem) => b.criado - a.criado);
}
export async function decidirRadar(id: string, decisao: string, fetcher = clickup) {
  if (!["pauta", "guardado", "descartado"].includes(decisao)) throw new Error("Decisão inválida.");
  if (!idCardValido(id)) throw new Error("Item inválido.");
  const t = await fetcher(`/task/${id}`);
  if (String(t?.list?.id) !== SISTEMA_LIST_ID || !/^\[Radar\]/i.test(t.name)) throw new Error("Esse item não é do Radar.");
  await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ status: decisao }) });
}

// ---- Botão "Atualizar": horário dos aprovados (regra fixa) + pedido de rodada ao vigia do Mac ----
// Horários da grade (Kaue, 31/10): 10h carrossel educativo, 12h formato curto, 18h provocação/história.
export const HORA_POR_FORMATO: Record<Formato, number | null> = { carrossel: 10, estatico: 12, reel: 18, story: null };
export function proximoHorario(c: Card, ocupados: Set<string>, hoje: string): { dia: string; hora: number } | null {
  const hora = c.formato === "reel" ? REGRAS.reels_hora : HORA_POR_FORMATO[c.formato]; // hora do Reels vem de Configurações
  if (hora === null) return null;
  for (let i = 1; i <= 14; i++) {
    const dia = localDay(dayStart(hoje) + i * DAY + 12 * 3600_000);
    if (!ocupados.has(`${dia}:${hora}`)) return { dia, hora };
  }
  return null;
}
// Trocar data (Kaue, 06/11): mostra a grade dos próximos 14 dias com o que já ocupa cada horário e já sugere o melhor livre.
export type SlotGrade = { dia: string; hora: number; passado: boolean; ocupado: { id: string; titulo: string; formato: Formato } | null };
export async function horariosLivres(id: string, formato: Formato, fetcher = clickup, now = Date.now()) {
  const hoje = localDay(now), horaAgora = new Date(now + TZ_OFFSET).getUTCHours();
  const cards = (await listCards(hoje, 14, fetcher)).filter((c) => c.id !== id && c.state !== "standby" && c.state !== "fechado" && c.due);
  const dias = Array.from({ length: 14 }, (_, i) => localDay(dayStart(hoje) + i * DAY + 12 * 3600_000));
  if (formato === "story") {
    const porDia = dias.map((dia) => ({ dia, stories: cards.filter((c) => c.formato === "story" && c.day === dia).length }));
    const futuros = porDia.slice(horaAgora >= 20 ? 1 : 0, 7);
    const melhor = futuros.reduce((a, b) => (b.stories < a.stories ? b : a), futuros[0]);
    return { formato, slots: [] as SlotGrade[], stories: porDia, sugestao: melhor ? { dia: melhor.dia, hora: melhor.dia === hoje ? Math.min(21, horaAgora + 1) : 9 } : null };
  }
  const preferida = formato === "reel" ? REGRAS.reels_hora : HORA_POR_FORMATO[formato] ?? 12;
  const horas = [...new Set([...horasFeed(), preferida])].sort((a, b) => a - b);
  const slots: SlotGrade[] = dias.flatMap((dia) => horas.map((hora) => {
    const c = cards.find((x) => x.formato !== "story" && x.day === dia && new Date(x.due! + TZ_OFFSET).getUTCHours() === hora);
    return { dia, hora, passado: dia === hoje && hora <= horaAgora, ocupado: c ? { id: c.id, titulo: c.title, formato: c.formato } : null };
  }));
  const livres = slots.filter((x) => !x.passado && !x.ocupado);
  const sug = livres.find((x) => x.hora === preferida) || livres[0] || null;
  return { formato, slots, stories: [] as Array<{ dia: string; stories: number }>, sugestao: sug ? { dia: sug.dia, hora: sug.hora } : null };
}
export async function definirHorarios(fetcher = clickup, now = Date.now()) {
  const lidos = await todasAsPaginas(`/list/${CENTRAL_LIST_ID}/task?statuses[]=aprovado&include_closed=false`, fetcher, (await loteDe(fetcher)) ? 500 : 100);
  const semData = lidos.filter((t: any) => !t.due_date).map(toCard).filter((c: Card) => !ehVideo3d(c));
  const hoje = localDay(now);
  const ocupados = new Set((await listCards(hoje, 15, fetcher)).filter((c) => c.state !== "standby" && c.state !== "fechado" && c.due)
    .map((c) => `${c.day}:${new Date(c.due! + TZ_OFFSET).getUTCHours()}`));
  const feitos: Array<{ id: string; titulo: string; dia: string; hora: number }> = [];
  for (const c of semData) {
    const h = proximoHorario(c, ocupados, hoje);
    if (!h) continue;
    await trocarHorario(c.id, h.dia, h.hora, fetcher);
    ocupados.add(`${h.dia}:${h.hora}`);
    feitos.push({ id: c.id, titulo: c.title, ...h });
  }
  return feitos;
}

export type RodadaEstado = "pedido" | "andamento" | "pronta" | "erro";
export type Rodada = { id: string; nome: string; estado: RodadaEstado; criado: number; resumo: string; url: string };
const RODADA_TAGS: RodadaEstado[] = ["pedido", "andamento", "pronta", "erro"];
export function toRodada(t: any): Rodada {
  const tags = (t.tags || []).map((g: any) => String(g.name).toLowerCase());
  const estado = RODADA_TAGS.find((e) => tags.includes(`rodada-${e}`)) || "pedido";
  return { id: t.id, nome: String(t.name), estado, criado: Number(t.date_created || 0), resumo: String(t.markdown_description || t.description || ""), url: t.url };
}
export async function ultimaRodada(fetcher = clickup): Promise<Rodada | null> {
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=rodada&include_markdown_description=true&include_closed=true&order_by=created`);
  const ts = (r?.tasks || []).filter((t: any) => /^\[Rodada\] /.test(t.name)).map(toRodada).sort((a: Rodada, b: Rodada) => b.criado - a.criado);
  return ts[0] || null;
}
export async function pedirRodada(quem: string, fetcher = clickup, now = Date.now(), cards?: unknown) {
  if (cards !== undefined) {
    // Um por vez nesta instância: dois cliques ao mesmo tempo não criam dois pedidos do mesmo card (o Mac também confere).
    const r = filaDirecionada.then(() => pedirDirecionada(quem, cards, fetcher, now));
    filaDirecionada = r.catch(() => null);
    return r;
  }
  const ult = await ultimaRodada(fetcher);
  if (ult && (ult.estado === "pedido" || ult.estado === "andamento") && now - ult.criado < 30 * 60_000) return { rodada: ult, nova: false };
  if (ult && now - ult.criado < 10 * 60_000) throw new Error("Já houve uma rodada há menos de 10 minutos. Tente daqui a pouco.");
  const d = new Date(now + TZ_OFFSET).toISOString();
  const nome = `[Rodada] ${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 16)}`;
  const t = await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: nome, description: `Pedida pela Central de Marketing (${quem}).`, tags: ["rodada", "rodada-pedido"] }) });
  return { rodada: toRodada({ name: nome, ...t, tags: [{ name: "rodada" }, { name: "rodada-pedido" }], date_created: t?.date_created || now }), nova: true };
}

// ---- Corrigir agora: corrige só os cards pedidos, sem a varredura da revisão geral ----
// Mesmo evento da rodada. O nome não bate com o padrão "[Rodada] DD/MM HH:MM" e não leva a etiqueta "rodada": a revisão geral nem enxerga.
export const TAG_DIRECIONADA = "rodada-direcionada";
export const MAX_CARDS_DIRECIONADA = 10;
const JANELA_ESTADO_MS = 24 * 3600_000;
let filaDirecionada: Promise<unknown> = Promise.resolve();
export type EstadoCorrecao = { estado: "fila" | "corrigindo" | "corrigido" | "erro"; mensagem: string; criado: number; etapa?: string; posicao?: number };
function toDirecionada(t: any, now: number) {
  const tags = (t.tags || []).map((g: any) => String(g.name).toLowerCase());
  let j: any = {};
  try { j = JSON.parse(String(t.description || "{}")); } catch { /* vazio */ }
  const { estado, parado } = estadoPedidoMac(tags, "rodada", Number(t.date_created || 0), now);
  return { id: String(t.id), t, estado, parado, criado: Number(t.date_created || 0), cards: (Array.isArray(j.cards) ? j.cards : []).filter(idCardValido) as string[],
    resultados: (j.resultados && typeof j.resultados === "object" ? j.resultados : {}) as Record<string, string>, mensagens: (j.mensagens && typeof j.mensagens === "object" ? j.mensagens : {}) as Record<string, string>, mensagem: String(j.mensagem || ""), etapa: String(j.etapa || "").slice(0, 40) };
}
async function eventosDirecionados(fetcher: typeof clickup, now: number) {
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=${TAG_DIRECIONADA}&include_closed=true`);
  return (r?.tasks || []).filter((t: any) => /^\[Rodada\] Corrigir agora /.test(t.name)).map((t: any) => toDirecionada(t, now))
    .filter((e: any) => now - e.criado < JANELA_ESTADO_MS).sort((a: any, b: any) => a.criado - b.criado);
}
// Estado por card para a tela: o pedido mais novo do card é o que vale.
export async function estadoCorrecoes(fetcher = clickup, now = Date.now()): Promise<Record<string, EstadoCorrecao>> {
  const out: Record<string, EstadoCorrecao> = {};
  const eventos = await eventosDirecionados(fetcher, now);
  // Posição na fila: quantos pedidos vão antes, contando o que está sendo corrigido agora.
  const vivos = eventos.filter((e: any) => !e.parado && (e.estado === "pedido" || e.estado === "andamento")).sort((a: any, b: any) => Number(b.estado === "andamento") - Number(a.estado === "andamento") || a.criado - b.criado);
  for (const e of eventos) {
    for (const id of e.cards) {
      const r = e.resultados[id];
      out[id] = e.parado ? { estado: "erro", mensagem: "O Mac não respondeu em 30 minutos.", criado: e.criado }
        : e.estado === "pedido" ? { estado: "fila", mensagem: "", criado: e.criado, posicao: vivos.indexOf(e) + 1 }
        : e.estado === "andamento" ? { estado: "corrigindo", mensagem: "", criado: e.criado, etapa: e.etapa }
        : e.estado === "pronta" && r === "corrigido" ? { estado: "corrigido", mensagem: "", criado: e.criado }
        : { estado: "erro", mensagem: e.mensagens[id] || e.mensagem || (r === "sem_pedido" ? "O card não tinha pedido em aberto." : "A correção não fechou este card."), criado: e.criado };
    }
  }
  return out;
}
async function pedirDirecionada(quem: string, cards: unknown, fetcher: typeof clickup, now: number) {
  if (!Array.isArray(cards) || !cards.length) throw new Error("Nenhum card selecionado.");
  const ids = [...new Set(cards)];
  if (ids.length > MAX_CARDS_DIRECIONADA) throw new Error(`Selecione no máximo ${MAX_CARDS_DIRECIONADA} cards por vez.`);
  if (!ids.every(idCardValido)) throw new Error("Card inválido.");
  const eventos = await eventosDirecionados(fetcher, now);
  const abertos = eventos.filter((e: any) => !e.parado && (e.estado === "pedido" || e.estado === "andamento"));
  const emCurso = new Set(abertos.flatMap((e: any) => e.cards as string[]));
  const aceitos: string[] = [], jaNaFila: string[] = [], recusados: Array<{ id: string; motivo: string }> = [];
  for (const id of ids as string[]) {
    if (emCurso.has(id)) { jaNaFila.push(id); continue; }
    const t = await fetcher(`/task/${id}?include_markdown_description=true`);
    if (String(t?.list?.id) !== CENTRAL_LIST_ID) throw new Error("Esse card não é da lista do @kaue.fontana.");
    const c = toCard(t);
    const capa = c.tags.includes("capa-correcao");
    const { pendente } = historicoDe((await fetcher(`/task/${id}/comment`))?.comments || []);
    if (ehVideo3d(c)) recusados.push({ id, motivo: "Vídeo 3D tem fluxo próprio: use Produzir > Vídeos 3D." });
    else if (c.state === "fechado") recusados.push({ id, motivo: "O card está fechado." });
    else if (!pendente && !capa) recusados.push({ id, motivo: "O card não tem pedido de correção em aberto." });
    else aceitos.push(id);
  }
  if (!aceitos.length && !jaNaFila.length) throw new Error(recusados[0]?.motivo || "Nenhum card com pedido em aberto.");
  if (!aceitos.length) return { rodada: null, nova: false, cards: aceitos, jaNaFila, recusados };
  // Tentar de novo: tira da fila do Mac o pedido parado que tinha o card, senão os dois rodariam quando o Mac voltasse.
  for (const e of eventos.filter((x: any) => x.parado && x.cards.some((i: string) => aceitos.includes(i)))) await soltarPedidoParado(e.t, "rodada", fetcher);
  const d = new Date(now + TZ_OFFSET).toISOString();
  const nome = `[Rodada] Corrigir agora ${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 16)}`;
  const t = await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: nome, description: JSON.stringify({ cards: aceitos, quem }), tags: [TAG_DIRECIONADA, "rodada-pedido"] }) });
  return { rodada: { id: t?.id, nome }, nova: true, cards: aceitos, jaNaFila, recusados };
}

// ---- Editar a legenda à mão (sem IA): mesmas regras do comando "legenda" do Mac e do publicador ----
export const SEGREDO = /pk_\d+_[A-Z0-9]{20,}|sk-[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{20,}\.|BEGIN [A-Z ]*PRIVATE KEY|sb_secret_[A-Za-z0-9_-]{6,}|sbp_[A-Za-z0-9]{16,}|EAA[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|[A-Z_]{4,}(TOKEN|KEY|SECRET)\s*=/i;
export const LIMITE_LEGENDA = 2200;
const normLegenda = (s: unknown) => String(s ?? "").replace(/\r\n?/g, "\n").trim();
// Troca só o bloco que o publicador lê: o que vem antes e depois (Notas, Fontes) fica byte a byte.
export function trocarBlocoLegenda(desc: string, legenda: string): string {
  const m = desc.match(RE_LEGENDA);
  if (!m || m.index === undefined) throw new Error("O card não tem o bloco \"Legenda pronta\": não dá para editar por aqui.");
  const ini = m.index + /^legenda pronta\s*:?\s*\n/i.exec(m[0])![0].length;
  const nova = desc.slice(0, ini) + legenda + desc.slice(ini + m[1].length);
  if (legendaDe(nova) !== legenda) throw new Error("O Instagram receberia a legenda cortada: uma linha começa com palavra de fim de legenda (Fontes, Obs., Verificador…). Reescreva essa linha.");
  return nova;
}
export function validarLegendaManual(texto: unknown): string {
  const legenda = normLegenda(texto);
  if (!legenda) throw new Error("A legenda está vazia.");
  if (legenda.length > LIMITE_LEGENDA) throw new Error(`A legenda tem ${legenda.length} caracteres. O limite do Instagram é ${LIMITE_LEGENDA}.`);
  if (SEGREDO.test(legenda)) throw new Error("A legenda parece ter uma chave ou senha. Tire antes de salvar.");
  if (INTERNO.test(legenda)) throw new Error("A legenda tem texto interno (título, negrito, fontes, avisos). Deixe só o que vai ao ar.");
  return legenda;
}
const momentoSP = (now: number) => { const d = new Date(now + TZ_OFFSET).toISOString(); return `${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 16)}`; };
// O status não muda (decisão do Kaue: quem edita é ele). "Sistema:" não conta como resposta: o pedido em aberto continua em aberto.
export async function editarLegenda(id: string, texto: unknown, base: unknown, quem: string, fetcher = clickup, now = Date.now()) {
  if (!idCardValido(id)) throw new Error("Card inválido.");
  const legenda = validarLegendaManual(texto);
  const t = await fetcher(`/task/${id}?include_markdown_description=true`);
  if (String(t?.list?.id) !== CENTRAL_LIST_ID) throw new Error("Esse card não é da lista do @kaue.fontana.");
  const c = toCard(t);
  recusarVideo3d(c); // a legenda faz parte do plano aprovado
  if (ehCaixinha(c)) throw new Error("Caixinha não tem legenda: peça a correção da pergunta ou da resposta.");
  if (c.state === "postado" || c.state === "fechado" || t.ig_media_id || c.tags.includes("publicando") || c.tags.includes("publicado-api")) throw new Error("Esse post já saiu ou está sendo publicado: a legenda não muda mais.");
  const desc = String(t.markdown_description || t.description || "");
  // O texto que a pessoa abriu tem de ser o atual: editar sobre uma versão velha apagaria a edição mais nova.
  if (normLegenda(base) !== legendaDe(desc)) throw Object.assign(new Error("A legenda mudou enquanto você editava. Recarregue e tente de novo."), { status: 409 });
  const nova = trocarBlocoLegenda(desc, legenda);
  if (nova === desc) return { mudou: false, legenda };
  await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ markdown_description: nova, versao_esperada: t.versao }) });
  await fetcher(`/task/${id}/comment`, { method: "POST", body: JSON.stringify({ comment_text: `Sistema: legenda editada à mão por ${quem} em ${momentoSP(now)}.`, notify_all: false }) });
  cache.clear(); cacheFila = null; thumbCache.delete(id);
  return { mudou: true, legenda };
}
// Só quando a pessoa clica: fecha o pedido em aberto, sem IA.
export async function resolverPedido(id: string, quem: string, fetcher = clickup, now = Date.now()) {
  await cardDetalhe(id, fetcher);
  const { pendente } = historicoDe((await fetcher(`/task/${id}/comment`))?.comments || []);
  if (!pendente) throw new Error("Esse card não tem pedido em aberto.");
  await fetcher(`/task/${id}/comment`, { method: "POST", body: JSON.stringify({ comment_text: `Ajuste aplicado à mão por ${quem} em ${momentoSP(now)}.`, notify_all: false }) });
  cache.clear(); cacheFila = null;
}

// ---- Aba Hoje em 10 segundos: semáforo das metas, próximo post, semana e indicadores de 4 semanas ----
// Caixinha não tem data pré-definida (Kaue, 01/11): as aprovadas preenchem os dias e a meta fecha um dia.
// Ponto único da regra: para voltar a restringir os dias, basta mudar esta função (fila, mover, semáforo e indicadores obedecem).
export const diaAceitaCaixinha = (_dia: string) => true;
const contaComoCaixinha = (c: Card) => !c.gravar && (ehCaixinha(c) || c.tags.includes("caixinha"));
export const temCaixinha = (cards: Card[], dia: string) => diaAceitaCaixinha(dia) && cards.some((c) => c.day === dia && contaComoCaixinha(c) && ocupaDia(c));
export type Sinal = "verde" | "amarelo" | "vermelho" | "cinza";
export type Semaforo = { chave: "feed" | "reels" | "stories" | "caixinha"; label: string; feito: number | null; meta: number; sinal: Sinal };

// Ritmo esperado: a meta é distribuída entre 08h e 22h; abaixo do ritmo = amarelo; passou das 22h sem bater = vermelho.
export function sinalMeta(feito: number | null, meta: number, now = Date.now()): Sinal {
  if (feito === null) return "cinza";
  if (feito >= meta) return "verde";
  const h = (now + TZ_OFFSET) % DAY / 3600_000;
  if (h >= 22) return "vermelho";
  const esperado = Math.floor(meta * Math.max(0, Math.min(1, (h - 8) / 14)));
  return feito < esperado ? "amarelo" : "cinza";
}

export function caixinhasNoDia(cards: Card[], dia: string) { return cards.filter((c) => c.day === dia && contaComoCaixinha(c) && c.state === "postado").length; }

export function semaforoHoje(ig: IgHoje, cards: Card[], now = Date.now()): Semaforo[] {
  const hoje = localDay(now), erro = Boolean(ig.erro);
  const out: Semaforo[] = [
    { chave: "feed", label: "Feed", feito: erro ? null : ig.feed, meta: METAS.feed, sinal: sinalMeta(erro ? null : ig.feed, METAS.feed, now) },
    { chave: "reels", label: "Reels", feito: erro ? null : ig.reels, meta: METAS.reels, sinal: sinalMeta(erro ? null : ig.reels, METAS.reels, now) },
    { chave: "stories", label: "Stories", feito: erro ? null : ig.stories, meta: METAS.stories, sinal: sinalMeta(erro ? null : ig.stories, METAS.stories, now) },
  ];
  if (temCaixinha(cards, hoje)) { const n = caixinhasNoDia(cards, hoje); out.push({ chave: "caixinha", label: "Caixinha", feito: n, meta: METAS.caixinhas, sinal: sinalMeta(n, METAS.caixinhas, now) }); }
  return out;
}

export function proximoPost(cards: Card[], now = Date.now()) {
  const c = cards.filter((c) => !c.gravar && c.due && c.due > now && c.state !== "standby" && c.state !== "fechado" && c.state !== "postado" && !caixinhaProvisoria(c)).sort((a, b) => a.due! - b.due!)[0];
  if (!c) return null;
  const minutos = Math.round((c.due! - now) / 60_000);
  return { ...c, minutos, alerta: minutos < 120 && c.state === "revisao" };
}

// Stories do histórico: as tarefas "Resumo do dia" (etiqueta resumo) trazem "N de 10 stories" ou "Stories: N".
export function storiesDoResumo(desc: string): number | null {
  const m = desc.match(/(\d+)\s+de\s+\d+\s+stories/i) || desc.match(/stories\s*:\s*(\d+)/i);
  return m ? Number(m[1]) : null;
}
export async function storiesHistorico(fetcher = clickup): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of (await eventosResumo(fetcher)).filter((x: any) => ehResumoDoDia(x.name))) {
    const nome = String(t.name || ""), iso = nome.match(/\d{4}-\d{2}-\d{2}/)?.[0];
    const br = nome.match(/(\d{2})\/(\d{2})(?:\/(\d{4}))?/);
    const dia = iso || (br ? `${br[3] || localDay(Number(t.date_created) || Date.now()).slice(0, 4)}-${br[2]}-${br[1]}` : null);
    const n = storiesDoResumo(String(t.markdown_description || t.description || ""));
    if (dia && n !== null) out[dia] = n;
  }
  return out;
}

export type DiaInd = { dia: string; previstos: number; feed: number; reels: number; stories: number | null; caixinha: number | null; cumprido: boolean };
export type SemanaInd = { inicio: string; dias: number; semPost: number; previstos: number; publicados: number;
  abaixo: { feed: number; reels: number; stories: number | null; caixinha: number }; diasCaixinha: number };

// Previsto = cards do ClickUp (fora stand-by/fechado); publicado = posts do Instagram (metricas); stories = histórico do resumo.
export function indicadoresDias(dias: string[], cards: Card[], posts: PostMetrica[], stories: Record<string, number>): DiaInd[] {
  return dias.map((dia) => {
    const ps = posts.filter((p) => localDay(Date.parse(p.data)) === dia);
    const feed = ps.filter((p) => p.tipo !== "reel").length, reels = ps.filter((p) => p.tipo === "reel").length;
    const caixinha = temCaixinha(cards, dia) ? caixinhasNoDia(cards, dia) : null;
    return { dia, previstos: cards.filter((c) => c.day === dia && c.state !== "standby" && c.state !== "fechado").length, feed, reels,
      stories: dia in stories ? stories[dia] : null, caixinha, cumprido: feed >= METAS.feed && reels >= METAS.reels && (!(dia in stories) || stories[dia] >= METAS.stories) };
  });
}
// Cor do dia (Kaue, 06/11): caixinha não conta mais; stories contam pelo Instagram (qualquer story, não só caixinha).
// Verde: bateu feed, Reels e stories. Vermelho: nada saiu ou menos da metade do feed + Reels. Amarelo: o resto.
export type NivelDia = "verde" | "amarelo" | "vermelho";
export function nivelDia(d: Pick<DiaInd, "feed" | "reels" | "stories">): NivelDia {
  const ok = d.feed >= METAS.feed && d.reels >= METAS.reels && (d.stories === null || d.stories >= METAS.stories);
  if (ok) return "verde";
  const feito = Math.min(d.feed, METAS.feed) + Math.min(d.reels, METAS.reels);
  return feito * 2 < METAS.feed + METAS.reels ? "vermelho" : "amarelo";
}
/** Dia futuro: quantos feed/Reels já estão aprovados ou em revisão para a data, contra a meta. */
export function coberturaDia(dia: string, cards: Card[]) {
  const doDia = cards.filter((c) => c.day === dia && c.formato !== "story" && !ehCaixinha(c) && !["standby", "fechado"].includes(c.state));
  const prontos = doDia.filter((c) => ["aprovado", "programado", "postado"].includes(c.state));
  return { aprovados: prontos.length, emRevisao: doDia.length - prontos.length, meta: METAS.feed + METAS.reels };
}
export function indicadoresSemanas(dias: DiaInd[]): SemanaInd[] {
  const out: SemanaInd[] = [];
  for (let i = 0; i < dias.length; i += 7) {
    const ds = dias.slice(i, i + 7), comStories = ds.filter((d) => d.stories !== null), comCx = ds.filter((d) => d.caixinha !== null);
    out.push({ inicio: ds[0].dia, dias: ds.length, semPost: ds.filter((d) => !d.feed && !d.reels).length, previstos: ds.reduce((s, d) => s + d.previstos, 0), publicados: ds.reduce((s, d) => s + d.feed + d.reels, 0),
      abaixo: { feed: ds.filter((d) => d.feed < METAS.feed).length, reels: ds.filter((d) => d.reels < METAS.reels).length,
        stories: comStories.length ? comStories.filter((d) => d.stories! < METAS.stories).length : null, caixinha: comCx.filter((d) => d.caixinha! < METAS.caixinhas).length }, diasCaixinha: comCx.length });
  }
  return out;
}
// Painel rápido (Kaue, 01/11): quanto saiu na semana, até quando há post aprovado e qual o próximo dia com buraco.
export type TipoEstoque = "feed" | "reels" | "stories";
export type LinhaEstoque = { tipo: TipoEstoque; meta: number; noAr: number; metaSemana: number; diasCobertos: number; aprovadoAte: string | null; buraco: { dia: string; falta: number } | null; emRevisao: number };
const tipoEstoque = (c: Card): TipoEstoque => c.formato === "reel" ? "reels" : c.formato === "story" || ehCaixinha(c) || c.tags.includes("caixinha") ? "stories" : "feed";
export function estoqueAprovado(cards: Card[], hoje: string, metas: { feed: number; reels: number; stories: number }, diasFrente = 30): LinhaEstoque[] {
  const seg = segundaDe(hoje), semana = diasDesde(seg, 7), frente = diasDesde(hoje, diasFrente);
  return (["feed", "reels", "stories"] as TipoEstoque[]).map((tipo) => {
    const meta = metas[tipo], doTipo = cards.filter((c) => !c.gravar && tipoEstoque(c) === tipo);
    const prontos = (dia: string) => doTipo.filter((c) => c.day === dia && ["aprovado", "programado", "postado"].includes(c.state)).length;
    let diasCobertos = 0, buraco: LinhaEstoque["buraco"] = null;
    for (const dia of frente) {
      const falta = meta - prontos(dia);
      if (falta > 0) { buraco = { dia, falta }; break; }
      diasCobertos++;
    }
    return { tipo, meta, noAr: doTipo.filter((c) => c.state === "postado" && c.day && semana.includes(c.day) && c.day <= hoje).length, metaSemana: meta * 7, diasCobertos,
      aprovadoAte: diasCobertos ? frente[diasCobertos - 1] : null, buraco, emRevisao: doTipo.filter((c) => c.state === "revisao" && c.day && c.day >= hoje).length };
  });
}
// Segunda-feira da semana do dia (local).
export function segundaDe(dia: string) { const d = new Date(`${dia}T12:00:00Z`); return localDay(dayStart(dia) + 12 * 3600_000 - ((d.getUTCDay() + 6) % 7) * DAY); }
export const diasDesde = (de: string, n: number) => Array.from({ length: n }, (_, i) => localDay(dayStart(de) + i * DAY + 12 * 3600_000));

// ---- Banco de fotos: resumo publicado pelo Mac (banco_fotos.py publicar) na tarefa "[Fotos] Banco de fotos" ----
export type FotoResumo = { codigo: string; categoria: string; descricao: string; orientacao: string; livre: boolean; usos: Array<{ data: string; post: string }> };
export type BancoFotos = { versao: number; atualizado_em: string; regra: string; categorias: Record<string, { total: number; livres: number; quarentena: number }>; fotos: FotoResumo[] };
export function lerResumoFotos(desc: string): BancoFotos | null {
  const m = desc.match(/```json\s*([\s\S]*?)```/);
  if (!m) return null;
  try {
    const b = JSON.parse(m[1]);
    if (!b || !Array.isArray(b.fotos)) return null;
    const fotos: FotoResumo[] = b.fotos.map((f: any) => ({ codigo: String(f.codigo || ""), categoria: String(f.categoria || "OUTRA"), descricao: String(f.descricao || ""), orientacao: String(f.orientacao || ""),
      livre: Boolean(f.livre), usos: (Array.isArray(f.usos) ? f.usos : []).map((u: any) => ({ data: String(u.data || ""), post: String(u.post || "") })) }));
    return { versao: Number(b.versao || 1), atualizado_em: String(b.atualizado_em || ""), regra: String(b.regra || ""), categorias: b.categorias || {}, fotos };
  } catch { return null; }
}
export async function bancoFotos(fetcher = clickup): Promise<(BancoFotos & { url: string }) | null> {
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=fotos&include_markdown_description=true&include_closed=true`);
  const t = (r?.tasks || []).find((x: any) => /^\[Fotos\]/.test(String(x.name)));
  if (!t) return null;
  const b = lerResumoFotos(String(t.markdown_description || t.description || ""));
  return b ? { ...b, url: t.url } : null;
}

// ---- Caixinha do dia (Kaue, 31/10): frase da caixinha aberta no story + postagem fracionada depois da abertura ----
// Estado na tarefa "[Caixinha] DD/MM" da lista do sistema (etiqueta caixinha-estado), JSON na descrição.
// O painel grava dia/estado/frase/aberta_em; o vigia do Mac (caixinha_dia.py) grava só a chave "vigia" (frase aplicada, tema, plano).
export type CaixinhaFase = "aguardando" | "aberta" | "encerrada";
export type LoteCaixinha = { lote: number; hora: number; cards: string[] };
export type EstadoCaixinha = { dia: string; estado: CaixinhaFase; frase: string; aberta_em: number | null; encerrada_em: number | null;
  frases?: Array<{ frase: string; em: number; quem: string }>; vigia?: { frase_aplicada?: string; tema?: string | null; plano?: LoteCaixinha[]; canceladas?: string[]; avisos?: string[] } };
export const TAG_CAIXINHA_ESTADO = "caixinha-estado";
export function fraseCaixinhaValida(f: unknown): string {
  const s = String(f ?? "").replace(/\s+/g, " ").trim();
  // eslint-disable-next-line no-control-regex
  if (!s || s.length > 80 || /[<>{}`\\]|https?:|www\./i.test(s) || /[\u0000-\u001f\u007f]/.test(s)) throw new Error("Frase inválida: texto puro de até 80 caracteres.");
  return s;
}
export function lerEstadoCaixinha(desc: string): EstadoCaixinha | null {
  const m = String(desc || "").match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { const j = JSON.parse(m[0]); return j && typeof j.dia === "string" ? j : null; } catch { return null; }
}
const ddmmDe = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
export async function tarefaCaixinha(dia: string, fetcher = clickup): Promise<{ id: string; st: EstadoCaixinha } | null> {
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=${TAG_CAIXINHA_ESTADO}&include_closed=true`);
  for (const t of r?.tasks || []) {
    if (String(t.name) !== `[Caixinha] ${ddmmDe(dia)}`) continue;
    const st = lerEstadoCaixinha(String(t.description || t.text_content || ""));
    if (st?.dia === dia) return { id: t.id, st };
  }
  return null;
}
// diaAlvo: hoje (padrão) ou um dia futuro. Em dia futuro só dá para definir a frase com antecedência (sem abrir nem encerrar):
// a caixinha continua "aguardando" e as imagens já podem ser geradas com essa frase.
export async function salvarCaixinha(acao: string, frase: unknown, quem: string, fetcher = clickup, now = Date.now(), diaAlvo?: string) {
  if (!["frase", "abrir", "encerrar"].includes(acao)) throw new Error("Ação inválida.");
  const hoje = localDay(now);
  const dia = diaAlvo && /^\d{4}-\d{2}-\d{2}$/.test(diaAlvo) ? diaAlvo : hoje;
  if (dia < hoje) throw new Error("Esse dia já passou.");
  if (dia > hoje && acao !== "frase") throw new Error("Só dá para abrir ou encerrar a caixinha no próprio dia. Com antecedência, defina só a frase.");
  if (dayStart(dia) > dayStart(hoje) + 30 * DAY) throw new Error("Defina a frase com no máximo 30 dias de antecedência.");
  const atual = await tarefaCaixinha(dia, fetcher);
  const st: EstadoCaixinha = atual?.st || { dia, estado: "aguardando", frase: "", aberta_em: null, encerrada_em: null };
  if (st.estado === "encerrada") throw new Error("As caixinhas desse dia já foram encerradas.");
  if (acao === "encerrar") { st.estado = "encerrada"; st.encerrada_em = now; }
  else {
    const f = fraseCaixinhaValida(frase);
    if (f !== st.frase) st.frases = [...(st.frases || []), { frase: f, em: now, quem }].slice(-10);
    st.frase = f;
    if (acao === "abrir" && st.estado === "aguardando") { st.estado = "aberta"; st.aberta_em = now; }
  }
  if (atual) {
    // relê logo antes de gravar para não apagar o que o vigia escreveu nesse meio-tempo
    const fresco = await tarefaCaixinha(dia, fetcher);
    const body = { ...st, vigia: fresco?.st.vigia ?? st.vigia };
    await fetcher(`/task/${atual.id}`, { method: "PUT", body: JSON.stringify({ description: JSON.stringify(body) }) });
    return body;
  }
  await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: `[Caixinha] ${ddmmDe(dia)}`, description: JSON.stringify(st), tags: [TAG_CAIXINHA_ESTADO] }) });
  return st;
}
export function resumoCaixinha(dia: string, st: EstadoCaixinha | null, cards: Card[], now = Date.now()) {
  const cx = cards.filter((c) => c.day === dia && ehCaixinha(c) && !c.gravar);
  const postadas = cx.filter((c) => c.state === "postado").length;
  const plano = st?.vigia?.plano || [];
  const noPlano = new Set(plano.flatMap((l) => l.cards));
  const pendentes = plano.filter((l) => l.cards.some((id) => cx.find((c) => c.id === id && c.state !== "postado")));
  const proxima = st?.estado === "aberta" ? pendentes.map((l) => l.hora).filter((h) => h > now - 45 * 60_000).sort((a, b) => a - b)[0] ?? null : null;
  const esperandoAprovacao = cx.filter((c) => c.state === "revisao").map((c) => ({ id: c.id, title: c.title }));
  const estado: CaixinhaFase = st?.estado || "aguardando";
  const futuro = dia > localDay(now);
  // Dia futuro com frase: o vigia do Mac refaz as imagens com antecedência (caixinha_dia.preparar_futuros).
  const refazendo = Boolean((st?.estado === "aberta" || (futuro && estado === "aguardando")) && st?.frase && st.vigia?.frase_aplicada !== st.frase);
  const texto = estado === "aguardando" ? (futuro ? (st?.frase ? `Frase definida com antecedência: "${st.frase}" (${st.vigia?.frase_aplicada === st.frase ? "imagens já prontas; " : ""}abre no dia)` : "Frase ainda não definida (usa a padrão até lá)") : st?.frase ? `Aguardando abertura · frase pronta: "${st.frase}"` : "Aguardando abertura")
    : estado === "encerrada" ? `Encerrada${st?.encerrada_em ? ` às ${hhmm(st.encerrada_em)}` : ""} — ${postadas} de ${cx.length} postadas`
    : `Aberta às ${st?.aberta_em ? hhmm(st.aberta_em) : "?"} com "${st?.frase}" — ${postadas} de ${cx.length} postadas` +
      (refazendo ? ", refazendo as imagens com a frase nova" : proxima ? `, próxima por volta de ${hhmm(proxima)}` : noPlano.size ? "" : ", aguardando o plano do Mac (até 2 min)");
  return { dia, estado, frase: st?.frase || "", abertaEm: st?.aberta_em ?? null, encerradaEm: st?.encerrada_em ?? null, tema: st?.vigia?.tema ?? null, texto,
    postadas, total: cx.length, proxima, refazendo, esperandoAprovacao, avisos: st?.vigia?.avisos || [],
    plano: plano.map((l) => ({ lote: l.lote, hora: l.hora, cards: l.cards.map((id) => { const c = cx.find((x) => x.id === id); return { id, title: c?.title || id, state: c?.state || "fechado" }; }) })) };
}
export async function caixinhaDoDia(dia: string, fetcher = clickup, now = Date.now()) {
  const [t, cards] = await Promise.all([tarefaCaixinha(dia, fetcher), listCards(dia, 1, fetcher)]);
  return resumoCaixinha(dia, t?.st || null, cards, now);
}

// ---- Sugestão de correção com IA (Kaue, 31/10): sem chave da Anthropic no servidor, vai pelo vigia do Mac ----
// O painel cria "[Sugestão] <card_id>" na Central — Sistema (etiquetas sugestao + sugestao-pedido); o central_rodada.py
// (a cada 2 min) roda o Claude só com leitura, grava a sugestão na descrição e marca sugestao-pronta (ou sugestao-erro).
// Nada é aplicado: o Kaue edita o texto e só então usa "Pedir correção".
export type SugestaoEstado = "pedido" | "andamento" | "pronta" | "erro";
export type RevisaoItem = { item: string; status: "ok" | "atencao" | "problema"; problema: string; sugestao: string };
export type Revisao = { itens: RevisaoItem[]; horario: { hora: string; motivo: string }; foto: { codigo: string; slide: string; motivo: string }; pedido: string };
export type Sugestao = { id: string; cardId: string; estado: SugestaoEstado; criado: number; texto: string; revisao?: Revisao | null };
const REV_ITENS = ["imagem_frase", "legenda", "texto_interno", "horario", "formato_repetido", "legibilidade", "paleta", "criatividade", "hashtags", "foto", "gancho_cta", "ortografia"];
const curto = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").slice(0, n);
// Revisão geral (Kaue, 31/10): o Mac grava um bloco ```json validado; aqui valida de novo (só itens conhecidos, status fixo).
export function parseRevisao(desc: string): Revisao | null {
  const m = desc.match(/```json\s*([\s\S]*?)```/);
  if (!m) return null;
  let d: any;
  try { d = JSON.parse(m[1]); } catch { return null; }
  const itens: RevisaoItem[] = (Array.isArray(d?.itens) ? d.itens : [])
    .filter((i: any) => REV_ITENS.includes(i?.item) && ["ok", "atencao", "problema"].includes(i?.status))
    .map((i: any) => ({ item: i.item, status: i.status, problema: curto(i.problema, 600), sugestao: curto(i.sugestao, 1200) }));
  if (!itens.length) return null;
  const h = d.horario_sugerido || {}, f = d.foto_sugerida || {};
  return { itens, horario: { hora: /^\d{1,2}:\d{2}$/.test(h.hora || "") ? h.hora : "", motivo: curto(h.motivo, 400) },
    foto: { codigo: /^[A-Z0-9-]{3,60}$/.test(f.codigo || "") ? f.codigo : "", slide: curto(f.slide, 4), motivo: curto(f.motivo, 400) }, pedido: curto(d.pedido, 4000) };
}
const SUG_TAGS: SugestaoEstado[] = ["pedido", "andamento", "pronta", "erro"];
export const SUG_CABECALHO = "Sugestão gerada pelo Mac (revise antes de pedir a correção):";
export const SUG_INVALIDA = "Revisão inválida.";
// Ressalva 4 (revisor de segurança, 31/10): só vale a tarefa [Sugestão] criada pelo mesmo usuário da chave do painel.
let donoChave: string | null = null;
export async function usuarioDaChave(fetcher = clickup): Promise<string> {
  if (donoChave) return donoChave;
  const id = String((await fetcher("/user"))?.user?.id ?? "");
  if (!id) throw new Error("Não foi possível conferir o usuário da chave.");
  return (donoChave = id);
}
export function toSugestao(t: any, dono?: string): Sugestao | null {
  const m = String(t?.name || "").match(/^\[Sugestão\] ([a-z0-9]{6,15}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  if (!m) return null;
  if (dono !== undefined && String(t?.creator?.id ?? "") !== dono) return { id: t.id, cardId: m[1], estado: "erro", criado: Number(t.date_created || 0), texto: SUG_INVALIDA, revisao: null };
  const tags = (t.tags || []).map((g: any) => String(g.name).toLowerCase());
  const estado = [...SUG_TAGS].reverse().find((e) => tags.includes(`sugestao-${e}`)) || "pedido";
  const desc = String(t.markdown_description || t.description || "");
  // a descrição em markdown do ClickUp escapa ``` e [ ]: o JSON é lido da descrição em texto puro
  const revisao = estado === "pronta" ? parseRevisao(String(t.description || "")) ?? parseRevisao(desc) : null;
  const texto = estado === "pronta" ? (revisao ? revisao.pedido : desc.replace(SUG_CABECALHO, "").trim().slice(0, 4000)) : estado === "erro" ? "Não deu para gerar a sugestão agora. Tente de novo em alguns minutos." : "";
  return { id: t.id, cardId: m[1], estado, criado: Number(t.date_created || 0), texto, revisao };
}
export function pontosSugestao(pontos: unknown): string[] {
  return (Array.isArray(pontos) ? pontos : []).map((p) => String(p).replace(/[\r\n]+/g, " ").trim().slice(0, 300)).filter(Boolean).slice(0, 12);
}
export async function ultimaSugestao(cardId: string, fetcher = clickup): Promise<Sugestao | null> {
  if (!idCardValido(cardId)) throw new Error("Card inválido.");
  const dono = await usuarioDaChave(fetcher);
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=sugestao&include_markdown_description=true&include_closed=true&order_by=created`);
  return (r?.tasks || []).map((t: any) => toSugestao(t, dono)).filter((s: Sugestao | null): s is Sugestao => !!s && s.cardId === cardId).sort((a: Sugestao, b: Sugestao) => b.criado - a.criado)[0] || null;
}
export async function pedirSugestao(cardId: string, pontos: unknown, quem: string, fetcher = clickup, now = Date.now()) {
  recusarVideo3d(await cardDetalhe(cardId, fetcher));
  const ult = await ultimaSugestao(cardId, fetcher);
  if (ult && (ult.estado === "pedido" || ult.estado === "andamento") && now - ult.criado < 15 * 60_000) return { sugestao: ult, nova: false };
  const lista = pontosSugestao(pontos);
  const desc = [`Pedida pela Central de Marketing (${quem}).`, "Pontos do validador marcados:", ...(lista.length ? lista.map((p) => `- ${p}`) : ["- (nenhum: revisão geral)"])].join("\n");
  const t = await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: `[Sugestão] ${cardId}`, description: desc, tags: ["sugestao", "sugestao-pedido"] }) });
  return { sugestao: { id: t?.id || "", cardId, estado: "pedido" as SugestaoEstado, criado: Number(t?.date_created || now), texto: "" }, nova: true };
}

// ---- Configurações editáveis (Kaue, 01/11): metas e regras no evento "[Config] Central", lidas também pelo Mac (central_db.config_central) ----
export type Metas = { feed: number; reels: number; stories: number; caixinhas: number };
export type RegrasSemana = { azul_max: number; formatos_min: number; reels_hora: number; funil: string; horas_feed: number[] };
export const REGRAS_PADRAO: RegrasSemana = { azul_max: 2, formatos_min: 6, reels_hora: 18, funil: "10h = meio, fundo na quarta e no sábado; 12h = topo; 18h = meio, segunda fundo, sábado topo. Mix: cerca de 40% topo, 45% meio, 15% fundo.", horas_feed: [10, 12, 18] };
export const METAS_PADRAO: Metas = { feed: 3, reels: 1, stories: 10, caixinhas: 10 };
export const REGRAS = { ...REGRAS_PADRAO };
const NOME_CONFIG = "[Config] Central";
const inteiro = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
export function lerConfig(desc: string) {
  let j: any = {};
  try { j = JSON.parse(String(desc || "").match(/\{[\s\S]*\}/)?.[0] || "{}"); } catch { /* padrão */ }
  const metas = { ...METAS_PADRAO }, regras = { ...REGRAS_PADRAO };
  for (const k of Object.keys(metas) as Array<keyof Metas>) if (inteiro(j?.metas?.[k], 0, 50)) metas[k] = j.metas[k];
  if (inteiro(j?.regras?.azul_max, 0, 21)) regras.azul_max = j.regras.azul_max;
  if (inteiro(j?.regras?.formatos_min, 1, 21)) regras.formatos_min = j.regras.formatos_min;
  if (inteiro(j?.regras?.reels_hora, 6, 23)) regras.reels_hora = j.regras.reels_hora;
  if (typeof j?.regras?.funil === "string") regras.funil = j.regras.funil.slice(0, 1500);
  regras.horas_feed = horasFeed(metas.feed, Array.isArray(j?.regras?.horas_feed) ? j.regras.horas_feed : REGRAS_PADRAO.horas_feed); // sempre os horários que valem de fato
  return { metas, regras };
}
let configAte = 0;
export function limparCacheConfig() { configAte = 0; Object.assign(METAS, METAS_PADRAO); Object.assign(REGRAS, REGRAS_PADRAO); }
async function tarefaConfig(fetcher: typeof clickup) {
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=central-config`);
  return (r?.tasks || []).find((t: any) => t.name === NOME_CONFIG) || null;
}
export async function carregarConfig(fetcher = clickup, forcar = false) {
  if (forcar || Date.now() > configAte) {
    const t = await tarefaConfig(fetcher);
    const c = lerConfig(String(t?.description || ""));
    Object.assign(METAS, c.metas); Object.assign(REGRAS, c.regras);
    configAte = Date.now() + 60_000;
  }
  return { metas: { ...METAS }, regras: { ...REGRAS } };
}
export async function salvarConfig(novo: any, fetcher = clickup) {
  for (const k of Object.keys(METAS_PADRAO)) if (novo?.metas?.[k] !== undefined && !inteiro(novo.metas[k], 0, 50)) throw new Error("Meta inválida: use um número de 0 a 50.");
  const atual = await carregarConfig(fetcher, true);
  const cfg = lerConfig(JSON.stringify({ metas: { ...atual.metas, ...(novo?.metas || {}) }, regras: { ...atual.regras, ...(novo?.regras || {}) } }));
  const t = await tarefaConfig(fetcher);
  if (t) await fetcher(`/task/${t.id}`, { method: "PUT", body: JSON.stringify({ description: JSON.stringify(cfg) }) });
  else await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: NOME_CONFIG, description: JSON.stringify(cfg), tags: ["central-config"] }) });
  return carregarConfig(fetcher, true);
}

// ---- Caixinhas em fila (Kaue, 01/11): sem data até aprovar; 10 aprovadas fecham o dia ----
const ocupaDia = (c: Card) => !c.gravar && ["aprovado", "programado", "postado"].includes(c.state);
async function todasCaixinhas(fetcher: typeof clickup): Promise<Card[]> {
  // Pagina até o fim: cortar em 500 fazia dias futuros sumirem e o limite por dia estourar. ClickUp devolve 100 por página.
  const tam = (await loteDe(fetcher)) ? 500 : 100, porId = new Map<string, Card>();
  for (let page = 0; page < 200; page++) {
    const tasks = (await fetcher(`/list/${CENTRAL_LIST_ID}/task?tags[]=caixinha&include_closed=true&page=${page}&page_size=${tam}`))?.tasks || [];
    for (const t of tasks) porId.set(t.id, toCard(t));
    if (tasks.length < tam) break;
  }
  return [...porId.values()].filter(ehCaixinha);
}
// Aprovada que o dia passou sem sair: volta para a fila (aprovar de novo escolhe outro dia).
export const caixinhaVencida = (c: Card, hoje: string) => !c.gravar && (c.state === "aprovado" || c.state === "programado") && Boolean(c.day && c.day < hoje) && !c.tags.includes("publicando");
export function escolherDia(cards: Card[], hoje: string, meta: number, hojeFechado = false) {
  if (meta < 1) throw new Error("A meta de caixinhas por dia está em zero: ajuste em Configurações.");
  for (let i = hojeFechado ? 1 : 0; i < 120; i++) {
    const dia = localDay(dayStart(hoje) + i * DAY + 12 * 3600_000);
    if (diaAceitaCaixinha(dia) && cards.filter((c) => c.day === dia && ocupaDia(c)).length < meta) return dia;
  }
  throw new Error("Não há dia livre nos próximos 120 dias.");
}
export async function proximoDiaCaixinha(fetcher = clickup, now = Date.now()) {
  await carregarConfig(fetcher);
  const hoje = localDay(now);
  const [cards, st] = await Promise.all([todasCaixinhas(fetcher), tarefaCaixinha(hoje, fetcher)]);
  return escolherDia(cards, hoje, METAS.caixinhas, st?.st.estado === "encerrada");
}
// "Aprovar para hoje" é estoque do dia: pode passar da meta, só não entra depois de encerrar a caixinha.
export async function diaDeHojeCaixinha(fetcher = clickup, now = Date.now()) {
  const hoje = localDay(now), st = await tarefaCaixinha(hoje, fetcher);
  if (st?.st.estado === "encerrada") throw new Error("A caixinha de hoje já foi encerrada. Use Aprovar para ela entrar no próximo dia.");
  return hoje;
}
// Meio-dia sem hora: o sorteio do lote (caixinha_dia.py) marca o horário depois da abertura. A etiqueta avisa o vigia que o card não bate com o arquivo do dia.
async function colocarNoDia(c: Card, dia: string, fetcher: typeof clickup, extra: Record<string, unknown> = {}) {
  const dd = `${dia.slice(8)}/${dia.slice(5, 7)}`;
  const name = c.name.replace(/^(@[\w.]+ — )(?:\d{2}\/\d{2}|Fila)( — )/, `$1${dd}$2`);
  if (c.day !== dia && !c.tags.includes("caixinha-movida")) await fetcher(`/task/${c.id}/tag/caixinha-movida`, { method: "POST" });
  await fetcher(`/task/${c.id}`, { method: "PUT", body: JSON.stringify({ ...extra, due_date: dayStart(dia) + 12 * 3600_000, due_date_time: false, name }) });
}
export function montarFilaCaixinhas(cards: Card[], hoje: string, meta: number, hojeEncerrado = false) {
  const dias = Array.from({ length: 14 }, (_, i) => localDay(dayStart(hoje) + i * DAY + 12 * 3600_000)).map((dia) => {
    const doDia = cards.filter((c) => c.day === dia && ocupaDia(c));
    return { dia, aprovadas: doDia.length, postadas: doDia.filter((c) => c.state === "postado").length, meta, completo: doDia.length >= meta, cards: doDia };
  });
  const vencidas = cards.filter((c) => caixinhaVencida(c, hoje));
  return { meta, hoje: dias[0], dias, hojeEncerrado, fila: [...vencidas, ...cards.filter((c) => c.state === "revisao" && !c.gravar && c.day !== hoje)], vencidas: vencidas.map((c) => c.id), gravar: cards.filter((c) => c.gravar && c.state !== "postado" && c.state !== "fechado"),
    gravados: cards.filter((c) => c.gravar && c.tags.includes(TAG_GRAVEI)).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 10),
    proximoDia: dias.find((d) => !d.completo && diaAceitaCaixinha(d.dia) && !(hojeEncerrado && d.dia === hoje))?.dia || null };
}
// Pedido ao Mac: aceita -pedido e -andamento; sem resposta em 30 min vira erro e o botão libera para tentar de novo.
export const PEDIDO_PARADO_MS = 30 * 60_000;
export function estadoPedidoMac(tags: string[], prefixo: string, criado: number, now = Date.now()) {
  if (tags.includes(`${prefixo}-erro`)) return { estado: "erro", parado: false };
  if (tags.includes(`${prefixo}-pronta`)) return { estado: "pronta", parado: false };
  if (criado && now - criado > PEDIDO_PARADO_MS) return { estado: "erro", parado: true };
  return { estado: tags.includes(`${prefixo}-andamento`) ? "andamento" : "pedido", parado: false };
}
// Tira o pedido parado da fila do Mac antes de criar outro: senão os dois rodariam quando o Mac voltasse.
async function soltarPedidoParado(t: any, prefixo: string, fetcher: typeof clickup) {
  const tags = (t.tags || []).map((g: any) => String(g.name).toLowerCase());
  for (const x of ["pedido", "andamento"]) if (tags.includes(`${prefixo}-${x}`)) await fetcher(`/task/${t.id}/tag/${prefixo}-${x}`, { method: "DELETE" });
  await fetcher(`/task/${t.id}/tag/${prefixo}-erro`, { method: "POST" });
}
const NOME_GERAR = /^\[GerarCaixinhas\] \d+$/;
function toGerar(t: any, now = Date.now()) {
  const tags = (t.tags || []).map((g: any) => String(g.name).toLowerCase());
  let j: any = {};
  try { j = JSON.parse(String(t.description || "{}")); } catch { /* vazio */ }
  const { estado, parado } = estadoPedidoMac(tags, "gerar-caixinhas", Number(t.date_created || 0), now);
  return { id: t.id, estado, parado, tema: String(j.tema || ""), texto: String(j.texto || ""), destino: j.destino === "hoje" ? "hoje" : "fila", modo: j.modo === "gravar" ? "gravar" : "publicar", quantidade: Number(j.quantidade) || 0, criadas: Number(j.criadas) || 0, novasIa: Number(j.novas_ia) || 0, aviso: String(j.aviso || ""), criado: Number(t.date_created || 0) };
}
export async function filaCaixinhas(fetcher = clickup, now = Date.now()) {
  await carregarConfig(fetcher);
  const [cards, g, st] = await Promise.all([todasCaixinhas(fetcher), fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=gerar-caixinhas`), tarefaCaixinha(localDay(now), fetcher)]);
  const ult = (g?.tasks || []).filter((t: any) => NOME_GERAR.test(t.name)).map((t: any) => toGerar(t, now)).sort((a: any, b: any) => b.criado - a.criado)[0] || null;
  return { ...montarFilaCaixinhas(cards, localDay(now), METAS.caixinhas, st?.st.estado === "encerrada"), gerar: ult };
}
export async function moverCaixinha(id: string, dia: string, fetcher = clickup, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia < localDay(now)) throw new Error("Escolha hoje ou um dia futuro.");
  if (!diaAceitaCaixinha(dia)) throw new Error("Esse dia não recebe caixinha.");
  await carregarConfig(fetcher);
  const d = await cardDetalhe(id, fetcher);
  if (!ehCaixinha(d)) throw new Error("Esse card não é uma caixinha.");
  if (d.state === "postado" || d.tags.includes("publicando")) throw new Error("Essa caixinha já foi publicada.");
  if (d.state === "aprovado" || d.state === "programado") {
    const cheias = (await todasCaixinhas(fetcher)).filter((c) => c.day === dia && ocupaDia(c) && c.id !== id).length;
    if (cheias >= METAS.caixinhas) throw new Error(`Esse dia já tem ${METAS.caixinhas} caixinhas aprovadas.`);
  }
  await colocarNoDia(d, dia, fetcher);
  cache.clear(); cacheFila = null;
}
export const TEMAS_CAIXINHA = ["ads", "precificacao", "cadastro", "gestao", "full", "flex", "pesquisa", "promocoes", "clips", "reputacao"];
export async function pedirGerarCaixinhas(tema: unknown, quantidade: unknown, quem: string, fetcher = clickup, now = Date.now(), pedido: { texto?: unknown; destino?: unknown; modo?: unknown; visual?: unknown; abertura?: unknown } = {}) {
  const t = String(tema || ""), n = Number(quantidade), destino = pedido.destino === "hoje" ? "hoje" : "fila";
  const texto = String(pedido.texto ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  const visual = ["variado", "equipe", "liso"].includes(String(pedido.visual)) ? String(pedido.visual) : "variado";
  const abertura = String(pedido.abertura ?? "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").replace(/[<>`~]/g, "").trim().slice(0, 120);
  if (t && !TEMAS_CAIXINHA.includes(t)) throw new Error("Tema inválido.");
  if (!Number.isInteger(n) || n < 1 || n > 30) throw new Error("Quantidade de 1 a 30.");
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=gerar-caixinhas`);
  for (const x of (r?.tasks || []).filter((y: any) => NOME_GERAR.test(y.name))) {
    const g = toGerar(x, now);
    if (g.estado === "pedido" || g.estado === "andamento") throw new Error("Já há um pedido em andamento. Espere terminar.");
    if (g.parado) await soltarPedidoParado(x, "gerar-caixinhas", fetcher);
  }
  await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: `[GerarCaixinhas] ${now}`, description: JSON.stringify({ tema: t, texto, destino, quantidade: n, quem, visual, ...(abertura ? { abertura } : {}), ...(pedido.modo === "gravar" ? { modo: "gravar" } : {}) }), tags: ["gerar-caixinhas", "gerar-caixinhas-pedido"] }) });
}

// ---- Vídeos 3D (PRJ-TI-009): pedido em texto livre -> pauta para aprovar -> vídeo -> aprovar. O Mac executa; o painel só move as etiquetas. ----
export type EstadoV3d = "roteiro-pedido" | "roteiro-andamento" | "pauta" | "video-pedido" | "video-andamento" | "video-pronto" | "erro" | "aprovado";
const TAG_ESTADO: Record<EstadoV3d, string> = { "roteiro-pedido": "v3d-roteiro-pedido", "roteiro-andamento": "v3d-roteiro-andamento", pauta: "v3d-pauta", "video-pedido": "v3d-video-pedido", "video-andamento": "v3d-video-andamento", "video-pronto": "v3d-video-pronto", erro: "v3d-erro", aprovado: "video-aprovado" };
const ORDEM_V3D: EstadoV3d[] = ["aprovado", "erro", "video-pronto", "video-andamento", "video-pedido", "pauta", "roteiro-andamento", "roteiro-pedido"]; // o mais adiantado vale se sobrar etiqueta
const TAGS_ESTADO_V3D = Object.values(TAG_ESTADO);
export const estadoV3d = (tags: string[]): EstadoV3d => ORDEM_V3D.find((e) => tags.includes(TAG_ESTADO[e])) || "roteiro-pedido";
export const LIMITES_V3D = { abertos: 1, roteirosDia: 5, videosDia: 3, correcoes: 3, texto: 1000 };
// Vídeo depende de VoiceStudio e memória livre: o pedido espera, então o aviso de parado vem bem depois dos 30 min dos outros pedidos.
export const PARADO_V3D_MS: Partial<Record<EstadoV3d, number>> = { "roteiro-pedido": 2 * 3600_000, "roteiro-andamento": 2 * 3600_000, "video-pedido": 8 * 3600_000, "video-andamento": 8 * 3600_000 };
const MARCA_ROTEIRO = "Sistema: roteiro do vídeo 3D pedido", MARCA_VIDEO = "Sistema: vídeo 3D pedido", MARCA_ANDAMENTO = "Sistema: andamento ", MARCA_REVISAO = "Sistema: revisão ";
export const ETAPA_V3D: Record<string, string> = { roteiro: "Escrevendo o roteiro e a direção", voz: "Gerando a voz", render: "Montando as cenas", som: "Mixando o som", capa: "Criando a capa", revisao: "Revisando os quadros", anexo: "Enviando o vídeo" };
export type AndamentoV3d = { etapa: string; rotulo: string; n: number; total: number; faltaS: number; em: number };
// O Mac avisa cada etapa num comentário "Sistema: andamento {...}", com a previsão tirada dos últimos vídeos. O último aviso vale.
export function andamentoV3d(comments: any[]): AndamentoV3d | null {
  const c = comments.filter((x: any) => textoComentario(x).startsWith(MARCA_ANDAMENTO)).sort((a: any, b: any) => Number(b.date || 0) - Number(a.date || 0))[0];
  if (!c) return null;
  try {
    const j = JSON.parse(textoComentario(c).slice(MARCA_ANDAMENTO.length));
    if (!Object.prototype.hasOwnProperty.call(ETAPA_V3D, String(j.etapa)) || ![j.n, j.total, j.falta_s, j.em].every((v) => Number.isFinite(v)) || j.n < 1 || j.total > 20 || j.n > j.total || j.falta_s < 0) return null;
    return { etapa: j.etapa, rotulo: ETAPA_V3D[j.etapa], n: j.n, total: j.total, faltaS: j.falta_s, em: j.em * 1000 };
  } catch { return null; }
}
const anexoV3d = (t: any) => ({ video: (t.attachments || []).filter((a: any) => /^(mp4|mov)$/i.test(a.extension || "")).at(-1)?.url || null, poster: (t.attachments || []).find((a: any) => /^(png|jpe?g|webp)$/i.test(a.extension || ""))?.url || null });
const RE_SECAO_V3D = /^##[ \t]+(Tema|Roteiro|Dire[cç][aã]o|Legenda pronta|Notas para o Kaue|Fontes|Plano)[ \t]*$/gim;
const CHAVE_SECAO: Record<string, keyof SecoesV3d> = { tema: "tema", roteiro: "roteiro", "direção": "direcao", direcao: "direcao", "legenda pronta": "legenda", "notas para o kaue": "notas", fontes: "fontes", plano: "plano" };
export type SecoesV3d = { pedido: string; tema: string; roteiro: string; direcao: string; legenda: string; notas: string; fontes: string; plano: string };
export function secoesV3d(desc: string): SecoesV3d {
  const d = String(desc || "").replace(/\r\n?/g, "\n");
  const out: SecoesV3d = { pedido: "", tema: "", roteiro: "", direcao: "", legenda: "", notas: "", fontes: "", plano: "" };
  const achados = [...d.matchAll(RE_SECAO_V3D)];
  out.pedido = d.slice(0, achados[0]?.index ?? d.length).trim();
  const vistas = new Set<string>();
  achados.forEach((m, i) => { const k = CHAVE_SECAO[m[1].toLowerCase()]; if (vistas.has(k)) return; vistas.add(k); out[k] = d.slice(m.index! + m[0].length, achados[i + 1]?.index ?? d.length).trim(); }); // vale a 1ª seção: texto injetado depois não troca o que o Kaue aprova
  return out;
}
export const hashPlanoV3d = (desc: string) => createHash("sha256").update(String(desc || "").replace(/\r\n?/g, "\n").trim()).digest("hex");
// Texto livre é dado para o Claude, nunca instrução: sem título, sem crase e sem chave. Vai para arquivo no Mac.
export function textoLivreV3d(texto: unknown, min: number, max: number, vazio: string) {
  const t = String(texto ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/`/g, "'").split("\n").map((l) => l.replace(/^\s*#+\s*/, "").trimEnd()).join("\n").trim();
  if (t.length < min) throw new Error(vazio);
  if (t.length > max) throw new Error(`O texto tem ${t.length} caracteres. O limite é ${max}.`);
  if (SEGREDO.test(t)) throw new Error("O texto parece ter uma chave ou senha. Tire antes de enviar.");
  return t;
}
const descDe = (t: any) => String(t?.markdown_description || t?.description || "");
const paradoV3d = (e: EstadoV3d, atualizado: number, now: number) => { const lim = PARADO_V3D_MS[e]; return Boolean(lim && atualizado && now - atualizado > lim); };
const EM_TRABALHO: EstadoV3d[] = ["roteiro-pedido", "roteiro-andamento", "video-pedido", "video-andamento"];
export function toVideo3d(t: any, now = Date.now()) {
  const c = toCard(t), desc = descDe(t), estado = estadoV3d(c.tags), s = secoesV3d(desc), atualizado = Number(t.date_updated || 0);
  return { id: c.id, titulo: s.tema.split("\n")[0] || c.title, pedido: s.pedido, estado, parado: paradoV3d(estado, atualizado, now), criado: Number(t.date_created || 0), atualizado, status: c.state };
}
async function tarefasV3d(fetcher: typeof clickup) {
  const tam = (await loteDe(fetcher)) ? 500 : 100, porId = new Map<string, any>();
  for (let page = 0; page < 20; page++) {
    const tasks = (await fetcher(`/list/${CENTRAL_LIST_ID}/task?tags[]=${TAG_VIDEO3D}&include_closed=true&include_markdown_description=true&page=${page}&page_size=${tam}`))?.tasks || [];
    for (const t of tasks) porId.set(String(t.id), t);
    if (tasks.length < tam) break;
  }
  return [...porId.values()];
}
const textoComentario = (c: any) => String(c?.comment_text || "");
// Conta nos comentários "Sistema:" de hoje (inclui descartados): sem tabela nova e sem zerar se o servidor reiniciar.
async function pedidosDoDia(tarefas: any[], fetcher: typeof clickup, now: number) {
  const hoje = localDay(now), mexidos = tarefas.filter((t) => !t.date_updated || localDay(Number(t.date_updated)) === hoje).map((t) => String(t.id));
  const lote = mexidos.length ? await loteDe(fetcher) : null;
  const porCard: Map<string, any[]> = lote ? await lote.comentariosEmLote(mexidos) : new Map();
  if (!lote) for (const id of mexidos) porCard.set(id, (await fetcher(`/task/${id}/comment`))?.comments || []);
  const deHoje = [...porCard.values()].flat().filter((c) => localDay(Number(c.date || 0)) === hoje);
  return { roteiros: deHoje.filter((c) => textoComentario(c).startsWith(MARCA_ROTEIRO)).length, videos: deHoje.filter((c) => textoComentario(c).startsWith(MARCA_VIDEO)).length };
}
export async function painelVideos3d(fetcher = clickup, now = Date.now()) {
  const tarefas = await tarefasV3d(fetcher);
  const cards = tarefas.filter((t) => toCard(t).state !== "fechado").map((t) => toVideo3d(t, now)).sort((a, b) => b.criado - a.criado);
  const usados = await pedidosDoDia(tarefas, fetcher, now);
  // O vídeo pronto aparece direto na lista; quem está em andamento traz a etapa e o tempo que falta.
  const porId = new Map(tarefas.map((t) => [String(t.id), t]));
  await Promise.all(cards.map(async (c: any) => {
    if (["video-pronto", "aprovado"].includes(c.estado)) {
      const t = porId.get(c.id);
      const completo = (t?.attachments || []).length ? t : await fetcher(`/task/${c.id}`);
      Object.assign(c, anexoV3d(completo));
    } else if (["roteiro-andamento", "video-andamento"].includes(c.estado)) {
      c.andamento = andamentoV3d((await fetcher(`/task/${c.id}/comment`))?.comments || []);
    }
  }));
  return { cards, aberto: cards.some((c) => EM_TRABALHO.includes(c.estado) && !c.parado), limites: { roteiros: { usados: usados.roteiros, limite: LIMITES_V3D.roteirosDia }, videos: { usados: usados.videos, limite: LIMITES_V3D.videosDia }, correcoes: LIMITES_V3D.correcoes, texto: LIMITES_V3D.texto } };
}
async function conferirLimitesV3d(tipo: "roteiro" | "video", fetcher: typeof clickup, now: number) {
  const tarefas = await tarefasV3d(fetcher);
  const emTrabalho = tarefas.filter((t) => toCard(t).state !== "fechado").map((t) => toVideo3d(t, now)).filter((c) => EM_TRABALHO.includes(c.estado) && !c.parado);
  if (emTrabalho.length >= LIMITES_V3D.abertos) throw new Error("Já há um vídeo em andamento. Espere terminar para pedir outro.");
  const u = await pedidosDoDia(tarefas, fetcher, now);
  if (tipo === "roteiro" && u.roteiros >= LIMITES_V3D.roteirosDia) throw new Error(`Hoje já foram pedidos ${LIMITES_V3D.roteirosDia} roteiros, o máximo por dia. Tente amanhã.`);
  if (tipo === "video" && u.videos >= LIMITES_V3D.videosDia) throw new Error(`Hoje já foram pedidos ${LIMITES_V3D.videosDia} vídeos, o máximo por dia. Tente amanhã.`);
}
// Um pedido por vez nesta instância: dois cliques juntos não passam os dois pelos limites.
let filaV3d: Promise<unknown> = Promise.resolve();
function emFilaV3d<T>(fn: () => Promise<T>): Promise<T> { const r = filaV3d.then(fn); filaV3d = r.catch(() => null); return r; }
async function cardV3d(id: string, fetcher: typeof clickup) {
  if (!idCardValido(id)) throw new Error("Card inválido.");
  const t = await fetcher(`/task/${id}?include_markdown_description=true`);
  if (String(t?.list?.id) !== CENTRAL_LIST_ID) throw new Error("Esse card não é da lista do @kaue.fontana.");
  const c = toCard(t);
  if (!ehVideo3d(c)) throw new Error("Esse card não é um vídeo 3D.");
  if (c.state === "fechado") throw new Error("Esse vídeo foi descartado.");
  return { t, c, estado: estadoV3d(c.tags), desc: descDe(t) };
}
// Uma etiqueta de estado por vez. A nova entra antes de a antiga sair: o card nunca fica sem estado.
async function moverEstadoV3d(c: Card, para: EstadoV3d, fetcher: typeof clickup) {
  const nova = TAG_ESTADO[para];
  if (!c.tags.includes(nova)) await fetcher(`/task/${c.id}/tag/${nova}`, { method: "POST" });
  for (const tag of c.tags.filter((x) => TAGS_ESTADO_V3D.includes(x) && x !== nova)) await fetcher(`/task/${c.id}/tag/${tag}`, { method: "DELETE" });
  if (c.state !== "standby") await fetcher(`/task/${c.id}`, { method: "PUT", body: JSON.stringify({ status: "stand-by" }) });
}
const comentarV3d = (id: string, texto: string, fetcher: typeof clickup) => fetcher(`/task/${id}/comment`, { method: "POST", body: JSON.stringify({ comment_text: texto, notify_all: false }) });
const pedidoDeRoteiro = (quem: string, now: number) => `${MARCA_ROTEIRO} por ${quem} em ${momentoSP(now)}.`;
export function pedirVideo3d(texto: unknown, quem: string, fetcher = clickup, now = Date.now()) {
  const pedido = textoLivreV3d(texto, 10, LIMITES_V3D.texto, "Escreva o que você quer no vídeo.");
  return emFilaV3d(async () => {
    await conferirLimitesV3d("roteiro", fetcher, now);
    const tema = pedido.split("\n")[0].replace(/\s+/g, " ").slice(0, 60).trim();
    const t = await fetcher(`/list/${CENTRAL_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: `@kaue.fontana — Fila — Vídeo 3D — ${tema}`, description: pedido, status: "stand-by", tags: [TAG_VIDEO3D, TAG_ESTADO["roteiro-pedido"]] }) });
    await comentarV3d(String(t.id), pedidoDeRoteiro(quem, now), fetcher);
    return { id: String(t.id) };
  });
}
export async function detalheVideo3d(id: string, fetcher = clickup, now = Date.now()) {
  const { t, desc, estado } = await cardV3d(id, fetcher);
  const comments = (await fetcher(`/task/${id}/comment`))?.comments || [];
  const { plano, ...secoes } = secoesV3d(desc);
  // Só o último aviso do Sistema explica o erro; "Sistema: ... pedido" é registro nosso, não motivo.
  const avisos = comments.filter((c: any) => { const x = textoComentario(c); return x.startsWith("Sistema:") && !x.startsWith(MARCA_ROTEIRO) && !x.startsWith(MARCA_VIDEO) && !x.startsWith(MARCA_ANDAMENTO) && !x.startsWith(MARCA_REVISAO); }).sort((a: any, b: any) => Number(b.date || 0) - Number(a.date || 0));
  const revisao = comments.filter((c: any) => textoComentario(c).startsWith(MARCA_REVISAO)).sort((a: any, b: any) => Number(b.date || 0) - Number(a.date || 0))[0];
  return { ...toVideo3d(t, now), ...secoes, temPlano: Boolean(plano), hash: hashPlanoV3d(desc), ...anexoV3d(t), andamento: ["roteiro-andamento", "video-andamento"].includes(estado) ? andamentoV3d(comments) : null, revisao: revisao ? textoComentario(revisao).slice(MARCA_REVISAO.length, 900) : "",
    correcoes: comments.filter((c: any) => /^Correção pedida pela Central/i.test(textoComentario(c))).length, motivoErro: estado === "erro" ? textoComentario(avisos[0]).replace(/^Sistema:\s*/, "").slice(0, 800) : "" };
}
export function aprovarPautaV3d(id: string, hash: unknown, quem: string, fetcher = clickup, now = Date.now()) {
  return emFilaV3d(async () => {
    const { c, estado, desc } = await cardV3d(id, fetcher);
    if (estado !== "pauta") throw new Error("Essa pauta não está esperando aprovação.");
    if (String(hash || "") !== hashPlanoV3d(desc)) throw Object.assign(new Error("A pauta mudou enquanto você lia. Recarregue e confira de novo."), { status: 409 });
    if (!secoesV3d(desc).plano) throw new Error("A pauta está sem o plano do vídeo. Peça uma correção.");
    await conferirLimitesV3d("video", fetcher, now);
    await comentarV3d(id, `${MARCA_VIDEO} por ${quem} em ${momentoSP(now)}. Plano ${hashPlanoV3d(desc).slice(0, 12)}.`, fetcher);
    await moverEstadoV3d(c, "video-pedido", fetcher);
  });
}
export function corrigirV3d(id: string, texto: unknown, quem: string, fetcher = clickup, now = Date.now()) {
  const msg = textoLivreV3d(texto, 3, 2000, "Escreva o que precisa corrigir.");
  return emFilaV3d(async () => {
    const { c, estado } = await cardV3d(id, fetcher);
    if (estado !== "pauta" && estado !== "video-pronto") throw new Error("Esse vídeo não está esperando a sua revisão.");
    const comments = (await fetcher(`/task/${id}/comment`))?.comments || [];
    if (comments.filter((x: any) => /^Correção pedida pela Central/i.test(textoComentario(x))).length >= LIMITES_V3D.correcoes) throw new Error(`Esse vídeo já teve ${LIMITES_V3D.correcoes} correções, o máximo. Descarte e faça um pedido novo.`);
    await conferirLimitesV3d("roteiro", fetcher, now);
    await comentarV3d(id, `Correção pedida pela Central de Marketing (${quem}):\n${msg}`, fetcher);
    await comentarV3d(id, pedidoDeRoteiro(quem, now), fetcher);
    await moverEstadoV3d(c, "roteiro-pedido", fetcher);
  });
}
// A trava da licença segue valendo: aprovar o vídeo não agenda nem publica (R4). O card fica em stand-by.
export async function aprovarVideoV3d(id: string, quem: string, fetcher = clickup, now = Date.now()) {
  const { t, c, estado } = await cardV3d(id, fetcher);
  if (estado !== "video-pronto") throw new Error("Esse vídeo não está pronto para aprovar.");
  if (!(t.attachments || []).some((a: any) => /^(mp4|mov)$/i.test(a.extension || ""))) throw new Error("O card está sem o arquivo do vídeo.");
  await moverEstadoV3d(c, "aprovado", fetcher);
  await comentarV3d(id, `Sistema: vídeo 3D aprovado por ${quem} em ${momentoSP(now)}. Aguardando a decisão da licença para agendar.`, fetcher);
}
// Erro depois da pauta volta para a pauta (nova aprovação antes de gastar); antes dela, pede o roteiro de novo.
export function tentarDeNovoV3d(id: string, quem: string, fetcher = clickup, now = Date.now()) {
  return emFilaV3d(async () => {
    const { c, estado, desc } = await cardV3d(id, fetcher);
    if (estado !== "erro") throw new Error("Esse vídeo não está com erro.");
    if (secoesV3d(desc).plano) { await moverEstadoV3d(c, "pauta", fetcher); return { estado: "pauta" }; }
    await conferirLimitesV3d("roteiro", fetcher, now);
    await comentarV3d(id, pedidoDeRoteiro(quem, now), fetcher);
    await moverEstadoV3d(c, "roteiro-pedido", fetcher);
    return { estado: "roteiro-pedido" };
  });
}

// Excluir pela lista de Vídeos 3D (Kaue, 02/11): é o descarte comum, com motivo fixo. Nunca exclui o que o Mac está gerando agora.
export async function excluirVideo3d(id: string, quem: string, fetcher = clickup) {
  const { estado } = await cardV3d(id, fetcher);
  if (estado === "video-andamento" || estado === "roteiro-andamento") throw new Error("Esse vídeo está sendo gerado agora. Espere terminar para excluir.");
  await descartarPost(id, "Excluído na tela de Vídeos 3D.", quem, fetcher);
}

// ---- Descartar post com motivo (Kaue, 01/11): sai das filas, nunca é publicado; rotinas de pauta leem os motivos ----
export async function descartarPost(id: string, motivo: unknown, quem: string, fetcher = clickup) {
  const m = String(motivo ?? "").replace(/\s+/g, " ").trim();
  if (m.length < 5) throw new Error("Escreva o motivo do descarte.");
  const d = await cardDetalhe(id, fetcher);
  if (d.state === "postado" || d.tags.includes("publicando") || d.tags.includes("publicado-api")) throw new Error("Esse post já foi publicado.");
  if (ehVideo3d(d) && ["roteiro-andamento", "video-andamento"].includes(estadoV3d(d.tags))) throw new Error("Esse vídeo está sendo gerado agora. Espere terminar para excluir.");
  await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ status: "fechado" }) });
  await fetcher(`/task/${id}/tag/descartado`, { method: "POST" });
  if (ehVideo3d(d)) for (const tag of d.tags.filter((x) => TAGS_ESTADO_V3D.includes(x))) await fetcher(`/task/${id}/tag/${tag}`, { method: "DELETE" }); // sai da fila do Mac
  await fetcher(`/task/${id}/comment`, { method: "POST", body: JSON.stringify({ comment_text: `Descartado pela Central (${quem}): ${m.slice(0, 500)}` }) });
  cache.clear(); cacheFila = null;
}

// ---- Capa do Reels: etiquetas capa-aprovada / capa-correcao; aviso, nunca trava ----
export async function aprovarCapa(id: string, fetcher = clickup) {
  const d = await cardDetalhe(id, fetcher);
  recusarVideo3d(d);
  if (!d.capa) throw new Error("O card não tem capa.");
  await fetcher(`/task/${id}/tag/capa-aprovada`, { method: "POST" });
  if (d.capaCorrecao) await fetcher(`/task/${id}/tag/capa-correcao`, { method: "DELETE" });
  await fetcher(`/task/${id}/comment`, { method: "POST", body: JSON.stringify({ comment_text: "Capa aprovada na Central." }) });
  cache.clear(); cacheFila = null;
}
export async function corrigirCapa(id: string, texto: string, quem: string, fetcher = clickup) {
  const m = String(texto || "").trim();
  if (m.length < 3) throw new Error("Escreva o que corrigir na capa.");
  const d = await cardDetalhe(id, fetcher);
  recusarVideo3d(d);
  await fetcher(`/task/${id}/tag/capa-correcao`, { method: "POST" });
  if (d.capaAprovada) await fetcher(`/task/${id}/tag/capa-aprovada`, { method: "DELETE" });
  await fetcher(`/task/${id}/comment`, { method: "POST", body: JSON.stringify({ comment_text: `Capa: correção pedida pela Central (${quem}): ${m.slice(0, 1500)}` }) });
  cache.clear(); cacheFila = null;
}
// Grava a capa como capa-reel.jpg (nome que detalhar() reconhece). Mídia nova: a capa aprova de novo e o portão reavalia.
async function gravarCapa(d: CardDetalhe, dataUrl: unknown, fetcher: typeof clickup) {
  const m = String(dataUrl || "").match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error("Imagem inválida.");
  const buf = Buffer.from(m[1], "base64");
  if (buf.length > 3 * 1024 * 1024 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) throw new Error("A capa precisa ser JPEG de até 3 MB.");
  if (d.state === "postado") throw new Error("Esse Reels já foi publicado.");
  const lote = await loteDe(fetcher);
  if (!lote) throw new Error("Ajuste de capa só funciona com a fonte Supabase.");
  await lote.trocarCapa(d.id, buf); // novo arquivo no bucket; o antigo sai, nada acumula
  if (d.capaAprovada) await fetcher(`/task/${d.id}/tag/capa-aprovada`, { method: "DELETE" });
  await limparPortao(d, fetcher);
  cache.clear(); cacheFila = null; thumbCache.delete(d.id);
}
// Mídia trocada: sem as etiquetas portao-* o portão do Mac volta a olhar o card.
export async function limparPortao(d: Pick<Card, "id" | "tags">, fetcher: typeof clickup) {
  for (const t of d.tags.filter((x) => x.startsWith("portao-"))) await fetcher(`/task/${d.id}/tag/${encodeURIComponent(t)}`, { method: "DELETE" });
}
export async function enquadrarCapa(id: string, dataUrl: unknown, fetcher = clickup) {
  const d = await cardDetalhe(id, fetcher);
  recusarVideo3d(d);
  if (!d.capa) throw new Error("O card não tem capa.");
  await gravarCapa(d, dataUrl, fetcher);
}
// Capa vinda do editor: primeira ou substituta. Exige vídeo: sem ele a imagem viraria slide e o card deixaria de ser Reels.
export async function enviarCapa(id: string, dataUrl: unknown, quem: string, fetcher = clickup) {
  const d = await cardDetalhe(id, fetcher);
  recusarVideo3d(d);
  if (!d.videos.length) throw new Error("Anexe o vídeo do Reels antes de enviar a capa.");
  await gravarCapa(d, dataUrl, fetcher);
  if (d.capaCorrecao) await fetcher(`/task/${id}/tag/capa-correcao`, { method: "DELETE" }); // capa nova responde ao pedido em aberto
  // Começa com "Capa" para não contar como pedido de correção do post.
  await fetcher(`/task/${id}/comment`, { method: "POST", body: JSON.stringify({ comment_text: `Capa nova enviada pela Central (${quem}).` }) });
}

// ---- Reorganizar a semana (Kaue, 01/11): o vigia do Mac gera a proposta; só aplica ao confirmar ----
const NOME_REORG = /^\[Reorganizar\] \d{4}-\d{2}-\d{2}$/;
const REORG_ESTADOS = ["erro", "aplicada", "pronta", "andamento", "pedido"];
type MudancaReorg = { id: string; nome: string; de_dia: string; de_hora: number | null; dia: string; hora: number; status: string; motivo: string };
export function toReorg(t: any) {
  const tags = (t.tags || []).map((g: any) => String(g.name).toLowerCase());
  let j: any = {};
  try { j = JSON.parse(String(t.description || "{}")); } catch { /* vazio */ }
  const p = j.proposta || null;
  return { id: t.id, de: String(t.name).split(" ").pop(), estado: REORG_ESTADOS.find((e) => tags.includes(`reorganizar-${e}`)) || "pedido", criado: Number(t.date_created || 0), instrucao: String(j.instrucao || ""), incluirAprovados: j.incluirAprovados === true, resultado: j.resultado || null,
    proposta: p ? { mudancas: (Array.isArray(p.mudancas) ? p.mudancas : []) as MudancaReorg[], resumo: String(p.resumo || ""), observacoes: String(p.observacoes || ""), buracos: Array.isArray(p.buracos) ? p.buracos.map(String) : [], bloqueios: Array.isArray(p.bloqueios) ? p.bloqueios.map(String) : [], avisos: Array.isArray(p.avisos) ? p.avisos.map(String) : [] } : null };
}
export async function ultimaReorganizacao(fetcher = clickup) {
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=reorganizar`);
  return (r?.tasks || []).filter((t: any) => NOME_REORG.test(t.name)).map(toReorg).sort((a: any, b: any) => b.criado - a.criado)[0] || null;
}
export async function pedirReorganizacao(instrucao: unknown, incluirAprovados: unknown, quem: string, fetcher = clickup, now = Date.now(), dias: unknown = 7) {
  const txt = String(instrucao ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, 500);
  const ult = await ultimaReorganizacao(fetcher);
  if (ult && ["pedido", "andamento"].includes(ult.estado) && now - ult.criado < 15 * 60_000) return { reorganizacao: ult, nova: false };
  const de = localDay(now);
  const t = await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: `[Reorganizar] ${de}`, description: JSON.stringify({ instrucao: txt, incluirAprovados: incluirAprovados === true, quem, dias: [7, 14, 28].includes(Number(dias)) ? Number(dias) : 7 }), tags: ["reorganizar", "reorganizar-pedido"] }) });
  return { reorganizacao: toReorg({ ...t, name: `[Reorganizar] ${de}`, description: JSON.stringify({ instrucao: txt }), tags: [{ name: "reorganizar-pedido" }] }), nova: true };
}
// Grade do Mac (central_reorganizar.GRADE) mais a hora do Reels configurada.
export const GRADE_HORAS = [10, 12, 18];
const HORAS_EXTRA_FEED = [15, 20, 8, 21, 14, 16, 9, 19, 11, 13, 17, 7];
/** Horários do feed (Ajustes, Kaue 06/11): um por post da meta do dia; faltando horário, completa com os mais usados. Igual ao central_db.horas_feed. */
export function horasFeed(n: number = METAS.feed, lista: unknown = REGRAS.horas_feed): number[] {
  const alvo = Math.max(1, Math.min(12, Number(n) || 3));
  const hs = [...new Set((Array.isArray(lista) ? lista : []).filter((h) => inteiro(h, 6, 23)) as number[])].sort((a, b) => a - b).slice(0, alvo);
  for (const h of [...GRADE_HORAS, ...HORAS_EXTRA_FEED]) { if (hs.length >= alvo) break; if (!hs.includes(h)) hs.push(h); }
  return hs.sort((a, b) => a - b);
}
const horaDoCard = (c: Card) => (c.due ? new Date(c.due + TZ_OFFSET).getUTCHours() : null);
const ocupaHorario = (c: Card) => c.formato !== "story" && !c.gravar && c.state !== "standby" && c.state !== "fechado";
// Mesmas datas de validade de central_reorganizar.validar_semana.
export function validadeNoDia(dia: string, texto: string): string | null {
  const t = texto.toLowerCase();
  if (dia > "2026-11-11" && /antes d[oa] (dia )?11\/11/.test(t)) return "o conteúdo vale só até 11/11";
  if (dia > "2026-11-27" && /antes da black/.test(t)) return "o conteúdo vale só até a Black";
  if (dia <= "2026-11-27" && /p[óo]s[- ]black|depois da black/.test(t)) return "conteúdo de pós-Black antes de 27/11";
  return null;
}
type Pedido = { m: MudancaReorg; card: Card };
// Decide sobre o quadro real: cada recusa volta o card ao lugar dele, o que pode invalidar quem contava com aquele horário. Repete até estabilizar.
export function filtrarMudancas(pedidos: Pedido[], quadro: Card[], limiteReels = METAS.reels) {
  let ativos = [...pedidos];
  const puladas: Array<{ nome: string; motivo: string }> = [];
  for (;;) {
    const movem = new Set(ativos.map((p) => p.card.id));
    const fixos = quadro.filter((c) => ocupaHorario(c) && !movem.has(c.id));
    const ruim = ativos.map((p, i) => {
      if (!ocupaHorario(p.card)) return null;
      const ocupante = fixos.find((c) => c.day === p.m.dia && horaDoCard(c) === p.m.hora);
      if (ocupante) return { p, motivo: `o horário continua ocupado por "${ocupante.title}"` };
      if (ativos.slice(0, i).some((o) => ocupaHorario(o.card) && o.m.dia === p.m.dia && o.m.hora === p.m.hora)) return { p, motivo: "outra mudança da proposta foi para o mesmo horário" };
      if (p.card.formato === "reel") {
        const noDia = fixos.filter((c) => c.day === p.m.dia && c.formato === "reel").length + ativos.slice(0, i + 1).filter((o) => o.card.formato === "reel" && o.m.dia === p.m.dia).length;
        if (noDia > limiteReels) return { p, motivo: `passaria de ${limiteReels} Reels no dia` };
      }
      return null;
    }).find(Boolean);
    if (!ruim) return { aceitos: ativos, puladas };
    puladas.push({ nome: ruim.p.m.nome, motivo: ruim.motivo });
    ativos = ativos.filter((p) => p !== ruim.p);
  }
}
async function executarMudancas(mudancas: MudancaReorg[], confirmaAprovados: boolean, fetcher: typeof clickup, now: number) {
  const puladas: Array<{ nome: string; motivo: string }> = [], pedidos: Pedido[] = [], vistos = new Set<string>();
  for (const m of mudancas) {
    try {
      if (vistos.has(m.id)) { puladas.push({ nome: m.nome, motivo: "o card aparece duas vezes na proposta" }); continue; }
      vistos.add(m.id);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(m.dia)) || dayStart(m.dia) + m.hora * 3600_000 <= now) { puladas.push({ nome: m.nome, motivo: "o horário de destino já passou" }); continue; }
      if (!horasFeed().includes(m.hora) && m.hora !== REGRAS.reels_hora) { puladas.push({ nome: m.nome, motivo: `${m.hora}h está fora da grade` }); continue; }
      const d = await cardDetalhe(m.id, fetcher);
      const hora = d.due ? new Date(d.due + TZ_OFFSET).getUTCHours() : null;
      const validade = validadeNoDia(m.dia, `${d.name} ${d.descricao}`);
      if (d.state === "postado" || d.state === "fechado" || d.state === "standby" || ehVideo3d(d)) puladas.push({ nome: m.nome, motivo: "saiu da fila" });
      else if ((d.state === "aprovado" || d.state === "programado") && !confirmaAprovados) puladas.push({ nome: m.nome, motivo: "aprovado, sem sua confirmação" });
      else if (d.day !== m.de_dia || hora !== m.de_hora) puladas.push({ nome: m.nome, motivo: "mudou de horário depois da proposta" });
      else if (validade) puladas.push({ nome: m.nome, motivo: validade });
      else pedidos.push({ m, card: d });
    } catch (e: any) { puladas.push({ nome: m.nome, motivo: e.message || "falhou" }); }
  }
  if (!pedidos.length) return { aplicadas: 0, puladas };
  const dias = pedidos.flatMap((p) => [p.m.dia, p.m.de_dia]).filter(Boolean).sort();
  const quadroDe = async (de: string, ate: string) => { cache.clear(); return listCards(de, Math.round((dayStart(ate) - dayStart(de)) / DAY) + 1, fetcher); };
  const { aceitos, puladas: recusadas } = filtrarMudancas(pedidos, await quadroDe(dias[0], dias[dias.length - 1]));
  puladas.push(...recusadas);
  // Quem libera um horário vai antes de quem entra nele. Em troca circular um card fica um instante sobre o outro; se a volta falhar, desfaz.
  const origem = (p: Pedido) => `${p.m.de_dia}:${p.m.de_hora}`, destino = (p: Pedido) => `${p.m.dia}:${p.m.hora}`;
  const pendentes = [...aceitos], feitos: Pedido[] = [];
  const desfazerQuemEntrouEm = async (lugar: string) => {
    const f = feitos.find((x) => destino(x) === lugar);
    if (!f) return;
    feitos.splice(feitos.indexOf(f), 1);
    try { await trocarHorario(f.m.id, f.m.de_dia, f.m.de_hora as number, fetcher); puladas.push({ nome: f.m.nome, motivo: "voltou ao horário antigo porque a troca combinada falhou" }); }
    catch (e: any) { puladas.push({ nome: f.m.nome, motivo: `não voltou ao horário antigo, confira o calendário: ${e.message || "falhou"}` }); }
    await desfazerQuemEntrouEm(origem(f));
  };
  while (pendentes.length) {
    const i = pendentes.findIndex((x) => !pendentes.some((y) => y !== x && origem(y) === destino(x)));
    const [p] = pendentes.splice(Math.max(i, 0), 1);
    try {
      const noDia = await quadroDe(p.m.dia, p.m.dia);
      const ocupante = ocupaHorario(p.card) ? noDia.find((c) => ocupaHorario(c) && c.id !== p.m.id && `${c.day}:${horaDoCard(c)}` === destino(p) && !pendentes.some((y) => y.m.id === c.id)) : null;
      if (ocupante) throw new Error(`o horário agora está ocupado por "${ocupante.title}"`);
      await trocarHorario(p.m.id, p.m.dia, p.m.hora, fetcher);
      feitos.push(p);
    } catch (e: any) {
      puladas.push({ nome: p.m.nome, motivo: e.message || "falhou" });
      await desfazerQuemEntrouEm(origem(p));
    }
  }
  return { aplicadas: feitos.length, puladas };
}
export async function aplicarReorganizacao(id: string, confirmaAprovados: boolean, fetcher = clickup, now = Date.now()) {
  if (!idCardValido(id)) throw new Error("Proposta inválida.");
  const t = await fetcher(`/task/${id}`);
  if (String(t?.list?.id) !== SISTEMA_LIST_ID || !NOME_REORG.test(String(t?.name))) throw new Error("Proposta inválida.");
  const r = toReorg(t);
  if (r.estado !== "pronta" || !r.proposta) throw new Error("Essa proposta não está pronta para aplicar.");
  if (r.proposta.bloqueios.length) throw new Error("A proposta tem bloqueios: peça outra.");
  if (now - r.criado > 24 * 3600_000) throw new Error("Proposta com mais de 24 h: peça outra.");
  await carregarConfig(fetcher);
  const { aplicadas, puladas } = await executarMudancas(r.proposta.mudancas, confirmaAprovados, fetcher, now);
  let j: any = {};
  try { j = JSON.parse(String(t.description || "{}")); } catch { /* vazio */ }
  await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ description: JSON.stringify({ ...j, resultado: { aplicadas, puladas } }) }) });
  await fetcher(`/task/${id}/tag/reorganizar-pronta`, { method: "DELETE" });
  await fetcher(`/task/${id}/tag/reorganizar-aplicada`, { method: "POST" });
  cache.clear(); cacheFila = null;
  return { aplicadas, puladas };
}

// ---- Produção do plano aprovado (aba Planejar): pedido [GerarPauta] ao vigia do Mac; cards nascem em revisão ----
const NOME_PAUTA = /^\[GerarPauta\] \d{4}-\d{2}-\d{2}$/;
// Roteiro (Kaue, 07/11): primeiro o texto e a legenda; ele revisa e aprova, e só então a arte é feita (sem IA).
// Diretor visual (Kaue, 07/11): o Mac devolve com o roteiro o formato e a imagem de cada slide, olhando os posts em volta.
export type Visual = { estilo: string; resumo: string; slides: Array<{ formato: string; imagem: string }> };
const FORMATOS_VISUAL = ["impacto", "capa_video", "tweet_escuro", "cinema", "caixinha", "tarja", "noticia_story"];
const visualDe = (v: any): Visual | undefined => {
  if (!v || typeof v !== "object") return undefined;
  const resumo = String(v.resumo || "").replace(/[\u0000-\u001f]/g, " ").slice(0, 300);
  if (v.estilo === "carrossel_azul") return { estilo: "carrossel_azul", resumo, slides: [] };
  const slides = (Array.isArray(v.slides) ? v.slides : []).slice(0, 10)
    .filter((s: any) => FORMATOS_VISUAL.includes(String(s?.formato)) && /^(tela:[A-Z0-9-]{2,20}|quadro:[\w.-]{3,60}|equipe|)$/.test(String(s?.imagem ?? "")))
    .map((s: any) => ({ formato: String(s.formato), imagem: String(s.imagem ?? "") }));
  return slides.length ? { estilo: "formatos", resumo, slides } : undefined;
};
export type Roteiro = { dia: string; hora: number; formato: string; tema: string; funil: string; pilar: string; intencao: string; slides: string[]; pagina: string; legenda: string; confirmar: string; fontes: string; visual?: Visual };
const roteiroDe = (x: any): Roteiro => ({ ...(visualDe(x?.visual) ? { visual: visualDe(x?.visual) } : {}), dia: String(x?.dia || ""), hora: Number(x?.hora), formato: String(x?.formato || ""), tema: String(x?.tema || ""), funil: String(x?.funil || ""), pilar: String(x?.pilar || ""), intencao: String(x?.intencao || ""),
  slides: (Array.isArray(x?.slides) ? x.slides : []).map(String).slice(0, 10), pagina: String(x?.pagina || ""), legenda: String(x?.legenda || ""), confirmar: String(x?.confirmar || ""), fontes: String(x?.fontes || "") });
function toPauta(t: any, now = Date.now()) {
  const tags = (t.tags || []).map((g: any) => String(g.name).toLowerCase());
  let j: any = {};
  try { j = JSON.parse(String(t.description || "{}")); } catch { /* vazio */ }
  const roteiro = !tags.includes("gerar-pauta-erro") && !tags.includes("gerar-pauta-pronta") && tags.includes("gerar-pauta-roteiro");
  const { estado, parado } = roteiro ? { estado: "roteiro", parado: false } : estadoPedidoMac(tags, "gerar-pauta", Number(t.date_created || 0), now);
  return { id: t.id, semana: String(t.name).split(" ").pop(), estado, parado, etapa: ["roteiro", "arte"].includes(j.etapa) ? String(j.etapa) : "", prioridade: String(j.prioridade || ""), criados: Number(j.criados) || 0, comArte: Number.isFinite(j.com_arte) ? Number(j.com_arte) : null, vagas: Number(j.vagas) || 0, criado: Number(t.date_created || 0), atualizado: Number(t.date_updated || t.date_created || 0),
    posts: (Array.isArray(j.plano) ? j.plano : []).map((x: any) => ({ dia: String(x?.dia || ""), hora: Number(x?.hora), formato: String(x?.formato || ""), tema: String(x?.tema || "") })),
    roteiros: (Array.isArray(j.roteiros) ? j.roteiros : []).map(roteiroDe) };
}
export async function ultimaPauta(fetcher = clickup, now = Date.now()) {
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=gerar-pauta`);
  return (r?.tasks || []).filter((t: any) => NOME_PAUTA.test(t.name)).map((t: any) => toPauta(t, now)).sort((a: any, b: any) => b.criado - a.criado)[0] || null;
}
// Motivos de descarte, legíveis para a rodada de pauta e para a revisão geral (Mac: python3 -I central_db.py descartes).
export function motivoDescarte(comments: any[]) {
  const c = (comments || []).find((x: any) => /^Descartado/.test(String(x.comment_text)));
  return c ? String(c.comment_text).replace(/^Descartado[^:]*(\([^)]*\))?:\s*/, "") : "";
}
export async function listaDescartes(fetcher = clickup) {
  const r = await fetcher(`/list/${CENTRAL_LIST_ID}/task?tags[]=descartado&include_closed=true&page_size=500`);
  const cards: Card[] = (r?.tasks || []).map(toCard);
  const lote = await loteDe(fetcher);
  const coms = lote ? await lote.comentariosEmLote(cards.map((c) => c.id)) : new Map<string, any[]>();
  return cards.map((c) => ({ id: c.id, titulo: c.title, dia: c.day, motivo: motivoDescarte(coms.get(c.id) || []) }));
}


// ---- Aba Aprender: métrica de correção e os 5 insights do Replicador (medição congelada em D+7) ----
export type Medicao = { ig_media_id: string; formato: string; tipo_midia?: string; dia: string; hora: number; funil: string | null; dias_apos?: number; metricas: Record<string, number>; recusadas?: string[] };
export type Insight = { id: string; titulo: string; texto: string; n: number; minimo: number; confianca: "dado" | "sinal" | "sem medição"; linhas: Array<{ rotulo: string; valor: string; n: number }> };
export const parseMedicao = (desc: string): Medicao | null => { try { const m = JSON.parse(desc); return m?.ig_media_id && m?.metricas ? m : null; } catch { return null; } };
const forcaMil = (m: Medicao) => { const r = m.metricas.reach || 0; return r > 0 ? (((m.metricas.saved || 0) + (m.metricas.shares || 0)) / r) * 1000 : null; };
const f1 = (n: number) => (Math.round(n * 10) / 10).toString().replace(".", ",");
const selo_ = (n: number, min: number) => (n >= min ? "dado" : "sinal") as "dado" | "sinal";
const rotuloN = (n: number, min: number) => (n >= min ? `n=${n}` : `sinal, n=${n}`);
function agrupar<T>(xs: T[], k: (x: T) => string) { const g = new Map<string, T[]>(); for (const x of xs) { const c = k(x); g.set(c, [...(g.get(c) || []), x]); } return g; }
export const MINIMOS = { formato: 5, topo: 5, funil: 5, horario: 5, execucao: 7 };

export function insightsAprender(meds: Medicao[], execucao: { publicados: number; previstos: number }): Insight[] {
  const comForca = meds.filter((m) => forcaMil(m) !== null);
  const medForca = mediana(comForca.map((m) => forcaMil(m)!));
  const medAlc = mediana(meds.filter((m) => m.metricas.reach != null).map((m) => m.metricas.reach));
  // 1. Formato que puxa
  const fm = [...agrupar(comForca, (m) => m.formato)].map(([f, ms]) => ({ f, n: ms.length, v: mediana(ms.map((m) => forcaMil(m)!)) }))
    .sort((a, b) => Number(b.n >= MINIMOS.formato) - Number(a.n >= MINIMOS.formato) || b.v - a.v);
  const t1 = fm[0];
  const i1: Insight = { id: "formato", titulo: "Formato que puxa", n: t1?.n || 0, minimo: MINIMOS.formato, confianca: !t1 ? "sem medição" : selo_(t1.n, MINIMOS.formato),
    texto: t1 ? `${t1.f}: ${f1(t1.v)} salvos + envios por mil, contra ${f1(medForca)} da mediana da conta (${rotuloN(t1.n, MINIMOS.formato)}).` : "Sem medição ainda.",
    linhas: fm.map((x) => ({ rotulo: x.f, valor: `${f1(x.v)} por mil`, n: x.n })) };
  // 2. Alcance de topo (sem funil no card, 12h é topo pela lógica por horário aprovada em 01/11)
  const topo = meds.filter((m) => m.metricas.reach != null && (m.funil === "topo" || (!m.funil && m.hora === 12)));
  const medTopo = mediana(topo.map((m) => m.metricas.reach));
  const i2: Insight = { id: "topo", titulo: "Alcance de topo", n: topo.length, minimo: MINIMOS.topo, confianca: !topo.length ? "sem medição" : selo_(topo.length, MINIMOS.topo),
    texto: topo.length ? `Posts de topo: mediana de ${Math.round(medTopo)} de alcance, contra ${Math.round(medAlc)} da conta (${rotuloN(topo.length, MINIMOS.topo)}).` : "Sem medição ainda.", linhas: [] };
  // 3. Funil real: só o que a API entregou; sem inventar conversão
  const comFunil = meds.filter((m) => m.metricas.follows != null || m.metricas.profile_visits != null);
  const seg = comFunil.reduce((s, m) => s + (m.metricas.follows || 0), 0), vis = comFunil.reduce((s, m) => s + (m.metricas.profile_visits || 0), 0);
  const i3: Insight = { id: "funil", titulo: "Funil real", n: comFunil.length, minimo: MINIMOS.funil, confianca: !comFunil.length ? "sem medição" : selo_(comFunil.length, MINIMOS.funil),
    texto: comFunil.length ? `${vis} visitas ao perfil e ${seg} seguidores vindos de ${comFunil.length} post(s) (${rotuloN(comFunil.length, MINIMOS.funil)}). Conversa e venda ainda sem medição.` : "Sem medição: a API não entregou visitas nem seguidores por post.", linhas: [] };
  // 4. Horário dentro do formato
  const hs = [...agrupar(comForca, (m) => `${m.formato} às ${m.hora}h`)].map(([k, ms]) => ({ k, n: ms.length, v: mediana(ms.map((m) => forcaMil(m)!)) }))
    .sort((a, b) => Number(b.n >= MINIMOS.horario) - Number(a.n >= MINIMOS.horario) || b.v - a.v);
  const i4: Insight = { id: "horario", titulo: "Horário dentro do formato", n: hs[0]?.n || 0, minimo: MINIMOS.horario, confianca: !hs[0] ? "sem medição" : selo_(hs[0].n, MINIMOS.horario),
    texto: hs[0] ? `${hs[0].k}: ${f1(hs[0].v)} por mil (${rotuloN(hs[0].n, MINIMOS.horario)}).` : "Sem medição ainda.", linhas: hs.slice(0, 8).map((x) => ({ rotulo: x.k, valor: `${f1(x.v)} por mil`, n: x.n })) };
  // 5. Execução
  const i5: Insight = { id: "execucao", titulo: "Execução", n: execucao.previstos, minimo: MINIMOS.execucao, confianca: selo_(execucao.previstos, MINIMOS.execucao),
    texto: `${execucao.publicados} publicados de ${execucao.previstos} previstos em 7 dias (${rotuloN(execucao.previstos, MINIMOS.execucao)}).`, linhas: [] };
  return [i1, i2, i3, i4, i5];
}

// Rodadas de correção por post: pedidos reais do Kaue no card. Varreduras e avisos não contam; o texto decide, não o campo tipo antigo.
export function rodadasCorrecao(porPost: Map<string, any[]>) {
  const contagens = [...porPost.values()].map((cs) => (cs || []).filter((c) => tipoComentario(String(c.comment_text || "")) === "pedido").length).filter((n) => n > 0);
  const pedidos = contagens.reduce((s, n) => s + n, 0);
  return { postsCorrigidos: contagens.length, pedidos, rodadasPorPost: contagens.length ? Math.round((pedidos / contagens.length) * 10) / 10 : 0, comDuasOuMais: contagens.filter((n) => n >= 2).length };
}

export async function aprender(fetcher = clickup, now = Date.now()) {
  const ev = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=medicao-d7`);
  const meds = (ev?.tasks || []).map((t: any) => parseMedicao(String(t.description || ""))).filter(Boolean) as Medicao[];
  const m = await metricas();
  const desde = localDay(now - 7 * DAY), hoje = localDay(now);
  const previstos = (await listCards(desde, 7, fetcher).catch(() => [] as Card[])).filter((c) => c.day && c.day < hoje && c.state !== "standby").length;
  const publicados = m.posts.filter((p) => Date.parse(p.data) > now - 7 * DAY).length;
  const cards = await listCards(localDay(now - 28 * DAY), 42, fetcher).catch(() => [] as Card[]);
  const lote = await loteDe(fetcher);
  const coms = lote ? await lote.comentariosEmLote(cards.map((c) => c.id)) : new Map<string, any[]>();
  const metricasVieram = [...new Set(meds.flatMap((x) => Object.keys(x.metricas)))].sort();
  return { insights: insightsAprender(meds, { publicados, previstos }), rodadas: rodadasCorrecao(coms), medidos: meds.length, metricasVieram, revisao: await revisaoDaSemana(fetcher).catch(() => null) };
}

// ---- Diretrizes da pauta (Kaue, 06/11): o que o Aprender tirou dos 28 dias fica visível ANTES de gerar ----
// O painel propõe; o Kaue tira, edita ou acrescenta. O pedido de pauta leva só as ativas (central_pauta.py → pedido.json).
export type Diretriz = { id: string; tipo: "replicar" | "evitar" | "variar" | "minha"; texto: string; base: string; ativa: boolean; editada?: boolean;
  post?: { link: string; thumb: string | null; legenda: string; tipo: string; dia: string; slot: string; intencao: string; alcance: number; salvos: number; envios: number; porMil: number; medianaPorMil: number } };
type DiretrizesSalvas = { tiradas: string[]; editadas: Record<string, string>; minhas: Array<{ id: string; texto: string }> };
const NOME_DIRETRIZES = "[Diretrizes] Pauta";
async function tarefaDiretrizes(fetcher: typeof clickup) {
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=central-diretrizes`);
  return (r?.tasks || []).find((t: any) => t.name === NOME_DIRETRIZES) || null;
}
const lerDiretrizes = (desc: string): DiretrizesSalvas => {
  try { const j = JSON.parse(desc); return { tiradas: Array.isArray(j.tiradas) ? j.tiradas.map(String) : [], editadas: j.editadas && typeof j.editadas === "object" ? j.editadas : {}, minhas: Array.isArray(j.minhas) ? j.minhas.filter((m: any) => m?.id && m?.texto) : [] }; }
  catch { return { tiradas: [], editadas: {}, minhas: [] }; }
};
const curtoLeg = (s: string) => (s || "(sem legenda)").replace(/\s+/g, " ").trim().slice(0, 70);
const forcaPost = (p: PostMetrica) => (p.salvosMil || 0) + (p.enviosMil || 0);
const FORMATO_TITULO = /—\s*\d{2}\/\d{2}\s*—\s*([^—]+?)\s*—/;
const MIN_ACOES = 5; // menos de 5 salvos + envios é amostra pequena: 1 salvo a mais mudaria a regra (Replicador, 06/11)
const slotDe = (iso: string) => { const h = new Date(Date.parse(iso) + TZ_OFFSET).getUTCHours(); return h < 11 ? 10 : h < 15 ? 12 : 18; };
const INTENCAO_SLOT: Record<number, string> = { 10: "meio (ensina, gera salvos)", 12: "topo (alcance, gera envios)", 18: "meio (conexão ou prova)" };
const nfBR = (n: number) => Math.round(n).toLocaleString("pt-BR");
/** Regras automáticas: melhores e piores dos 28 dias pela força (salvos + envios a cada mil alcançados) e o que mais se repetiu em 14 dias. */
export function diretrizesAuto(posts: PostMetrica[], titulos14: string[], now = Date.now()): Diretriz[] {
  const p28 = posts.filter((p) => Date.parse(p.data) > now - 28 * DAY && p.alcance > 0);
  const out: Diretriz[] = [];
  // Sem salvos e envios por post (a API não entregou), não há o que comparar: nada de regra com zero.
  if (p28.length >= 4 && p28.some((p) => forcaPost(p) > 0)) {
    const med = mediana(p28.map(forcaPost)), medAlc = mediana(p28.map((p) => p.alcance));
    const ord = [...p28].sort((a, b) => forcaPost(b) - forcaPost(a));
    const ficha = (p: PostMetrica) => { const sl = slotDe(p.data); return { link: p.link, thumb: p.thumb, legenda: curtoLeg(p.legenda), tipo: p.tipo, dia: ddmmDe(localDay(Date.parse(p.data))), slot: `${sl}h`, intencao: INTENCAO_SLOT[sl], alcance: p.alcance, salvos: p.salvos, envios: p.compart, porMil: Math.round(forcaPost(p) * 10) / 10, medianaPorMil: Math.round(med * 10) / 10 }; };
    const numeros = (p: PostMetrica) => `${nfBR(p.alcance)} pessoas alcançadas (mediana ${nfBR(medAlc)}), ${p.salvos} salvos e ${p.compart} envios: ${f1(forcaPost(p))} a cada mil pessoas, contra ${f1(med)} da mediana da conta`;
    for (const p of ord.slice(0, 3).filter((p) => forcaPost(p) >= med * 1.3 && p.salvos + p.compart >= MIN_ACOES))
      out.push({ id: `rep:${p.id}`, tipo: "replicar", texto: `Fazer outro ${p.tipo} no mesmo jeito de "${curtoLeg(p.legenda)}" (mesma estrutura e tipo de gancho, ${slotDe(p.data)}h), com tema novo.`, base: numeros(p), ativa: true, post: ficha(p) });
    for (const p of ord.slice(-2).filter((p) => forcaPost(p) < med * 0.7 && Date.parse(p.data) < now - 7 * DAY))
      out.push({ id: `evi:${p.id}`, tipo: "evitar", texto: `Não repetir o jeito de "${curtoLeg(p.legenda)}" (${p.tipo}, ${slotDe(p.data)}h).`, base: `${numeros(p)}. Medido depois de 7 dias.`, ativa: true, post: ficha(p) });
    const porTipo = [...agrupar(p28, (p) => p.tipo)].map(([t, ps]) => ({ t, n: ps.length, v: mediana(ps.map(forcaPost)), a: mediana(ps.map((p) => p.alcance)) })).filter((x) => x.n >= 3).sort((a, b) => b.v - a.v);
    if (porTipo.length > 1) out.push({ id: `fmt:${porTipo[0].t}`, tipo: "replicar", texto: `Dar mais espaço a ${porTipo[0].t}: é o formato que mais gera salvos e envios.`, base: porTipo.map((x) => `${x.t}: ${x.n} posts, ${f1(x.v)} salvos+envios a cada mil, alcance mediano ${nfBR(x.a)}`).join(" · "), ativa: true });
  }
  const formatos = titulos14.map((t) => (FORMATO_TITULO.exec(t)?.[1] || "").replace(/\s*\(.*$/, "").trim()).filter((f) => f && !/story|caixinha/i.test(f));
  const cont = [...agrupar(formatos, (f) => f.toLowerCase())].map(([f, xs]) => ({ f: xs[0], n: xs.length })).sort((a, b) => b.n - a.n);
  if (formatos.length >= 6 && cont[0] && cont[0].n / formatos.length >= 0.35)
    out.push({ id: `var:${cont[0].f.toLowerCase()}`, tipo: "variar", texto: `Variar: "${cont[0].f}" foi ${cont[0].n} de ${formatos.length} posts nos últimos 14 dias. Trocar por formatos que quase não saíram.`, base: cont.slice(0, 5).map((x) => `${x.f} ${x.n}`).join(" · "), ativa: true });
  const palavras = titulos14.filter((t) => !/story|caixinha/i.test(t)).flatMap((t) => (t.split("—").slice(3).join(" ") || "").toLowerCase().match(/[a-zà-ú]{5,}/g) || []);
  const pc = [...agrupar(palavras, (w) => w)].map(([w, xs]) => ({ w, n: xs.length })).filter((x) => !/^(sobre|quando|antes|conta|depois|ninguem|ninguém|todos|vende|vendas)$/.test(x.w)).sort((a, b) => b.n - a.n);
  if (pc[0] && pc[0].n >= 4) out.push({ id: `tema:${pc[0].w}`, tipo: "variar", texto: `O tema "${pc[0].w}" apareceu em ${pc[0].n} títulos em 14 dias. Na próxima pauta, no máximo 1 em cada 4 posts sobre ele.`, base: pc.slice(0, 5).map((x) => `${x.w} ${x.n}`).join(" · "), ativa: true });
  return out;
}
export async function diretrizes(fetcher = clickup, now = Date.now()) {
  const [m, t, cards] = await Promise.all([metricas(), tarefaDiretrizes(fetcher), listCards(localDay(now - 14 * DAY), 15, fetcher).catch(() => [] as Card[])]);
  const salvas = lerDiretrizes(String(t?.description || ""));
  const auto = diretrizesAuto(m.posts, cards.filter((c) => c.day && c.day <= localDay(now)).map((c) => c.name), now)
    .map((d) => ({ ...d, ativa: !salvas.tiradas.includes(d.id), texto: salvas.editadas[d.id] || d.texto, editada: !!salvas.editadas[d.id] }));
  const minhas: Diretriz[] = salvas.minhas.map((x) => ({ id: x.id, tipo: "minha", texto: String(x.texto).slice(0, 300), base: "regra sua", ativa: !salvas.tiradas.includes(x.id) }));
  return { diretrizes: [...auto, ...minhas], erroInstagram: m.erro, posts28: m.posts.filter((p) => Date.parse(p.data) > now - 28 * DAY).length };
}
/** acao: tirar | voltar | editar (id + texto) | nova (texto) | apagar (só as suas). */
export async function ajustarDiretriz(acao: unknown, id: unknown, texto: unknown, fetcher = clickup) {
  const t = await tarefaDiretrizes(fetcher);
  const s = lerDiretrizes(String(t?.description || ""));
  const k = String(id || "").slice(0, 120), txt = String(texto ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, 300);
  if (acao === "tirar") s.tiradas = [...new Set([...s.tiradas, k])];
  else if (acao === "voltar") s.tiradas = s.tiradas.filter((x) => x !== k);
  else if (acao === "editar") { if (txt.length < 3) throw new Error("Escreva a regra."); s.editadas[k] = txt; }
  else if (acao === "nova") { if (txt.length < 3) throw new Error("Escreva a regra."); s.minhas.push({ id: `minha:${Date.now()}`, texto: txt }); }
  else if (acao === "apagar") { s.minhas = s.minhas.filter((x) => x.id !== k); s.tiradas = s.tiradas.filter((x) => x !== k); }
  else throw new Error("Ação inválida.");
  const desc = JSON.stringify(s);
  if (t) await fetcher(`/task/${t.id}`, { method: "PUT", body: JSON.stringify({ description: desc }) });
  else await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: NOME_DIRETRIZES, description: desc, tags: ["central-diretrizes"] }) });
}

// ---- Sugestões de vídeo do mini-Kaue (Kaue, 06/11): 2 por dia sobre a empresa e o painel, nada gerado antes de ele escolher ----
// "Usar" só preenche o pedido: o Mac escreve roteiro, direção e imagens, e o vídeo só sai depois que ele aprova a pauta.
export type SugestaoV3d = { id: string; tema: string; ideia: string; direcao: string; imagens: string };
export const SUGESTOES_V3D: SugestaoV3d[] = [
  { id: "painel-rotina", tema: "Um dia de conta dentro do painel", ideia: "O mini-Kaue abre o painel de manhã e mostra o que a equipe olha primeiro em cada conta: vendas, visitas e o que pede ação no dia.", direcao: "Boneco ao lado de uma tela grande do painel; a câmera aproxima de cada bloco conforme ele fala.", imagens: "Telas reais do painel (sem nome nem produto de cliente), logo Mercado Mind." },
  { id: "revisao-08h", tema: "A reunião das 8h", ideia: "Como a equipe começa o dia: a revisão operacional que aponta quais contas precisam de atenção antes de o cliente perceber.", direcao: "Mini-Kaue numa mesa de reunião 3D; cartões de alerta aparecem um a um.", imagens: "Foto real da equipe à mesa (1 frame rápido), tela do relatório diário sem dados de cliente." },
  { id: "tarefas-equipe", tema: "Quem faz o quê na sua conta", ideia: "Cada conta tem gente cuidando de operação e de publicidade; o mini-Kaue mostra como as tarefas chegam para cada um.", direcao: "Boneco distribuindo cartões para três mesas; cada mesa acende com uma função.", imagens: "Quadro de tarefas real com nomes de cliente borrados ou fora do quadro." },
  { id: "analise-semanal", tema: "A análise semanal da conta", ideia: "Toda semana a conta passa por uma análise da operação e da publicidade, e vira relatório para o cliente.", direcao: "Mini-Kaue folheando um relatório 3D que se abre em gráficos.", imagens: "Página do relatório semanal com números genéricos ou borrados." },
  { id: "pesquisa-mercado", tema: "Antes de entrar num produto", ideia: "Como a pesquisa de mercado da Mercado Mind ajuda a decidir se vale entrar num produto, sem achismo.", direcao: "Boneco com lupa sobre uma prateleira de produtos 3D; a lupa revela números.", imagens: "Tela real da pesquisa de mercado do painel, sem produto de cliente." },
  { id: "bastidor-equipe", tema: "Quem está por trás da sua conta", ideia: "Apresentar a equipe: quem cuida de operação, publicidade e atendimento, e como eles se falam no dia a dia.", direcao: "Mini-Kaue andando pelo escritório 3D e apontando para cada lugar.", imagens: "Fotos reais da equipe e do escritório (até 3)." },
  { id: "alerta-conta", tema: "O alerta que chega antes do problema", ideia: "Quando algo sai do normal numa conta, o painel avisa a equipe. O mini-Kaue mostra um alerta chegando e o que a equipe faz com ele.", direcao: "Celular 3D vibrando com uma notificação; o boneco corre para a tela.", imagens: "Print de notificação genérica; tela de alerta do painel sem dados de cliente." },
  { id: "onboarding", tema: "Os primeiros dias de um cliente", ideia: "O que acontece depois que o cliente fecha: reunião, linha de base da conta e a estratégia dos primeiros 30 dias.", direcao: "Linha do tempo 3D com marcos; o boneco caminha por ela.", imagens: "Calendário e checklist do onboarding (modelo, sem cliente)." },
  { id: "diagnostico", tema: "Como é o diagnóstico gratuito", ideia: "Passo a passo do diagnóstico: o formulário, a conversa e o que a equipe olha na conta antes de propor algo.", direcao: "Boneco com prancheta, três etapas aparecendo como degraus.", imagens: "Tela do formulário e do agendamento." },
  { id: "comunidade", tema: "A comunidade de vendedores", ideia: "Mostrar a comunidade da Mercado Mind: o que acontece lá dentro e para quem ela serve.", direcao: "Mini-Kaue no centro de uma roda de bonecos menores conversando.", imagens: "Print da comunidade sem nome de participante." },
  { id: "conteudo-aula", tema: "Por dentro de uma aula ao vivo", ideia: "Bastidores de uma aula: como a equipe escolhe o tema e prepara o material a partir das dúvidas dos vendedores.", direcao: "Boneco num palco 3D com telão; perguntas caem do alto.", imagens: "Trecho real de aula (sem nomes de participantes)." },
  { id: "black-preparo", tema: "Como a equipe prepara as contas para a Black", ideia: "O checklist que a equipe roda nas contas antes da Black Friday: estoque, anúncios e publicidade.", direcao: "Mini-Kaue riscando itens de um checklist gigante.", imagens: "Checklist modelo; tela do painel sem cliente." },
  { id: "relatorio-cliente", tema: "O que o cliente recebe toda semana", ideia: "O relatório que chega para o cliente: o que ele mostra e por que a equipe manda toda semana.", direcao: "Envelope 3D se abrindo e virando um painel de números.", imagens: "Relatório modelo com dados fictícios marcados como exemplo." },
  { id: "por-que-mm", tema: "Por que a Mercado Mind existe", ideia: "A história curta de por que o Kaue criou a Mercado Mind e o problema que ela resolve para quem vende no Mercado Livre.", direcao: "Mini-Kaue folheando um álbum de fotos 3D com o começo da empresa.", imagens: "Acervo histórico do Kaue (fotos antigas reais)." },
  { id: "central-conteudo", tema: "Como sai o conteúdo do Kaue", ideia: "Os bastidores do próprio Instagram: pauta, aprovação no painel e publicação no horário certo.", direcao: "Boneco aprovando cards numa tela que viram posts no celular.", imagens: "Tela real da Central (Hoje / Aprovar)." },
  { id: "sdr", tema: "Do formulário à primeira conversa", ideia: "O que acontece quando alguém preenche o formulário: quem entra em contato, em quanto tempo e para quê.", direcao: "Cronômetro 3D girando enquanto o boneco pega o telefone.", imagens: "Tela da Operação SDR sem nome nem telefone de lead." },
];
const NOME_SUG_V3D = "[Sugestões] Vídeos 3D";
async function tarefaSugV3d(fetcher: typeof clickup) {
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=central-sugestoes-v3d`);
  return (r?.tasks || []).find((t: any) => t.name === NOME_SUG_V3D) || null;
}
const lerSugV3d = (desc: string): { fora: string[] } => { try { const j = JSON.parse(desc); return { fora: Array.isArray(j.fora) ? j.fora.map(String) : [] }; } catch { return { fora: [] }; } };
/** As 2 do dia saem em rodízio entre as que ainda não foram usadas nem excluídas. */
export function escolherSugestoesV3d(fora: string[], dia: string, n = 2) {
  const livres = SUGESTOES_V3D.filter((s) => !fora.includes(s.id));
  if (!livres.length) return [];
  const k = Math.floor(dayStart(dia) / DAY) % livres.length;
  return Array.from({ length: Math.min(n, livres.length) }, (_, i) => livres[(k + i) % livres.length]);
}
export async function sugestoesV3d(fetcher = clickup, now = Date.now()) {
  const s = lerSugV3d(String((await tarefaSugV3d(fetcher))?.description || ""));
  return { sugestoes: escolherSugestoesV3d(s.fora, localDay(now)), restantes: SUGESTOES_V3D.length - s.fora.length };
}
export async function marcarSugestaoV3d(id: unknown, fetcher = clickup) {
  const k = String(id || "");
  if (!SUGESTOES_V3D.some((s) => s.id === k)) throw new Error("Sugestão não encontrada.");
  const t = await tarefaSugV3d(fetcher), s = lerSugV3d(String(t?.description || ""));
  const desc = JSON.stringify({ fora: [...new Set([...s.fora, k])] });
  if (t) await fetcher(`/task/${t.id}`, { method: "PUT", body: JSON.stringify({ description: desc }) });
  else await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: NOME_SUG_V3D, description: desc, tags: ["central-sugestoes-v3d"] }) });
}

// ---- Aba Planejar (Kaue, 06/11): plano primeiro, correção por conversa, produção só do plano aprovado ----
// O painel cria "[Planejar] AAAA-MM-DD a AAAA-MM-DD"; o Mac (central_planejar.py) devolve o plano no mesmo card.
// "Aprovar e produzir" cria o [GerarPauta] com o plano: o central_pauta.py escreve exatamente esses posts e faz as artes.
export type PostPlano = { id: string; dia: string; hora: number; formato: string; tema: string; gancho: string; porque: string; funil: string; pedido: string; aprovado: boolean; editado: boolean };
export type Plano = { id: string; de: string; ate: string; estado: "pedido" | "andamento" | "pronto" | "erro" | "produzido"; parado: boolean; atualizado: number;
  posts: PostPlano[]; resumo: string; mudancas: string[]; observacoes: string; vagas: number; instrucoes: Array<{ texto: string; em: number; quem: string }>; travados: string[]; riscados: string[];
  progresso: { feitos: number; total: number; lote: number; lotes: number; inicio: number } | null };
const NOME_PLANO = /^\[Planejar\] (\d{4}-\d{2}-\d{2}) a (\d{4}-\d{2}-\d{2})$/;
const PLANO_PARADO_MS = 15 * 60_000;
// Aula desenhada e Ideia desenhada (Kaue, 03/12): mesma grafia de FORMATOS no central_planejar.py do Mac; os dois são carrossel em desenho à mão.
export const FORMATOS_PLANO = ["Carrossel", "Carrossel curto", "Aula desenhada", "Ideia desenhada", "Frase", "Frase com foto", "Opinião tweet", "Texto do Insta", "Página grifada", "Cinema em cenas", "História"];
const lerJ = (t: any) => { try { return JSON.parse(String(t?.description || "{}")); } catch { return {}; } };
const postDe = (x: any, aprovados: string[], editados: string[]): PostPlano => {
  const id = String(x.id || `${x.dia}-${x.hora}`);
  return { id, dia: String(x.dia), hora: Number(x.hora), formato: String(x.formato || ""), tema: String(x.tema || ""), gancho: String(x.gancho || ""), porque: String(x.porque || ""), funil: String(x.funil || ""), pedido: String(x.pedido || ""), aprovado: aprovados.includes(id), editado: editados.includes(id) };
};
export function toPlano(t: any, now = Date.now()): Plano {
  const tags = (t.tags || []).map((g: any) => String(g.name).toLowerCase());
  const j: any = lerJ(t);
  const [, de = "", ate = ""] = NOME_PLANO.exec(String(t.name)) || [];
  const atualizado = Number(t.date_updated || t.date_created || 0);
  const emFila = tags.includes("planejar-pedido") || tags.includes("planejar-andamento");
  const estado: Plano["estado"] = tags.includes("planejar-produzido") ? "produzido" : emFila ? (tags.includes("planejar-andamento") ? "andamento" : "pedido") : tags.includes("planejar-erro") ? "erro" : "pronto";
  const parado = emFila && now - atualizado > PLANO_PARADO_MS;
  const p = j.plano || {}, aprovados = (j.aprovados || []).map(String), editados = (j.editados || []).map(String);
  const posts = (Array.isArray(p.posts) ? p.posts : []).filter((x: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(x?.dia)) && horasFeed().includes(Number(x?.hora))).map((x: any) => postDe(x, aprovados, editados))
    .sort((a: PostPlano, b: PostPlano) => a.dia.localeCompare(b.dia) || a.hora - b.hora);
  return { id: String(t.id), de, ate, estado: parado ? "erro" : estado, parado, atualizado, posts, resumo: String(p.resumo || ""), mudancas: Array.isArray(p.mudancas) ? p.mudancas.map(String) : [], observacoes: String(p.observacoes || ""),
    vagas: Number(p.vagas) || 0, instrucoes: Array.isArray(j.instrucoes) ? j.instrucoes : [], travados: Array.isArray(j.travados) ? j.travados.map(String) : [], riscados: Array.isArray(j.riscados) ? j.riscados.map(String) : [],
    // Barra de progresso (Kaue, 07/11): o Mac grava a cada lote quantas vagas já passaram pela IA.
    progresso: estado === "andamento" && j.progresso && Number(j.progresso.total) > 0 ? { feitos: Number(j.progresso.feitos) || 0, total: Number(j.progresso.total), lote: Number(j.progresso.lote) || 0, lotes: Number(j.progresso.lotes) || 1, inicio: Number(j.progresso.inicio) || atualizado } : null };
}
async function tarefasPlano(fetcher: typeof clickup) {
  return ((await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=planejar&include_closed=true`))?.tasks || []).filter((t: any) => NOME_PLANO.test(String(t.name)));
}
/** Plano mais recente + o que já está no calendário do período (o editor mostra os dois na mesma grade). */
export async function ultimoPlano(fetcher = clickup, now = Date.now()) {
  const ts = await tarefasPlano(fetcher);
  const t = ts.sort((a: any, b: any) => Number(b.date_created || 0) - Number(a.date_created || 0))[0];
  return t ? toPlano(t, now) : null;
}
export async function calendarioDoPeriodo(de: string, ate: string, fetcher = clickup) {
  const n = Math.round((dayStart(ate) - dayStart(de)) / DAY) + 1;
  const cards = await listCards(de, Math.max(1, Math.min(15, n)), fetcher);
  return cards.filter((c) => c.due && c.formato !== "story" && !ehCaixinha(c) && !["standby", "fechado"].includes(c.state))
    .map((c) => ({ id: c.id, dia: c.day!, hora: new Date(c.due! + TZ_OFFSET).getUTCHours(), titulo: c.title, formato: c.formato, state: c.state, thumb: c.thumb }));
}
/** Período pedido pela tela (a semana ou o dia que ele está vendo), sempre de hoje para frente e no máximo 31 dias. */
export function periodoPlano(de: unknown, ate: unknown, now = Date.now()) {
  const hoje = localDay(now), ok = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const ini = ok(de) && (de as string) > hoje ? (de as string) : hoje;
  const fim = ok(ate) ? (ate as string) : localDay(dayStart(ini) + 6 * DAY + 12 * 3600_000);
  if (fim < ini) throw new Error("Esse período já passou.");
  if (dayStart(fim) - dayStart(ini) > 31 * DAY) throw new Error("Escolha no máximo um mês.");
  return { de: ini, ate: fim };
}
const textoPlano = (v: unknown, n = 600) => String(v ?? "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const idsPlano = (v: unknown) => (Array.isArray(v) ? v : []).map(String).filter((x) => /^\d{4}-\d{2}-\d{2}-\d{1,2}$/.test(x)).slice(0, 60);
async function diretrizesAtivas(fetcher: typeof clickup, now: number) {
  return (await diretrizes(fetcher, now).catch(() => ({ diretrizes: [] as Diretriz[] }))).diretrizes.filter((d) => d.ativa).map((d) => `${d.tipo}: ${d.texto}`);
}
/** "Preencher vagas" (Kaue, 06/11): um rascunho só, que junta as ideias de todas as semanas. Cada pedido preenche só as vagas
 * do período visível; as ideias que já existem vão travadas (a IA não mexe nelas) e o card é renomeado para o período pedido. */
export async function planejar(de: unknown, ate: unknown, instrucao: unknown, quem: string, fetcher = clickup, now = Date.now()) {
  const per = periodoPlano(de, ate, now);
  const ts = (await tarefasPlano(fetcher)).sort((a: any, b: any) => Number(b.date_created || 0) - Number(a.date_created || 0));
  for (const t of ts) {
    const p = toPlano(t, now);
    if (p.estado === "pedido" || p.estado === "andamento") throw new Error("Já há ideias sendo geradas. Espere elas voltarem.");
    if (p.parado) await soltarPedidoParado(t, "planejar", fetcher);
  }
  const txt = textoPlano(instrucao), instr = txt ? [{ texto: txt, em: now, quem }] : [];
  const ativo = ts[0] && toPlano(ts[0], now).estado !== "produzido" ? ts[0] : null;
  if (ativo) {
    const j = lerJ(ativo), p = toPlano(ativo, now);
    await fetcher(`/task/${ativo.id}`, { method: "PUT", body: JSON.stringify({ name: `[Planejar] ${per.de} a ${per.ate}`, description: JSON.stringify({ ...j,
      instrucoes: [...(Array.isArray(j.instrucoes) ? j.instrucoes : []), ...instr].slice(-20), travados: p.posts.map((x) => x.id), riscados: [], diretrizes: await diretrizesAtivas(fetcher, now) }) }) });
    await fetcher(`/task/${ativo.id}/tag/planejar-pedido`, { method: "POST" });
    if (p.estado === "erro") await fetcher(`/task/${ativo.id}/tag/planejar-erro`, { method: "DELETE" });
    return { id: String(ativo.id), ...per };
  }
  const desc = { instrucoes: instr, travados: [], riscados: [], aprovados: [], editados: [], diretrizes: await diretrizesAtivas(fetcher, now), quem };
  const t = await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: `[Planejar] ${per.de} a ${per.ate}`, description: JSON.stringify(desc), tags: ["planejar", "planejar-pedido"] }) });
  return { id: String(t?.id || ""), ...per };
}
async function cardPlano(id: string, fetcher: typeof clickup, now = Date.now()) {
  if (!idCardValido(id)) throw new Error("Plano inválido.");
  await carregarConfig(fetcher); // horários do feed dos Ajustes: sem isso, ideia num horário novo sumiria ao aprovar
  const t = await fetcher(`/task/${id}`);
  if (String(t?.list?.id) !== SISTEMA_LIST_ID || !NOME_PLANO.test(String(t?.name))) throw new Error("Esse item não é um plano.");
  return { t, j: lerJ(t), p: toPlano(t, now) };
}
const editavelPlano = (p: Plano) => {
  if (p.estado === "pedido" || p.estado === "andamento") throw new Error("O plano ainda está sendo montado. Espere ele voltar.");
  if (p.estado === "produzido") throw new Error("Esse plano já foi para produção. Comece um plano novo.");
};
const plano0 = (j: any) => (j?.plano && Array.isArray(j.plano.posts) ? j.plano : { posts: [] });
const salvarJ = (id: string, j: any, fetcher: typeof clickup) => fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ description: JSON.stringify(j) }) });
/** Correção pela IA. dia (opcional) = só aquele dia muda: o resto do plano vai travado. Aprovados e editados à mão nunca mudam. */
export async function corrigirPlano(id: string, texto: unknown, travados: unknown, riscados: unknown, quem: string, fetcher = clickup, now = Date.now(), dia: unknown = null) {
  const { j, p } = await cardPlano(id, fetcher, now);
  editavelPlano(p);
  const soDia = typeof dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : null;
  const fixos = p.posts.filter((x) => x.aprovado || x.editado || (soDia && x.dia !== soDia)).map((x) => x.id);
  const tr = [...new Set([...idsPlano(travados), ...fixos])], ri = idsPlano(riscados).filter((x) => !tr.includes(x));
  const txt = textoPlano(texto);
  if (!txt && !ri.length) throw new Error("Escreva o que mudar ou marque algum post para trocar.");
  const instr = txt ? [{ texto: soDia ? `Só no dia ${soDia.slice(8, 10)}/${soDia.slice(5, 7)}: ${txt}` : txt, em: now, quem }] : [];
  const desc = JSON.stringify({ ...j, instrucoes: [...(Array.isArray(j.instrucoes) ? j.instrucoes : []), ...instr].slice(-20), travados: tr, riscados: ri, diretrizes: await diretrizesAtivas(fetcher, now) });
  // Só um dia: o Mac preenche e troca só nele (o período do card vira aquele dia); o resto das ideias volta travado.
  await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify(soDia ? { name: `[Planejar] ${soDia} a ${soDia}`, description: desc } : { description: desc }) });
  await fetcher(`/task/${id}/tag/planejar-pedido`, { method: "POST" });
  if (p.estado === "erro") await fetcher(`/task/${id}/tag/planejar-erro`, { method: "DELETE" });
}
/** Ideia escrita à mão sem rascunho aberto ("+ escrever ideia" numa vaga): abre um rascunho vazio, já pronto para editar. */
export async function rascunhoPlano(fetcher = clickup, now = Date.now()) {
  const p = await ultimoPlano(fetcher, now);
  if (p && p.estado !== "produzido") return p.id;
  const hoje = localDay(now);
  const t = await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: `[Planejar] ${hoje} a ${hoje}`, description: JSON.stringify({ instrucoes: [], travados: [], riscados: [], aprovados: [], editados: [], plano: { posts: [] } }), tags: ["planejar", "planejar-pronto"] }) });
  return String(t?.id || "");
}
/** Edição direta (sem IA): cria ou troca o post de um horário. Editado fica travado para a IA. */
export async function editarPostPlano(id: string, campos: any, fetcher = clickup, now = Date.now()) {
  const { j, p } = await cardPlano(id, fetcher, now);
  editavelPlano(p);
  const dia = String(campos?.dia || ""), hora = Number(campos?.hora);
  const horas = horasFeed();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia < localDay(now) || !horas.includes(hora)) throw new Error(`Escolha um dia de hoje em diante e um horário do feed (${horas.map((h) => `${h}h`).join(", ")}).`);
  const formato = FORMATOS_PLANO.find((f) => f === campos?.formato);
  // Post de feed não pede frase de capa (Kaue, 06/11): formato + tema + o pedido dele; a capa sai do gerador.
  const tema = textoPlano(campos?.tema, 70), gancho = textoPlano(campos?.gancho, 90), pedido = textoPlano(campos?.pedido, 600);
  if (!formato || (tema.length < 3 && pedido.length < 10)) throw new Error("Escolha o formato e um tema (ou escreva o que quer no post).");
  const novoId = `${dia}-${hora}`, antigo = String(campos?.id || novoId);
  const outro = antigo !== novoId ? (plano0(j).posts || []).find((x: any) => String(x.id || `${x.dia}-${x.hora}`) === novoId) : null;
  if (outro && campos?.trocar !== true) throw new Error("Esse horário já tem outra ideia. Arraste uma sobre a outra para trocar de lugar.");
  const ant = p.posts.find((x) => x.id === antigo);
  // Arrastar uma ideia sobre a outra (Kaue, 06/11): as duas trocam de dia e horário.
  const trocada = outro && ant ? { ...outro, id: antigo, dia: ant.dia, hora: ant.hora } : null;
  const plano = j.plano || { posts: [] };
  const resto = (plano.posts || []).filter((x: any) => ![antigo, novoId].includes(String(x.id || `${x.dia}-${x.hora}`))).concat(trocada ? [trocada] : []);
  const post = { id: novoId, dia, hora, formato, tema: tema || pedido.slice(0, 70), gancho, pedido, porque: textoPlano(campos?.porque, 240) || "Escolha sua.", funil: ["topo", "meio", "fundo"].includes(campos?.funil) ? campos.funil : "" };
  // Marcas (aprovado, editado) acompanham a ideia quando ela muda de lugar; na troca, as da outra vão junto com ela.
  const troca = (l: unknown) => { const a = Array.isArray(l) ? l.map(String) : []; const out = a.filter((x) => x !== antigo && x !== novoId);
    if (a.includes(antigo)) out.push(novoId); if (trocada && a.includes(novoId)) out.push(antigo); return [...new Set(out)]; };
  await salvarJ(id, { ...j, plano: { ...plano, posts: [...resto, post] }, editados: [...new Set([...troca(j.editados), novoId])], aprovados: troca(j.aprovados) }, fetcher);
}
export async function removerPostPlano(id: string, postId: unknown, fetcher = clickup, now = Date.now()) {
  const { j, p } = await cardPlano(id, fetcher, now);
  editavelPlano(p);
  const k = String(postId || "");
  const plano = j.plano || { posts: [] }, tira = (l: unknown) => (Array.isArray(l) ? l.map(String) : []).filter((x) => x !== k);
  await salvarJ(id, { ...j, plano: { ...plano, posts: (plano.posts || []).filter((x: any) => String(x.id || `${x.dia}-${x.hora}`) !== k) }, aprovados: tira(j.aprovados), editados: tira(j.editados), travados: tira(j.travados) }, fetcher);
}
/** Aprovar ou desaprovar posts (um, um dia inteiro ou tudo). Aprovado não muda mais nas correções da IA. */
export async function aprovarPostsPlano(id: string, ids: unknown, aprovado: boolean, fetcher = clickup, now = Date.now()) {
  const { j, p } = await cardPlano(id, fetcher, now);
  editavelPlano(p);
  const alvo = idsPlano(ids).filter((x) => p.posts.some((y) => y.id === x));
  if (!alvo.length) throw new Error("Nenhum post desse plano foi escolhido.");
  const atuais = (Array.isArray(j.aprovados) ? j.aprovados.map(String) : []) as string[];
  await salvarJ(id, { ...j, aprovados: aprovado ? [...new Set([...atuais, ...alvo])] : atuais.filter((x) => !alvo.includes(x)) }, fetcher);
}
// Produções entram em fila (o Mac faz uma por vez); só não pode haver duas para o mesmo horário.
async function filaLivre(tasks: any[], posts: Array<{ dia: string; hora: number }>, fetcher: typeof clickup, now: number) {
  for (const x of tasks.filter((y: any) => NOME_PAUTA.test(y.name))) {
    const g = toPauta(x, now);
    if (g.parado) { await soltarPedidoParado(x, "gerar-pauta", fetcher); continue; }
    const ocupa = g.estado === "roteiro" ? g.roteiros : g.estado === "pedido" || g.estado === "andamento" ? g.posts : [];
    const choque = ocupa.find((a: { dia: string; hora: number }) => posts.some((b) => a.dia === b.dia && a.hora === b.hora));
    if (choque) throw new Error(`O post de ${choque.dia.slice(8)}/${choque.dia.slice(5, 7)} às ${choque.hora}h ${g.estado === "roteiro" ? "já tem roteiro esperando você" : "já está sendo criado"}.`);
  }
}
/** Gerar agora (Kaue, 06/11): formato + tema + pedido dele. Desde 07/11 sai primeiro o roteiro (texto e legenda); a arte só depois que ele aprovar. */
export async function gerarPostAgora(campos: any, quem: string, fetcher = clickup, now = Date.now()) {
  const dia = String(campos?.dia || ""), hora = Number(campos?.hora), horas = horasFeed(), hoje = localDay(now), horaAgora = new Date(now + TZ_OFFSET).getUTCHours();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia < hoje || !horas.includes(hora)) throw new Error(`Escolha um dia de hoje em diante e um horário do feed (${horas.map((h) => `${h}h`).join(", ")}).`);
  if (dia === hoje && hora <= horaAgora + 1) throw new Error("Esse horário está em cima da hora. Escolha um mais tarde.");
  const formato = FORMATOS_PLANO.find((f) => f === campos?.formato);
  const tema = textoPlano(campos?.tema, 70), pedido = textoPlano(campos?.pedido, 600), gancho = textoPlano(campos?.gancho, 90);
  if (!formato || (tema.length < 3 && pedido.length < 10)) throw new Error("Escolha o formato e um tema (ou escreva o que quer no post).");
  if ((await calendarioDoPeriodo(dia, dia, fetcher)).some((c) => c.hora === hora)) throw new Error("Esse horário já tem post no Calendário.");
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=gerar-pauta`);
  await filaLivre(r?.tasks || [], [{ dia, hora }], fetcher, now);
  const funil = ["topo", "meio", "fundo"].includes(campos?.funil) ? campos.funil : "";
  const plano = [{ dia, hora, formato, tema: tema || pedido.slice(0, 70), gancho, porque: textoPlano(campos?.porque, 240), funil, pedido }];
  await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: `[GerarPauta] ${segundaDe(dia)}`, description: JSON.stringify({ prioridade: "", quem, plano, etapa: "roteiro", diretrizes: await diretrizesAtivas(fetcher, now), planejar: "" }), tags: ["gerar-pauta", "gerar-pauta-pedido"] }) });
  // A ideia que estava nesse horário sai do plano: agora ela é o post.
  const id = String(campos?.id || "");
  if (id) { const p = await ultimoPlano(fetcher, now); if (p && ["pronto", "erro"].includes(p.estado) && p.posts.some((x) => x.id === id)) await removerPostPlano(p.id, id, fetcher, now).catch(() => undefined); }
  return { ok: true };
}
/** Produções das últimas 24 h, para a tela mostrar cada horário criando, pronto ou com erro. */
export async function pautasRecentes(fetcher = clickup, now = Date.now()) {
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=gerar-pauta`);
  return (r?.tasks || []).filter((t: any) => NOME_PAUTA.test(t.name)).map((t: any) => toPauta(t, now)).filter((g: any) => g.criado > now - DAY || (g.estado === "roteiro" && g.roteiros.length && g.criado > now - 14 * DAY)).sort((a: any, b: any) => b.criado - a.criado);
}
/** Montar: só os aprovados vão para o gerador. Sai o roteiro de cada um (texto e legenda) para ele revisar; a arte vem depois. */
export async function produzirPlano(id: string, quem: string, fetcher = clickup, now = Date.now(), ids: unknown = null) {
  const { j, p } = await cardPlano(id, fetcher, now);
  if (p.estado !== "pronto") throw new Error(p.estado === "produzido" ? "Esse plano já foi para produção." : "O plano ainda não está pronto.");
  const so = Array.isArray(ids) ? idsPlano(ids) : null; // fase 2 por post ou por dia; sem lista, todos os aprovados
  const aprovados = p.posts.filter((x) => x.aprovado && (!so || so.includes(x.id)));
  if (!aprovados.length) throw new Error(so ? "Aprove esse post (ou o dia) antes de gerar." : "Aprove pelo menos um post (ou um dia) antes de gerar.");
  const r = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=gerar-pauta`);
  await filaLivre(r?.tasks || [], aprovados, fetcher, now);
  const seg = segundaDe(aprovados[0].dia);
  const plano = aprovados.map(({ dia, hora, formato, tema, gancho, porque, funil, pedido }) => ({ dia, hora, formato, tema, gancho, porque, funil, pedido }));
  await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: `[GerarPauta] ${seg}`, description: JSON.stringify({ prioridade: "", quem, plano, etapa: "roteiro", diretrizes: Array.isArray(j.diretrizes) ? j.diretrizes : [], planejar: id }), tags: ["gerar-pauta", "gerar-pauta-pedido"] }) });
  const montados = new Set(aprovados.map((x) => x.id));
  const restam = p.posts.filter((x) => !montados.has(x.id));
  const plan = j.plano || { posts: [] };
  // O que foi montado sai do plano; sobrou algo, o plano continua aberto para o resto.
  await salvarJ(id, { ...j, plano: { ...plan, posts: (plan.posts || []).filter((x: any) => !montados.has(String(x.id || `${x.dia}-${x.hora}`))) }, aprovados: (Array.isArray(j.aprovados) ? j.aprovados.map(String) : []).filter((x: string) => !montados.has(x)), montados: [...(j.montados || []), ...montados] }, fetcher);
  if (!restam.length) await fetcher(`/task/${id}/tag/planejar-produzido`, { method: "POST" });
  return { montados: montados.size, restam: restam.length };
}

// ---- Roteiro antes do post (Kaue, 07/11): aprovar manda fazer a arte (sem IA); refazer volta para a IA com o pedido dele ----
const HASH_BASE = ["#mercadolivre", "#ecommerce", "#marketplace", "#vendasonline"];
/** Mesma régua do Mac (central_pauta.validar): se ele editar e quebrar, avisa aqui em vez de o post sumir na geração. */
export function conferirRoteiro(r: Roteiro) {
  if (!r.slides.length || r.slides.some((x) => !x.trim())) throw new Error("Todo slide precisa de texto.");
  if (r.slides.some((x) => x.length > 500)) throw new Error("Cada slide vai até 500 caracteres.");
  const leg = r.legenda.trim(), hs = (leg.match(/#[\p{L}\p{N}_]+/gu) || []).map((h) => h.toLowerCase());
  if (leg.length < 40) throw new Error("A legenda está curta demais.");
  if (hs.length !== 5 || !HASH_BASE.every((h) => hs.includes(h))) throw new Error(`A legenda precisa de exatamente 5 hashtags: ${HASH_BASE.join(" ")} + 1 ampla.`);
  // Mesmas regras do Mac e do publicador: nota interna (**, "Fontes:", "confirmar com"…) ou chave no texto derrubariam o post sem aviso.
  if ([leg, r.pagina, ...r.slides].some((x) => SEGREDO.test(x))) throw new Error("O texto parece ter uma chave ou senha. Tire antes de aprovar.");
  if (INTERNO.test(leg)) throw new Error("A legenda tem nota interna (**, \"Fontes:\", \"confirmar com\"…). Tire antes de aprovar.");
  const i = r.slides.findIndex((x) => INTERNO.test(x.replace(/\*\*/g, ""))); // ** nos slides é o grifo da arte (central_arte faz igual)
  if (i >= 0) throw new Error(`O slide ${i + 1} tem nota interna (**, \"Fontes:\", \"confirmar com\"…). Tire antes de aprovar.`);
}
async function tarefaRoteiro(id: string, fetcher: typeof clickup, now: number) {
  if (!idCardValido(id)) throw new Error("Roteiro inválido.");
  const t = await fetcher(`/task/${id}`);
  if (String(t?.list?.id) !== SISTEMA_LIST_ID || !NOME_PAUTA.test(String(t?.name))) throw new Error("Esse item não é um roteiro.");
  const g = toPauta(t, now);
  if (g.estado !== "roteiro") throw new Error("Esse roteiro não está esperando você.");
  return { t, j: lerJ(t), g };
}
const chaveR = (x: { dia: string; hora: number }) => `${x.dia}-${x.hora}`;
// Tira os roteiros já decididos; sem nenhum, o pedido fecha.
async function tirarRoteiros(id: string, j: any, g: ReturnType<typeof toPauta>, sai: Set<string>, fetcher: typeof clickup) {
  const resto = g.roteiros.filter((r) => !sai.has(chaveR(r)));
  await salvarJ(id, { ...j, roteiros: resto, decididos: [...(Array.isArray(j.decididos) ? j.decididos : []), ...sai] }, fetcher);
  if (!resto.length) { await fetcher(`/task/${id}/tag/gerar-pauta-pronta`, { method: "POST" }); await fetcher(`/task/${id}/tag/gerar-pauta-roteiro`, { method: "DELETE" }); }
}
/** Aprovar (um ou vários): com as edições dele, vira um pedido de arte. O Mac cria o card e faz a arte sem chamar a IA. */
export async function aprovarRoteiros(id: string, itens: unknown, quem: string, fetcher = clickup, now = Date.now()) {
  const { j, g } = await tarefaRoteiro(id, fetcher, now);
  const vistos = new Set<string>(); // o mesmo horário duas vezes na lista conta uma só
  const lista = (Array.isArray(itens) ? itens : []).slice(0, 30).filter((it: any) => { const k = `${it?.dia}-${Number(it?.hora)}`; if (vistos.has(k)) return false; vistos.add(k); return true; });
  const escolhidos = lista.map((it: any) => {
    const r = g.roteiros.find((x) => x.dia === String(it?.dia) && x.hora === Number(it?.hora));
    if (!r) throw new Error("Esse roteiro não está mais aqui. Atualize a tela.");
    const ed = { ...r, ...(Array.isArray(it?.slides) ? { slides: it.slides.map((x: unknown) => String(x ?? "").replace(/\r/g, "").trim()).filter(Boolean).slice(0, 10) } : {}),
      ...(typeof it?.legenda === "string" ? { legenda: it.legenda.replace(/\r/g, "").trim().slice(0, 2200) } : {}), ...(typeof it?.pagina === "string" ? { pagina: it.pagina.replace(/\r/g, "").trim().slice(0, 800) } : {}) };
    try { conferirRoteiro(ed); } catch (e) { throw new Error(`${r.dia.slice(8)}/${r.dia.slice(5, 7)} às ${r.hora}h: ${(e as Error).message}`); }
    return ed;
  });
  if (!escolhidos.length) throw new Error("Escolha pelo menos um roteiro.");
  if ((await calendarioDoPeriodo(escolhidos[0].dia, escolhidos[escolhidos.length - 1].dia, fetcher)).some((c) => escolhidos.some((r) => r.dia === c.dia && r.hora === c.hora))) throw new Error("Um desses horários já tem post no Calendário.");
  // Dois cliques seguidos: o segundo encontra o pedido de arte do primeiro na fila e para aqui.
  const fila = await fetcher(`/list/${SISTEMA_LIST_ID}/task?tags[]=gerar-pauta`);
  await filaLivre((fila?.tasks || []).filter((x: any) => String(x.id) !== id), escolhidos, fetcher, now);
  const plano = escolhidos.map(({ dia, hora, formato, tema, funil }) => ({ dia, hora, formato, tema, gancho: "", porque: "", funil, pedido: "" }));
  await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: `[GerarPauta] ${segundaDe(escolhidos[0].dia)}`, description: JSON.stringify({ prioridade: "", quem, plano, etapa: "arte", roteiros: escolhidos, diretrizes: [], planejar: String(j.planejar || ""), roteiro_de: id }), tags: ["gerar-pauta", "gerar-pauta-pedido"] }) });
  await tirarRoteiros(id, j, g, new Set(escolhidos.map(chaveR)), fetcher);
  return { enviados: escolhidos.length };
}
/** Refazer um roteiro: volta para a IA com o pedido dele e a versão anterior, no mesmo horário. */
export async function refazerRoteiro(id: string, dia: unknown, hora: unknown, pedido: unknown, quem: string, fetcher = clickup, now = Date.now()) {
  const { j, g } = await tarefaRoteiro(id, fetcher, now);
  const r = g.roteiros.find((x) => x.dia === String(dia) && x.hora === Number(hora));
  if (!r) throw new Error("Esse roteiro não está mais aqui. Atualize a tela.");
  const txt = textoPlano(pedido);
  if (txt.length < 5) throw new Error("Escreva o que mudar no roteiro.");
  const anterior = `${r.slides.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\nLegenda: ${r.legenda}`.slice(0, 3000);
  const plano = [{ dia: r.dia, hora: r.hora, formato: r.formato, tema: r.tema, gancho: "", porque: r.intencao, funil: r.funil, pedido: txt, roteiro_anterior: anterior }];
  await fetcher(`/list/${SISTEMA_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: `[GerarPauta] ${segundaDe(r.dia)}`, description: JSON.stringify({ prioridade: "", quem, plano, etapa: "roteiro", diretrizes: await diretrizesAtivas(fetcher, now), planejar: String(j.planejar || ""), roteiro_de: id }), tags: ["gerar-pauta", "gerar-pauta-pedido"] }) });
  await tirarRoteiros(id, j, g, new Set([chaveR(r)]), fetcher);
}
/** Descartar: o horário volta a ser vaga. */
export async function descartarRoteiro(id: string, dia: unknown, hora: unknown, fetcher = clickup, now = Date.now()) {
  const { j, g } = await tarefaRoteiro(id, fetcher, now);
  const r = g.roteiros.find((x) => x.dia === String(dia) && x.hora === Number(hora));
  if (!r) throw new Error("Esse roteiro não está mais aqui. Atualize a tela.");
  await tirarRoteiros(id, j, g, new Set([chaveR(r)]), fetcher);
}

// ---- Postar pelo app (Kaue, 16/11; card TI 17tqamf7f68) ----
// A API da Meta não libera muitas músicas do app e não deixa escolher o trecho (PRJ-TI-011, cancelado). O Kaue publica o Reels
// pelo app do Instagram, com a música viral, e o painel:
// 1) tira o card da fila do publicador: stand-by + etiqueta postar-app (o publicador só pega "aprovado"). Nada sai em dobro;
// 2) reconhece o post pela legenda numa leitura dos posts recentes da conta (1 chamada à Meta, guardada 60 s) e grava
//    ig_media_id + postado (as métricas medem esse Reels como os outros);
// 3) "Já postei" marca na mão (tenta reconhecer antes); "Voltar para o publicador" desfaz enquanto não saiu.
export const TAG_APP = "postar-app";
const TAG_APP_FEITO = "postado-app";
export const esperaApp = (c: Pick<Card, "tags" | "state" | "igMediaId">) => c.tags.includes(TAG_APP) && !c.igMediaId && (c.state === "standby" || c.state === "postado");
const semAcento = (s: string) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const normLegApp = (s: string) => semAcento(s).replace(/#\S+/g, " ").replace(/@\S+/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
// O começo da legenda do card aparece na legenda do post (o Kaue pode ter acrescentado algo no fim ou tirado as hashtags).
export function legendaBate(doCard: string, doPost: string) {
  const a = normLegApp(doCard), b = normLegApp(doPost);
  if (a.length < 25 || b.length < 25) return false;
  return b.includes(a.slice(0, 80)) || a.includes(b.slice(0, 80));
}
export type PostIg = { id: string; legenda: string; link: string; tipo: string; em: number };
let recentesIg: { ate: number; itens: PostIg[] } | null = null;
let lendoIg: Promise<PostIg[]> | null = null;
export function limparPostsRecentes() { recentesIg = null; lendoIg = null; }
export async function postsRecentes(g: (path: string, params: Record<string, string>) => Promise<any> = graph, now = Date.now()): Promise<PostIg[]> {
  if (recentesIg && recentesIg.ate > now) return recentesIg.itens;
  if (!igToken() || !igAccount()) throw new Error("Instagram não configurado no servidor.");
  lendoIg ??= (async () => {
    let r: any;
    try { r = await g(`${igAccount()}/media`, { fields: "id,caption,permalink,media_product_type,timestamp", limit: "15" }); }
    catch (e) { recentesIg = { ate: Date.now() + 5 * 60_000, itens: [] }; throw e; } // erro também fica guardado: nada de 1 chamada por tela aberta (ERR-2026-052)
    const itens: PostIg[] = (r?.data || []).filter((m: any) => /^\d{5,30}$/.test(String(m?.id || ""))).map((m: any) => ({ id: String(m.id), legenda: String(m.caption || "").slice(0, 2200),
      link: /^https:\/\/(www\.)?instagram\.com\//.test(String(m.permalink || "")) ? String(m.permalink) : "", tipo: String(m.media_product_type || ""), em: Date.parse(m.timestamp) || 0 }));
    recentesIg = { ate: Date.now() + 60_000, itens };
    return itens;
  })().finally(() => { lendoIg = null; });
  return lendoIg;
}
async function registrarPostadoApp(c: { id: string; state: CardState }, post: PostIg | null, quem: string, fetcher: typeof clickup, now: number) {
  const corpo: Record<string, unknown> = { status: "postado" };
  if (post) corpo.ig_media_id = post.id;
  await fetcher(`/task/${c.id}`, { method: "PUT", body: JSON.stringify(corpo) });
  await fetcher(`/task/${c.id}/tag/${TAG_APP_FEITO}`, { method: "POST" });
  await fetcher(`/task/${c.id}/comment`, { method: "POST", body: JSON.stringify({ comment_text: post
    ? `Sistema: Reels postado pelo app do Instagram, reconhecido pela legenda em ${momentoSP(now)}${quem ? ` (${quem})` : ""}. ${post.link}`.trim()
    : `Sistema: ${quem || "Kaue"} marcou como postado pelo app em ${momentoSP(now)}. O painel ainda não achou o post pela legenda; quando achar, guarda o link sozinho.` }) });
  cache.clear(); cacheFila = null;
}
// Quando o card foi marcado para o app: o comentário do sistema (só posts depois disso servem; a busca para 7 dias depois).
const RE_MARCOU_APP = /^Sistema: .* vai postar este Reels pelo app/;
export function marcadoAppEm(comments: any[]): number | null {
  const c = (comments || []).filter((x: any) => RE_MARCOU_APP.test(String(x?.comment_text || ""))).map((x: any) => Number(x.date) || 0).filter(Boolean);
  return c.length ? Math.max(...c) : null;
}
const BUSCA_APP_MS = 7 * DAY, FOLGA_APP_MS = 10 * 60_000;
// Procura, nos posts recentes, os Reels dos cards que esperam o app. Devolve quantos achou.
// `cards` pode ser a lista inteira: os ig_media_id já usados por outros cards ficam de fora (a coluna é única).
export async function conferirPostadosApp(cards: Card[], fetcher = clickup, now = Date.now(), g?: Parameters<typeof postsRecentes>[0]): Promise<number> {
  if (fonteCentral() !== "supabase") return 0; // ig_media_id só existe no banco
  const usados = new Set(cards.map((c) => c.igMediaId).filter(Boolean) as string[]);
  const alvo: Array<{ c: Card; desde: number }> = [];
  for (const c of cards.filter(esperaApp).slice(0, 10)) {
    const desde = marcadoAppEm((await fetcher(`/task/${c.id}/comment`).catch(() => null))?.comments || []);
    if (desde && now - desde < BUSCA_APP_MS) alvo.push({ c, desde }); // sem marcação ou com mais de 7 dias: não procura mais
  }
  if (!alvo.length) return 0; // nenhuma chamada à Meta
  const posts = (await postsRecentes(g, now)).filter((p) => p.tipo === "REELS");
  let achou = 0;
  for (const { c, desde } of alvo) {
    try {
      const t = await fetcher(`/task/${c.id}?include_markdown_description=true`);
      const legenda = legendaDe(String(t?.markdown_description || t?.description || ""));
      const post = posts.find((p) => !usados.has(p.id) && p.em >= desde - FOLGA_APP_MS && legendaBate(legenda, p.legenda));
      if (!post) continue;
      usados.add(post.id);
      await registrarPostadoApp({ id: c.id, state: c.state }, post, "", fetcher, now);
      achou++;
    } catch { /* um card com problema não impede os outros */ }
  }
  return achou;
}
// O que o celular precisa: vídeo, capa e legenda. O card sai da fila do publicador na hora.
export async function postarPeloApp(id: string, quem: string, fetcher = clickup, now = Date.now()) {
  const d = await cardDetalhe(id, fetcher);
  if (d.formato !== "reel") throw new Error("Postar pelo app vale para Reels.");
  if (d.state === "postado" || d.igMediaId || d.tags.includes("publicando") || d.tags.includes("publicado-api")) throw new Error("Esse Reels já saiu ou está sendo publicado.");
  if (d.state === "fechado") throw new Error("Esse card foi descartado.");
  if (!d.videos.length) throw new Error("O card ainda não tem vídeo.");
  if (d.legenda.length < 25) throw new Error("O card ainda não tem a legenda pronta.");
  if (!d.tags.includes(TAG_APP)) {
    const versao = (await fetcher(`/task/${id}`))?.versao;
    try { // trava de versão: se o publicador pegou o card entre a leitura e aqui, não entrega o vídeo (nada sai em dobro)
      await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ status: "stand-by", ...(versao != null ? { versao_esperada: versao } : {}) }) });
    } catch (e: any) {
      if (e?.status === 409) throw new Error("O card mudou agora (pode estar sendo publicado pelo publicador). Recarregue e confira antes de postar pelo app.");
      throw e;
    }
    await fetcher(`/task/${id}/tag/${TAG_APP}`, { method: "POST" });
    await fetcher(`/task/${id}/comment`, { method: "POST", body: JSON.stringify({ comment_text: `Sistema: ${quem} vai postar este Reels pelo app do Instagram (${momentoSP(now)}). O publicador automático não pega mais este card; quando o post aparecer na conta, o painel marca como postado.` }) });
    cache.clear(); cacheFila = null;
  }
  return { legenda: d.legenda, video: d.videos[0], capa: d.capa || null };
}
export async function jaPosteiApp(id: string, quem: string, fetcher = clickup, now = Date.now()) {
  const d = await cardDetalhe(id, fetcher); // já tenta reconhecer pela legenda
  if (d.state === "postado") return { reconhecido: Boolean(d.igMediaId) };
  if (!d.tags.includes(TAG_APP)) throw new Error('Use "Postar pelo app" antes.');
  await registrarPostadoApp(d, null, quem, fetcher, now);
  return { reconhecido: false };
}
export async function voltarParaPublicador(id: string, quem: string, fetcher = clickup) {
  const d = await cardDetalhe(id, fetcher);
  if (!d.tags.includes(TAG_APP)) throw new Error("Esse card não está marcado para postar pelo app.");
  if (d.state === "postado" || d.igMediaId) throw new Error("Esse Reels já foi postado: não volta para a fila.");
  await fetcher(`/task/${id}/tag/${TAG_APP}`, { method: "DELETE" });
  await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ status: "revisão" }) }); // volta para aprovar de novo: nada sai sozinho sem o OK
  await fetcher(`/task/${id}/comment`, { method: "POST", body: JSON.stringify({ comment_text: `Sistema: ${quem} desistiu de postar pelo app; o card voltou para aprovar.` }) });
  cache.clear(); cacheFila = null;
}
