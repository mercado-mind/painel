/**
 * Buscas de Marketing que chamam APIs externas (saldo da Meta, números da conta do Instagram).
 * No Vercel só enfileiram (marketingQueue); o worker do Railway executa.
 */
import { supabase } from "../config/supabase";
import { fetchMetaAccountFunds } from "./marketingFundsService";
import { marketingStore } from "./marketingStore";
import { instagramAccountStats, metaGraph } from "./marketingIncremental";
import type { Period } from "./marketingLeadsService";
import { enqueueMarketingFill, marketingQueueMode } from "../queues/marketingQueue";

const FUNDS_TTL_MS = 60 * 60_000;
export async function ensureFunds(force = false) {
  const saved = await marketingStore.snapshot(FUNDS_KEY);
  const stale = !saved || Date.now() - Date.parse(String(saved.fetchedAt)) > FUNDS_TTL_MS;
  const token = process.env.INST_API_KEY_KAUE?.trim();
  if (!stale && !force) return saved;
  if (marketingQueueMode()) { await enqueueMarketingFill({ kind: "funds", force }).catch((e: any) => console.error(`[MARKETING-QUEUE] Falha ao enfileirar: ${e?.message || e}`)); return saved; }
  if (!token) return saved;
  const run = await marketingStore.claim(FUNDS_KEY);
  if (!run) return saved;
  try {
    const payload = await fetchMetaAccountFunds(token, process.env.META_AD_ACCOUNT_ID?.trim(), metaGraph);
    await marketingStore.saveSnapshot(run, FUNDS_KEY, "funds", payload, payload.complete);
    return await marketingStore.snapshot(FUNDS_KEY);
  } catch { await marketingStore.fail(run).catch((e: any) => console.error(`[MARKETING-QUEUE] Falha ao enfileirar: ${e?.message || e}`)); return saved; }
}

// v2: invalida as cópias salvas antes da correção de 28/10.
export const FUNDS_KEY = "funds:accounts:v2";
const followerHistory = {
  async save(profileId: string, day: string, followers: number) {
    await supabase.from("marketing_instagram_followers").upsert({ profile_id: profileId, day, followers, fetched_at: new Date().toISOString() }, { onConflict: "profile_id,day" });
  },
  async read(profileId: string, since: string, until: string) {
    const { data } = await supabase.from("marketing_instagram_followers").select("day, followers").eq("profile_id", profileId).gte("day", since).lte("day", until).order("day");
    return (data || []).map((r: any) => ({ day: String(r.day), followers: Number(r.followers) }));
  },
};

/** Números da conta do Instagram por período, guardados no banco (hoje: 15 min; passado: 1 dia). */
export async function igAccount(period: Period, profiles: Array<{ id: string; username: string }>, force: boolean) {
  const token = process.env.ACESS_TOKEN_INST?.trim();
  const out: any[] = [];
  const today = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  const ttl = period.until >= today ? 15 * 60_000 : 24 * 3_600_000;
  for (const profile of profiles) {
    const key = `ig-account:v2:${profile.id}:${period.since}:${period.until}`;
    try {
      const saved = await marketingStore.snapshot(key);
      const fresh = saved && Date.now() - Date.parse(String(saved.fetchedAt)) < ttl;
      if (fresh && !force) { if (saved) out.push({ ...(saved.payload as object), username: profile.username }); continue; }
      if (marketingQueueMode()) {
        await enqueueMarketingFill({ kind: "igaccount", since: period.since, until: period.until, force }).catch((e: any) => console.error(`[MARKETING-QUEUE] Falha ao enfileirar: ${e?.message || e}`));
        if (saved) out.push({ ...(saved.payload as object), username: profile.username });
        continue;
      }
      if (!token) { if (saved) out.push({ ...(saved.payload as object), username: profile.username }); continue; }
      const run = await marketingStore.claim(key);
      if (!run) { if (saved) out.push({ ...(saved.payload as object), username: profile.username }); continue; }
      const stats = await instagramAccountStats(profile.id, token, period, followerHistory);
      await marketingStore.saveSnapshot(run, key, "overview", { profileId: profile.id, ...stats }, true, period);
      out.push({ profileId: profile.id, username: profile.username, ...stats });
    } catch { /* mantém o que tiver */ }
  }
  return out;
}

