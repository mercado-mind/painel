/**
 * "Acabou de chegar" da Operação SDR (worker, a cada 2 min): os leads das últimas 24 h ficam fora da lista do dia,
 * num bloco próprio com cronômetro até o primeiro contato. Passou de 24 h, o lead volta para a lista normal.
 * Leitura curta do DataCrazy: leads novos (1 chamada), conversas recentes (1 chamada) e as mensagens só de quem
 * ainda não recebeu contato (no máximo 8 por rodada). Grava em crm_leads (como o sync) e em crm_config › sdr_chegando.
 */
import { dcGet, findLeadId, internalPhoneKeys, listOf, messageRow, phoneKey, syncRecentLeads, COEX_INSTANCE_ID } from "./comercialSync";
import { readCfg, writeCfg } from "./comercialData";
import { SDR_KEYS, formRevenue, groupOf, isAbandoned, prettyRevenue } from "./comercialSdr";

export const NEW_WINDOW_H = 24;
const MAX_MSG_READS = 8;

export type Chegando = {
  leadId: string; name: string; createdAt: string; revenue: string; group: string; campaign: string | null; ad: string | null;
  convId: string | null; firstOutAt: string | null; firstInAt: string | null; checkedAt: string | null;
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
  let firstOutAt: string | null = null, firstInAt: string | null = null;
  for (const raw of messages) {
    const m = messageRow(raw, "", null); // mesma regra do sync: ignora nota interna e a mensagem automática do site
    if (!m || m.created_at < createdAt || m.auto_site) continue;
    if (m.inbound) { if (!firstInAt || m.created_at < firstInAt) firstInAt = m.created_at; } else if (!firstOutAt || m.created_at < firstOutAt) firstOutAt = m.created_at;
  }
  return { firstOutAt, firstInAt };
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
  const limit = new Date(now - NEW_WINDOW_H * 3600_000).toISOString();
  // Fora: quiz abandonado, telefone interno e lead interno (ex.: "BRIEFING HENRIQUE (interno)", tag Interno).
  const isInternal = (l: any) => /\binterno\b|briefing/i.test(String(l.name || "")) || (Array.isArray(l.tags) ? l.tags : []).some((t: any) => /^interno$/i.test(String(t?.name ?? t)));
  const leads = rows.filter((l: any) => l.created_at >= limit && !isAbandoned(l) && !isInternal(l) && (!l.phone_key || !internal.has(l.phone_key)));
  const items: Chegando[] = leads.map((l: any) => {
    const p = prevBy.get(String(l.id)), rev = formRevenue(l);
    return {
      leadId: String(l.id), name: String(l.name || "Sem nome").slice(0, 80), createdAt: l.created_at, revenue: rev ? prettyRevenue(rev) : l.revenue || "Não informado",
      group: groupOf(l), campaign: l.campaign ?? null, ad: l.ad ?? null,
      convId: p?.convId ?? null, firstOutAt: p?.firstOutAt ?? null, firstInAt: p?.firstInAt ?? null, checkedAt: p?.checkedAt ?? null, form: cardOf(l),
    };
  });
  // Conversas mais recentes do WhatsApp oficial: liga a conversa ao lead novo (pelo ID ou pelo telefone).
  const waiting = items.filter((i) => !i.firstOutAt);
  let reads = 0;
  if (waiting.length) {
    const ids = new Set(waiting.map((i) => i.leadId));
    const phones = new Map(leads.filter((l: any) => ids.has(String(l.id)) && l.phone_key).map((l: any) => [String(l.phone_key), String(l.id)]));
    const convs = listOf(await dcGet("conversations", { take: "50", skip: "0", "filter[instances]": COEX_INSTANCE_ID }, key, deadline));
    for (const c of convs) {
      const lead = findLeadId(c, ids) || phones.get(phoneKey(c.contactPhone ?? c.contactId ?? c.contact?.phone ?? c.contact?.contactId ?? c.contact?.id) || "") || null;
      const it = lead ? waiting.find((w) => w.leadId === lead) : null;
      if (it && !it.convId) it.convId = String(c.id);
    }
    for (const it of waiting.filter((w) => w.convId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, MAX_MSG_READS)) {
      try {
        const msgs = listOf(await dcGet(`conversations/${it.convId}/messages`, { take: "50", skip: "0" }, key, deadline));
        Object.assign(it, firstTouches(msgs, it.createdAt), { checkedAt: new Date(now).toISOString() }); reads++;
      } catch { /* tenta na próxima rodada */ }
    }
  }
  await writeCfg(SDR_KEYS.chegando, { at: new Date(now).toISOString(), items });
  return { ok: true, summary: `${items.length} chegaram em 24 h · ${items.filter((i) => !i.firstOutAt).length} sem contato · ${reads} conversas lidas` };
}
