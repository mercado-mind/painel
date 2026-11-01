import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { comUsuarioCentral, criarFonteSupabase, fonteCentral, ConflitoVersaoError } from "../src/services/centralSupabaseFonte";
import { aprovarCard, aprovarCoringa, coringaAprovado, listCoringas, ultimaSugestao, cardDetalhe, dayStart, filaAprovacao, historicoCard, limparCacheComentarios, limparCacheFila, resumosCorrecao, thumbDoCard, listCards, moverEtapa, pedirCorrecao, pedirRodada, salvarCaixinha, trocarHorario } from "../src/services/centralMarketingService";
import { importar, lerAnexo } from "../src/scripts/centralImportarClickup";

// ---- Supabase simulado (em memória): só o que a fonte e a importação usam ----
function supabaseSimulado() {
  const tabelas: Record<string, any[]> = { central_posts: [], central_midias: [], central_comentarios: [], central_eventos: [], central_auditoria: [] };
  const arquivos = new Map<string, Buffer>();
  let seq = 0;
  const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
  const novo = (t: string, r: any) => ({ id: uuid(), criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString(), ...(t === "central_posts" || t === "central_eventos" ? { versao: 1, tags: [], descricao: "", descricao_md: "" } : {}), ...r });
  function from(t: string) {
    const filtros: Array<(r: any) => boolean> = [];
    let op: "select" | "insert" | "update" | "upsert" = "select", payload: any, conflito = "", ordem: [string, boolean] | null = null, faixa: [number, number] | null = null, modo: "lista" | "um" | "talvez" = "lista";
    const b: any = {
      select: () => b, order: (c: string, o: any) => ((ordem = [c, o?.ascending !== false]), b), range: (a: number, z: number) => ((faixa = [a, z]), b),
      eq: (c: string, v: any) => (filtros.push((r) => r[c] === v), b), neq: (c: string, v: any) => (filtros.push((r) => r[c] !== v), b),
      gt: (c: string, v: any) => (filtros.push((r) => r[c] != null && r[c] > v), b), lt: (c: string, v: any) => (filtros.push((r) => r[c] != null && r[c] < v), b),
      in: (c: string, v: any[]) => (filtros.push((r) => v.includes(r[c])), b), contains: (c: string, v: any[]) => (filtros.push((r) => v.every((x) => (r[c] || []).includes(x))), b),
      insert: (r: any) => ((op = "insert"), (payload = r), b), update: (r: any) => ((op = "update"), (payload = r), b),
      upsert: (r: any, o: any) => ((op = "upsert"), (payload = r), (conflito = o.onConflict), b),
      single: () => ((modo = "um"), b), maybeSingle: () => ((modo = "talvez"), b),
      then: (ok: any, err: any) => Promise.resolve().then(exec).then(ok, err),
    };
    function exec() {
      const tab = tabelas[t];
      let out: any[];
      if (op === "insert") { out = (Array.isArray(payload) ? payload : [payload]).map((r) => novo(t, r)); tab.push(...out); }
      else if (op === "upsert") {
        out = (Array.isArray(payload) ? payload : [payload]).map((r) => {
          const ex = tab.find((x) => x[conflito] === r[conflito]);
          if (ex) { Object.assign(ex, r); return ex; }
          const n = novo(t, r); tab.push(n); return n;
        });
      } else if (op === "update") {
        out = tab.filter((r) => filtros.every((f) => f(r)));
        for (const r of out) Object.assign(r, payload, r.versao ? { versao: r.versao + 1, atualizado_em: new Date().toISOString() } : {});
      } else {
        out = tab.filter((r) => filtros.every((f) => f(r)));
        if (ordem) { const [c, asc] = ordem; out.sort((a, z) => (a[c] > z[c] ? 1 : a[c] < z[c] ? -1 : 0) * (asc ? 1 : -1)); }
        if (faixa) out = out.slice(faixa[0], faixa[1] + 1);
      }
      out = out.map((r) => ({ ...r }));
      return { data: modo === "lista" ? out : out[0] ?? null, error: modo === "um" && !out.length ? { message: "nenhuma linha" } : null };
    }
    return b;
  }
  const storage = { from: () => ({
    createSignedUrls: async (ps: string[]) => ({ data: ps.map((p) => ({ path: p, signedUrl: `https://sb.test/sign/${p}?token=x` })), error: null }),
    upload: async (p: string, buf: Buffer) => { arquivos.set(p, buf); return { data: { path: p }, error: null }; },
  }) };
  return { from, storage, tabelas, arquivos };
}

const LISTAS = { central: "901318391679", sistema: "1400480000009940" };
const dueMs = dayStart("2026-11-05") + 10 * 3600_000;
function semear(db: ReturnType<typeof supabaseSimulado>) {
  db.tabelas.central_posts.push({ id: "00000000-0000-4000-8000-aaaaaaaaaaaa", clickup_id: "86abc123", nome: "@kaue.fontana — 05/11 — Carrossel — Flex (10h)", status: "revisão", tags: ["reels"],
    due_at: new Date(dueMs).toISOString(), descricao: "Legenda pronta:\nTexto da legenda bem longo para passar dos quarenta caracteres? #mercadolivre #ecommerce #marketplace #vendasonline #vendas",
    descricao_md: "", versao: 1, criado_em: "2026-11-01T10:00:00.000Z", atualizado_em: "2026-11-01T10:00:00.000Z" });
  db.tabelas.central_midias.push({ id: "m1", post_id: "00000000-0000-4000-8000-aaaaaaaaaaaa", ordem: 1, titulo: "slide-01.png", extensao: "png", tipo: "imagem", storage_path: "86abc123/a.png" });
}
// Em modo supabase a Central nunca pode chamar o ClickUp.
function semClickup() { const orig = globalThis.fetch; globalThis.fetch = (async (u: any) => { throw new Error(`chamada de rede proibida: ${u}`); }) as any; return () => { globalThis.fetch = orig; }; }

test("central/supabase: CENTRAL_FONTE padrão é clickup", () => {
  const v = process.env.CENTRAL_FONTE; delete process.env.CENTRAL_FONTE;
  assert.equal(fonteCentral(), "clickup");
  process.env.CENTRAL_FONTE = "supabase"; assert.equal(fonteCentral(), "supabase");
  process.env.CENTRAL_FONTE = "outra"; assert.equal(fonteCentral(), "clickup");
  if (v === undefined) delete process.env.CENTRAL_FONTE; else process.env.CENTRAL_FONTE = v;
});

test("central/supabase: lista, detalha com URL assinada, aprova e audita sem rede", async () => {
  const volta = semClickup();
  try {
    const db = supabaseSimulado(); semear(db);
    const f = criarFonteSupabase(db, LISTAS);
    const cards = await listCards("2026-11-05", 1, f);
    assert.equal(cards.length, 1); assert.equal(cards[0].id, "86abc123"); assert.equal(cards[0].state, "revisao"); assert.equal(cards[0].hour, "10h");
    const d = await cardDetalhe("86abc123", f);
    assert.deepEqual(d.imagens, ["https://sb.test/sign/86abc123/a.png?token=x"]);
    assert.ok(d.legenda.includes("#vendas"));
    await aprovarCard("86abc123", f);
    assert.equal(db.tabelas.central_posts[0].status, "aprovado");
    assert.equal(db.tabelas.central_posts[0].versao, 2);
    assert.equal(db.tabelas.central_auditoria.length, 1);
  } finally { volta(); }
});

test("central/supabase: correção, histórico, horário e etapa", async () => {
  const db = supabaseSimulado(); semear(db);
  const f = criarFonteSupabase(db, LISTAS);
  await pedirCorrecao("86abc123", "Trocar a foto do slide 2", "kaue@x", f);
  const h = await historicoCard("86abc123", f);
  assert.equal(h.correcoes, 1); assert.equal(h.pendente, true);
  await trocarHorario("86abc123", "2026-11-06", 18, f);
  const p = db.tabelas.central_posts[0];
  assert.equal(p.nome, "@kaue.fontana — 06/11 — Carrossel — Flex (18h)");
  assert.equal(Date.parse(p.due_at), dayStart("2026-11-06") + 18 * 3600_000);
  await moverEtapa("86abc123", "editor", f);
  assert.ok(db.tabelas.central_posts[0].tags.includes("editor"));
  limparCacheFila();
  const fila = await filaAprovacao(f, dayStart("2026-11-01") + 12 * 3600_000);
  assert.ok(fila.itens.some((i) => i.id === "86abc123"));
});

test("central/supabase: conflito de versão bloqueia gravação concorrente", async () => {
  const db = supabaseSimulado(); semear(db);
  const lento = { ...db, from: (t: string) => { const b = db.from(t); const upd = b.update; b.update = (r: any) => { db.tabelas.central_posts[0].versao = 99; return upd(r); }; return b; } };
  const f = criarFonteSupabase(lento, LISTAS);
  await assert.rejects(() => f("/task/86abc123", { method: "PUT", body: JSON.stringify({ status: "aprovado" }) }), ConflitoVersaoError);
});

test("central/supabase: rodada e caixinha viram central_eventos", async () => {
  const db = supabaseSimulado();
  const f = criarFonteSupabase(db, LISTAS);
  const now = dayStart("2026-11-02") + 9 * 3600_000;
  const r = await pedirRodada("kaue@x", f, now);
  assert.equal(r.nova, true);
  assert.equal(db.tabelas.central_eventos[0].tipo, "rodada");
  const st = await salvarCaixinha("abrir", "Me pergunte sobre Full", "kaue@x", f, now, "2026-11-02");
  assert.equal(st.estado, "aberta");
  const cx = db.tabelas.central_eventos.find((e) => e.tipo === "caixinha");
  assert.equal(cx.dia, "2026-11-02");
  await salvarCaixinha("encerrar", null, "kaue@x", f, now + 3600_000, "2026-11-02");
  assert.equal(JSON.parse(db.tabelas.central_eventos.find((e) => e.tipo === "caixinha").descricao).estado, "encerrada");
});

test("central/supabase: comentários do mais novo ao mais antigo, PUT com markdown, etiquetas em eventos", async () => {
  const db = supabaseSimulado(); semear(db);
  const pid = "00000000-0000-4000-8000-aaaaaaaaaaaa";
  db.tabelas.central_comentarios.push({ id: "c1", post_id: pid, autor: "kaue", tipo: "pedido", texto: "antigo", criado_em: "2026-11-01T10:00:00.000Z" },
    { id: "c2", post_id: pid, autor: "mac", tipo: "resposta", texto: "novo", criado_em: "2026-11-01T12:00:00.000Z" });
  const f = criarFonteSupabase(db, LISTAS);
  const r = await f("/task/86abc123/comment");
  assert.deepEqual(r.comments.map((c: any) => c.comment_text), ["novo", "antigo"]);
  for (const [k, v] of [["markdown_content", "md1"], ["markdown_description", "md2"], ["description", "txt"]]) {
    await f("/task/86abc123", { method: "PUT", body: JSON.stringify({ [k]: v }) });
    assert.equal(db.tabelas.central_posts[0].descricao, v); assert.equal(db.tabelas.central_posts[0].descricao_md, v);
  }
  const ev = await f(`/list/${LISTAS.sistema}/task`, { method: "POST", body: JSON.stringify({ name: "[Rodada] x", tags: ["Rodada", "RODADA-PEDIDO"] }) });
  assert.deepEqual(db.tabelas.central_eventos[0].tags, ["rodada", "rodada-pedido"]);
  await f(`/task/${ev.id}/tag/Rodada-Pronta`, { method: "POST" });
  await f(`/task/${ev.id}/tag/rodada-pedido`, { method: "DELETE" });
  assert.deepEqual(db.tabelas.central_eventos[0].tags, ["rodada", "rodada-pronta"]);
  await f(`/task/${ev.id}`, { method: "PUT", body: JSON.stringify({ markdown_description: "ok" }) });
  assert.equal(db.tabelas.central_eventos[0].descricao_md, "ok");
});

test("central/supabase: fila e miniaturas em lote (poucas consultas, sem N chamadas)", async () => {
  const db = supabaseSimulado(); semear(db);
  db.tabelas.central_posts.push({ ...db.tabelas.central_posts[0], id: "00000000-0000-4000-8000-bbbbbbbbbbbb", clickup_id: "86abc999", nome: "@kaue.fontana — 05/11 — Carrossel — Outro (12h)" });
  db.tabelas.central_midias.push({ id: "m2", post_id: "00000000-0000-4000-8000-bbbbbbbbbbbb", ordem: 2, titulo: "slide-10.png", extensao: "png", tipo: "imagem", storage_path: "86abc999/b.png" },
    { id: "m3", post_id: "00000000-0000-4000-8000-bbbbbbbbbbbb", ordem: 1, titulo: "slide-2.png", extensao: "png", tipo: "imagem", storage_path: "86abc999/a.png" });
  db.tabelas.central_comentarios.push({ id: "c1", post_id: "00000000-0000-4000-8000-bbbbbbbbbbbb", autor: "kaue", tipo: "pedido", texto: "Correção pedida pela Central de Marketing (k):\ntroca", criado_em: "2026-11-01T10:00:00.000Z" });
  const consultas: string[] = [];
  const contado = { ...db, from: (t: string) => { consultas.push(t); return db.from(t); } };
  const f = criarFonteSupabase(contado, LISTAS);
  const volta = semClickup();
  try {
    limparCacheComentarios(); limparCacheFila();
    const fila = await filaAprovacao(f, dayStart("2026-11-02") + 12 * 3600_000); // outro dia: não usa o cache de listCards do teste anterior
    assert.equal(fila.itens.find((i) => i.id === "86abc999")?.fila, "aguardando");
    assert.ok(consultas.filter((t) => t === "central_comentarios").length <= 1, consultas.join(","));
    consultas.length = 0;
    const [a, b] = await Promise.all([thumbDoCard("86abc123", f), thumbDoCard("86abc999", f)]);
    assert.equal(a, "https://sb.test/sign/86abc123/a.png?token=x");
    assert.equal(b, "https://sb.test/sign/86abc999/a.png?token=x"); // slide-2 antes de slide-10
    assert.equal(consultas.filter((t) => t === "central_midias").length, 1);
    const rs = await resumosCorrecao([{ id: "86abc123", updated: 1 } as any], f);
    assert.equal(rs.get("86abc123")?.correcoes, 0);
  } finally { volta(); }
});

test("central/importação: idempotente (rodar 2x não duplica) e sobe mídias", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "central-imp-"));
  fs.mkdirSync(path.join(dir, "anexos"));
  fs.writeFileSync(path.join(dir, "lista_901318391679.json"), JSON.stringify({ tasks: [
    { id: "86abc123", name: "@kaue.fontana — 05/11 — Carrossel — Flex (10h)", status: { status: "revisão" }, tags: [{ name: "Corrigido" }], due_date: String(dueMs), list: { id: "901318391679" },
      comments: [{ id: "c1", comment_text: "Correção pedida pela Central de Marketing (k): trocar", date: "1761900000000", user: { username: "kaue" } }] }] }));
  fs.writeFileSync(path.join(dir, "lista_sistema.json"), JSON.stringify([{ id: "86sis001", name: "[Rodada] 01/11 10:00", tags: [{ name: "rodada" }], status: { status: "to do" }, list: { id: "1400480000009940" } }]));
  fs.writeFileSync(path.join(dir, "anexos", "86abc123_253940c6-cc80-4d3b-af20-89e0d2173004.png_slide-01.png"), "png");
  const db = supabaseSimulado();
  const simul = await importar(db, dir, false, () => {});
  assert.equal(db.tabelas.central_posts.length, 0); assert.equal(simul.midias, 1);
  for (let i = 0; i < 2; i++) await importar(db, dir, true, () => {});
  assert.equal(db.tabelas.central_posts.length, 1);
  assert.deepEqual(db.tabelas.central_posts[0].tags, ["corrigido"]);
  assert.equal(db.tabelas.central_eventos.length, 1);
  assert.equal(db.tabelas.central_comentarios.length, 1);
  assert.equal(db.tabelas.central_midias.length, 1);
  assert.ok(db.arquivos.has("86abc123/253940c6-cc80-4d3b-af20-89e0d2173004.png"));
  assert.deepEqual(lerAnexo("17tqamf0w3t_7ae5f766-40f6-4499-bd7d-a0962f63a0f9.pdf_full.pdf"), { taskId: "17tqamf0w3t", attachmentId: "7ae5f766-40f6-4499-bd7d-a0962f63a0f9", ext: "pdf", titulo: "full.pdf" });
});

// ---- Ressalvas do parecer de segurança ----
test("central/ressalvas: auditoria grava o e-mail logado e a autoria continua painel", async () => {
  const db = supabaseSimulado(); semear(db);
  const f = criarFonteSupabase(db, LISTAS);
  await comUsuarioCentral("Kaue@X.com ", async () => {
    await aprovarCard("86abc123", f);
    await f(`/list/${LISTAS.sistema}/task`, { method: "POST", body: JSON.stringify({ name: "[Sugestão] 86abc123", description: "x", tags: ["sugestao"] }) });
  });
  assert.deepEqual([...new Set(db.tabelas.central_auditoria.map((a: any) => a.quem))], ["kaue@x.com"]);
  assert.equal(db.tabelas.central_eventos[0].criado_por, "painel");
  // a checagem de criador das revisões segue aceitando o que o painel criou: não vira "conteúdo inválido"
  const s = await ultimaSugestao("86abc123", f);
  assert.equal(s?.estado, "pedido");
  await f("/task/86abc123/tag/x", { method: "POST" });
  assert.equal(db.tabelas.central_auditoria.at(-1).quem, "painel"); // fora de requisição (rotinas): padrão
});

test("central/ressalvas: aprovar coringa só marca a etiqueta, sem mudar status", async () => {
  const db = supabaseSimulado(); semear(db);
  const p = db.tabelas.central_posts[0]; p.tags = ["coringa"];
  const f = criarFonteSupabase(db, LISTAS);
  assert.equal(coringaAprovado((await listCoringas(f))[0]), false);
  await aprovarCoringa("86abc123", f);
  assert.ok(db.tabelas.central_posts[0].tags.includes("coringa-aprovado"));
  assert.equal(db.tabelas.central_posts[0].status, "revisão");
  assert.equal(coringaAprovado((await listCoringas(f))[0]), true);
});

test("central/ressalvas: recusa aprovar o que não é coringa, usado ou sem mídia/legenda", async () => {
  for (const [tags, semMidia] of [[["reels"], false], [["coringa", "coringa-usado"], false], [["coringa"], true]] as Array<[string[], boolean]>) {
    const db = supabaseSimulado(); semear(db);
    db.tabelas.central_posts[0].tags = tags;
    if (semMidia) db.tabelas.central_midias.length = 0;
    await assert.rejects(aprovarCoringa("86abc123", criarFonteSupabase(db, LISTAS)));
    assert.ok(!db.tabelas.central_posts[0].tags.includes("coringa-aprovado"));
  }
});
