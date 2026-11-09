/**
 * Contexto do lead para a IA e regras de "quando ficar quieta".
 * O contexto é só LEITURA: formulário que o lead preencheu, qualificação e notas do time, etiquetas, etapa e ligação marcada.
 * Tudo vira texto-dado; a IA nunca recebe isso como instrução.
 */
import { supabase } from "../config/supabase";
import { readCfg } from "./comercialData";
import { runSdrFicha, SDR_FICHAS_KEY, QUALIF_QUESTIONS, noteSafe, type Ficha } from "./sdrLead";

export type Papel = "lead" | "henrique" | "template" | "ia";
export type MsgPapel = { de: Papel; texto: string; at: string };
export type AgendaAberta = { at: string; source?: string | null } | null;
export type CtxLead = { ficha: Ficha | null; qualif: Record<string, string>; agenda: AgendaAberta };

const SENSIVEL = /cpf|cnpj|document|telefone|celular|e.?mail|senha|password|token|endereco|\brg\b/i;
const fmtBr = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** Quem escreveu cada mensagem: lead, template/fluxo automático, a própria IA (texto igual a um já enviado por ela) ou o Henrique/humano. */
export function papelDe(r: { inbound: boolean; auto_msg: boolean }, body: string, enviadosIa: string[], norm: (t: unknown) => string): Papel {
  if (r.inbound) return "lead";
  if (r.auto_msg) return "template";
  return enviadosIa.includes(norm(body)) ? "ia" : "henrique";
}

/** Texto do bloco CONTEXTO DO LEAD (até ~2.800 caracteres). Telefone e e-mail nunca entram. */
export function montaContexto(c: CtxLead, nome: string): string {
  const L: string[] = [`Nome: ${noteSafe(nome, 60)}`];
  const f = c.ficha;
  if (f) {
    if (f.source) L.push(`Origem: ${noteSafe(f.source, 40)}`);
    const tags = f.tags.filter((t) => !SENSIVEL.test(t)).slice(0, 12);
    if (tags.length) L.push(`Etiquetas: ${tags.join(", ")}`);
    const neg = f.businesses.filter((b) => b.status === "in_process").concat(f.businesses.filter((b) => b.status !== "in_process")).slice(0, 2);
    for (const b of neg) L.push(`Negócio: ${noteSafe(b.pipeline, 40)} › ${noteSafe(b.stage, 40)} (${b.status === "won" ? "ganho" : b.status === "lost" ? "perdido" : "em andamento"})`);
    const form = f.form.filter((x) => !SENSIVEL.test(x.label)).slice(0, 20);
    if (form.length) { L.push("O que ele preencheu no formulário:"); for (const x of form) L.push(`- ${noteSafe(x.label, 70)}: ${noteSafe(x.value, 160)}`); }
    const notas = f.notes.filter((n) => !/^\[Painel SDR\].*Qualificação/i.test(n.text)).slice(0, 3);
    if (notas.length) { L.push("Anotações do time sobre ele:"); for (const n of notas) L.push(`- ${noteSafe(n.text, 300)}`); }
  }
  const respondidas = QUALIF_QUESTIONS.map((q, i) => c.qualif[String(i + 1)] ? `- ${q} → ${noteSafe(c.qualif[String(i + 1)], 200)}` : "").filter(Boolean);
  if (respondidas.length) { L.push("Qualificação já feita em ligação:"); L.push(...respondidas); }
  L.push(c.agenda ? `LIGAÇÃO JÁ MARCADA: ${fmtBr(c.agenda.at)}. Não requalifique. Só confirme, ou remarque se ele pedir outro horário.` : "Nenhuma ligação marcada ainda.");
  return L.join("\n").slice(0, 2800);
}

const ACKW = "(?:ok(ay)?|blz|beleza|show|top|certo|combinado|fechado|valeu|vlw|obrigad[oa]|brigad[oa]|perfeito|entendi|tmj|👍|🙏|👌|✅|😊|😉|tá bom|ta bom|tá ok|ta ok|ótimo|otimo|boa|dahora|de nada|até (lá|mais|já)|ate (la|mais|ja))";
const ACK = new RegExp(`^(?:${ACKW}[\\s!.,)]*)+$`, "i");
/** Mensagem curta que só encerra a conversa ("ok", "valeu", 👍"): quem já tem ligação marcada não precisa de resposta. */
export const ehAgradecimento = (t: string) => { const s = String(t || "").trim(); return s.length > 0 && s.length <= 30 && ACK.test(s); };

const ENTRADA_AUDIO = /audio|ptt|voice|voz/i;
/** O lead mandou um áudio (sem texto)? Melhor esforço: o DataCrazy descreve o tipo em campos diferentes. */
export function ehAudio(m: any): boolean {
  if (String(m?.body ?? m?.text ?? "").trim()) return false;
  return ENTRADA_AUDIO.test([m?.type, m?.messageType, m?.mediaType, m?.mimeType, m?.file?.mimeType, m?.media?.type].filter(Boolean).join(" "));
}
/** Mensagem sem texto que não é áudio (imagem, figurinha, documento…): a IA não vê, então deixa para o humano. */
export const ehMidiaSemTexto = (m: any) => !String(m?.body ?? m?.text ?? "").trim() && !ehAudio(m);

export const RESPOSTA_AUDIO = "Opa, aqui eu to sem como ouvir áudio agora. Consegue me mandar por escrito? 🙏";

export type EntradaSilencio = { ctx: CtxLead; texto: string; teste: boolean };
/**
 * Quando a IA NÃO deve falar. Devolve o motivo (texto para o painel) ou null.
 * `ignoravel` = vale como aviso no teste do Kaue, mas não bloqueia lá; em produção bloqueia.
 */
export function motivoSilencio(e: EntradaSilencio): { motivo: string; ignoravel: boolean } | null {
  const neg = e.ctx.ficha?.businesses || [];
  if (neg.some((b) => b.status === "won")) return { motivo: "o lead já é cliente (negócio ganho): atendimento é humano", ignoravel: true };
  if (neg.length && !neg.some((b) => b.status === "in_process") && neg.some((b) => b.status === "lost")) return { motivo: "negócio perdido: reativação é com o Henrique", ignoravel: true };
  if (e.ctx.agenda && ehAgradecimento(e.texto)) return { motivo: "ligação já marcada e o lead só confirmou/agradeceu: não precisa responder", ignoravel: false };
  return null;
}

/** Lê tudo que a IA precisa saber do lead. Reaproveita a ficha lida há menos de 10 min; senão lê o DataCrazy de novo. */
export async function carregaContexto(leadId: string, now: number): Promise<CtxLead> {
  let ficha: Ficha | null = (await readCfg<Record<string, Ficha>>(SDR_FICHAS_KEY, {}))[leadId] || null;
  if (!ficha || now - Date.parse(ficha.at) > 10 * 60_000) {
    try { await runSdrFicha(leadId); ficha = (await readCfg<Record<string, Ficha>>(SDR_FICHAS_KEY, {}))[leadId] || ficha; } catch { /* segue com o que tem */ }
  }
  const { data: q } = await supabase.from("sdr_lead_qualificacao").select("answers").eq("lead_id", leadId).maybeSingle();
  const { data: ag } = await supabase.from("sdr_agenda").select("at, source").eq("lead_id", leadId).eq("status", "agendada").gte("at", new Date(now - 3600_000).toISOString()).order("at", { ascending: true }).limit(1);
  return { ficha, qualif: (q?.answers && typeof q.answers === "object" ? q.answers : {}) as Record<string, string>, agenda: ag?.[0] ? { at: ag[0].at, source: ag[0].source } : null };
}
