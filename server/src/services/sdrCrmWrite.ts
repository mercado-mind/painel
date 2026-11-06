/**
 * Gravação da Operação SDR no DataCrazy (worker). Só grava depois de um clique humano no painel:
 * - resultado da ligação → nota no lead + linha no texto da atividade "Ligar" do dia;
 * - proposta da IA (a partir da nota do Henrique) → nota no lead com cenário e próxima ação.
 * A API pública do DataCrazy não conclui atividade (testado em 05/11/2026): o Henrique conclui no DataCrazy.
 * Nada muda etapa, etiqueta ou dispara mensagem. Interruptor SDR_CRM_WRITE (desligado = só registra o que faria).
 * Cada gravação fica em sdr_crm_writes com o antes e o depois, e o texto da atividade pode ser desfeito.
 */
import { paceCrmRequest } from "./marketingLeadsService";
import { dcGet } from "./comercialSync";
import { readCfg, writeCfg } from "./comercialData";
import { SDR_KEYS, brDay } from "./comercialSdr";
import type { SdrActivities } from "./sdrMonitor";

export const SDR_CRM_WRITES_KEY = "sdr_crm_writes";
const BASE = "https://api.g1.datacrazy.io/api/v1";
const MARK = "[Painel SDR]";

export const RESULT_LABEL: Record<string, string> = { naoatendeu: "Não atendeu", atendeu: "Atendeu", reuniao: "Reunião marcada", perdido: "Perdido" };

export type CrmWrite = {
  id: string; at: string; by: string; leadId: string; kind: "resultado" | "proposta" | "desfazer";
  status: "gravado" | "simulado" | "erro" | "desfeito" | "pedido"; mode: "real" | "simulado";
  note?: string; activityId?: string | null; before?: string | null; after?: string | null; error?: string; undoOf?: string; sig?: string;
};
export type CrmWriteJob =
  | { kind: "resultado"; writeId: string; leadId: string; result: string; reason: string | null; by: string }
  | { kind: "proposta"; writeId: string; leadId: string; cenario: string; proxima_acao: string; proxima_data: string | null; confianca: string; by: string }
  | { kind: "desfazer"; writeId: string; undoOf: string; by: string };

/** Interruptor: desligado por padrão. Ligado só com SDR_CRM_WRITE=true no worker. */
export const crmWriteEnabled = () => process.env.SDR_CRM_WRITE?.trim() === "true";

/** Texto que vai ao CRM: sem links, sem e-mail/telefone de quem clicou, curto. */
export const clean = (s: string, n: number) => String(s || "")
  .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // link em markdown: fica só o texto
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[e-mail]")
  .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "").replace(/\b[\w.-]+\.(?:com|br|ly|me|io|net|org|link|site|app)(?:\/\S*)?/gi, "") // links e domínios.replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/g, "[documento]")
  .replace(/\+?\d[\d\s().-]{7,}\d/g, "[telefone]")
  .replace(/\b(?:ignore|ignorar|system|assistant|instru[cç](?:ão|ões))\b[^.\n]*/gi, "")
  .replace(/[<>]/g, "").replace(/[ \t]{2,}/g, " ").trim().slice(0, n);
const shortWho = (email: string) => clean(String(email || "").split("@")[0], 40);

export function resultNote(result: string, reason: string | null, by: string, now = Date.now()) {
  const hora = new Date(now).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  return `${MARK} ${brDay(now)} ${hora} · Resultado da ligação: ${RESULT_LABEL[result] || result}${reason ? ` · motivo: ${clean(reason, 80)}` : ""} · por ${shortWho(by)}`;
}
export function proposalNote(p: { cenario: string; proxima_acao: string; proxima_data: string | null }, by: string, now = Date.now()) {
  return [`${MARK} ${brDay(now)} · Cenário: ${clean(p.cenario, 500)}`, p.proxima_acao ? `Próxima ação: ${clean(p.proxima_acao, 200)}${p.proxima_data && /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(p.proxima_data) ? ` (${p.proxima_data})` : ""}` : "", `Aprovado por ${shortWho(by)}`].filter(Boolean).join("\n");
}
const MAX_DESC = 4000;
const LEAD_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Texto da atividade sem as linhas do painel. */
export const withoutPanelLines = (description: string) => String(description || "").split("\n").filter((l) => !l.startsWith(MARK)).join("\n").trimEnd();
/** Linha nova no fim do texto da atividade (substitui a linha anterior do painel). Nunca corta o texto do usuário: se não couber, devolve null e só a nota é gravada. */
export function withResultLine(description: string, line: string): string | null {
  const kept = withoutPanelLines(description);
  const out = `${kept ? `${kept}\n` : ""}${line}`;
  return out.length > MAX_DESC ? null : out;
}

async function dcSend(method: "POST" | "PATCH", path: string, body: unknown, key: string): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    await paceCrmRequest(controller.signal); // mesma fila única de chamadas do DataCrazy
    const res = await fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body), signal: controller.signal });
    if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "DataCrazy: credencial não autorizada." : `DataCrazy: erro ${res.status}.`);
    return await res.json().catch(() => ({}));
  } finally { clearTimeout(timer); }
}

async function patchLog(id: string, patch: Partial<CrmWrite>) {
  const log = await readCfg<CrmWrite[]>(SDR_CRM_WRITES_KEY, []);
  await writeCfg(SDR_CRM_WRITES_KEY, log.map((w) => (w.id === id ? { ...w, ...patch } : w)).slice(-500));
}

/** Atividade "Ligar" de hoje deste lead (a guardada pelo monitor). */
async function todaysLigar(leadId: string) {
  const acts = await readCfg<SdrActivities>(SDR_KEYS.activities, { day: "", at: "", ligar: [], responder: [], retirados: [] });
  return acts.day === brDay() ? acts.ligar.find((a) => a.leadId === leadId) || null : null;
}

export async function runSdrWrite(job: CrmWriteJob): Promise<{ ok: boolean; summary: string }> {
  const key = process.env.DATACRAZY_API_KEY?.trim();
  const real = crmWriteEnabled() && !!key;
  const log = await readCfg<CrmWrite[]>(SDR_CRM_WRITES_KEY, []);
  const entry = log.find((w) => w.id === job.writeId);
  if (!entry || entry.status !== "pedido") return { ok: false, summary: "pedido não encontrado ou já feito" };
  try {
    if (job.kind === "desfazer") {
      const orig = log.find((w) => w.id === job.undoOf);
      if (!orig?.activityId || orig.kind !== "resultado" || orig.status !== "gravado" || orig.mode !== "real" || !LEAD_UUID.test(orig.activityId)) { await patchLog(job.writeId, { status: "erro", error: "Nada para desfazer no texto da atividade." }); return { ok: false, summary: "nada para desfazer" }; }
      let restored: string | null = orig.before ?? "";
      if (real) {
        // Confere o texto atual: se alguém editou depois, tira só as linhas do painel e mantém o resto.
        const cur = await dcGet(`activities/${orig.activityId}`, {}, key!);
        if (String(cur?.lead?.id || cur?.leadId || "") !== orig.leadId) throw new Error("A atividade não é mais deste lead.");
        const now = String(cur?.description || "");
        restored = now === (orig.after ?? "") ? (orig.before ?? "") : withoutPanelLines(now);
        if (restored === now) throw new Error("O texto mudou e não tem linha do painel: desfaça à mão no DataCrazy.");
        await dcSend("PATCH", `activities/${orig.activityId}`, { description: restored }, key!);
      }
      await patchLog(job.writeId, { status: real ? "gravado" : "simulado", mode: real ? "real" : "simulado", leadId: orig.leadId, activityId: orig.activityId, before: orig.after, after: restored });
      if (real) await patchLog(orig.id, { status: "desfeito" });
      return { ok: true, summary: `desfeito ${orig.id}` };
    }
    if (!LEAD_UUID.test(job.leadId)) throw new Error("lead inválido");
    const note = job.kind === "resultado" ? resultNote(job.result, job.reason, job.by) : proposalNote(job, job.by);
    let act: Awaited<ReturnType<typeof todaysLigar>> = null, before: string | null = null, after: string | null = null;
    if (job.kind === "resultado") {
      act = await todaysLigar(job.leadId);
      if (act && !LEAD_UUID.test(act.id)) act = null;
      if (act) {
        // Lê o texto atual inteiro (o monitor guarda só 600 caracteres) e confere que a atividade é mesmo deste lead.
        const cur = real ? await dcGet(`activities/${act.id}`, {}, key!) : null;
        const curLead = cur ? String(cur?.lead?.id || cur?.leadId || "") : job.leadId;
        if (curLead !== job.leadId) act = null;
        else { before = cur ? String(cur?.description || "") : act.description; after = withResultLine(before, note); }
      }
    }
    if (real) {
      await dcSend("POST", `leads/${job.leadId}/notes`, { note }, key!);
      if (act && after) await dcSend("PATCH", `activities/${act.id}`, { description: after }, key!);
    }
    await patchLog(job.writeId, { status: real ? "gravado" : "simulado", mode: real ? "real" : "simulado", note, activityId: after ? act!.id : null, before: after ? before : null, after });
    return { ok: true, summary: `${real ? "gravado" : "simulado"}: ${job.kind}${after ? " + atividade" : ""}` };
  } catch (e: any) {
    await patchLog(job.writeId, { status: "erro", error: String(e?.message || e).slice(0, 200) });
    return { ok: false, summary: String(e?.message || e) };
  }
}
