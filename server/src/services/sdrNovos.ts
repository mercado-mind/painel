/**
 * "Acabou de chegar" da Operação SDR (worker, a cada 2 min): os leads das últimas 24 h ficam fora da lista do dia,
 * num bloco próprio com cronômetro até o primeiro contato. Passou de 24 h, o lead volta para a lista normal.
 * Leitura curta do DataCrazy: leads novos (1 chamada), conversas recentes (1 chamada) e as mensagens só de quem
 * ainda não recebeu contato (no máximo 8 por rodada). Grava em crm_leads (como o sync) e em crm_config › sdr_chegando.
 */
import { dcGet, findLeadId, internalPhoneKeys, leadRow, listOf, messageRow, normalizeBusiness, phoneKey, syncRecentLeads, syncConversations, COEX_INSTANCE_ID } from "./comercialSync";
import { readCfg, writeCfg } from "./comercialData";
import { SDR_KEYS, formRevenue, groupOf, isAbandoned, isInternalLead, prettyRevenue } from "./comercialSdr";
import { supabase } from "../config/supabase";
import { cacheMessages } from "./sdrMonitor";
import { bumpPulse } from "./sdrLead";

export const NEW_WINDOW_H = 24;
const STAGE_NOVO_LEAD = "517ea189-0e1d-4ac9-9075-a4ee491e4bf8";
const MAX_MSG_READS = 8;

export type Chegando = {
  leadId: string; name: string; createdAt: string; revenue: string; group: string; campaign: string | null; ad: string | null;
  convId: string | null; firstOutAt: string | null; firstInAt: string | null; checkedAt: string | null;
  /** Quando o template/resposta automática saiu (não é contato do Henrique). */
  templateAt?: string | null;
  /** Última mensagem do lead (o botão que ele tocou ou o texto) e contagens, para a lista mostrar o que cada um respondeu. */
  lastIn?: { at: string; text: string } | null; lastOut?: { at: string; text: string } | null; inCount?: number; outCount?: number;
  form: { label: string; value: string }[];
};
/** Campos do formulário que entram no cartão de 30 s (sem contato nem documento). */
const CARD_FIELDS = /faturamento|marketplace|modelo|delegar|delegaria|contratou|empresa antes|nicho|categoria|objetivo/i;
const cardOf = (l: any) => (Array.isArray(l?.commercial) ? l.commercial : [])
  .filter((f: any) => CARD_FIELDS.test(String(f?.label || "")) && String(f?.value || "").trim())
  .slice(0, 6).map((f: any) => ({ label: String(f.label).slice(0, 60), value: String(f.value).replace(/_/g, " ").slice(0, 80) }));
export type ChegandoState = { at: string; items: Chegando[] };

/** Primeira mensagem nossa e primeira do lead depois que ele chegou (as mensagens vêm da mais nova para a mais antiga). */
export function firstTouches(messages: any[], createdAt: string) {
  // firstOutAt = primeiro contato HUMANO (Henrique). O template/resposta automática do quiz vai em templateAt e não conta como contato.
  let firstOutAt: string | null = null, firstInAt: string | null = null, templateAt: string | null = null;
  for (const raw of messages) {
    const m = messageRow(raw, "", null); // mesma regra do sync: ignora nota interna e a mensagem automática do site
    if (!m || m.created_at < createdAt || m.auto_site) continue;
    if (m.inbound) { if (!firstInAt || m.created_at < firstInAt) firstInAt = m.created_at; }
    else if (m.auto_msg) { if (!templateAt || m.created_at < templateAt) templateAt = m.created_at; }
    else if (!firstOutAt || m.created_at < firstOutAt) firstOutAt = m.created_at;
  }
  return { firstOutAt, firstInAt, templateAt };
}

/** Última mensagem de cada lado desde que o lead chegou (as mensagens vêm da mais nova para a mais antiga). */
export function lastTouches(messages: any[], createdAt: string) {
  let lastIn: Chegando["lastIn"] = null, lastOut: Chegando["lastOut"] = null, inCount = 0, outCount = 0;
  for (const raw of messages) {
    const m = messageRow(raw, "", null);
    if (!m || m.created_at < createdAt || m.auto_site) continue;
    const text = String(raw?.body ?? raw?.text ?? "").trim().slice(0, 300) || ((raw?.attachments || []).some((a: any) => /audio/i.test(String(a?.type || a?.mimeType || ""))) ? "🎙 áudio" : "[anexo]");
    if (m.inbound) { inCount++; if (!lastIn) lastIn = { at: m.created_at, text }; } else { outCount++; if (!lastOut) lastOut = { at: m.created_at, text }; }
  }
  return { lastIn, lastOut, inCount, outCount };
}

export async function runSdrNovos(now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return { ok: false, summary: "sem chave do DataCrazy" };
  const deadline = now + 90_000;
  const since = new Date(now - (NEW_WINDOW_H + 2) * 3600_000).toISOString();
  const prev = await readCfg<ChegandoState>(SDR_KEYS.chegando, { at: "", items: [] });
  const prevBy = new Map(prev.items.map((i) => [i.leadId, i]));
  const internal = await internalPhoneKeys();
  const rows = await syncRecentLeads(key, since, deadline);
  // Respostas (suas e do lead) de QUALQUER lead aparecem em até ~30 s: relê as conversas mais recentes que mudaram.
  let convInfo = "";
  try { const d: Record<string, unknown> = {}; const r = await syncConversations(key, d, true); convInfo = ` · conversas atualizadas ${r.conversations}`; } catch (e: any) { convInfo = ` · conversas: erro ${String(e?.message || e).slice(0, 80)}`; }
  const limit = new Date(now - NEW_WINDOW_H * 3600_000).toISOString();
  // Quem já era lead e preencheu o quiz de novo ganha um negócio novo em NOVO LEAD: conta como chegada (hora = a do negócio).
  let repeatInfo = "";
  try {
    const have = new Set(rows.map((r: any) => String(r.id)));
    const newest = new Map<string, string>();
    // O filtro por etapa não funciona nesta rota do DataCrazy (volta vazio): lê o começo e o fim da lista de negócios
    // (a ordem pode ser da mais antiga ou da mais nova) e filtra a etapa aqui.
    const { count } = await supabase.from("crm_businesses").select("id", { count: "exact", head: true });
    const tailSkip = Math.max(0, (count || 0) - 60);
    const seen = new Map<string, ReturnType<typeof normalizeBusiness>>();
    for (const skip of [0, tailSkip]) {
      for (let off = skip, n = 0; n < 4; n++, off += 100) {
        const page = listOf(await dcGet("businesses", { take: "100", skip: String(off) }, key, deadline));
        for (const r of page) if (r?.id) seen.set(String(r.id), normalizeBusiness(r));
        if (page.length < 100 || skip === 0) break;
      }
    }
    const listed = [...seen.values()].filter((b) => b.stage_id === STAGE_NOVO_LEAD);
    const stamps = listed.map((b) => b.last_moved_at || "").sort();
    repeatInfo = `total ${seen.size} · na etapa ${listed.length} · de ${stamps[0] || "-"} a ${stamps[stamps.length - 1] || "-"} · `;
    for (const b of listed) {
      if (b.stage_id !== STAGE_NOVO_LEAD || b.status !== "in_process" || !b.lead_id || !b.last_moved_at || b.last_moved_at < limit || have.has(b.lead_id)) continue;
      if (!newest.get(b.lead_id) || b.last_moved_at > newest.get(b.lead_id)!) newest.set(b.lead_id, b.last_moved_at);
    }
    repeatInfo += `negócios novos: ${newest.size}`;
    for (const [leadId, at] of [...newest].slice(0, 4)) {
      const raw = await dcGet(`leads/${leadId}`, {}, key, deadline);
      const row = leadRow(raw?.data ?? raw);
      if (row) rows.push({ ...row, created_at: at }); // só em memória: o espelho de leads não muda
      else repeatInfo += ` · lead ${leadId.slice(0, 8)} sem leitura`;
    }
  } catch (e: any) { repeatInfo = `erro: ${String(e?.message || e).slice(0, 160)}`; /* segue só com os leads novos */ }
  // Fora: quiz abandonado, telefone interno e lead interno (ex.: "BRIEFING HENRIQUE (interno)", tag Interno).
  const leads = rows.filter((l: any) => l.created_at >= limit && !isAbandoned(l) && !isInternalLead(l) && (!l.phone_key || !internal.has(l.phone_key)));
  // Diagnóstico: por que cada chegada recente ficou de fora (aparece em crm_config › sdr_chegando › dropped).
  const dropped = rows.filter((l: any) => l.created_at >= limit && !leads.includes(l)).slice(0, 10)
    .map((l: any) => ({ name: l.name, why: isAbandoned(l) ? "quiz abandonado" : isInternalLead(l) ? "lead interno/teste" : "telefone interno" }));
  const items: Chegando[] = leads.map((l: any) => {
    const p0 = prevBy.get(String(l.id)), p = p0 && p0.createdAt === l.created_at ? p0 : undefined, rev = formRevenue(l); // nova chegada do mesmo lead zera o contato anterior
    return {
      leadId: String(l.id), name: String(l.name || "Sem nome").slice(0, 80), createdAt: l.created_at, revenue: rev ? prettyRevenue(rev) : l.revenue || "Não informado",
      group: groupOf(l), campaign: l.campaign ?? null, ad: l.ad ?? null,
      convId: p?.convId ?? null, firstOutAt: p?.firstOutAt ?? null, firstInAt: p?.firstInAt ?? null, templateAt: p?.templateAt ?? null, checkedAt: p?.checkedAt ?? null, form: cardOf(l),
      lastIn: p?.lastIn ?? null, lastOut: p?.lastOut ?? null, inCount: p?.inCount ?? 0, outCount: p?.outCount ?? 0,
    };
  });
  // Conversas mais recentes do WhatsApp oficial: liga a conversa ao lead novo (pelo ID ou pelo telefone).
  const unlinked = items.filter((i) => !i.convId);
  let reads = 0;
  if (unlinked.length) {
    const ids = new Set(unlinked.map((i) => i.leadId));
    const phones = new Map(leads.filter((l: any) => ids.has(String(l.id)) && l.phone_key).map((l: any) => [String(l.phone_key), String(l.id)]));
    const convs = listOf(await dcGet("conversations", { take: "50", skip: "0", "filter[instances]": COEX_INSTANCE_ID }, key, deadline));
    for (const c of convs) {
      const lead = findLeadId(c, ids) || phones.get(phoneKey(c.contactPhone ?? c.contactId ?? c.contact?.phone ?? c.contact?.contactId ?? c.contact?.id) || "") || null;
      const it = lead ? unlinked.find((w) => w.leadId === lead) : null;
      if (it && !it.convId) it.convId = String(c.id);
    }
  }
  // Lê as mensagens de quem tem conversa: primeiro quem nunca foi lido, depois quem foi lido há mais tempo (no máximo 8 por rodada).
  const readable = items.filter((i) => i.convId).sort((a, b) => (a.checkedAt || "").localeCompare(b.checkedAt || "") || b.createdAt.localeCompare(a.createdAt)).slice(0, MAX_MSG_READS);
  for (const it of readable) {
    try {
      const msgs = listOf(await dcGet(`conversations/${it.convId}/messages`, { take: "50", skip: "0" }, key, deadline));
      Object.assign(it, firstTouches(msgs, it.createdAt), lastTouches(msgs, it.createdAt), { checkedAt: new Date(now).toISOString() }); reads++;
      await cacheMessages(it.leadId, msgs).catch(() => undefined);
    } catch { /* tenta na próxima rodada */ }
  }
  await writeCfg(SDR_KEYS.chegando, { at: new Date(now).toISOString(), items, dropped, rowsSeen: rows.length, repeatInfo });
  await bumpPulse("novos").catch(() => undefined); // a tela confere o pulso a cada 4 s e recarrega na hora
  return { ok: true, summary: `${items.length} chegaram em 24 h · ${items.filter((i) => !i.firstOutAt).length} sem contato · ${reads} conversas lidas${convInfo}` };
}
