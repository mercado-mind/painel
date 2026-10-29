import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

export class MarketingMetaError extends Error {
  constructor(public code: number, public retryAfterSeconds = 0) {
    super(code === 17 || retryAfterSeconds ? "A Meta limitou temporariamente as consultas. Aguarde alguns minutos antes de atualizar." :
      code === 190 ? "A credencial da Meta expirou ou foi revogada. Renove a integração." :
      code === 10 || code === 200 ? "A credencial da Meta não tem permissão para consultar estes dados." : "Não foi possível consultar a Meta agora.");
  }
}

/** Shared by Ads, Instagram and CRM attribution. No immediate retries on throttling. */
export function createMarketingGraphClient(fetcher?: typeof fetch, now = Date.now) {
  const cache = new Map<string, { until: number; payload: any }>();
  const pending = new Map<string, Promise<any>>();
  const cooldown = new Map<string, number>();
  let queue = Promise.resolve();
  let nextRequestAt = 0;
  return async (path: string, token: string, params: Record<string, string> = {}, signal?: AbortSignal) => {
    const identity = createHash("sha256").update(token).digest("hex");
    const entries = Object.entries(params).map(([key, value]) => [key, key === "fields" ? value.split(",").sort().join(",") : value]).sort(([a], [b]) => a.localeCompare(b));
    const key = `${identity}:${path}:${JSON.stringify(entries)}`;
    for (const [id, item] of cache) if (item.until <= now()) cache.delete(id);
    const cached = cache.get(key);
    if (cached) return cached.payload;
    if ((cooldown.get(identity) || 0) > now()) throw new MarketingMetaError(17, Math.ceil((cooldown.get(identity)! - now()) / 1000));
    if (pending.has(key)) return pending.get(key)!;
    const request = (async () => {
      const slot = queue.then(async () => {
        if (nextRequestAt > now()) await delay(nextRequestAt - now(), undefined, { signal });
        signal?.throwIfAborted();
        nextRequestAt = now() + 150;
      });
      queue = slot.catch(() => {});
      await slot;
      if ((cooldown.get(identity) || 0) > now()) throw new MarketingMetaError(17, 300);
      const url = new URL(`https://graph.facebook.com/v24.0/${path}`);
      url.search = new URLSearchParams(params).toString();
      const response = await (fetcher || fetch)(url, { headers: { Authorization: `Bearer ${token}` }, signal: signal || AbortSignal.timeout(12000) });
      const payload = await response.json();
      if (!response.ok || payload.error) {
        const code = Number(payload.error?.code || response.status);
        const limited = response.status === 429 || [4, 17, 32, 613, 80004].includes(code);
        const retry = limited ? Math.max(300, Number(response.headers.get("retry-after")) || 0) : 0;
        if (limited) {
          for (const [id, until] of cooldown) if (until <= now()) cooldown.delete(id);
          if (cooldown.size >= 100) cooldown.delete(cooldown.keys().next().value!);
          cooldown.set(identity, now() + retry * 1000);
        }
        throw new MarketingMetaError(code, retry);
      }
      if (cache.size >= 256) cache.delete(cache.keys().next().value!);
      cache.set(key, { until: now() + 300000, payload });
      return payload;
    })().finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  };
}
export const marketingGraph = createMarketingGraphClient();
