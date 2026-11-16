// PRJ-TI-008 — Fonte Supabase da Central de Marketing.
// A Central fala com a "API do ClickUp" por caminhos (/list/:id/task, /task/:id, /task/:id/comment...).
// Em CENTRAL_FONTE=supabase este adaptador responde aos MESMOS caminhos, no MESMO formato, lendo e gravando
// nas tabelas central_* e no bucket privado central-midias. Nenhuma chamada sai para o ClickUp.

import { AsyncLocalStorage } from "node:async_hooks";

export const BUCKET_CENTRAL = "central-midias";
export const USUARIO_PAINEL = "painel";
// Quem fez a ação (e-mail do usuário logado) vale só para central_auditoria.quem. A autoria das linhas (criado_por) e o
// /user continuam "painel": as checagens de criador do painel e do Mac (central_db.ESCRITORES) dependem disso.
const usuarioDaRequisicao = new AsyncLocalStorage<string>();
export const comUsuarioCentral = <T,>(email: string | null | undefined, fn: () => T): T => usuarioDaRequisicao.run(String(email || "").trim().toLowerCase() || USUARIO_PAINEL, fn);
export const usuarioCentralAtual = () => usuarioDaRequisicao.getStore() || USUARIO_PAINEL;
export type FonteCentral = "clickup" | "supabase";
export const fonteCentral = (): FonteCentral => (process.env.CENTRAL_FONTE === "supabase" ? "supabase" : "clickup");

export class ConflitoVersaoError extends Error { status = 409; constructor() { super("O card mudou enquanto você editava. Recarregue e tente de novo."); } }

type Db = any; // cliente supabase-js (ou o simulado dos testes)
const TIPOS_EVENTO = ["rodada", "caixinha", "sugestao", "fotos", "resumo", "radar"];

export type IdsListas = { central: string; sistema: string };

const ms = (iso: string | null | undefined) => (iso ? String(Date.parse(iso)) : null);
function chk(r: { data: any; error: any }) { if (r.error) throw new Error(`Supabase: ${r.error.message || r.error}`); return r.data; }

export function tipoEventoDe(nome: string, tags: string[]): string {
  const t = tags.map((x) => x.toLowerCase());
  if (t.includes("caixinha-estado") || /^\[Caixinha\]/.test(nome)) return "caixinha";
  if (t.includes("sugestao") || /^\[Sugestão\]/.test(nome)) return "sugestao";
  if (t.includes("rodada") || /^\[Rodada\]/.test(nome)) return "rodada";
  if (t.includes("fotos") || /^\[Fotos\]/.test(nome)) return "fotos";
  if (t.includes("resumo")) return "resumo";
  if (/^\[Radar\]/i.test(nome)) return "radar";
  return "outro";
}
export const tipoMidia = (ext: string) => /^(png|jpe?g|webp)$/i.test(ext) ? "imagem" : /^(mp4|mov)$/i.test(ext) ? "video" : /^pdf$/i.test(ext) ? "pdf" : "outro";

// Linha do banco -> tarefa no formato do ClickUp (só os campos que a Central usa).
function postParaTarefa(p: any, listaId: string, anexos: any[] = [], midiaTipos?: string[]) {
  return { midia_tipos: midiaTipos, id: p.clickup_id || p.id, name: p.nome, status: { status: p.status }, tags: (p.tags || []).map((name: string) => ({ name })),
    due_date: ms(p.due_at), date_updated: ms(p.atualizado_em), date_created: ms(p.criado_em), url: p.url_legado || `/marketing/central/card/${p.clickup_id || p.id}`,
    description: p.descricao, markdown_description: p.descricao_md || p.descricao, list: { id: listaId }, attachments: anexos, creator: { id: p.criado_por }, versao: p.versao, ig_media_id: p.ig_media_id ?? null };
}
function eventoParaTarefa(e: any, listaId: string) {
  return { id: e.clickup_id || e.id, name: e.nome, status: { status: e.status }, tags: (e.tags || []).map((name: string) => ({ name })),
    description: e.descricao, markdown_description: e.descricao_md || e.descricao, text_content: e.descricao, date_created: ms(e.criado_em), date_updated: ms(e.atualizado_em),
    url: `/marketing/central/sistema/${e.clickup_id || e.id}`, list: { id: listaId }, creator: { id: e.criado_por }, versao: e.versao };
}

// PUT: markdown_content / markdown_description / description gravam descricao_md e descricao (igual ao central_db.py do Mac).
function descricaoDoCorpo(body: any, patch: any) {
  for (const k of ["markdown_content", "markdown_description", "description"]) {
    if (typeof body?.[k] === "string") { patch.descricao_md = patch.descricao = body[k]; return; }
  }
}
// Comentário no formato do ClickUp (a lista sai do mais novo para o mais antigo, como o ClickUp devolve).
const comentarioParaClickup = (c: any) => ({ id: c.clickup_comment_id || c.id, comment_text: c.texto, date: ms(c.criado_em), tipo: c.tipo, user: { username: c.autor } });
const pedacos = <T,>(xs: T[], n = 150) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export type FonteSupabase = ((path: string, init?: RequestInit) => Promise<any>) & {
  comentariosEmLote: (ids: string[]) => Promise<Map<string, any[]>>;
  thumbsEmLote: (ids: string[]) => Promise<Map<string, { lista: string; thumb: string | null; updated: number }>>;
  trocarCapa: (id: string, jpeg: Buffer) => Promise<void>;
};

export function criarFonteSupabase(db: Db, listas: IdsListas, auditor: () => string = usuarioCentralAtual) {
  const quem = USUARIO_PAINEL;
  const ehUuid = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
  async function acharPost(id: string) {
    const col = ehUuid(id) ? "id" : "clickup_id";
    return chk(await db.from("central_posts").select("*").eq(col, id).maybeSingle());
  }
  async function acharEvento(id: string) {
    const col = ehUuid(id) ? "id" : "clickup_id";
    return chk(await db.from("central_eventos").select("*").eq(col, id).maybeSingle());
  }
  async function auditar(tabela: string, registro_id: string, acao: string, antes: any, depois: any) {
    chk(await db.from("central_auditoria").insert({ tabela, registro_id, acao, quem: auditor(), antes, depois }));
  }
  async function anexosDe(postId: string) {
    const ms_ = chk(await db.from("central_midias").select("*").eq("post_id", postId).order("ordem", { ascending: true })) || [];
    if (!ms_.length) return [];
    const assin = chk(await db.storage.from(BUCKET_CENTRAL).createSignedUrls(ms_.map((m: any) => m.storage_path), 3600)) || [];
    return ms_.map((m: any, i: number) => {
      const url = assin[i]?.signedUrl || null;
      return { id: m.clickup_attachment_id || m.id, title: m.titulo, extension: m.extensao, url, thumbnail_small: url, thumbnail_medium: url, thumbnail_large: url };
    });
  }
  // Atualização com trava otimista: só grava se a versão ainda for a lida.
  async function atualizar(tabela: string, linha: any, patch: any) {
    const r = chk(await db.from(tabela).update(patch).eq("id", linha.id).eq("versao", linha.versao).select());
    if (!r || !r.length) throw new ConflitoVersaoError();
    await auditar(tabela, linha.id, "update", linha, r[0]);
    return r[0];
  }

  // Posts por id do card (clickup_id ou uuid) em poucas consultas (select/in).
  async function postsPorIds(ids: string[], cols = "*") {
    const uniq = [...new Set(ids.map(String))];
    const out = new Map<string, any>();
    // ids já vistos numa listagem recente: dispensam a consulta de posts quando só o uuid interessa
    if (cols === "id,clickup_id") for (const i of uniq) { const u = ehUuid(i) ? i : uuidDe.get(i); if (u) out.set(i, { id: u, clickup_id: ehUuid(i) ? null : i }); }
    const resta = uniq.filter((i) => !out.has(i));
    const porCol: Array<[string, string[]]> = [["id", resta.filter(ehUuid)], ["clickup_id", resta.filter((i) => !ehUuid(i))]];
    await Promise.all(porCol.flatMap(([col, vs]) => pedacos(vs).map(async (pc) => {
      for (const p of chk(await db.from("central_posts").select(cols).in(col, pc)) || []) out.set(String(p[col]), p);
    })));
    return out;
  }
  const uuidDe = new Map<string, string>(); // clickup_id -> uuid (o vínculo não muda)
  async function comentariosEmLote(ids: string[]) {
    const posts = await postsPorIds(ids, "id,clickup_id");
    const porPost = new Map<string, any[]>();
    const pids = [...new Set([...posts.values()].map((p: any) => p.id))];
    await Promise.all(pedacos(pids).map(async (pc) => {
      const cs = chk(await db.from("central_comentarios").select("*").in("post_id", pc).order("criado_em", { ascending: false })) || [];
      for (const c of cs) { if (!porPost.has(c.post_id)) porPost.set(c.post_id, []); porPost.get(c.post_id)!.push(comentarioParaClickup(c)); }
    }));
    const out = new Map<string, any[]>();
    for (const [id, p] of posts) out.set(id, porPost.get(p.id) || []);
    return out;
  }
  // Primeira imagem (ordem do título, como primeiraImagem) de cada card, com URLs assinadas num só pedido.
  async function thumbsEmLote(ids: string[]) {
    const posts = await postsPorIds(ids, "id,clickup_id");
    const pids = [...new Set([...posts.values()].map((p: any) => p.id))];
    const ms_: any[] = [];
    await Promise.all(pedacos(pids).map(async (pc) => {
      ms_.push(...(chk(await db.from("central_midias").select("post_id,titulo,extensao,storage_path,ordem").in("post_id", pc).eq("tipo", "imagem")) || []));
    }));
    const primeira = new Map<string, any>();
    for (const m of ms_) {
      const a = primeira.get(m.post_id);
      if (!a || String(m.titulo).localeCompare(String(a.titulo), "pt-BR", { numeric: true }) < 0) primeira.set(m.post_id, m);
    }
    const escolhidas = [...primeira.values()];
    const assin = escolhidas.length ? chk(await db.storage.from(BUCKET_CENTRAL).createSignedUrls(escolhidas.map((m) => m.storage_path), 3600)) || [] : [];
    const urlDe = new Map<string, string | null>(escolhidas.map((m, i) => [m.post_id, assin[i]?.signedUrl || null]));
    const out = new Map<string, { lista: string; thumb: string | null; updated: number }>();
    for (const [id, p] of posts) out.set(id, { lista: listas.central, thumb: urlDe.get(p.id) || null, updated: 0 });
    return out;
  }

  // Capa nova: sobe, aponta a linha e só então remove a antiga (nunca fica sem capa nem acumula).
  async function trocarCapa(id: string, jpeg: Buffer) {
    const p = await acharPost(id);
    if (!p) throw new Error("Card não encontrado.");
    const ms_ = chk(await db.from("central_midias").select("*").eq("post_id", p.id)) || [];
    const m = ms_.find((x: any) => x.tipo === "imagem" && /capa/i.test(String(x.titulo)));
    const novo = `${m ? String(m.storage_path).replace(/[^/]*$/, "") : `${p.clickup_id || p.id}/`}capa-reel-${Date.now()}.jpg`;
    chk(await db.storage.from(BUCKET_CENTRAL).upload(novo, jpeg, { contentType: "image/jpeg", upsert: false }));
    if (!m) { // primeira capa do card
      const n = chk(await db.from("central_midias").insert({ post_id: p.id, ordem: ms_.reduce((x: number, y: any) => Math.max(x, y.ordem || 0), 0) + 1, titulo: "capa-reel.jpg", extensao: "jpg", tipo: "imagem", storage_path: novo, tamanho: jpeg.length }).select().single());
      await auditar("central_midias", n.id, "insert", null, n);
      return;
    }
    const r = chk(await db.from("central_midias").update({ storage_path: novo, titulo: "capa-reel.jpg", extensao: "jpg", tamanho: jpeg.length }).eq("id", m.id).select());
    await auditar("central_midias", m.id, "update", m, r?.[0] ?? null);
    await db.storage.from(BUCKET_CENTRAL).remove([m.storage_path]);
  }
  async function listarPosts(q: URLSearchParams) {
    // Listagem sem include_markdown_description não leva a descrição (a Central só usa nome, status, etiquetas e data aqui).
    const leve = q.get("include_markdown_description") !== "true";
    let s = db.from("central_posts").select(leve ? "id,clickup_id,nome,status,tags,due_at,ig_media_id,url_legado,criado_por,criado_em,atualizado_em,versao" : "*");
    const gt = q.get("due_date_gt"), lt = q.get("due_date_lt");
    if (gt) s = s.gt("due_at", new Date(Number(gt)).toISOString());
    if (lt) s = s.lt("due_at", new Date(Number(lt)).toISOString());
    if (q.get("sem_data") === "true") s = s.is("due_at", null); // card sem data: os avisos não precisam ler a lista inteira
    const tags = q.getAll("tags[]"); if (tags.length) s = s.contains("tags", tags);
    const sts = q.getAll("statuses[]"); if (sts.length) s = s.in("status", sts);
    if (q.get("include_closed") === "false") s = s.neq("status", "fechado");
    const page = Number(q.get("page") || 0), tam = Math.min(1000, Math.max(1, Number(q.get("page_size")) || 100));
    s = s.order("due_at", { ascending: true }).order("id", { ascending: true }).range(page * tam, page * tam + tam - 1);
    const linhas = chk(await s) || [];
    for (const p of linhas) if (p.clickup_id) uuidDe.set(p.clickup_id, p.id);
    // O formato do card vem da mídia real (vídeo = Reel): a listagem leva os tipos, sem URL assinada.
    const tipos = new Map<string, string[]>();
    await Promise.all(pedacos(linhas.map((p: any) => p.id)).map(async (pc) => {
      if (!pc.length) return;
      for (const m of chk(await db.from("central_midias").select("post_id,tipo").in("post_id", pc)) || []) tipos.set(m.post_id, [...(tipos.get(m.post_id) || []), m.tipo]);
    }));
    return { tasks: linhas.map((p: any) => postParaTarefa(p, listas.central, [], tipos.get(p.id) || [])) };
  }
  async function listarEventos(q: URLSearchParams) {
    let s = db.from("central_eventos").select("*");
    const tags = q.getAll("tags[]"); if (tags.length) s = s.contains("tags", tags);
    s = s.order("criado_em", { ascending: false }).range(0, 499);
    return { tasks: (chk(await s) || []).map((e: any) => eventoParaTarefa(e, listas.sistema)) };
  }
  async function criarEvento(body: any) {
    const tags: string[] = (body.tags || []).map((t: any) => String(t).toLowerCase());
    const tipo = tipoEventoDe(String(body.name || ""), tags);
    const linha = { nome: String(body.name || ""), tipo: TIPOS_EVENTO.includes(tipo) ? tipo : "outro", tags, descricao: String(body.description || ""), criado_por: quem,
      dia: /^\[Caixinha\]/.test(String(body.name)) ? (() => { try { return JSON.parse(body.description).dia || null; } catch { return null; } })() : null };
    const e = chk(await db.from("central_eventos").insert(linha).select().single());
    await auditar("central_eventos", e.id, "insert", null, e);
    return eventoParaTarefa(e, listas.sistema);
  }

  // O painel só cria card de vídeo 3D (pedido em texto livre, PRJ-TI-009). Os demais cards nascem no Mac.
  async function criarPost(body: any) {
    const tags: string[] = (body.tags || []).map((t: any) => String(t).toLowerCase());
    if (!tags.includes("video-3d")) throw new Error("A Central só cria card de vídeo 3D.");
    const descricao = String(body.description || "");
    const p = chk(await db.from("central_posts").insert({ nome: String(body.name || ""), status: String(body.status || "stand-by"), tags, descricao, descricao_md: descricao, criado_por: quem }).select().single());
    await auditar("central_posts", p.id, "insert", null, p);
    return postParaTarefa(p, listas.central);
  }

  const fetcher = async function fetcher(path: string, init: RequestInit = {}): Promise<any> {
    const metodo = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(String(init.body)) : {};
    const [rota, qs = ""] = path.split("?");
    const q = new URLSearchParams(qs);
    let m: RegExpMatchArray | null;

    if (rota === "/user") return { user: { id: USUARIO_PAINEL, username: "Painel" } };

    if ((m = rota.match(/^\/list\/([^/]+)\/task$/))) {
      if (m[1] === listas.central) { if (metodo === "GET") return listarPosts(q); if (metodo === "POST") return criarPost(body); }
      else if (m[1] === listas.sistema) { if (metodo === "GET") return listarEventos(q); if (metodo === "POST") return criarEvento(body); }
      throw new Error("Lista desconhecida na Central.");
    }

    if ((m = rota.match(/^\/task\/([^/]+)\/comment$/))) {
      const p = await acharPost(m[1]);
      if (!p) throw new Error("Card não encontrado.");
      if (metodo === "GET") {
        const cs = chk(await db.from("central_comentarios").select("*").eq("post_id", p.id).order("criado_em", { ascending: false })) || [];
        return { comments: cs.map(comentarioParaClickup) };
      }
      if (metodo === "POST") {
        const texto = String(body.comment_text || "");
        const tipo = /^Correção pedida pela Central/i.test(texto) ? "pedido" : /^(\s*✅|Ajuste aplicado|Correção|Card anterior)/i.test(texto) ? "resposta" : "sistema";
        const c = chk(await db.from("central_comentarios").insert({ post_id: p.id, autor: quem, tipo, texto }).select().single());
        await auditar("central_comentarios", c.id, "insert", null, c);
        if (tipo === "resposta") chk(await db.from("central_comentarios").update({ resolvido_em: new Date().toISOString() }).eq("post_id", p.id).eq("tipo", "pedido").is("resolvido_em", null));
        return { id: c.id };
      }
    }

    if ((m = rota.match(/^\/task\/([^/]+)\/tag\/([^/]+)$/)) && (metodo === "POST" || metodo === "DELETE")) {
      const tag = decodeURIComponent(m[2]).toLowerCase();
      const novas = (atuais: string[]) => { const t = (atuais || []).map((x) => String(x).toLowerCase()); return metodo === "DELETE" ? t.filter((x) => x !== tag) : t.includes(tag) ? t : [...t, tag]; };
      const p = await acharPost(m[1]);
      if (p) { await atualizar("central_posts", p, { tags: novas(p.tags) }); return {}; }
      const e = await acharEvento(m[1]);
      if (e) { await atualizar("central_eventos", e, { tags: novas(e.tags) }); return {}; }
      throw new Error("Card não encontrado.");
    }

    if ((m = rota.match(/^\/task\/([^/]+)$/))) {
      const p = await acharPost(m[1]);
      if (p) {
        if (metodo === "GET") return postParaTarefa(p, listas.central, await anexosDe(p.id));
        if (metodo === "PUT") {
          // versao_esperada: quem leu o card antes de editar não sobrescreve o que mudou depois da leitura.
          if (body.versao_esperada != null && Number(body.versao_esperada) !== Number(p.versao)) throw new ConflitoVersaoError();
          const patch: any = {};
          if (body.status) patch.status = String(body.status);
          if (body.name) patch.nome = String(body.name);
          if (body.due_date) patch.due_at = new Date(Number(body.due_date)).toISOString();
          // Post feito pelo app do Instagram (card TI 17tqamf7f68): o painel guarda o id do post reconhecido. Nunca troca um id já gravado.
          if (body.ig_media_id != null) {
            const ig = String(body.ig_media_id);
            if (!/^\d{5,30}$/.test(ig)) throw new Error("Código do post inválido.");
            if (p.ig_media_id && String(p.ig_media_id) !== ig) throw new Error("Esse card já tem outro post do Instagram.");
            patch.ig_media_id = ig;
          }
          descricaoDoCorpo(body, patch);
          return postParaTarefa(await atualizar("central_posts", p, patch), listas.central);
        }
      }
      const e = await acharEvento(m[1]);
      if (e) {
        if (metodo === "GET") return eventoParaTarefa(e, listas.sistema);
        if (metodo === "PUT") {
          const patch: any = {};
          if (body.status) patch.status = String(body.status);
          // O nome do pedido carrega o período ("[Planejar] de a até"): sem isto, Preencher repetia o período antigo (Kaue, 07/11).
          if (body.name) patch.nome = String(body.name).slice(0, 300);
          descricaoDoCorpo(body, patch);
          return eventoParaTarefa(await atualizar("central_eventos", e, patch), listas.sistema);
        }
      }
      throw new Error("Card não encontrado.");
    }

    throw new Error(`Caminho não suportado na fonte Supabase: ${metodo} ${rota}`);
  };
  return Object.assign(fetcher, { comentariosEmLote, thumbsEmLote, trocarCapa }) as FonteSupabase;
}
