// Limitador das chamadas ao ClickUp (Kaue, 31/10: "às vezes aparece 'ClickUp respondeu 429'").
// O ClickUp aceita 100 requisições/min por token. Aqui: fila global com no máximo `porMinuto` (padrão 80) em 60 s,
// leituras iguais e simultâneas viram uma só, leitura repetida em poucos segundos sai do cache curto,
// e 429 é repetido sozinho esperando o reset informado pelo ClickUp (X-RateLimit-Reset).

export class ClickupOcupadoError extends Error {
  status = 503;
  constructor() { super("ClickUp ocupado, tentando de novo…"); }
}

type Opts = { portao?: Portao; porMinuto?: number; janelaMs?: number; cacheMs?: number; tentativas?: number; agora?: () => number; dormir?: (ms: number) => Promise<void> };
type Resposta = { ok: boolean; status: number; headers: { get(n: string): string | null }; json(): Promise<any> };
export type Portao = { vaga(): Promise<void>; pausar(ate: number): void; usadas(): number };

// Portão de vagas (janela deslizante): as chamadas esperam em ordem em vez de estourar o limite.
export function criarPortao(o: { porMinuto?: number; janelaMs?: number; agora?: () => number; dormir?: (ms: number) => Promise<void> } = {}): Portao {
  const porMinuto = o.porMinuto ?? 80, janela = o.janelaMs ?? 60_000;
  const agora = o.agora ?? Date.now, dormir = o.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const marcas: number[] = [];
  let fila: Promise<void> = Promise.resolve();
  let pausaAte = 0;
  return {
    vaga() {
      const minha = fila.then(async () => {
        for (;;) {
          const t = agora();
          while (marcas.length && marcas[0] <= t - janela) marcas.shift();
          const espera = Math.max(pausaAte - t, marcas.length >= porMinuto ? marcas[0] + janela - t : 0);
          if (espera <= 0) { marcas.push(t); return; }
          await dormir(Math.min(espera, 5_000));
        }
      });
      fila = minha.catch(() => undefined);
      return minha;
    },
    pausar(ate: number) { pausaAte = Math.max(pausaAte, ate); },
    usadas() { const t = agora(); return marcas.filter((m) => m > t - janela).length; },
  };
}

/**
 * Cota do ClickUp dividida entre TODOS os serviços (painel, robô, workers): o limite é 100 req/min por token
 * (planos Free/Unlimited/Business; https://developer.clickup.com/docs/rate-limits) e cada serviço tinha o seu
 * próprio portão de 80/min — juntos passavam de 100 e o robô levava 429. Aqui: janela de 1 minuto no Redis,
 * igual para todos, mais a pausa global quando o ClickUp devolve 429. Sem Redis, segue só o portão local.
 */
export type CotaGlobal = { reservar(): Promise<number>; pausarAte(ms: number): Promise<void> };
export function criarCotaRedis(redis: { eval(...args: any[]): Promise<any>; set(...args: any[]): Promise<any> }, porMinuto: number, agora: () => number = Date.now): CotaGlobal {
  // Devolve 0 se reservou; senão, quantos ms esperar.
  const SCRIPT = `
local pausa = tonumber(redis.call("get", KEYS[2]) or "0")
local agora = tonumber(ARGV[1])
if pausa > agora then return pausa - agora end
local n = redis.call("incr", KEYS[1])
if n == 1 then redis.call("pexpire", KEYS[1], 120000) end
if n > tonumber(ARGV[2]) then return tonumber(ARGV[3]) - agora end
return 0`;
  return {
    async reservar() {
      const t = agora();
      const janela = Math.floor(t / 60_000);
      const espera = Number(await redis.eval(SCRIPT, 2, `clickup:cota:${janela}`, "clickup:cota:pausa", t, porMinuto, (janela + 1) * 60_000));
      return Number.isFinite(espera) && espera > 0 ? espera + Math.round(Math.random() * 500) : 0;
    },
    async pausarAte(ms: number) {
      await redis.set("clickup:cota:pausa", String(ms), "PX", Math.max(1, ms - agora()) + 1_000);
    },
  };
}

let cotaGlobal: CotaGlobal | null = null;
let cotaCarregada = false;
async function cota(): Promise<CotaGlobal | null> {
  if (cotaCarregada) return cotaGlobal;
  cotaCarregada = true;
  if (!process.env.REDIS_HOST || process.env.CLICKUP_COTA_GLOBAL === "off") return (cotaGlobal = null); // testes e ambiente sem Redis
  try {
    const { redis } = await import("../config/redis");
    cotaGlobal = criarCotaRedis(redis as any, Number(process.env.CLICKUP_GLOBAL_POR_MINUTO || 90));
  } catch { cotaGlobal = null; }
  return cotaGlobal;
}

function comCotaGlobal(local: Portao, dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Portao {
  return {
    async vaga() {
      await local.vaga();
      const c = await cota();
      if (!c) return;
      for (let i = 0; i < 40; i++) {
        let espera = 0;
        try {
          espera = await Promise.race([c.reservar(), new Promise<number>((_, rej) => setTimeout(() => rej(new Error("timeout")), 2_000))]);
        } catch { return; } // Redis fora ou lento: não trava o ClickUp
        if (espera <= 0) return;
        await dormir(Math.min(espera, 15_000));
      }
    },
    pausar(ate: number) {
      local.pausar(ate);
      void cota().then((c) => c?.pausarAte(ate)).catch(() => undefined);
    },
    usadas: () => local.usadas(),
  };
}

// Portão único do processo + cota global do Redis: todos os serviços que usam a chave do ClickUp dividem as mesmas vagas.
export const portaoClickup = comCotaGlobal(criarPortao({ porMinuto: Number(process.env.CENTRAL_CLICKUP_POR_MINUTO || 80) }));

export function criarLimitador(executar: (path: string, init: RequestInit) => Promise<Resposta>, o: Opts = {}) {
  const porMinuto = o.porMinuto ?? 80, janela = o.janelaMs ?? 60_000, cacheMs = o.cacheMs ?? 4_000, tentativas = o.tentativas ?? 3;
  const agora = o.agora ?? Date.now, dormir = o.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const portao = o.portao ?? criarPortao({ porMinuto, janelaMs: janela, agora, dormir });
  const emVoo = new Map<string, Promise<any>>();
  const cache = new Map<string, { ate: number; v: any }>();

  async function chamar(path: string, init: RequestInit): Promise<any> {
    for (let i = 0; ; i++) {
      await portao.vaga();
      const res = await executar(path, init);
      if (res.status === 429) {
        const reset = Number(res.headers.get("x-ratelimit-reset") || 0) * 1000;
        const espera = Math.min(60_000, Math.max(1_000, reset ? reset - agora() : 2 ** i * 2_000));
        portao.pausar(agora() + espera);
        if (i + 1 >= tentativas) throw new ClickupOcupadoError();
        await dormir(espera);
        continue;
      }
      if (!res.ok) throw new Error(`ClickUp respondeu ${res.status}.`);
      return res.json();
    }
  }

  return {
    async pedir(path: string, init: RequestInit = {}): Promise<any> {
      const metodo = (init.method || "GET").toUpperCase();
      if (metodo !== "GET") { cache.clear(); return chamar(path, init); }
      const hit = cache.get(path);
      if (hit && hit.ate > agora()) return hit.v;
      const voo = emVoo.get(path);
      if (voo) return voo;
      const p = chamar(path, init).then((v) => { cache.set(path, { ate: agora() + cacheMs, v }); if (cache.size > 300) cache.delete(cache.keys().next().value as string); return v; })
        .finally(() => emVoo.delete(path));
      emVoo.set(path, p);
      return p;
    },
    limparCache() { cache.clear(); },
    get usadas() { return portao.usadas(); },
  };
}
