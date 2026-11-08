/**
 * Ficha do lead na Operação SDR: o que o Henrique precisa para trabalhar sem abrir o DataCrazy.
 * - Qualificação (10 perguntas) e anotações de ligação ficam no banco do painel (sdr_lead_qualificacao / sdr_lead_notas).
 * - Telefone, notas do DataCrazy e a etapa atual do negócio são lidos AO VIVO pelo worker (runSdrFicha) e guardados
 *   por pouco tempo em crm_config › sdr_fichas. Só o worker fala com o DataCrazy.
 */
import { supabase } from "../config/supabase";
import { dcGet, listOf, normalizeBusiness } from "./comercialSync";
import { readCfg, writeCfg } from "./comercialData";

export const SDR_FICHAS_KEY = "sdr_fichas";
export const SDR_PULSE_KEY = "sdr_pulse";
export const FICHA_FRESH_MS = 90_000;

export const QUALIF_QUESTIONS = [
  "Você já vende no Mercado Livre?",
  "Se já vende: qual é o seu faturamento mensal no Mercado Livre?",
  "O que te motivou a preencher o formulário?",
  "Já investe em ADS? Quanto investe?",
  "Você já tem algum produto em mente para começar no Mercado Livre ou algum nicho específico?",
  "Você já vende esse produto em algum outro canal? Qual?",
  "Você tem ideia da margem com que trabalha nos seus produtos?",
  "Você tem algum sócio ou alguém que toma as decisões junto com você?",
  "Se a nossa análise identificar uma oportunidade real de crescimento no Mercado Livre e fizer sentido para a sua operação, você está em um momento de avançar ou ainda está entendendo as possibilidades?",
  "Resolver isso é uma prioridade para você agora?",
] as const;
export const QUALIF_MAX_CHARS = 1000;

export type Ficha = {
  leadId: string; at: string; name: string; phone: string | null; source: string | null;
  tags: string[]; attendant: string | null;
  form: { label: string; value: string }[];
  notes: { at: string | null; by: string | null; text: string }[];
  businesses: { id: string; pipeline: string; stage: string; status: string; movedAt: string | null }[];
};

/** Limpa as respostas: só chaves "1".."10", texto simples, até 1.000 caracteres cada. */
export function cleanAnswers(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object") return out;
  for (let i = 1; i <= QUALIF_QUESTIONS.length; i++) {
    const v = (raw as Record<string, unknown>)[String(i)];
    if (typeof v === "string" && v.trim()) out[String(i)] = v.replace(/\u0000/g, "").trim().slice(0, QUALIF_MAX_CHARS);
  }
  return out;
}

/** Texto da nota que vai ao DataCrazy: sem links nem e-mail, mas mantém números (faturamento, investimento). */
export const noteSafe = (s: string, n: number) => String(s || "")
  .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[e-mail]")
  .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "").replace(/[<>]/g, "").replace(/[ \t]{2,}/g, " ").trim().slice(0, n);

export function qualificationNote(answers: Record<string, string>, by: string, day: string) {
  const lines = QUALIF_QUESTIONS.map((q, i) => answers[String(i + 1)] ? `${i + 1}. ${q}\n→ ${noteSafe(answers[String(i + 1)], 400)}` : "").filter(Boolean);
  return [`[Painel SDR] ${day} · Qualificação (${lines.length}/${QUALIF_QUESTIONS.length} respondidas) · por ${noteSafe(by.split("@")[0], 40)}`, ...lines].join("\n").slice(0, 3500);
}

const fold = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const NOT_FORM = /^(utm_|fbclid|gclid)/i;

/** Lê o lead no DataCrazy agora e guarda a ficha. Também atualiza no espelho a etapa dos negócios do lead (tempo real). */
export async function runSdrFicha(leadId: string): Promise<{ ok: boolean; summary: string }> {
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return { ok: false, summary: "sem chave do DataCrazy" };
  if (!/^[0-9a-f-]{36}$/i.test(leadId)) return { ok: false, summary: "lead inválido" };
  const deadline = Date.now() + 60_000;
  // Leitura normal: nome, telefone, etiquetas, responsável. (Com o parâmetro "complete" o DataCrazy devolve outro formato, sem telefone nem etiquetas.)
  const lead = await dcGet(`leads/${leadId}`, {}, key, deadline);
  // Segunda leitura só para o que o lead preencheu (campos adicionais); se falhar, o plano B é o espelho.
  let extraFields: any[] = [];
  try {
    const full = await dcGet(`leads/${leadId}`, { "complete[additionalFields]": "true" }, key, deadline);
    const f = full?.additionalFields ?? full?.data?.additionalFields;
    if (Array.isArray(f)) extraFields = f;
  } catch { /* segue com o espelho */ }
  if (!Array.isArray(lead?.additionalFields) || !lead.additionalFields.length) { try { (lead as any).additionalFields = extraFields; } catch { /* objeto fechado */ } }
  const { data: mirrorLead } = await supabase.from("crm_leads").select("name").eq("id", leadId).maybeSingle();
  let notes: Ficha["notes"] = [];
  try {
    const list = listOf(await dcGet(`leads/${leadId}/notes`, { take: "30", skip: "0" }, key, deadline));
    notes = list.map((n: any) => ({ at: n?.createdAt ?? n?.date ?? null, by: n?.user?.name ?? n?.author?.name ?? n?.createdBy ?? null, text: String(n?.note ?? n?.text ?? n?.content ?? "").slice(0, 3000) })).filter((n) => n.text);
  } catch { /* alguns planos não listam notas: usa o campo "notes" do lead */ }
  if (!notes.length && String(lead?.notes || "").trim()) notes = [{ at: lead?.updatedAt ?? null, by: null, text: String(lead.notes).slice(0, 3000) }];
  let businesses: Ficha["businesses"] = [];
  try {
    const biz = listOf(await dcGet(`leads/${leadId}/businesses`, { take: "20", skip: "0" }, key, deadline)).map(normalizeBusiness);
    businesses = biz.map((b) => ({ id: b.id, pipeline: String(b.pipeline_name || ""), stage: String(b.stage_name || ""), status: String(b.status || ""), movedAt: b.last_moved_at ?? null }));
    await syncBusinessesOfLead(leadId, biz);
  } catch { /* a ficha vale mesmo sem os negócios */ }
  // O que o lead preencheu (quiz/formulário), na ordem do formulário; Anúncio/Campanha (rastreio) vão para o fim.
  const SENSIVEL = /cpf|cnpj|document|telefone|celular|e.?mail|senha|password|token|endereco|\brg\b/i;
  const fieldVal = (v: unknown) => Array.isArray(v) ? v.map((x) => String(x ?? "")).filter(Boolean).join(", ") : String(v ?? "");
  const rank = (f: any) => Number(f?.additionalField?.groupOrder ?? 9) * 1000 + Number(f?.additionalField?.order ?? 99);
  let form: { label: string; value: string }[] = (Array.isArray(lead?.additionalFields) ? [...lead.additionalFields] : [])
    .filter((f: any) => !f?.additionalField?.entity || f.additionalField.entity === "lead")
    .sort((a: any, b: any) => rank(a) - rank(b))
    .map((f: any) => ({ label: String(f?.additionalField?.name || "").trim(), value: fieldVal(f?.value).replace(/_/g, " ").trim() }))
    .filter((f: any) => f.label && f.value && !NOT_FORM.test(f.label) && !SENSIVEL.test(f.label)).slice(0, 30);
  if (!form.length) { // plano B: o espelho do CRM já guarda essas respostas
    const { data: mirror } = await supabase.from("crm_leads").select("commercial").eq("id", leadId).maybeSingle();
    form = (Array.isArray(mirror?.commercial) ? mirror!.commercial : []).map((f: any) => ({ label: String(f?.label || ""), value: String(f?.value || "").replace(/_/g, " ").trim() })).filter((f: any) => f.label && f.value && !NOT_FORM.test(f.label));
  }
  const ficha: Ficha = {
    leadId, at: new Date().toISOString(), name: String(lead?.name || mirrorLead?.name || "Sem nome").slice(0, 120),
    phone: String(lead?.phone || (lead?.rawPhone ? `+${lead.rawPhone}` : "") || "").slice(0, 30) || null,
    source: lead?.source ?? null, tags: (Array.isArray(lead?.tags) ? lead.tags : []).map((t: any) => String(t?.name || "")).filter(Boolean),
    attendant: lead?.attendant?.name ?? null, form, notes, businesses,
  };
  const all = await readCfg<Record<string, Ficha>>(SDR_FICHAS_KEY, {});
  all[leadId] = ficha;
  const keep = Object.entries(all).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, 150);
  await writeCfg(SDR_FICHAS_KEY, Object.fromEntries(keep));
  await bumpPulse("ficha");
  return { ok: true, summary: `ficha ${ficha.name}: ${notes.length} notas, ${businesses.length} negócios` };
}

/** Regrava no espelho os negócios do lead e registra a mudança de etapa (mesma regra do sync por hora). */
export async function syncBusinessesOfLead(leadId: string, biz: ReturnType<typeof normalizeBusiness>[]) {
  if (!biz.length) return;
  const { data: prev } = await supabase.from("crm_businesses").select("id, stage_name, status").in("id", biz.map((b) => b.id));
  const prevBy = new Map((prev || []).map((p: any) => [String(p.id), p]));
  const now = new Date().toISOString();
  const events = biz.filter((b) => prevBy.has(b.id) && (prevBy.get(b.id).stage_name !== b.stage_name || prevBy.get(b.id).status !== b.status))
    .map((b) => ({ business_id: b.id, lead_id: leadId, from_stage: prevBy.get(b.id).stage_name, to_stage: b.stage_name, from_status: prevBy.get(b.id).status, to_status: b.status, moved_at: b.last_moved_at, observed_at: now }));
  await supabase.from("crm_businesses").upsert(biz.map((b) => ({ ...b, lead_id: leadId, synced_at: now })), { onConflict: "id" });
  if (events.length) await supabase.from("crm_stage_events").insert(events);
}

/** Marca que algo mudou: a tela confere isso a cada poucos segundos e só recarrega quando muda. */
export async function bumpPulse(reason: string) {
  await writeCfg(SDR_PULSE_KEY, { at: new Date().toISOString(), reason, n: Math.floor(Math.random() * 1e9) });
}
