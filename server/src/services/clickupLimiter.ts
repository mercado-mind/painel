// Limitador das chamadas ao ClickUp (Kaue, 31/10: "às vezes aparece 'ClickUp respondeu 429'").
// O ClickUp aceita 100 requisições/min por token. Aqui: fila global com no máximo `porMinuto` (padrão 80) em 60 s,
// leituras iguais e simultâneas viram uma só, leitura repetida em poucos segundos sai do cache curto,
// e 429 é repetido sozinho esperando o reset informado pelo ClickUp (X-RateLimit-Reset).

export class ClickupOcupadoError extends Error {
  status = 503;
  constructor() { super("ClickUp ocupado, tentando de novo…"); }
}

type Opts = { porMinuto?: number; janelaMs?: number; cacheMs?: number; tentativas?: number; agora?: () => number; dormir?: (ms: number) => Promise<void> };
type Resposta = { ok: boolean; status: number; headers: { get(n: string): string | null }; json(): Promise<any> };

export function criarLimitador(executar: (path: string, init: RequestInit) => Promise<Resposta>, o: Opts = {}) {
  const porMinuto = o.porMinuto ?? 80, janela = o.janelaMs ?? 60_000, cacheMs = o.cacheMs ?? 4_000, tentativas = o.tentativas ?? 3;
  const agora = o.agora ?? Date.now, dormir = o.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const marcas: number[] = [];
  let fila: Promise<void> = Promise.resolve();
  const emVoo = new Map<string, Promise<any>>();
  const cache = new Map<string, { ate: number; v: any }>();
  let pausaAte = 0;

  // Reserva uma vaga na janela; as chamadas esperam em ordem (fila) em vez de estourar o limite.
  function vaga(): Promise<void> {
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
  }

  async function chamar(path: string, init: RequestInit): Promise<any> {
    for (let i = 0; ; i++) {
      await vaga();
      const res = await executar(path, init);
      if (res.status === 429) {
        const reset = Number(res.headers.get("x-ratelimit-reset") || 0) * 1000;
        const espera = Math.min(60_000, Math.max(1_000, reset ? reset - agora() : 2 ** i * 2_000));
        pausaAte = Math.max(pausaAte, agora() + espera);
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
    get usadas() { const t = agora(); return marcas.filter((m) => m > t - janela).length; },
  };
}
