/**
 * Gravação da Operação SDR no DataCrazy (worker). Só grava depois de um clique humano no painel:
 * - resultado da ligação → nota no lead + linha no texto da atividade "Ligar" do dia;
 * - proposta da IA (a partir da nota do Henrique) → nota no lead com cenário e próxima ação.
 * A API pública do DataCrazy não conclui atividade (testado em 05/11/2026): o Henrique conclui no DataCrazy.
 * - aprovação do dia → move a etapa do negócio (só da cadência do funil SDR), soma tags que já existem e anota.
 * Nunca envia mensagem. Interruptor SDR_CRM_WRITE (desligado = só registra o que faria).
 * Cada gravação fica em sdr_crm_writes com o antes e o depois, e o texto da atividade pode ser desfeito.
 */
import { paceCrmRequest } from "./marketingLeadsService";
import { dcGet, listOf, normalizeBusiness } from "./comercialSync";
import { syncBusinessesOfLead } from "./sdrLead";
import { sendLeadText } from "./sdrAgenda";
import { readCfg, writeCfg } from "./comercialData";
import { SDR_CADENCE_STAGE_IDS, SDR_KEYS, brDay } from "./comercialSdr";
import type { SdrActivities } from "./sdrMonitor";

export const SDR_CRM_WRITES_KEY = "sdr_crm_writes";
const BASE = "https://api.g1.datacrazy.io/api/v1";
const MARK = "[Painel SDR]";

export const RESULT_LABEL: Record<string, string> = { naoatendeu: "Não atendeu", atendeu: "Atendeu", reuniao: "Reunião marcada", perdido: "Perdido" };

export type CrmWrite = {
  id: string; at: string; by: string; leadId: string; kind: "resultado" | "proposta" | "desfazer" | "aprovacao" | "nota" | "mensagem" | "tags";
  status: "gravado" | "simulado" | "erro" | "desfeito" | "pedido" | "parcial"; mode: "real" | "simulado";
  note?: string; activityId?: string | null; before?: string | null; after?: string | null; error?: string; undoOf?: string; sig?: string;
  stage?: { businessId: string; fromId: string; from: string; toId: string | null; to: string | null } | null; tags?: string[];
};
export type CrmWriteJob =
  | { kind: "resultado"; writeId: string; leadId: string; result: string; reason: string | null; by: string }
  | { kind: "proposta"; writeId: string; leadId: string; cenario: string; proxima_acao: string; proxima_data: string | null; confianca: string; by: string }
  | { kind: "nota"; writeId: string; leadId: string; text: string; by: string }
  | { kind: "mensagem"; writeId: string; leadId: string; text: string; by: string }
  | { kind: "tags"; writeId: string; leadId: string; add: string[]; remove: string[]; note: string; by: string }
  | { kind: "desfazer"; writeId: string; undoOf: string; by: string }
  | { kind: "aprovacao"; writeId: string; leadId: string; businessId: string; fromId: string; from: string; toId: string | null; to: string | null; tags: string[]; note: string; by: string };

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

export async function dcSend(method: "POST" | "PATCH", path: string, body: unknown, key: string): Promise<any> {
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
  let moved = false; // aprovação: a etapa já foi movida (se o resto falhar, o registro fica "parcial")
  try {
    if (job.kind === "desfazer" && log.find((w) => w.id === job.undoOf)?.kind === "aprovacao") {
      const orig = log.find((w) => w.id === job.undoOf)!;
      const st = orig.stage;
      if (!st?.toId || !["gravado", "parcial"].includes(orig.status) || orig.mode !== "real") { await patchLog(job.writeId, { status: "erro", error: "Nada para desfazer na etapa." }); return { ok: false, summary: "nada para desfazer" }; }
      if (real) {
        const cur = await dcGet(`businesses/${st.businessId}`, {}, key!);
        if (Date.now() - Date.parse(orig.at) > 24 * 3600_000) throw new Error("Passou de 24 h: desfaça à mão no DataCrazy.");
        if (String(cur?.stageId || cur?.stage?.id || "") !== st.toId) throw new Error("A etapa mudou de novo no CRM: desfaça à mão no DataCrazy.");
        await dcSend("POST", "businesses/actions/move", { ids: [st.businessId], destinationStageId: st.fromId }, key!);
        await dcSend("POST", `leads/${orig.leadId}/notes`, { note: `${MARK} ${brDay()} · desfeito: etapa volta para ${st.from}${orig.tags?.length ? ` (a tag ${orig.tags.join(", ")} continua)` : ""}` }, key!);
      }
      await patchLog(job.writeId, { status: real ? "gravado" : "simulado", mode: real ? "real" : "simulado", leadId: orig.leadId, stage: { ...st, fromId: st.toId, from: st.to || "", toId: st.fromId, to: st.from } });
      if (real) await patchLog(orig.id, { status: "desfeito" });
      return { ok: true, summary: `etapa desfeita ${orig.id}` };
    }
    if (job.kind === "aprovacao") {
      if (!LEAD_UUID.test(job.leadId) || !LEAD_UUID.test(job.businessId) || !LEAD_UUID.test(job.fromId) || (job.toId && !LEAD_UUID.test(job.toId))) throw new Error("dados inválidos");
      if (job.toId && !SDR_CADENCE_STAGE_IDS.includes(job.fromId)) throw new Error("O negócio não está na cadência do funil SDR: mova no DataCrazy.");
      const note = `${MARK} ${brDay()} · ${clean(job.note, 200)}${job.to ? ` · etapa ${job.from} → ${job.to}` : ""}${job.tags.length ? ` · tag ${job.tags.join(", ")}` : ""} · aprovado por ${shortWho(job.by)}`;
      let tagsAdded: string[] = [];
      if (real) {
        // 1. Confere que o negócio é do lead e continua na etapa que o Henrique viu.
        const biz = await dcGet(`businesses/${job.businessId}`, {}, key!);
        if (String(biz?.leadId || biz?.lead?.id || "") !== job.leadId) throw new Error("O negócio não é deste lead.");
        if (String(biz?.stageId || biz?.stage?.id || "") !== job.fromId) {
          // O espelho estava atrasado: grava a etapa de agora para a tela já mostrar certo, e pede nova revisão (sem mover nada).
          let agora = "";
          try { const nb = normalizeBusiness({ ...biz, leadId: job.leadId }); agora = String(nb.stage_name || ""); await syncBusinessesOfLead(job.leadId, [nb]); } catch { /* segue com a mensagem */ }
          throw new Error(`A etapa já tinha mudado no DataCrazy${agora ? ` (agora em ${agora})` : ""}. A tela foi atualizada: revise e aprove de novo.`);
        }
        const stage = { businessId: job.businessId, fromId: job.fromId, from: job.from, toId: job.toId, to: job.to };
        if (job.toId) {
          await dcSend("POST", "businesses/actions/move", { ids: [job.businessId], destinationStageId: job.toId }, key!);
          await patchLog(job.writeId, { stage, mode: "real" }); // já moveu: se o resto falhar, fica "parcial" e não deixa aprovar de novo
          moved = true;
        }
        // 2. Tags: soma às que o lead já tem (o PATCH troca a lista inteira). Só usa tag que já existe no CRM.
        if (job.tags.length) {
          const lead = await dcGet(`leads/${job.leadId}`, {}, key!);
          // Só mexe nas tags se a lista atual veio completa (senão o PATCH apagaria as tags do lead).
          if (!Array.isArray(lead?.tags) || lead.tags.some((t: any) => !t?.id)) throw new Error("Não consegui ler as tags atuais do lead: tag não aplicada.");
          const have = lead.tags.map((t: any) => ({ id: String(t.id), name: String(t?.name || "") }));
          const all = listOf(await dcGet("tags", { take: "200", skip: "0" }, key!));
          const want = job.tags.map((n) => all.find((t: any) => String(t?.name || "").toLowerCase() === n.toLowerCase())).filter((t: any) => t && !have.some((h: any) => h.id === String(t.id)));
          if (want.length) {
            const again = await dcGet(`leads/${job.leadId}`, {}, key!); // confere que ninguém mexeu nas tags no meio
            if (!Array.isArray(again?.tags) || again.tags.length !== have.length) throw new Error("As tags do lead mudaram agora: tag não aplicada.");
            await dcSend("PATCH", `leads/${job.leadId}`, { tags: [...have.map((h: any) => ({ id: h.id })), ...want.map((t: any) => ({ id: String(t.id) }))] }, key!);
            tagsAdded = want.map((t: any) => String(t.name));
          }
        }
        await dcSend("POST", `leads/${job.leadId}/notes`, { note }, key!);
      }
      await patchLog(job.writeId, { status: real ? "gravado" : "simulado", mode: real ? "real" : "simulado", note,
        stage: { businessId: job.businessId, fromId: job.fromId, from: job.from, toId: job.toId, to: job.to }, tags: real ? tagsAdded : job.tags });
      return { ok: true, summary: `${real ? "gravado" : "simulado"}: aprovação${job.to ? ` ${job.from}→${job.to}` : ""}` };
    }
    if (job.kind === "mensagem") {
      // Texto do Henrique para o lead (só com a janela de 24 h aberta). O clique humano é o que dispara.
      if (!LEAD_UUID.test(job.leadId)) throw new Error("lead inválido");
      if (!String(job.text || "").trim()) throw new Error("mensagem vazia");
      if (real) { const out = await sendLeadText(job.leadId, job.text); if (!out.ok) throw new Error(out.error || "não enviou"); }
      await patchLog(job.writeId, { status: real ? "gravado" : "simulado", mode: real ? "real" : "simulado", note: String(job.text).slice(0, 300) });
      return { ok: true, summary: `${real ? "enviada" : "simulada"}: mensagem` };
    }
    if (job.kind === "tags") {
      // Soma e tira tags do lead (o PATCH troca a lista inteira, então confere antes e depois). Só usa tag que já existe.
      if (!LEAD_UUID.test(job.leadId)) throw new Error("lead inválido");
      let added: string[] = [], removed: string[] = [];
      if (real) {
        const lead = await dcGet(`leads/${job.leadId}`, {}, key!);
        if (!Array.isArray(lead?.tags) || lead.tags.some((t: any) => !t?.id)) throw new Error("Não consegui ler as tags atuais do lead.");
        const have = lead.tags.map((t: any) => ({ id: String(t.id), name: String(t?.name || "") }));
        const all = listOf(await dcGet("tags", { take: "200", skip: "0" }, key!));
        const lc = (v: string) => v.toLowerCase();
        const drop = new Set(job.remove.map(lc));
        const keep = have.filter((h: any) => !drop.has(lc(h.name)));
        removed = have.filter((h: any) => drop.has(lc(h.name))).map((h: any) => h.name);
        const want = job.add.map((n) => all.find((t: any) => lc(String(t?.name || "")) === lc(n))).filter((t: any) => t && !keep.some((h: any) => h.id === String(t.id)));
        const missing = job.add.filter((n) => !all.some((t: any) => lc(String(t?.name || "")) === lc(n)));
        if (missing.length) throw new Error(`A tag não existe no DataCrazy: ${missing.join(", ")}.`);
        const again = await dcGet(`leads/${job.leadId}`, {}, key!);
        if (!Array.isArray(again?.tags) || again.tags.length !== have.length) throw new Error("As tags do lead mudaram agora: tente de novo.");
        await dcSend("PATCH", `leads/${job.leadId}`, { tags: [...keep.map((h: any) => ({ id: h.id })), ...want.map((t: any) => ({ id: String(t.id) }))] }, key!);
        added = want.map((t: any) => String(t.name));
        if (job.note) await dcSend("POST", `leads/${job.leadId}/notes`, { note: `${MARK} ${brDay()} · ${clean(job.note, 200)} · por ${shortWho(job.by)}` }, key!);
      }
      await patchLog(job.writeId, { status: real ? "gravado" : "simulado", mode: real ? "real" : "simulado", tags: real ? added : job.add, note: job.note });
      return { ok: true, summary: `${real ? "gravado" : "simulado"}: tags +${added.length} -${removed.length}` };
    }
    if (job.kind === "nota") {
      // Qualificação ou anotação de ligação do Henrique: vai como nota no lead (texto já limpo pelo painel).
      if (!LEAD_UUID.test(job.leadId)) throw new Error("lead inválido");
      const note = String(job.text || "").slice(0, 3500);
      if (!note.trim()) throw new Error("nota vazia");
      if (real) await dcSend("POST", `leads/${job.leadId}/notes`, { note }, key!);
      await patchLog(job.writeId, { status: real ? "gravado" : "simulado", mode: real ? "real" : "simulado", note: note.slice(0, 300) });
      return { ok: true, summary: `${real ? "gravado" : "simulado"}: nota` };
    }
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
    const partial = moved;
    await patchLog(job.writeId, { status: partial ? "parcial" : "erro", error: `${partial ? "Etapa movida; " : ""}${String(e?.message || e)}`.slice(0, 200) });
    return { ok: false, summary: String(e?.message || e) };
  }
}
