import assert from "node:assert/strict";
import test from "node:test";
import { aplicarEscolha, audioPorLink, idDoLink, juntar, audiosEmAlta, buscarAudios, caber, chamarMeta, chaveBusca, ehLimiteMeta, escolhaDe, lerCache, limparMemoriaAudios, MAX_BYTES_CACHE, META_POR_MIN, MetaLimiteError, NOME_CACHE,
  PAUSA_LIMITE_MS, ranquear, registrarColeta, usoDosCabecalhos, validarEscolha, VALIDADE_MS, type MetaGet } from "../src/services/centralAudios";
import { dayStart, detalhar, legendaDe, salvarAudioCard, CENTRAL_LIST_ID } from "../src/services/centralMarketingService";

const SIS = "sis";
// Fetcher falso: guarda o evento de cache e conta leituras e gravações (o relatório mede o custo de cada ação).
function banco(atraso = 0) {
  // Igual à fonte Supabase: evento com versão; PUT com versao_esperada velha = 409; listagem traz todos os eventos.
  const st = { eventos: [] as any[], leituras: 0, gravacoes: 0, conflitos: 0, get evento() { return [...this.eventos].sort((a, b) => a.id.localeCompare(b.id))[0] || null; } };
  const espera = () => new Promise((r) => setTimeout(r, atraso));
  const fetcher = async (path: string, init: RequestInit = {}) => {
    await espera();
    if (path.startsWith(`/list/${SIS}/task?`)) { st.leituras++; return { tasks: st.eventos.map((e) => ({ ...e })) }; }
    if (path === `/list/${SIS}/task` && init.method === "POST") { st.gravacoes++; const e = { id: `ev${st.eventos.length + 1}`, versao: 1, ...JSON.parse(String(init.body)) }; st.eventos.push(e); return { ...e }; }
    const m = path.match(/^\/task\/(ev\d+)$/);
    if (m && init.method === "PUT") {
      const e = st.eventos.find((x) => x.id === m[1]); const b = JSON.parse(String(init.body));
      if (b.versao_esperada != null && b.versao_esperada !== e.versao) { st.conflitos++; throw Object.assign(new Error("conflito de versão"), { status: 409 }); }
      st.gravacoes++; e.description = b.description; e.versao++; return { ...e };
    }
    throw new Error("caminho inesperado " + path);
  };
  return { st, fetcher };
}
const audio = (id: number, extra: any = {}) => ({ audio_id: String(1000 + id), title: `Música ${id}`, display_artist: "Artista", duration_in_ms: 30000, download_url: `https://cdn.fb/${id}.m4a`, on_platform_audio_preview_link: `https://instagram.com/a/${id}`, ...extra });
function meta(respostas: Record<string, number[]> = {}) {
  const chamadas: Array<Record<string, string>> = [];
  let emVoo = 0, maxParalelo = 0;
  const g: MetaGet = async (_p, params) => {
    chamadas.push(params); emVoo++; maxParalelo = Math.max(maxParalelo, emVoo);
    await new Promise((r) => setTimeout(r, 5));
    emVoo--;
    const ids = respostas[params.search_query || params.audio_type] || [1, 2, 3];
    return { body: { audio: ids.map((i) => audio(i)), paging: { cursors: { after: "MQZDZD" } } }, usoPct: 10 };
  };
  return { g, chamadas, maxParalelo: () => maxParalelo };
}
const ctx = (fetcher: any, g: MetaGet, agora: number) => ({ fetcher, metaGet: g, sistema: SIS, agora: () => agora, dormir: async () => {} });
const T0 = Date.parse("2026-11-14T12:00:00Z");

test("áudios: lista em alta vem do cache; a Meta só é chamada quando passa de 6 h, as duas listas em sequência", async () => {
  limparMemoriaAudios();
  const { st, fetcher } = banco(), m = meta();
  const r1 = await audiosEmAlta(ctx(fetcher, m.g, T0), { userId: "ig1" });
  assert.equal(r1.chamadasMeta, 2); // music + original_sound
  assert.equal(m.maxParalelo(), 1);
  assert.deepEqual(m.chamadas.map((c) => c.audio_type), ["music", "original_sound"]);
  assert.equal(r1.itens.length, 3);
  assert.equal(r1.itens[0].tendencia, "novo");
  assert.equal(st.evento.name, NOME_CACHE);
  // 50 cards abertos em seguida, outra instância (memória limpa) incluída: nenhuma chamada nova à Meta
  for (let i = 0; i < 50; i++) { if (i === 25) limparMemoriaAudios(); const r = await audiosEmAlta(ctx(fetcher, m.g, T0 + i * 1000), { userId: "ig1" }); assert.equal(r.chamadasMeta, 0); }
  assert.equal(m.chamadas.length, 2);
  assert.ok(st.leituras <= 6, `leituras do evento: ${st.leituras}`); // banco, não Meta: reserva relê, depois 60 s em memória
  // "atualizar agora" antes de 30 min não chama
  assert.equal((await audiosEmAlta(ctx(fetcher, m.g, T0 + 10 * 60_000), { userId: "ig1", forcar: true })).chamadasMeta, 0);
  // depois de 6 h: uma atualização só, mesmo com 5 pedidos ao mesmo tempo
  limparMemoriaAudios();
  const depois = T0 + VALIDADE_MS + 1000;
  const rs = await Promise.all(Array.from({ length: 5 }, () => audiosEmAlta(ctx(fetcher, m.g, depois), { userId: "ig1" })));
  assert.equal(rs.reduce((s, r) => s + r.chamadasMeta, 0), 2);
  assert.equal(m.chamadas.length, 4);
});

test("áudios: tendência pela posição entre coletas (subindo, caindo, novo, dias em alta)", () => {
  const a = (id: string) => ({ id, titulo: id, artista: "", duracaoS: 30, capa: null, previa: null, linkInstagram: null, tipo: "music" as const });
  let h = registrarColeta({}, [a("10"), a("20"), a("30")], T0, "music");
  h = registrarColeta(h, [a("30"), a("10"), a("40")], T0 + 3 * 86_400_000, "music");
  const r = ranquear([a("30"), a("10"), a("40")], h, T0 + 3 * 86_400_000, "music");
  assert.deepEqual(r.map((x) => [x.id, x.tendencia, x.variacao]), [["30", "subindo", 2], ["10", "caindo", -1], ["40", "novo", 0]]);
  assert.equal(r[0].diasEmAlta, 3);
  assert.ok(!h["music:20"], "quem saiu da lista sai do histórico");
});

test("áudios: busca guardada 6 h, mínimo 3 letras, limite global por minuto guardado no evento", async () => {
  limparMemoriaAudios();
  const { st, fetcher } = banco(), m = meta();
  await assert.rejects(buscarAudios(ctx(fetcher, m.g, T0), { q: "lo", userId: "ig1" }), /3 letras/);
  const r = await buscarAudios(ctx(fetcher, m.g, T0), { q: "  LoFi ", userId: "ig1" });
  assert.equal(r.chamadasMeta, 1);
  assert.equal(m.chamadas[0].search_query, "lofi");
  assert.equal((await buscarAudios(ctx(fetcher, m.g, T0 + 1000), { q: "lofi", userId: "ig1" })).chamadasMeta, 0);
  // outra instância vê as marcas gravadas no evento: a 7ª busca nova no mesmo minuto é recusada sem chamar a Meta
  for (let i = 1; i < META_POR_MIN; i++) { limparMemoriaAudios(); await buscarAudios(ctx(fetcher, m.g, T0 + i * 1000), { q: `estilo ${i}`, userId: "ig1" }); }
  limparMemoriaAudios();
  const antes = m.chamadas.length;
  await assert.rejects(buscarAudios(ctx(fetcher, m.g, T0 + 9000), { q: "outro estilo", userId: "ig1" }), (e: any) => e.status === 429);
  assert.equal(m.chamadas.length, antes);
  assert.equal((await buscarAudios(ctx(fetcher, m.g, T0 + 70_000), { q: "outro estilo", userId: "ig1" })).chamadasMeta, 1);
  assert.ok(st.evento.description.length < MAX_BYTES_CACHE);
  assert.equal(chaveBusca("a\nb c", "music"), "music|a b c");
});

test("áudios: aceita o formato real da Meta (\"audio\", N0 de 14/11) e o da doc (\"data\"); item sem prévia fica sem prévia", async () => {
  const real = { audio_id: "1326566249272207", duration_in_ms: 110769, title: "Brincadeira de Criança", display_artist: "Mc Rebequinha", audio_type: "music", on_platform_audio_preview_link: "https://www.instagram.com/reels/audio/1326566249272207/", is_ads_eligible: false };
  for (const body of [{ audio: [real] }, { data: [real] }]) {
    limparMemoriaAudios();
    const { fetcher } = banco();
    const r = await audiosEmAlta(ctx(fetcher, async () => ({ body, usoPct: 1 }), T0), { userId: "ig1" });
    assert.equal(r.itens[0].titulo, "Brincadeira de Criança");
    assert.equal(r.itens[0].previa, null);
    assert.equal(r.itens[0].duracaoS, 111);
    assert.match(String(r.itens[0].linkInstagram), /^https:\/\/www\.instagram\.com\/reels\/audio\//);
  }
});

test("áudios: limite da Meta tenta 1 vez depois de 5 s; repetiu, pausa global de 15 min e a lista antiga continua", async () => {
  limparMemoriaAudios();
  const { st, fetcher } = banco(), ok = meta();
  await audiosEmAlta(ctx(fetcher, ok.g, T0), { userId: "ig1" });
  limparMemoriaAudios();
  let n = 0; const esperas: number[] = [];
  const ruim: MetaGet = async () => { n++; throw new MetaLimiteError("Meta: limite de chamadas (4)."); };
  const c = { fetcher, metaGet: ruim, sistema: SIS, agora: () => T0 + VALIDADE_MS + 1, dormir: async (ms: number) => { esperas.push(ms); } };
  const r = await audiosEmAlta(c, { userId: "ig1" });
  assert.equal(n, 2); assert.deepEqual(esperas, [5000]);
  assert.equal(r.itens.length, 3, "lista antiga continua");
  assert.match(String(r.erro), /limite/);
  assert.ok(lerCache(st.evento.description).pausaAte >= T0 + VALIDADE_MS + PAUSA_LIMITE_MS);
  limparMemoriaAudios();
  await assert.rejects(buscarAudios({ ...c, metaGet: ok.g }, { q: "funk", userId: "ig1" }), /pausa/);
  assert.equal(n, 2);
});

test("áudios: uso acima de 80% nos cabeçalhos pausa; códigos de limite da Meta reconhecidos", async () => {
  assert.equal(usoDosCabecalhos({ get: (k) => (k === "x-app-usage" ? '{"call_count":85,"total_time":3}' : k === "x-business-use-case-usage" ? '{"1":[{"call_count":20}]}' : null) }), 85);
  assert.ok(ehLimiteMeta(400, { error: { code: 4 } }) && ehLimiteMeta(429, {}) && ehLimiteMeta(403, { error: { code: 32 } }) && !ehLimiteMeta(400, { error: { code: 100 } }));
  limparMemoriaAudios();
  const est = lerCache("");
  await chamarMeta({ fetcher: async () => ({}), metaGet: async () => ({ body: { data: [] }, usoPct: 90 }), sistema: SIS, agora: () => T0 }, est, { n: 0 }, "ig_audio", {});
  assert.ok(est.pausaAte > T0);
});

test("áudios: cache cabe no limite cortando as buscas mais antigas", () => {
  const grande = { id: "123456", titulo: "x".repeat(120), artista: "y".repeat(80), duracaoS: 30, capa: "https://c/" + "z".repeat(400), previa: "https://p/" + "w".repeat(600), linkInstagram: null, tipo: "music" as const };
  const d = { ...lerCache(""), buscas: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`music|q${i}`, { em: T0 + i, itens: Array(15).fill(grande) }])) };
  const s = caber(d);
  assert.ok(s.length <= MAX_BYTES_CACHE);
  assert.ok(JSON.parse(s).buscas["music|q11"], "a mais nova fica");
});

const DESC = "Reels de frase\n\nLegenda pronta\nVocê vende mais quando para de adivinhar. Comenta DIAGNÓSTICO?\n#mercadolivre #ecommerce #marketplace #vendasonline #vendas\n\n## Fontes\nSOP";
test("áudios: escolha vai para a seção do card, a legenda não muda e a linha é achada mesmo com o Mac escrevendo depois", () => {
  const e = validarEscolha({ id: "987654321", nome: "Hit; =do #verão", artista: "DJ\nX", musica: 140, original: 0, semOriginal: true, teste: "SS_PERFORMANCE" })!;
  assert.deepEqual([e.nome, e.artista, e.musica, e.original], ["Hit do verão", "DJ X", 100, 1]);
  const nova = aplicarEscolha(DESC, e);
  assert.equal(legendaDe(nova), legendaDe(DESC));
  assert.ok(nova.startsWith(DESC));
  assert.equal(escolhaDe("Legenda pronta\n- Áudio: id=123456; musica=4\n"), null, "linha solta fora da seção não vale");
  const comMac = nova + "- Visual: capa=frase\n";
  assert.deepEqual(escolhaDe(comMac), e);
  const trocada = aplicarEscolha(comMac, { ...e, musica: 30, teste: "nao" });
  assert.equal((trocada.match(/^- Áudio:/gm) || []).length, 1);
  assert.equal(escolhaDe(trocada)!.musica, 30);
  assert.equal(escolhaDe(aplicarEscolha(trocada, null)), null);
  assert.ok(aplicarEscolha(trocada, null).includes("- Visual: capa=frase"));
  assert.throws(() => validarEscolha({ id: "../x" }), /Escolha/);
  assert.equal(validarEscolha({ remover: true }), null);
});

const reel = (over: any = {}) => ({ id: "86reel001", name: "@kaue.fontana — 14/11 — Reels — Frase (18h)", status: { status: "revisão" }, tags: [], list: { id: CENTRAL_LIST_ID }, due_date: String(dayStart("2026-11-14") + 18 * 3600_000), url: "u",
  attachments: [{ id: "a1", title: "video.mp4", extension: "mp4", url: "https://x/v.mp4" }], markdown_description: DESC, versao: 3, ...over });
test("áudios: salvar no card grava a linha com trava de versão, comenta, e recusa feed, publicado e publicando", async () => {
  const pedidos: Array<[string, any]> = [];
  const f = (t: any) => async (path: string, init: RequestInit = {}) => { pedidos.push([path, init.body ? JSON.parse(String(init.body)) : null]); return path.includes("include_markdown") ? t : {}; };
  const r = await salvarAudioCard("86reel001", { id: "555000", nome: "Hit", musica: 40, original: 70, teste: "MANUAL" }, "kaue@x", f(reel()) as any, T0);
  assert.equal(r.mudou, true);
  const put = pedidos.find(([p, b]) => p === "/task/86reel001" && b?.markdown_description)!;
  assert.equal(put[1].versao_esperada, 3);
  assert.match(put[1].markdown_description, /^- Áudio: id=555000; nome=Hit; artista=; musica=40; original=70; sem_original=nao; teste=MANUAL$/m);
  assert.ok(pedidos.some(([p, b]) => p.endsWith("/comment") && /Reel de teste MANUAL/.test(b.comment_text)));
  assert.equal(detalhar({ ...reel(), markdown_description: put[1].markdown_description }).audio?.id, "555000");
  assert.ok(!detalhar({ ...reel(), markdown_description: put[1].markdown_description }).notas.includes("- Áudio:"));
  await assert.rejects(salvarAudioCard("86reel001", { id: "555000" }, "k", f(reel({ attachments: [{ id: "i", title: "slide-01.png", extension: "png", url: "u" }], name: "@kaue.fontana — 14/11 — Carrossel — x (10h)" })) as any), /só vale para Reels/);
  await assert.rejects(salvarAudioCard("86reel001", { id: "555000" }, "k", f(reel({ tags: [{ name: "publicando" }] })) as any), /não muda mais/);
  await assert.rejects(salvarAudioCard("86reel001", { id: "555000" }, "k", f(reel({ ig_media_id: "1789" })) as any), /não muda mais/);
  await assert.rejects(salvarAudioCard("86reel001", { id: "555000" }, "k", f(reel({ list: { id: "outra" } })) as any), /não é da lista/);
});

test("áudios: 10 buscas diferentes disparadas juntas não passam do limite (trava dentro da fila)", async () => {
  limparMemoriaAudios();
  const { fetcher } = banco(), m = meta();
  const rs = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => buscarAudios(ctx(fetcher, m.g, T0), { q: `estilo numero ${i}`, userId: "ig1" })));
  assert.ok(m.chamadas.length <= META_POR_MIN, `chamadas: ${m.chamadas.length}`);
  assert.equal(m.maxParalelo(), 1);
  assert.ok(rs.filter((r) => r.status === "rejected").every((r: any) => r.reason.status === 429));
});

test("áudios: conflito na reserva (outra instância gravou antes) relê, mantém as marcas dela e reserva de novo", async () => {
  limparMemoriaAudios();
  const st = { evento: { id: "ev1", name: NOME_CACHE, versao: 1, description: JSON.stringify({ ...lerCache(""), marcas: [T0 - 1000] }) } as any, puts: 0 };
  const fetcher = async (path: string, init: RequestInit = {}) => {
    if (path.startsWith(`/list/${SIS}/task?`)) return { tasks: [{ ...st.evento }] };
    if (path === "/task/ev1" && init.method === "PUT") {
      const b = JSON.parse(String(init.body)); st.puts++;
      if (st.puts === 1) { st.evento = { ...st.evento, versao: 2, description: JSON.stringify({ ...lerCache(""), marcas: [T0 - 1000, T0 - 500] }) }; }
      if (b.versao_esperada !== st.evento.versao) throw Object.assign(new Error("conflito"), { status: 409 });
      st.evento = { ...st.evento, versao: st.evento.versao + 1, description: b.description }; return { ...st.evento };
    }
    throw new Error(path);
  };
  const r = await buscarAudios(ctx(fetcher, meta().g, T0), { q: "piano", userId: "ig1" });
  assert.equal(r.chamadasMeta, 1);
  const final = lerCache(st.evento.description);
  assert.ok(final.marcas.includes(T0 - 500) && final.marcas.includes(T0), "marcas das duas instâncias");
  assert.ok(final.buscas["music|piano"]);
  assert.equal(final.reservaAte, 0);
  assert.equal(juntar(lerCache(""), { ...lerCache(""), pausaAte: 5 }).pausaAte, 5);
});

test("áudios: servidor sem token da Meta diz o motivo em vez de lista vazia muda", async () => {
  limparMemoriaAudios();
  const { fetcher } = banco(), m = meta();
  const r = await audiosEmAlta(ctx(fetcher, m.g, T0), { userId: "" });
  assert.equal(m.chamadas.length, 0);
  assert.match(String(r.erro), /desligados/);
});

test("áudios E1: erro permanente da Meta ou lista vazia não vira uma chamada por card aberto (nova tentativa só em 15 min)", async () => {
  for (const caso of ["erro", "vazia"] as const) {
    limparMemoriaAudios();
    const { st, fetcher } = banco();
    let n = 0;
    const g: MetaGet = async () => { n++; if (caso === "erro") throw new Error("Meta: (#10) Application does not have permission"); return { body: { audio: [] }, usoPct: 1 }; };
    let ultima: any;
    for (let i = 0; i < 120; i++) { limparMemoriaAudios(); ultima = await audiosEmAlta(ctx(fetcher, g, T0 + i * 30_000), { userId: "ig1" }); } // 1 h, 1 abertura a cada 30 s, cada uma "outra instância"
    assert.ok(n <= 2 * 4 + 2, `${caso}: ${n} chamadas em 1 h`); // 1ª + 1 a cada 15 min, 1 ou 2 chamadas cada
    assert.ok(st.gravacoes <= 2 * 5 + 1, `${caso}: ${st.gravacoes} gravações`);
    assert.ok(ultima.erro, `${caso}: a tela diz o problema`);
  }
});

// Instâncias de verdade: cópias físicas do módulo, cada uma com a própria memória e a própria fila (como no Vercel).
async function instancias(k: number) {
  const { mkdtempSync, copyFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "audios-inst-"));
  const fonte = new URL("../src/services/centralAudios.ts", import.meta.url).pathname;
  const mods = [];
  for (let i = 0; i < k; i++) { const f = join(dir, `inst${i}.ts`); copyFileSync(fonte, f); mods.push(await import(f)); }
  return mods as Array<typeof import("../src/services/centralAudios")>;
}
function metaContada() {
  const st = { n: 0, emVoo: 0, max: 0 };
  const g: MetaGet = async (_p, params) => { st.n++; st.emVoo++; st.max = Math.max(st.max, st.emVoo); await new Promise((r) => setTimeout(r, 30)); st.emVoo--;
    return { body: { audio: [1, 2, 3].map((i) => audio(i + (params.search_query ? 100 : 0))) }, usoPct: 1 }; };
  return { st, g };
}
test("áudios E2/E3: 5 instâncias ao mesmo tempo com cache vazio e depois de 6 h fazem só 2 chamadas, nunca em paralelo, e um evento só vale", async () => {
  const mods = await instancias(5), { st, fetcher } = banco(10), m = metaContada();
  const rs = await Promise.all(mods.map((md) => md.audiosEmAlta({ fetcher, metaGet: m.g, sistema: SIS, agora: () => T0 }, { userId: "ig1" })));
  assert.equal(m.st.max, 1);
  assert.ok(m.st.n <= 2, `chamadas: ${m.st.n}`);
  assert.ok(rs.some((r) => r.itens.length === 3));
  const valendo = st.evento.id;
  mods.forEach((md) => md.limparMemoriaAudios());
  const depois = T0 + VALIDADE_MS + 1000, antes = m.st.n;
  await Promise.all(mods.map((md) => md.audiosEmAlta({ fetcher, metaGet: m.g, sistema: SIS, agora: () => depois }, { userId: "ig1" })));
  assert.equal(m.st.max, 1);
  assert.equal(m.st.n - antes, 2);
  assert.equal(st.evento.id, valendo, "todas usam o mesmo evento");
  assert.equal(lerCache(st.evento.description).reservaAte, 0, "a vez foi solta");
});
test("áudios E2: 10 buscas diferentes em 10 instâncias ao mesmo tempo: no máximo 6 no minuto, nunca em paralelo, as recusadas com 429", async () => {
  const mods = await instancias(10), { st, fetcher } = banco(5), m = metaContada();
  const base = { fetcher, metaGet: m.g, sistema: SIS, agora: () => T0 };
  await mods[0].audiosEmAlta(base, { userId: "ig1" }); // cria o evento (2 chamadas)
  const antes = m.st.n;
  const rs = await Promise.allSettled(mods.map((md, i) => md.buscarAudios(base, { q: `estilo ${i}`, userId: "ig1" })));
  assert.equal(m.st.max, 1);
  assert.ok(m.st.n - antes + 2 <= META_POR_MIN, `chamadas no minuto: ${m.st.n - antes + 2}`);
  assert.ok(rs.filter((r) => r.status === "rejected").every((r: any) => r.reason.status === 429));
  const extra = await Promise.allSettled([mods[3].buscarAudios(base, { q: "mais uma", userId: "ig1" })]);
  assert.ok(m.st.n - antes + 2 <= META_POR_MIN);
  assert.ok(extra[0].status === "rejected" || m.st.n - antes + 2 <= META_POR_MIN);
  assert.equal(lerCache(st.evento.description).reservaAte, 0);
});

test("áudios: sem a fonte Supabase (reserva não exclusiva) a Central não chama a Meta", async () => {
  const { audiosEmAltaCentral } = await import("../src/services/centralMarketingService");
  const antes = { f: process.env.CENTRAL_FONTE, t: process.env.META_IG_TOKEN_PUBLICAR, a: process.env.META_IG_ACCOUNT_ID };
  process.env.CENTRAL_FONTE = "clickup"; process.env.META_IG_TOKEN_PUBLICAR = "x"; process.env.META_IG_ACCOUNT_ID = "1";
  limparMemoriaAudios();
  const fetcher = async (path: string) => { if (/^\/list\/[^/]+\/task\?/.test(path)) return { tasks: [] }; throw new Error("não devia gravar nada: " + path); };
  try { const r = await audiosEmAltaCentral(undefined, false, fetcher as any); assert.equal(r.chamadasMeta, 0); assert.match(String(r.erro), /desligados/); }
  finally { for (const [k, v] of [["CENTRAL_FONTE", antes.f], ["META_IG_TOKEN_PUBLICAR", antes.t], ["META_IG_ACCOUNT_ID", antes.a]] as const) v === undefined ? delete process.env[k] : (process.env[k] = v); }
});

test("áudio pelo link: lê o número do link do Instagram e recusa o resto", () => {
  assert.equal(idDoLink("https://www.instagram.com/reels/audio/1326566249272207/"), "1326566249272207");
  assert.equal(idDoLink("https://www.instagram.com/reels/audio/1326566249272207?igsh=abc123"), "1326566249272207");
  assert.equal(idDoLink("instagram.com/reel/audio/804126189779908"), "804126189779908");
  assert.equal(idDoLink(" 804126189779908 "), "804126189779908");
  assert.equal(idDoLink("https://evil.com/reels/audio/1326566249272207/"), null);
  assert.equal(idDoLink("https://www.instagram.com.evil.com/reels/audio/1326566249272207/"), null);
  assert.equal(idDoLink("https://www.instagram.com/p/ABC123/"), null);
  assert.equal(idDoLink("https://www.instagram.com/reels/audio/123/../me"), null);
  assert.equal(idDoLink("javascript:alert(1)"), null);
});

test("áudio pelo link: 1 chamada à Meta na 1ª vez, 0 depois (e 0 se já está na lista em alta); erro da Meta vira aviso claro", async () => {
  limparMemoriaAudios();
  const { fetcher } = banco();
  const chamadas: string[] = [];
  const g: MetaGet = async (path) => {
    chamadas.push(path);
    if (path === "999999999") throw new Error("Meta: Unsupported get request");
    if (path === "1001") return { body: { audio: [audio(1), audio(2)] }, usoPct: 5 };
    return { body: { ...audio(5, { audio_id: path }), audio_type: "music", title: "Do link" }, usoPct: 5 };
  };
  let campos = "";
  const g0 = g;
  const r1 = await audioPorLink(ctx(fetcher, (async (p, q) => { campos = q.fields; return g0(p, q); }) as MetaGet, T0), { link: "https://www.instagram.com/reels/audio/777777777/", userId: "ig1" });
  assert.match(campos, /^audio_id,audio_type,title/);
  assert.equal(r1.chamadasMeta, 1);
  assert.equal(r1.item.id, "777777777");
  assert.equal(r1.item.titulo, "Do link");
  limparMemoriaAudios(); // outra instância
  const r2 = await audioPorLink(ctx(fetcher, g, T0 + 5000), { link: "777777777", userId: "ig1" });
  assert.equal(r2.chamadasMeta, 0);
  assert.deepEqual(chamadas, ["777777777"]);
  await assert.rejects(audioPorLink(ctx(fetcher, g, T0 + 10_000), { link: "https://www.instagram.com/reels/audio/999999999/", userId: "ig1" }), /não está liberada pela Meta/);
  const n1 = chamadas.length;
  await assert.rejects(audioPorLink(ctx(fetcher, g, T0 + 12_000), { link: "999999999", userId: "ig1" }), /não está liberada pela Meta/);
  assert.equal(chamadas.length, n1, "link que falhou não chama a Meta de novo por 15 min");
  await assert.rejects(audioPorLink(ctx(fetcher, g, T0 + 10_000), { link: "https://www.instagram.com/p/x/", userId: "ig1" }), /Cole o link/);
  // já na lista em alta: 0 chamada
  const m = meta();
  await audiosEmAlta(ctx(fetcher, m.g, T0 + 20_000), { userId: "ig1" });
  const antes = chamadas.length;
  const r3 = await audioPorLink(ctx(fetcher, g, T0 + 21_000), { link: "1001", userId: "ig1" });
  assert.equal(r3.chamadasMeta, 0);
  assert.equal(chamadas.length, antes);
});

test("áudio pelo link: respeita o limite de 6 por minuto e não chama a Meta sem a vez", async () => {
  limparMemoriaAudios();
  const { fetcher } = banco();
  let n = 0;
  const g: MetaGet = async (path) => { n++; return { body: { ...audio(1, { audio_id: path }), audio_type: "music" }, usoPct: 5 }; };
  for (let i = 0; i < META_POR_MIN; i++) await audioPorLink(ctx(fetcher, g, T0 + i), { link: String(5_000_000 + i), userId: "ig1" });
  await assert.rejects(audioPorLink(ctx(fetcher, g, T0 + 100), { link: "5999999", userId: "ig1" }), /Muitas buscas/);
  assert.equal(n, META_POR_MIN);
  await assert.rejects(audioPorLink(ctx(fetcher, g, T0), { link: "6000000", userId: "" }), /não configurado/);
  assert.equal(n, META_POR_MIN);
});

test("áudio: link e capa só de hosts da Meta (o cache fica num evento editável)", async () => {
  const { normalizarAudio } = await import("../src/services/centralAudios");
  const a = normalizarAudio({ audio_id: "123456", title: "x", on_platform_audio_preview_link: "https://evil.com/reels/audio/123456/", cover_artwork_thumbnail_uri: "https://evil.com/c.jpg" }, "music")!;
  assert.equal(a.linkInstagram, null);
  assert.equal(a.capa, null);
  const b = normalizarAudio({ audio_id: "123456", title: "x", on_platform_audio_preview_link: "https://www.instagram.com/reels/audio/123456/", cover_artwork_thumbnail_uri: "https://scontent.cdninstagram.com/c.jpg" }, "music")!;
  assert.ok(b.linkInstagram && b.capa);
});
