// Áudio em alta do Instagram para os Reels (card 17tqamf70zv, Kaue, 14/11/2026).
//
// Fato da doc da Meta (Instagram Audio API, conferido em 14/11): GET /ig_audio devolve id, título, artista, duração, capa e
// link de prévia; sem search_query devolve a lista "em alta" na ordem da Meta. NÃO existe métrica de alcance nem de quantos
// Reels usam o áudio. Por isso a ordem aqui é a posição na lista da Meta e a tendência vem do nosso histórico de coletas.
//
// Cuidado com limite de requisições (Kaue, após o estouro do Comercial). O painel roda em várias instâncias (Vercel), então
// as travas que importam ficam no próprio evento "[Cache] Áudios em alta" (lista Sistema, sem tabela nova):
// - a lista vem do cache, válido por 6 h; nada de chamada à Meta por card aberto; a leitura do evento fica 60 s em memória;
// - antes de chamar a Meta, a instância RESERVA a vez no evento (gravação com versao_esperada): só quem gravou a reserva
//   chama; quem perdeu usa o cache (lista) ou recebe 429 (busca). A reserva carrega as marcas do último minuto
//   (no máximo META_POR_MIN chamadas) e respeita a pausa global. Assim nenhuma chamada sai em paralelo, nem entre instâncias;
// - erro que não é limite ou lista vazia: nova tentativa só depois de 15 min (nunca uma chamada por card aberto);
// - uma chamada por vez em cada instância (fila serial) e as duas listas em sequência, nunca em paralelo;
// - busca por texto: mínimo 3 letras, guardada 6 h (a tela ainda espera 700 ms de digitação antes de pedir);
// - limite da Meta (HTTP 429 ou códigos 4/17/32/613/80002): 1 nova tentativa depois de 5 s; se repetir, pausa de 15 min para
//   todos e a tela segue com o cache antigo. Uso da app acima de 80% (X-App-Usage / X-Business-Use-Case-Usage): pausa de 30 min;
// - toda resposta diz quantas chamadas à Meta aquela ação fez (chamadasMeta), para o relatório de homologação.

export type TipoAudio = "music" | "original_sound";
export type Audio = { id: string; titulo: string; artista: string; duracaoS: number | null; capa: string | null; previa: string | null; linkInstagram: string | null; tipo: TipoAudio };
export type AudioRanqueado = Audio & { posicao: number; tendencia: "novo" | "subindo" | "caindo" | "estavel"; variacao: number; diasEmAlta: number };
type Historico = Record<string, { desde: number; posicoes: Array<[number, number]> }>;
export type CacheAudios = { atualizadoEm: number; listas: Partial<Record<TipoAudio, Audio[]>>; historico: Historico; buscas: Record<string, { em: number; itens: Audio[] }>;
  marcas: number[]; pausaAte: number; reservaAte: number; erro?: string | null };

export const NOME_CACHE = "[Cache] Áudios em alta";
export const TAG_CACHE = "central-audios";
export const VALIDADE_MS = 6 * 3600_000;
const MEMORIA_MS = 60_000;
export const META_POR_MIN = 6;
export const PAUSA_LIMITE_MS = 15 * 60_000;
export const PAUSA_USO_MS = 30 * 60_000;
export const RESERVA_MS = 45_000; // a vez reservada vale até a ação acabar (2 chamadas + espera de 5 s cabem com folga)
export const NOVA_TENTATIVA_MS = 15 * 60_000;
const ESPERA_RETRY_MS = 5_000;
const MAX_BUSCAS_GUARDADAS = 12;
const MAX_HISTORICO = 8;
const MAX_POR_LISTA = 25;
const MAX_POR_BUSCA = 15;
export const MAX_BYTES_CACHE = 25_000; // o evento passa pela auditoria (antes e depois) a cada gravação
export const ESTILOS = ["motivacional", "lofi", "piano", "eletrônica", "funk", "trap", "acústico", "épico"] as const;

type Fetcher = (path: string, init?: RequestInit) => Promise<any>;
export type RespostaMeta = { body: any; usoPct: number };
export type MetaGet = (path: string, params: Record<string, string>) => Promise<RespostaMeta>;
type Ctx = { fetcher: Fetcher; metaGet: MetaGet; sistema: string; agora?: () => number; dormir?: (ms: number) => Promise<void> };

export class LimiteAudioError extends Error {
  status = 429;
  constructor(msg: string) { super(msg); }
}
export class MetaLimiteError extends Error {
  status = 429;
  constructor(msg: string) { super(msg); }
}

// ---- Chamada à Meta ----
const LIMITE_META = new Set([4, 17, 32, 613, 80002]);
export function ehLimiteMeta(status: number, body: any) {
  return status === 429 || LIMITE_META.has(Number(body?.error?.code));
}
// Maior porcentagem informada nos cabeçalhos de uso da Meta (0 a 100).
export function usoDosCabecalhos(h: { get(n: string): string | null }) {
  let max = 0;
  const olhar = (v: any) => { if (v && typeof v === "object") for (const x of Object.values(v)) typeof x === "number" ? (max = Math.max(max, x)) : olhar(x); };
  for (const nome of ["x-app-usage", "x-business-use-case-usage"]) { try { olhar(JSON.parse(h.get(nome) || "null")); } catch { /* sem cabeçalho */ } }
  return max;
}
export function criarMetaGet(token: () => string, f: typeof fetch = fetch): MetaGet {
  return async (path, params) => {
    const url = new URL(`https://graph.facebook.com/v23.0/${path}`);
    url.search = new URLSearchParams(params).toString();
    const res = await f(url, { headers: { Authorization: `Bearer ${token()}` }, signal: AbortSignal.timeout(15000) });
    const body = await res.json().catch(() => ({}));
    if (ehLimiteMeta(res.status, body)) throw new MetaLimiteError(`Meta: limite de chamadas (${body?.error?.code || res.status}).`);
    if (!res.ok || body?.error) throw new Error(`Meta: ${String(body?.error?.message || res.status).slice(0, 200)}`);
    return { body, usoPct: usoDosCabecalhos(res.headers) };
  };
}

let filaMeta: Promise<unknown> = Promise.resolve();
let naFila = 0;
export const MAX_NA_FILA = 2;
// Só depois de reservar a vez no evento (reservar): fila serial da instância, retry só em limite e registro de pausa e uso.
export async function chamarMeta(ctx: Ctx, estado: CacheAudios, conta: { n: number }, path: string, params: Record<string, string>) {
  const relogio = ctx.agora ?? Date.now;
  const dormir = ctx.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  if (naFila >= MAX_NA_FILA) throw new LimiteAudioError("Outra busca está em andamento. Tente de novo em alguns segundos.");
  naFila++;
  const minha = filaMeta.then(async () => {
    for (let i = 0; ; i++) {
      conta.n++;
      if (i > 0) estado.marcas.push(relogio()); // a 1ª chamada já entrou nas marcas pela reserva
      try {
        const r = await ctx.metaGet(path, params);
        if (r.usoPct >= 80) estado.pausaAte = Math.max(estado.pausaAte, relogio() + PAUSA_USO_MS);
        return r.body;
      } catch (e) {
        if (!(e instanceof MetaLimiteError)) throw e;
        if (i >= 1) { estado.pausaAte = relogio() + PAUSA_LIMITE_MS; throw e; }
        await dormir(ESPERA_RETRY_MS);
      }
    }
  }).finally(() => { naFila--; });
  filaMeta = minha.catch(() => undefined);
  return minha;
}
const horaSP = (ms: number) => new Date(ms - 3 * 3600_000).toISOString().slice(11, 16);

// ---- Normalização do que a Meta devolve ----
const texto = (v: unknown, max = 200) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const urlHttps = (v: unknown, hosts?: RegExp) => {
  const s = String(v || "");
  if (!/^https:\/\/[^\s"'<>]+$/.test(s) || s.length >= 2000) return null;
  if (!hosts) return s;
  try { return hosts.test(new URL(s).hostname) ? s : null; } catch { return null; }
};
// O cache fica num evento editável: link do áudio só do Instagram e capa só dos CDNs da Meta (revisão de segurança, 16/11).
const HOST_IG = /^([a-z0-9-]+\.)*instagram\.com$/i, HOST_CDN = /^([a-z0-9-]+\.)*(cdninstagram\.com|fbcdn\.net)$/i;
export function normalizarAudio(a: any, tipo: TipoAudio): Audio | null {
  const id = String(a?.audio_id ?? a?.id ?? "");
  if (!/^\d{3,30}$/.test(id)) return null;
  const ms = Number(a?.duration_in_ms);
  return { id, tipo, titulo: texto(a?.title, 120) || "(sem título)", artista: texto(a?.display_artist || a?.ig_username, 80), duracaoS: Number.isFinite(ms) && ms > 0 ? Math.round(ms / 1000) : null,
    capa: urlHttps(a?.cover_artwork_thumbnail_uri || a?.cover_artwork_thumbnail_url || a?.profile_picture_url, HOST_CDN), previa: urlHttps(a?.download_url), linkInstagram: urlHttps(a?.on_platform_audio_preview_link, HOST_IG) };
}
// A resposta real (N0 de 14/11) vem em "audio"; a doc mostra "data": aceita os dois.
const lista = (body: any, tipo: TipoAudio, max: number) => (Array.isArray(body?.audio) ? body.audio : Array.isArray(body?.data) ? body.data : []).map((a: any) => normalizarAudio(a, tipo)).filter(Boolean).slice(0, max) as Audio[];
const doCache = (a: any, t: TipoAudio) => normalizarAudio({ audio_id: a?.id, title: a?.titulo, display_artist: a?.artista, duration_in_ms: (a?.duracaoS || 0) * 1000, cover_artwork_thumbnail_uri: a?.capa, download_url: a?.previa, on_platform_audio_preview_link: a?.linkInstagram }, t);

// ---- Ranking: posição da Meta + tendência pelo nosso histórico ----
export function registrarColeta(hist: Historico, itens: Audio[], agora: number, tipo: TipoAudio): Historico {
  const novo: Historico = {};
  itens.forEach((a, i) => {
    const k = `${tipo}:${a.id}`, h = hist[k];
    novo[k] = { desde: h?.desde ?? agora, posicoes: [...(h?.posicoes || []), [agora, i + 1] as [number, number]].slice(-MAX_HISTORICO) };
  });
  return novo; // quem saiu da lista sai do histórico: voltar depois conta como "novo"
}
export function ranquear(itens: Audio[], hist: Historico, agora: number, tipo: TipoAudio): AudioRanqueado[] {
  return itens.map((a, i) => {
    const h = hist[`${tipo}:${a.id}`], p = h?.posicoes || [];
    const anterior = p.length >= 2 ? p[p.length - 2][1] : null;
    const variacao = anterior === null ? 0 : anterior - (i + 1);
    const tendencia = anterior === null ? "novo" : variacao > 0 ? "subindo" : variacao < 0 ? "caindo" : "estavel";
    return { ...a, posicao: i + 1, tendencia, variacao, diasEmAlta: Math.max(0, Math.floor((agora - (h?.desde ?? agora)) / 86_400_000)) };
  });
}

// ---- Cache persistente (evento da lista Sistema) ----
let memoria: { ate: number; evento: any; dados: CacheAudios } | null = null;
let atualizando: Promise<CacheAudios> | null = null;
export function limparMemoriaAudios() { memoria = null; atualizando = null; filaMeta = Promise.resolve(); naFila = 0; }
export function lerCache(desc: string): CacheAudios {
  let j: any = {};
  try { j = JSON.parse(String(desc || "").match(/\{[\s\S]*\}/)?.[0] || "{}"); } catch { /* vazio */ }
  const listas: CacheAudios["listas"] = {};
  for (const t of ["music", "original_sound"] as TipoAudio[]) if (Array.isArray(j?.listas?.[t])) listas[t] = j.listas[t].map((a: any) => doCache(a, t)).filter(Boolean);
  const buscas: CacheAudios["buscas"] = {};
  for (const [k, v] of Object.entries(j?.buscas || {})) {
    const t: TipoAudio = k.startsWith("original_sound|") ? "original_sound" : "music";
    if (Array.isArray((v as any)?.itens) && Number((v as any)?.em)) buscas[k] = { em: Number((v as any).em), itens: (v as any).itens.map((a: any) => doCache(a, t)).filter(Boolean) };
  }
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return { atualizadoEm: num(j?.atualizadoEm), listas, historico: j?.historico && typeof j.historico === "object" && !Array.isArray(j.historico) ? j.historico : {}, buscas,
    marcas: Array.isArray(j?.marcas) ? j.marcas.map(num).filter(Boolean).slice(-20) : [], pausaAte: num(j?.pausaAte), reservaAte: num(j?.reservaAte), erro: typeof j?.erro === "string" ? j.erro : null };
}
// Corta buscas antigas até caber (o evento passa pela auditoria a cada gravação: nada de centenas de KB).
export function caber(d: CacheAudios): string {
  const c: CacheAudios = { ...d, buscas: { ...d.buscas } };
  let s = JSON.stringify(c);
  const chaves = Object.entries(c.buscas).sort((a, b) => a[1].em - b[1].em).map(([k]) => k);
  while (s.length > MAX_BYTES_CACHE && chaves.length) { delete c.buscas[chaves.shift()!]; s = JSON.stringify(c); }
  return s;
}
async function eventoCache(ctx: Ctx) {
  const r = await ctx.fetcher(`/list/${ctx.sistema}/task?tags[]=${TAG_CACHE}`);
  // Se duas instâncias criaram o evento ao mesmo tempo, todas usam o mesmo: o de menor id.
  return (r?.tasks || []).filter((t: any) => t.name === NOME_CACHE).sort((a: any, b: any) => String(a.id).localeCompare(String(b.id)))[0] || null;
}
async function carregar(ctx: Ctx, agora: number, fresco = false) {
  if (!fresco && memoria && memoria.ate > agora) return memoria;
  const evento = await eventoCache(ctx);
  memoria = { ate: agora + MEMORIA_MS, evento, dados: lerCache(String(evento?.description || "")) };
  return memoria;
}
// Grava só se mudou, com a versão lida (trava otimista). Conflito (outra instância gravou antes): relê, junta marcas,
// pausa e buscas e tenta uma vez mais. Falhou de novo: só esquece a memória, sem derrubar a tela.
export function juntar(nosso: CacheAudios, deles: CacheAudios): CacheAudios {
  const maisNovo = nosso.atualizadoEm >= deles.atualizadoEm ? nosso : deles;
  return { ...maisNovo, marcas: [...new Set([...deles.marcas, ...nosso.marcas])].sort((a, b) => a - b).slice(-20), pausaAte: Math.max(nosso.pausaAte, deles.pausaAte),
    buscas: { ...deles.buscas, ...nosso.buscas }, reservaAte: nosso.reservaAte };
}
async function gravar(ctx: Ctx, evento: any, dados: CacheAudios, agora: number) {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const description = caber(dados);
    if (evento && String(evento.description || "") === description) return;
    try {
      let e = evento;
      if (evento) e = (await ctx.fetcher(`/task/${evento.id}`, { method: "PUT", body: JSON.stringify({ description, versao_esperada: evento.versao }) })) || evento;
      else e = await ctx.fetcher(`/list/${ctx.sistema}/task`, { method: "POST", body: JSON.stringify({ name: NOME_CACHE, description, tags: [TAG_CACHE] }) });
      memoria = { ate: agora + MEMORIA_MS, evento: { ...evento, ...(e || {}), description }, dados: lerCache(description) };
      return;
    } catch {
      memoria = null;
      if (tentativa) return;
      evento = await eventoCache(ctx).catch(() => null);
      if (!evento) return;
      dados = juntar(dados, lerCache(String(evento.description || "")));
    }
  }
}
export type Reserva = { evento: any; dados: CacheAudios } | { ocupado: string; dados: CacheAudios };
// Reserva atômica da vez de chamar a Meta: grava marcas + reservaAte com versao_esperada. Conflito = outra instância ganhou.
// Cria o evento na 1ª vez (relendo antes de criar); `n` = chamadas previstas.
export async function reservar(ctx: Ctx, n: number, agora: number, ainda: (d: CacheAudios) => boolean): Promise<Reserva> {
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    let { evento, dados } = await carregar(ctx, agora, true);
    if (!ainda(dados)) return { ocupado: "", dados }; // outra instância acabou de fazer o trabalho
    if (dados.pausaAte > agora) return { ocupado: `A Meta pediu pausa. A busca volta às ${horaSP(dados.pausaAte)}; a lista guardada continua valendo.`, dados };
    if (dados.reservaAte > agora) return { ocupado: "Outra busca está em andamento. Tente de novo em alguns segundos.", dados };
    const marcas = dados.marcas.filter((m) => m > agora - 60_000);
    if (marcas.length + n > META_POR_MIN) return { ocupado: `Muitas buscas seguidas. Tente de novo em ${Math.max(1, Math.ceil((marcas[0] + 60_000 - agora) / 1000))} s.`, dados };
    const reservado: CacheAudios = { ...dados, marcas: [...marcas, ...Array(n).fill(agora)], reservaAte: agora + RESERVA_MS };
    const description = caber(reservado);
    try {
      if (!evento) {
        await ctx.fetcher(`/list/${ctx.sistema}/task`, { method: "POST", body: JSON.stringify({ name: NOME_CACHE, description: caber(lerCache("")), tags: [TAG_CACHE] }) });
        continue; // relê e reserva no evento que ficou valendo (o de menor id)
      }
      const e = await ctx.fetcher(`/task/${evento.id}`, { method: "PUT", body: JSON.stringify({ description, versao_esperada: evento.versao }) });
      evento = { ...evento, ...(e || {}), description };
      memoria = { ate: agora + MEMORIA_MS, evento, dados: reservado };
      return { evento, dados: reservado };
    } catch (e: any) {
      memoria = null;
      if (e?.status !== 409 && !/conflito|vers[aã]o/i.test(String(e?.message))) throw e;
    }
  }
  const { dados } = await carregar(ctx, agora, true);
  return { ocupado: "Outra busca está em andamento. Tente de novo em alguns segundos.", dados };
}

const resposta = (tipo: TipoAudio, d: CacheAudios, agora: number, n: number) => ({ tipo, atualizadoEm: d.atualizadoEm, proximaAtualizacao: d.atualizadoEm + VALIDADE_MS,
  erro: d.erro || null, pausadoAte: d.pausaAte > agora ? d.pausaAte : null, itens: ranquear(d.listas[tipo] || [], d.historico, agora, tipo), estilos: ESTILOS, chamadasMeta: n,
  aviso: "A Meta não informa alcance por áudio: a ordem é a da lista em alta do Instagram e o selo mostra a tendência entre as nossas coletas." });

// Lista em alta (música e som original): do cache; a Meta só é chamada quando passou de 6 h (ou 15 min depois de erro/lista vazia).
export async function audiosEmAlta(ctx: Ctx, opts: { tipo?: unknown; forcar?: boolean; userId: string }) {
  const agora = (ctx.agora ?? Date.now)();
  const tipo: TipoAudio = opts.tipo === "original_sound" ? "original_sound" : "music";
  const conta = { n: 0 };
  let { dados } = await carregar(ctx, agora);
  // Só o relógio gravado decide (atualizadoEm começa em 0): erro e lista vazia gravam "tentar de novo em 15 min".
  const precisa = (d: CacheAudios) => agora - d.atualizadoEm > VALIDADE_MS || (opts.forcar === true && agora - d.atualizadoEm > 30 * 60_000);
  if (opts.userId && precisa(dados) && dados.pausaAte <= agora && dados.reservaAte <= agora) {
    atualizando ??= (async () => {
      const r = await reservar(ctx, 2, agora, precisa);
      if ("ocupado" in r) return r.dados; // outra instância está atualizando ou acabou de atualizar: segue com o cache
      const atual = r.dados;
      const novo: CacheAudios = { ...atual, listas: { ...atual.listas }, marcas: [...atual.marcas], erro: null };
      try {
        const coletadas: Partial<Record<TipoAudio, Audio[]>> = {};
        for (const t of ["music", "original_sound"] as TipoAudio[]) { // em sequência, nunca em paralelo
          coletadas[t] = lista(await chamarMeta(ctx, novo, conta, "ig_audio", { audio_type: t, user_id: opts.userId }), t, MAX_POR_LISTA);
          if (coletadas[t]!.length) novo.listas[t] = coletadas[t];
        }
        if (coletadas.music?.length) {
          novo.historico = Object.assign({}, ...(["music", "original_sound"] as TipoAudio[]).map((t) => registrarColeta(atual.historico, novo.listas[t] || [], agora, t)));
          novo.atualizadoEm = agora;
        } else {
          novo.erro = "A Meta devolveu a lista de músicas em alta vazia.";
          novo.atualizadoEm = agora - VALIDADE_MS + NOVA_TENTATIVA_MS;
        }
      } catch (e: any) {
        // mantém a lista antiga; com lista, só tenta de novo em 6 h; sem lista nenhuma, em 15 min
        novo.erro = String(e?.message || e).slice(0, 300);
        novo.atualizadoEm = atual.listas.music?.length ? agora : agora - VALIDADE_MS + NOVA_TENTATIVA_MS;
      }
      novo.reservaAte = 0;
      await gravar(ctx, r.evento, novo, agora);
      return novo;
    })().finally(() => { atualizando = null; });
    dados = await atualizando;
  }
  const res = resposta(tipo, dados, agora, conta.n);
  return !opts.userId && !res.itens.length ? { ...res, erro: "Áudios do Instagram desligados neste servidor (falta o token da Meta ou a Central não está no banco)." } : res;
}

export function chaveBusca(q: unknown, tipo: TipoAudio) {
  const t = String(q ?? "").normalize("NFC").toLowerCase().replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return t.length >= 3 ? `${tipo}|${t}` : null;
}
// Busca por texto ou estilo: guardada 6 h; busca nova só com a vez reservada no evento.
export async function buscarAudios(ctx: Ctx, opts: { q: unknown; tipo?: unknown; userId: string }) {
  const agora = (ctx.agora ?? Date.now)();
  const tipo: TipoAudio = opts.tipo === "original_sound" ? "original_sound" : "music";
  const chave = chaveBusca(opts.q, tipo);
  if (!chave) throw new Error("Digite pelo menos 3 letras.");
  const q = chave.slice(chave.indexOf("|") + 1);
  const conta = { n: 0 };
  const valida = (d: CacheAudios) => { const h = d.buscas[chave]; return h && agora - h.em < VALIDADE_MS ? h : null; };
  const hit = valida((await carregar(ctx, agora)).dados);
  if (hit) return { q, tipo, itens: hit.itens, guardadaEm: hit.em, chamadasMeta: 0 };
  if (!opts.userId) throw new Error("Instagram não configurado no servidor.");
  const r = await reservar(ctx, 1, agora, (d) => !valida(d));
  if ("ocupado" in r) {
    const h2 = valida(r.dados);
    if (h2) return { q, tipo, itens: h2.itens, guardadaEm: h2.em, chamadasMeta: 0 };
    throw new LimiteAudioError(r.ocupado);
  }
  const novo: CacheAudios = { ...r.dados, marcas: [...r.dados.marcas] };
  try {
    const itens = lista(await chamarMeta(ctx, novo, conta, "ig_audio", { audio_type: tipo, user_id: opts.userId, search_query: q }), tipo, MAX_POR_BUSCA);
    novo.buscas = Object.fromEntries(Object.entries({ ...r.dados.buscas, [chave]: { em: agora, itens } })
      .filter(([, v]) => agora - v.em < VALIDADE_MS).sort((a, b) => b[1].em - a[1].em).slice(0, MAX_BUSCAS_GUARDADAS));
    return { q, tipo, itens, guardadaEm: agora, chamadasMeta: conta.n };
  } finally {
    novo.reservaAte = 0;
    await gravar(ctx, r.evento, novo, agora); // solta a vez; marcas e pausa valem mesmo quando a busca falhou
  }
}

// ---- Áudio pelo link (Kaue, 16/11): ele acha a música num Reels, copia o link da página do áudio e cola no card ----
// O número no fim do link (instagram.com/reels/audio/<id>/) é o mesmo audio_id da publicação (conferido em 14/11).
// Custo: 0 chamada se o áudio já está na lista ou num link colado antes (6 h); senão 1 GET /{id}, com a mesma reserva da vez.
export function idDoLink(v: unknown): string | null {
  const s = String(v ?? "").trim().slice(0, 500);
  if (/^\d{3,30}$/.test(s)) return s;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  if (!/^(www\.|m\.)?instagram\.com$/i.test(u.hostname)) return null;
  return u.pathname.match(/^\/reels?\/audio\/(\d{3,30})\/?$/)?.[1] ?? null;
}
const chaveLink = (id: string, tipo: TipoAudio) => `${tipo}|#${id}`;
const chaveFalha = (id: string) => `music|#x${id}`; // link que a Meta não achou: 15 min sem nova chamada (não gasta a cota de todos)
const FALHA_MS = 15 * 60_000;
// 16/11: "157 VERDADEIRO REAL TRAP" (145 mil Reels no app) não vem nem pelo id nem pela busca da API: a Meta não libera
// para publicação automática todas as músicas que aparecem no app. O aviso diz isso, para não parecer erro do link.
const NAO_ACHOU = "Essa música não está liberada pela Meta para publicação automática na sua conta (nem toda música do app vem pela API). Escolha outra música, ou poste esse Reels pelo app do Instagram com ela.";
const CAMPOS_AUDIO = "audio_id,audio_type,title,display_artist,duration_in_ms,cover_artwork_thumbnail_uri,download_url,on_platform_audio_preview_link"; // só os campos vistos no N0 de 14/11
const falhouAgora = (d: CacheAudios, id: string, agora: number) => { const f = d.buscas[chaveFalha(id)]; return Boolean(f && agora - f.em < FALHA_MS); };
function jaConhecido(d: CacheAudios, id: string, agora: number): Audio | null {
  for (const t of ["music", "original_sound"] as TipoAudio[]) {
    const a = (d.listas[t] || []).find((x) => x.id === id);
    if (a) return a;
  }
  for (const v of Object.values(d.buscas)) {
    if (agora - v.em >= VALIDADE_MS) continue;
    const a = v.itens.find((x) => x.id === id);
    if (a) return a;
  }
  return null;
}
export async function audioPorLink(ctx: Ctx, opts: { link: unknown; userId: string }) {
  const agora = (ctx.agora ?? Date.now)();
  const id = idDoLink(opts.link);
  if (!id) throw new Error("Cole o link da página do áudio no Instagram (instagram.com/reels/audio/...). No app: toque no nome da música do Reels, depois em compartilhar e em Copiar link.");
  const cache = (await carregar(ctx, agora)).dados;
  const achado = jaConhecido(cache, id, agora);
  if (achado) return { item: achado, chamadasMeta: 0 };
  if (falhouAgora(cache, id, agora)) throw new Error(NAO_ACHOU);
  if (!opts.userId) throw new Error("Instagram não configurado no servidor.");
  const r = await reservar(ctx, 1, agora, (d) => !jaConhecido(d, id, agora) && !falhouAgora(d, id, agora));
  if ("ocupado" in r) {
    const a2 = jaConhecido(r.dados, id, agora);
    if (a2) return { item: a2, chamadasMeta: 0 };
    if (falhouAgora(r.dados, id, agora)) throw new Error(NAO_ACHOU);
    throw new LimiteAudioError(r.ocupado);
  }
  const conta = { n: 0 };
  const novo: CacheAudios = { ...r.dados, marcas: [...r.dados.marcas] };
  try {
    const falhou = (msg: string) => {
      novo.buscas = { ...novo.buscas, [chaveFalha(id)]: { em: agora, itens: [] } };
      return new Error(msg);
    };
    let body: any;
    try { body = await chamarMeta(ctx, novo, conta, id, { user_id: opts.userId, fields: CAMPOS_AUDIO }); }
    catch (e: any) {
      if (e instanceof LimiteAudioError || e instanceof MetaLimiteError) throw e;
      console.warn("[central-audios] link: a Meta recusou a consulta do áudio", String(e?.message || "").match(/\(#?(\d+)\)|code[^\d]*(\d+)/)?.slice(1).find(Boolean) || "sem código");
      throw falhou(NAO_ACHOU);
    }
    const tipo: TipoAudio | null = body?.audio_type === "music" || body?.audio_type === "original_sound" ? body.audio_type : null;
    const item = tipo ? normalizarAudio(body, tipo) : null;
    if (!item || item.id !== id) throw falhou("Esse link não é de um áudio do Instagram.");
    novo.buscas = Object.fromEntries(Object.entries({ ...r.dados.buscas, [chaveLink(id, tipo!)]: { em: agora, itens: [item] } })
      .filter(([, v]) => agora - v.em < VALIDADE_MS).sort((a, b) => b[1].em - a[1].em).slice(0, MAX_BUSCAS_GUARDADAS));
    return { item, chamadasMeta: conta.n };
  } finally {
    novo.reservaAte = 0;
    await gravar(ctx, r.evento, novo, agora);
  }
}

// ---- Escolha do card: linha "- Áudio: ..." na seção "## Áudio do Reels" (fora da legenda: FIM_LEGENDA corta em título) ----
// A seção pode não ser a última: as rodadas do Mac acrescentam "- Visual…" depois dela.
export type EscolhaAudio = { id: string; nome: string; artista: string; musica: number; original: number; semOriginal: boolean; teste: "nao" | "MANUAL" | "SS_PERFORMANCE" };
const TITULO_SECAO = "## Áudio do Reels";
const limpo = (v: unknown, max: number) => String(v ?? "").replace(/[;=\n\r#*|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const volume = (v: unknown, padrao: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(100, Math.max(1, n)) : padrao; };
export function validarEscolha(b: any): EscolhaAudio | null {
  if (b?.remover === true) return null;
  const id = String(b?.id ?? "");
  if (!/^\d{3,30}$/.test(id)) throw new Error("Escolha um áudio da lista.");
  const teste = b?.teste === "MANUAL" || b?.teste === "SS_PERFORMANCE" ? b.teste : "nao";
  return { id, nome: limpo(b?.nome, 120) || "(sem título)", artista: limpo(b?.artista, 80), musica: volume(b?.musica, 100), original: volume(b?.original, 100), semOriginal: b?.semOriginal === true, teste };
}
export function linhaAudio(e: EscolhaAudio) {
  return `- Áudio: id=${e.id}; nome=${e.nome}; artista=${e.artista}; musica=${e.musica}; original=${e.original}; sem_original=${e.semOriginal ? "sim" : "nao"}; teste=${e.teste}`;
}
const RE_LINHA = /^## Áudio do Reels\n- Áudio: ([^\n]*)$/m; // só a linha logo abaixo do título da seção (nunca uma "- Áudio:" solta na legenda)
export function escolhaDe(desc: string): EscolhaAudio | null {
  const m = String(desc || "").match(RE_LINHA);
  if (!m) return null;
  const kv = Object.fromEntries(m[1].split(";").map((p) => p.split("=").map((x) => x.trim())).filter((p) => p.length === 2));
  if (!/^\d{3,30}$/.test(kv.id || "")) return null;
  return { id: kv.id, nome: kv.nome || "", artista: kv.artista || "", musica: volume(kv.musica, 100), original: volume(kv.original, 100), semOriginal: kv.sem_original === "sim",
    teste: kv.teste === "MANUAL" || kv.teste === "SS_PERFORMANCE" ? kv.teste : "nao" };
}
export function aplicarEscolha(desc: string, e: EscolhaAudio | null) {
  const linhas = String(desc || "").split("\n");
  const sem = linhas.filter((l, i) => l !== TITULO_SECAO && !(i > 0 && linhas[i - 1] === TITULO_SECAO && /^- Áudio: /.test(l))).join("\n").replace(/\n+$/, ""); // o resto da descrição fica byte a byte
  return e ? `${sem}\n\n${TITULO_SECAO}\n${linhaAudio(e)}\n` : `${sem}\n`;
}
