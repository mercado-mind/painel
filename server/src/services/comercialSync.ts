/**
 * Comercial: sincronização SOMENTE LEITURA do DataCrazy para o banco de desenvolvimento.
 * Roda de hora em hora (worker de homologação no Railway) e no botão "Atualizar".
 * Incremental: leads novos (e os últimos 7 dias, para pegar edições), todos os negócios
 * (comparando com o que já está salvo para registrar mudanças de etapa) e só as conversas
 * Coex que tiveram mensagem nova desde a última rodada.
 */
import { supabase } from "../config/supabase";
import { leadCommercialProfile, normalizeCrmLead, paceCrmRequest } from "./marketingLeadsService";
import { assertMarketingDevelopment, marketingStore } from "./marketingStore";

type Row = Record<string, any>;
const BASE = "https://api.g1.datacrazy.io/api/v1";
export const COEX_INSTANCE_ID = process.env.DATACRAZY_COEX_INSTANCE_ID?.trim() || "6adfbc11139c51880dd7a26f";
const FIRST_RUN_DAYS = 120;

/** Nomes das etapas (lidos do DataCrazy em 28/10), usados quando a API devolve só o ID. */
export const STAGES: Record<string, { name: string; pipeline: string }> = {
    "2bda7afb-077b-4958-bba2-c092f013bf5e": { name: "D0", pipeline: "Cadência" }, "2d63fbb3-d69f-4d68-b954-64b2ba71e8d0": { name: "D1", pipeline: "Cadência" },
    "682a0f1d-8202-4831-b31f-81d8d71c9357": { name: "D2", pipeline: "Cadência" }, "67979f53-65ab-4d8f-a1dc-96709ef4eead": { name: "D3", pipeline: "Cadência" },
    "5084be3f-a432-4aac-a081-4eb21bed305c": { name: "D4", pipeline: "Cadência" }, "c12a8fe7-ce57-418e-b8f3-2132ed1eef15": { name: "D5", pipeline: "Cadência" },
    "7a663c96-df46-4dfd-b050-95f356d41b5b": { name: "D6", pipeline: "Cadência" }, "1728ff13-1103-44ce-8ebc-1c357a755786": { name: "D7", pipeline: "Cadência" },
    "5941c287-dbcb-41ed-b89c-39b4a13b6e38": { name: "Em contato", pipeline: "Em contato" }, "39ad7802-6be2-4f79-9e1a-86ae1a670320": { name: "Qualificado", pipeline: "Em contato" },
    "5898ef1a-337d-49f2-945c-ad22e2f8aa74": { name: "Reunião agendada", pipeline: "Em contato" }, "4f362ecd-2ae3-464f-89ac-3e6bf1d574c2": { name: "Proposta enviada", pipeline: "Em contato" },
    "c6c4ad8d-dceb-41c8-ad99-6f162b2740c6": { name: "Fechado", pipeline: "Em contato" }, "926744f2-4093-489f-a3c9-e49100bd4469": { name: "Perdido", pipeline: "Em contato" },
    "d2332f94-96ce-4c3d-ab19-c9edbe7f9f26": { name: "No-show", pipeline: "Em contato" },
    "fe920321-2bd8-4f67-9633-cbabdac2e5fa": { name: "Novo lead", pipeline: "Formulários Meta" }, "73c1ddbd-85dc-4eb3-86b6-f4ae776f8add": { name: "Qualificado", pipeline: "Formulários Meta" },
    "517ea189-0e1d-4ac9-9075-a4ee491e4bf8": { name: "NOVO LEAD", pipeline: "Leads Tráfego" }, "107e933c-f066-4552-97cc-bdb183659c9f": { name: "D0", pipeline: "Leads Tráfego" },
    "6a1c81b5-ab6a-4243-b77c-eca911a9d01b": { name: "D1", pipeline: "Leads Tráfego" }, "c77ba3c5-9bc5-4fc5-8c4f-536cd4a1b6d4": { name: "D2", pipeline: "Leads Tráfego" },
    "f80fb442-d705-4b7d-ad24-cdbe0ffcaccb": { name: "D3", pipeline: "Leads Tráfego" }, "ca20d3bc-85e3-4296-9c18-d65ab8e21335": { name: "D4", pipeline: "Leads Tráfego" },
    "b6fb284c-9108-4d67-a653-50d8c77051a0": { name: "D5", pipeline: "Leads Tráfego" }, "ddffa4fd-2b94-459b-af87-7d450241cb13": { name: "D6", pipeline: "Leads Tráfego" },
    "9c4931dd-708f-43a3-a6d2-81abaf501f91": { name: "D7", pipeline: "Leads Tráfego" },
    "3ed6cdac-62c0-42fb-be95-3622ebb8275f": { name: "Resgatar MQL", pipeline: "Remarketing" }, "2ad9f9cb-9aa5-4c7d-b1e7-3281cd6c4204": { name: "Desqualificado", pipeline: "Remarketing" },
    "4a319226-a653-4fd6-bbef-761d158cb175": { name: "REMARKETING", pipeline: "Remarketing" }, "82e9cd6c-27bf-4d5c-8c3a-3d01a00e4ce2": { name: "NÃO RESPONDEU", pipeline: "Remarketing" },
    "f8090c98-589c-4c3b-a6e2-c38866c127bb": { name: "Não quer contato", pipeline: "Remarketing" }, "31bd7002-7c2b-4cc6-b887-97906812660e": { name: "Leads amazon", pipeline: "Remarketing" },
};

/** Mensagem automática do formulário do site: não conta como resposta. */
export const isSiteAutoMessage = (body: unknown) => /^\s*ol[aá][\s,!.]*vim atrav[eé]s do site/i.test(String(body || ""));
/** Mensagem NOSSA enviada pela automação (template de 1º contato do quiz e a resposta automática "Fechado… eu te ligo"): não é contato do Henrique. */
export const isAutoOutboundMessage = (body: unknown) => {
    const t = String(body || "");
    return /recebi (o )?seu quiz sobre o mercado livre/i.test(t) || /^\s*fechado,[^!\n]{1,40}!.*\bte ligo\b/is.test(t);
};
const fold = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Normaliza um negócio da API (aceita campos planos ou objetos aninhados). */
export function normalizeBusiness(r: Row) {
    const stageId = String(r.stageId ?? r.stage?.id ?? "") || null;
    const known = stageId ? STAGES[stageId] : undefined;
    const reason = r.lossReason?.name ?? r.lossReasonName ?? r.lossReason?.reason ?? (typeof r.lossReason === "string" ? r.lossReason : null);
    return {
        id: String(r.id), lead_id: String(r.leadId ?? r.lead?.id ?? "") || null, lead_name: (r.leadName ?? r.lead?.name ?? null),
        pipeline_id: String(r.pipelineId ?? r.stage?.pipeline?.id ?? r.pipeline?.id ?? "") || null,
        pipeline_name: r.pipelineName ?? r.stage?.pipeline?.name ?? r.pipeline?.name ?? known?.pipeline ?? null,
        stage_id: stageId, stage_name: r.stageName ?? r.stage?.name ?? known?.name ?? null,
        status: r.status ?? null, total: Number.isFinite(Number(r.total)) ? Number(r.total) : null,
        attendant_name: r.attendantName ?? r.attendant?.name ?? null, loss_reason: reason || null,
        last_moved_at: r.lastMovedAt ?? null,
    };
}

/** Lead do CRM no formato salvo (sem telefone, e-mail ou documentos). */
export function leadRow(raw: Row) {
    const lead = normalizeCrmLead(raw);
    if (!lead) return null;
    const pick = (re: RegExp) => lead.commercial.find((f) => re.test(fold(f.label)))?.value || null;
    const profile = leadCommercialProfile(lead);
    return {
        id: lead.id, name: lead.name, created_at: lead.createdAt, source: lead.source, tags: lead.tags,
        campaign: lead.utms.utm_campaign || pick(/campanha/), ad: lead.utms.utm_content || pick(/anuncio/),
        revenue: profile.revenue, marketplace: profile.marketplace, synced_at: new Date().toISOString(),
        commercial: lead.commercial, phone_masked: maskPhone(raw.rawPhone ?? raw.phone),
        phone_key: phoneKey(raw.rawPhone) || phoneKey(raw.phone) || (Array.isArray(raw.contacts) ? raw.contacts.map((c: Row) => phoneKey(c?.contactId)).find(Boolean) : null) || null,
    };
}

let deadline = Infinity;
/** Leitura do DataCrazy na fila única de chamadas. `ownDeadline` é para quem não é o sync (ex.: monitor da Operação SDR). */
export async function dcGet(path: string, params: Record<string, string>, key: string, ownDeadline?: number): Promise<Row> {
    if (Date.now() > (ownDeadline ?? deadline)) throw new Error("tempo da rodada esgotado; continua na próxima");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 100_000);
    try {
        const url = new URL(`${BASE}/${path}`);
        url.search = new URLSearchParams(params).toString();
        let res: Response | null = null;
        for (let attempt = 0; attempt < 2; attempt++) {
            await paceCrmRequest(controller.signal); // fila única do DataCrazy (~1 chamada por segundo)
            await new Promise((r) => setTimeout(r, 400)); // folga extra: ~40/min, longe do limite de 60
            res = await fetch(url, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: controller.signal });
            if (res.status !== 429 || attempt === 1) break;
            const wait = Math.min(65, Number(res.headers.get("retry-after")) || 61);
            await new Promise((r) => setTimeout(r, wait * 1000)); // limite atingido: espera a janela de 1 minuto e tenta uma vez
        }
        res = res!;
        if (!res.ok) throw new Error(res.status === 429 ? "DataCrazy: limite de consultas atingido." : res.status === 401 || res.status === 403 ? "DataCrazy: credencial não autorizada." : `DataCrazy: erro ${res.status} em ${path.split("/")[0]}.`);
        return await res.json() as Row;
    } finally { clearTimeout(timer); }
}

/** Lista de uma resposta: array direto, `data`, `data.data` ou a primeira propriedade que for array. */
export function listOf(payload: Row): Row[] {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.data)) return payload.data;
    if (Array.isArray(payload?.data?.data)) return payload.data.data;
    for (const key of ["messages", "items", "results", "conversations"]) if (Array.isArray(payload?.[key])) return payload[key];
    const anyArray = payload && typeof payload === "object" ? Object.values(payload).find(Array.isArray) : null;
    return (anyArray as Row[]) || [];
}

/** Procura, em qualquer campo da conversa, um ID de lead que já conhecemos (o nome do campo varia na API). */
export function findLeadId(conv: Row, knownLeadIds: Set<string>, depth = 0): string | null {
    const direct = conv?.leadId ?? conv?.lead?.id ?? conv?.contact?.leadId ?? conv?.contact?.externalId ?? conv?.contact?.lead?.id ?? conv?.externalId;
    if (direct && knownLeadIds.has(String(direct))) return String(direct);
    if (depth > 3 || !conv || typeof conv !== "object") return direct ? String(direct) : null;
    for (const v of Object.values(conv)) {
        if (typeof v === "string" && knownLeadIds.has(v)) return v;
        if (v && typeof v === "object" && !Array.isArray(v)) { const found = findLeadId(v as Row, knownLeadIds, depth + 1); if (found && knownLeadIds.has(found)) return found; }
        if (Array.isArray(v)) for (const item of v.slice(0, 10)) if (item && typeof item === "object") { const found = findLeadId(item, knownLeadIds, depth + 1); if (found && knownLeadIds.has(found)) return found; }
    }
    return direct ? String(direct) : null;
}

/** Telefone só com dígitos, sem 55 e sem o 9 extra, para casar conversa e lead quando não há ID. */
export function phoneKey(raw: unknown): string | null {
    let d = String(raw ?? "").replace(/\D/g, "");
    if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
    if (d.length === 11 && d[2] === "9") d = d.slice(0, 2) + d.slice(3);
    return d.length >= 10 ? d : null;
}

/** Telefone mascarado: só os 4 últimos dígitos. */
export function maskPhone(raw: unknown): string | null {
    const d = String(raw ?? "").replace(/\D/g, "");
    return d.length >= 8 ? `•••• ${d.slice(-4)}` : null;
}

/** Mensagem da API → linha salva (direção pelo `received`; `fromMe` como alternativa). */
export function messageRow(m: Row, conversationId: string, leadId: string | null) {
    const id = m?.id ?? m?._id ?? m?.messageId;
    const createdAt = m?.createdAt ?? m?.timestamp ?? m?.date;
    if (!id || !createdAt || m.isInternal || m.deleted) return null;
    const inbound = typeof m.received === "boolean" ? m.received : typeof m.fromMe === "boolean" ? !m.fromMe : m.direction === "inbound";
    return { id: String(id), conversation_id: conversationId, lead_id: leadId, created_at: new Date(createdAt).toISOString(), inbound, auto_site: inbound && isSiteAutoMessage(m.body ?? m.text), auto_msg: !inbound && isAutoOutboundMessage(m.body ?? m.text) };
}
const check = (error: unknown) => { if (error) throw new Error("Não foi possível gravar os dados do Comercial."); };
async function upsert(table: string, rows: Row[], onConflict: string) {
    for (let i = 0; i < rows.length; i += 500) { const { error } = await supabase.from(table).upsert(rows.slice(i, i + 500), { onConflict }); check(error); }
}
const isoDaysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const spToday = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

async function syncLeads(key: string) {
    const { data: last } = await supabase.from("crm_leads").select("created_at").order("created_at", { ascending: false }).limit(1);
    // Leads sem a chave de telefone (salvos antes de 28/10) são relidos uma vez, para ligar as conversas.
    const { data: noPhone } = await supabase.from("crm_leads").select("created_at").or("phone_key.is.null,phone_masked.is.null").gte("created_at", isoDaysAgo(FIRST_RUN_DAYS)).order("created_at", { ascending: true }).limit(1);
    const candidates = [Date.now() - 7 * 86_400_000, last?.[0]?.created_at ? Date.parse(last[0].created_at) : Date.parse(isoDaysAgo(FIRST_RUN_DAYS)), noPhone?.[0]?.created_at ? Date.parse(noPhone[0].created_at) : Infinity];
    const since = new Date(Math.min(...candidates)).toISOString();
    const rows: Row[] = [];
    for (let skip = 0; skip <= 10_000; skip += 100) {
        const page = listOf(await dcGet("leads", { "complete[additionalFields]": "true", take: "100", skip: String(skip), "filter[createdAtGreaterOrEqual]": since }, key));
        for (const r of page) { const row = leadRow(r); if (row) rows.push(row); }
        if (page.length < 100) break;
    }
    await upsert("crm_leads", rows, "id");
    return rows.length;
}

/** Leads criados desde `sinceIso` (Operação SDR, "Acabou de chegar"): leitura curta, grava em crm_leads como o sync. */
export async function syncRecentLeads(key: string, sinceIso: string, ownDeadline?: number): Promise<Row[]> {
    const rows: Row[] = [];
    for (let skip = 0; skip <= 300; skip += 100) {
        const page = listOf(await dcGet("leads", { "complete[additionalFields]": "true", take: "100", skip: String(skip), "filter[createdAtGreaterOrEqual]": sinceIso }, key, ownDeadline));
        for (const r of page) { const row = leadRow(r); if (row) rows.push(row); }
        if (page.length < 100) break;
    }
    await upsert("crm_leads", rows, "id");
    return rows;
}

/** Todos os negócios; registra mudança de etapa/status e a foto do dia. */
async function syncBusinesses(key: string) {
    const fresh: ReturnType<typeof normalizeBusiness>[] = [];
    for (let skip = 0; skip <= 10_000; skip += 100) {
        const page = listOf(await dcGet("businesses", { take: "100", skip: String(skip) }, key));
        fresh.push(...page.filter((r) => r?.id).map(normalizeBusiness));
        if (page.length < 100) break;
    }
    const { data: saved, error } = await supabase.from("crm_businesses").select("id, stage_name, status");
    check(error);
    const before = new Map((saved || []).map((r: Row) => [String(r.id), r]));
    const events = fresh.filter((b) => { const p = before.get(b.id); return !p || p.stage_name !== b.stage_name || p.status !== b.status; })
        .map((b) => ({ business_id: b.id, lead_id: b.lead_id, from_stage: before.get(b.id)?.stage_name ?? null, to_stage: b.stage_name,
            from_status: before.get(b.id)?.status ?? null, to_status: b.status, moved_at: b.last_moved_at }));
    const now = new Date().toISOString();
    await upsert("crm_businesses", fresh.map((b) => ({ ...b, synced_at: now })), "id");
    if (events.length) { const { error: e } = await supabase.from("crm_stage_events").insert(events); check(e); }
    const day = spToday();
    await upsert("crm_stage_snapshots", fresh.map((b) => ({ day, business_id: b.id, lead_id: b.lead_id, pipeline_name: b.pipeline_name, stage_name: b.stage_name, status: b.status, attendant_name: b.attendant_name })), "day,business_id");
    // Leads antigos ligados a negócios (para o ciclo de venda): busca por ID, no máximo 30 por rodada.
    const { data: known } = await supabase.from("crm_leads").select("id");
    const have = new Set((known || []).map((r: Row) => String(r.id)));
    const missing = [...new Set(fresh.map((b) => b.lead_id).filter((id): id is string => !!id && !have.has(id)))]
        .sort((a, b) => Number(fresh.some((x) => x.lead_id === b && x.status === "won")) - Number(fresh.some((x) => x.lead_id === a && x.status === "won")))
        .slice(0, 30);
    const extra: Row[] = [];
    for (const id of missing) { try { const r = await dcGet(`leads/${id}`, {}, key); const row = leadRow(r?.data ?? r); if (row) extra.push(row); } catch { /* segue */ } }
    await upsert("crm_leads", extra, "id");
    return { businesses: fresh.length, events: events.length, leadsBackfilled: extra.length };
}

/** Números internos (não são leads): Pedro. Mais números via crm_config "internal_phones" ou COMERCIAL_INTERNAL_PHONES. */
export const DEFAULT_INTERNAL_PHONES = ["5516992253558"];

export const COEX_SINCE = "2026-10-27T00:00:00.000Z"; // backfill: desde o início do Coex

/** Conversas Coex com mensagem nova desde a última rodada, e as mensagens novas delas. */
export async function syncConversations(key: string, diag: Row, light = false) {
    // light: rodada rápida (a cada 30 s): só a primeira página (as 50 conversas mais recentes), só o que mudou desde o último salvo; não mexe na marca d'água da rodada completa.
    const { data: cfg } = await supabase.from("crm_config").select("value").eq("key", "conversations_watermark").maybeSingle();
    const watermark = cfg?.value?.at ? String(cfg.value.at) : COEX_SINCE;
    const { data: leadRows } = await supabase.from("crm_leads").select("id, phone_key");
    const known = new Set((leadRows || []).map((r: Row) => String(r.id)));
    const byPhone = new Map((leadRows || []).filter((r: Row) => r.phone_key).map((r: Row) => [String(r.phone_key), String(r.id)]));
    // Conversas que já salvamos mas sem nenhuma mensagem gravada: refaz (corrige rodadas antigas).
    const { data: savedConvs } = await supabase.from("crm_conversations").select("id, lead_id, messages_synced_until, last_message_at");
    const { data: withMsgs } = light ? { data: [] as Row[] } : await supabase.from("crm_messages").select("conversation_id");
    const hasMsgs = new Set((withMsgs || []).map((r: Row) => String(r.conversation_id)));
    if (light) for (const r of savedConvs || []) if (r.messages_synced_until) hasMsgs.add(String(r.id));
    const savedMap = new Map((savedConvs || []).map((r: Row) => [String(r.id), r]));
    const all: Row[] = [];
    for (let skip = 0, page = 0; page < (light ? 1 : 20); skip += 50, page++) {
        const list = listOf(await dcGet("conversations", { take: "50", skip: String(skip), "filter[instances]": COEX_INSTANCE_ID }, key));
        if (page === 0 && list[0]) { diag.conversationKeys = Object.keys(list[0]).slice(0, 40); diag.contactKeys = list[0].contact ? Object.keys(list[0].contact).slice(0, 40) : null; }
        all.push(...list);
        if (list.length < 50) break;
    }
    const coex = all.filter((c) => !c.instanceId && !c.instance?.id ? true : String(c.instanceId ?? c.instance?.id) === COEX_INSTANCE_ID);
    diag.conversationsListed = all.length; diag.conversationsCoex = coex.length;
    const internal = new Set([...DEFAULT_INTERNAL_PHONES, ...(process.env.COMERCIAL_INTERNAL_PHONES || "").split(","), ...(((await supabase.from("crm_config").select("value").eq("key", "internal_phones").maybeSingle()).data?.value as string[]) || [])]
        .map((p) => phoneKey(p)).filter(Boolean));
    const changed = coex.filter((c) => !internal.has(phoneKey(c.contactPhone ?? c.contactId ?? c.contact?.phone ?? c.contact?.contactId ?? c.contact?.id) || "")).filter((c) => light ? (Date.parse(String(c.lastMessageDate || "")) || 0) > (Date.parse(String(savedMap.get(String(c.id))?.last_message_at || "")) || 0) + 1000 : (String(c.lastMessageDate || "") > watermark || !hasMsgs.has(String(c.id))));
    let newest = watermark, messages = 0, linked = 0;
    for (const c of changed) {
        const id = String(c.id);
        const convPhone = phoneKey(c.contactPhone ?? c.contactId ?? c.contact?.phone ?? c.contact?.contactId ?? c.contact?.id);
        const found = findLeadId(c, known);
        const leadId = found && known.has(found) ? found : (convPhone && byPhone.get(convPhone)) || found;
        if (leadId && known.has(leadId)) linked++;
        const prev = savedMap.get(id);
        const until = prev?.messages_synced_until && hasMsgs.has(id) ? String(prev.messages_synced_until) : COEX_SINCE;
        const rows: Row[] = [];
        let pageItems = 0;
        for (let skip = 0, page = 0; page < 40; skip += 50, page++) {
            const payload = await dcGet(`conversations/${id}/messages`, { take: "50", skip: String(skip) }, key);
            const list = listOf(payload);
            if (page === 0 && !diag.messageKeys) { diag.messagePayloadKeys = Array.isArray(payload) ? "array" : Object.keys(payload || {}).slice(0, 20); diag.messageKeys = list[0] ? Object.keys(list[0]).slice(0, 40) : null; }
            pageItems += list.length;
            const fresh = list.map((m) => messageRow(m, id, leadId)).filter((m): m is NonNullable<typeof m> => !!m && m.created_at > until);
            rows.push(...fresh);
            if (list.length < 50 || fresh.length < list.length) break; // mensagens vêm da mais nova para a mais antiga
        }
        await upsert("crm_messages", rows, "id");
        if (leadId) await supabase.from("crm_messages").update({ lead_id: leadId }).eq("conversation_id", id).is("lead_id", null);
        messages += rows.length;
        const last = c.lastMessageDate ?? null;
        const { data: lastIn } = await supabase.from("crm_messages").select("created_at").eq("conversation_id", id).eq("inbound", true).eq("auto_site", false).order("created_at", { ascending: false }).limit(1);
        const { data: lastOut } = await supabase.from("crm_messages").select("created_at").eq("conversation_id", id).eq("inbound", false).eq("auto_msg", false).order("created_at", { ascending: false }).limit(1);
        const inAt = lastIn?.[0]?.created_at ?? null, outAt = lastOut?.[0]?.created_at ?? null;
        const direction = !inAt && !outAt ? null : !outAt || (inAt && inAt > outAt) ? "lead" : "nos";
        await upsert("crm_conversations", [{ id, lead_id: leadId, instance_id: COEX_INSTANCE_ID, last_message_at: last, last_message_direction: direction, last_inbound_at: inAt, last_outbound_at: outAt,
            messages_synced_until: pageItems ? (last ?? until) : null, synced_at: new Date().toISOString() }], "id");
        if (last && String(last) > newest) newest = String(last);
    }
    if (!light) await upsert("crm_config", [{ key: "conversations_watermark", value: { at: newest }, updated_at: new Date().toISOString() }], "key");
    return { conversations: changed.length, linkedToLead: linked, messages };
}

async function logRun(kind: string, ok: boolean, read: number, written: number, error?: string) {
    await supabase.from("integration_runs").insert({ integration: "datacrazy-comercial", kind, ok, rows_read: read, rows_written: written, error: error || null, finished_at: new Date().toISOString() }).then(() => undefined, () => undefined);
}

/** Uma rodada completa. Uma por vez (trava no banco); só no banco de desenvolvimento. */
export async function runComercialSync(trigger: "cron" | "refresh") {
    assertMarketingDevelopment();
    const key = process.env.DATACRAZY_API_KEY?.trim();
    if (!key) return { ok: false, skipped: "DATACRAZY_API_KEY não configurada." };
    const run = await marketingStore.claim("comercial:sync");
    if (!run) return { ok: false, skipped: "Outra sincronização do Comercial já está rodando." };
    const result: Row = { trigger };
    const errors: string[] = [];
    const diag: Row = {};
    // No botão Atualizar (função do Vercel) a rodada tem até ~4 min; o que faltar segue na próxima. No worker, sem pressa.
    deadline = Date.now() + 45 * 60_000; // roda só no worker do Railway (sem limite de tempo do Vercel)
    try {
        for (const [name, step] of [["leads", syncLeads], ["businesses", syncBusinesses], ["conversations", (k: string) => syncConversations(k, diag)]] as const) {
            try { result[name] = await step(key); } catch (e: any) { errors.push(`${name}: ${e?.message || "falha"}`); }
        }
    } finally {
        // O prazo é só desta sincronização. Sem zerar, 45 min depois ele vencia e toda leitura do DataCrazy sem prazo próprio
        // (gravação de etiquetas do SDR, por exemplo) falhava com "tempo da rodada esgotado" até a próxima sincronização.
        deadline = Infinity;
    }
    result.shape = diag; // só nomes de campos (sem dados), para diagnosticar a API
    const ok = errors.length === 0;
    await supabase.from("marketing_sync_runs").update({ status: ok ? "complete" : "partial", finished_at: new Date().toISOString(), diagnostics: { ...result, errors } }).eq("id", run);
    const written = Number(result.leads || 0) + Number(result.businesses?.businesses || 0) + Number(result.conversations?.messages || 0);
    await logRun(trigger, ok, written, written, errors.join(" | ") || undefined);
    return { ok, ...result, errors };
}

/** Quando foi a última sincronização concluída. */
export async function lastComercialSync(): Promise<string | null> {
    const { data } = await supabase.from("marketing_sync_runs").select("finished_at").eq("resource_key", "comercial:sync").in("status", ["complete", "partial"]).order("finished_at", { ascending: false }).limit(1);
    return data?.[0]?.finished_at ?? null;
}

/** Números internos que não contam como lead (lista no banco + variável COMERCIAL_INTERNAL_PHONES). */
export async function internalPhoneKeys(): Promise<Set<string>> {
    const { data } = await supabase.from("crm_config").select("value").eq("key", "internal_phones").maybeSingle();
    const list = [...(Array.isArray(data?.value) ? data!.value : []), ...(process.env.COMERCIAL_INTERNAL_PHONES || "").split(","), ...DEFAULT_INTERNAL_PHONES];
    return new Set(list.map((p) => phoneKey(p)).filter((k): k is string => !!k));
}
