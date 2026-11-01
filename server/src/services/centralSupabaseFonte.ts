// PRJ-TI-008 — Fonte Supabase da Central de Marketing.
// A Central fala com a "API do ClickUp" por caminhos (/list/:id/task, /task/:id, /task/:id/comment...).
// Em CENTRAL_FONTE=supabase este adaptador responde aos MESMOS caminhos, no MESMO formato, lendo e gravando
// nas tabelas central_* e no bucket privado central-midias. Nenhuma chamada sai para o ClickUp.

export const BUCKET_CENTRAL = "central-midias";
export const USUARIO_PAINEL = "painel";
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
function postParaTarefa(p: any, listaId: string, anexos: any[] = []) {
  return { id: p.clickup_id || p.id, name: p.nome, status: { status: p.status }, tags: (p.tags || []).map((name: string) => ({ name })),
    due_date: ms(p.due_at), date_updated: ms(p.atualizado_em), date_created: ms(p.criado_em), url: p.url_legado || `/marketing/central/card/${p.clickup_id || p.id}`,
    description: p.descricao, markdown_description: p.descricao_md || p.descricao, list: { id: listaId }, attachments: anexos, creator: { id: p.criado_por }, versao: p.versao };
}
function eventoParaTarefa(e: any, listaId: string) {
  return { id: e.clickup_id || e.id, name: e.nome, status: { status: e.status }, tags: (e.tags || []).map((name: string) => ({ name })),
    description: e.descricao, markdown_description: e.descricao_md || e.descricao, text_content: e.descricao, date_created: ms(e.criado_em), date_updated: ms(e.atualizado_em),
    url: `/marketing/central/sistema/${e.clickup_id || e.id}`, list: { id: listaId }, creator: { id: e.criado_por }, versao: e.versao };
}

export function criarFonteSupabase(db: Db, listas: IdsListas, quem = USUARIO_PAINEL) {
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
    chk(await db.from("central_auditoria").insert({ tabela, registro_id, acao, quem, antes, depois }));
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

  async function listarPosts(q: URLSearchParams) {
    let s = db.from("central_posts").select("*");
    const gt = q.get("due_date_gt"), lt = q.get("due_date_lt");
    if (gt) s = s.gt("due_at", new Date(Number(gt)).toISOString());
    if (lt) s = s.lt("due_at", new Date(Number(lt)).toISOString());
    const tags = q.getAll("tags[]"); if (tags.length) s = s.contains("tags", tags);
    const sts = q.getAll("statuses[]"); if (sts.length) s = s.in("status", sts);
    if (q.get("include_closed") === "false") s = s.neq("status", "fechado");
    const page = Number(q.get("page") || 0);
    s = s.order("due_at", { ascending: true }).range(page * 100, page * 100 + 99);
    return { tasks: (chk(await s) || []).map((p: any) => postParaTarefa(p, listas.central)) };
  }
  async function listarEventos(q: URLSearchParams) {
    let s = db.from("central_eventos").select("*");
    const tags = q.getAll("tags[]"); if (tags.length) s = s.contains("tags", tags);
    s = s.order("criado_em", { ascending: false }).range(0, 499);
    return { tasks: (chk(await s) || []).map((e: any) => eventoParaTarefa(e, listas.sistema)) };
  }
  async function criarEvento(body: any) {
    const tags: string[] = (body.tags || []).map(String);
    const tipo = tipoEventoDe(String(body.name || ""), tags);
    const linha = { nome: String(body.name || ""), tipo: TIPOS_EVENTO.includes(tipo) ? tipo : "outro", tags, descricao: String(body.description || ""), criado_por: quem,
      dia: /^\[Caixinha\]/.test(String(body.name)) ? (() => { try { return JSON.parse(body.description).dia || null; } catch { return null; } })() : null };
    const e = chk(await db.from("central_eventos").insert(linha).select().single());
    await auditar("central_eventos", e.id, "insert", null, e);
    return eventoParaTarefa(e, listas.sistema);
  }

  return async function fetcher(path: string, init: RequestInit = {}): Promise<any> {
    const metodo = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(String(init.body)) : {};
    const [rota, qs = ""] = path.split("?");
    const q = new URLSearchParams(qs);
    let m: RegExpMatchArray | null;

    if (rota === "/user") return { user: { id: USUARIO_PAINEL, username: "Painel" } };

    if ((m = rota.match(/^\/list\/([^/]+)\/task$/))) {
      if (m[1] === listas.central) { if (metodo === "GET") return listarPosts(q); }
      else if (m[1] === listas.sistema) { if (metodo === "GET") return listarEventos(q); if (metodo === "POST") return criarEvento(body); }
      throw new Error("Lista desconhecida na Central.");
    }

    if ((m = rota.match(/^\/task\/([^/]+)\/comment$/))) {
      const p = await acharPost(m[1]);
      if (!p) throw new Error("Card não encontrado.");
      if (metodo === "GET") {
        const cs = chk(await db.from("central_comentarios").select("*").eq("post_id", p.id).order("criado_em", { ascending: true })) || [];
        return { comments: cs.map((c: any) => ({ id: c.clickup_comment_id || c.id, comment_text: c.texto, date: ms(c.criado_em), user: { username: c.autor } })) };
      }
      if (metodo === "POST") {
        const texto = String(body.comment_text || "");
        const tipo = /^Correção pedida pela Central/i.test(texto) ? "pedido" : /^(Ajuste aplicado|Correção)/i.test(texto) ? "resposta" : "sistema";
        const c = chk(await db.from("central_comentarios").insert({ post_id: p.id, autor: quem, tipo, texto }).select().single());
        await auditar("central_comentarios", c.id, "insert", null, c);
        return { id: c.id };
      }
    }

    if ((m = rota.match(/^\/task\/([^/]+)\/tag\/([^/]+)$/))) {
      const p = await acharPost(m[1]);
      if (!p) throw new Error("Card não encontrado.");
      const tag = decodeURIComponent(m[2]).toLowerCase();
      const tags = metodo === "DELETE" ? (p.tags || []).filter((t: string) => t !== tag) : [...new Set([...(p.tags || []), tag])];
      await atualizar("central_posts", p, { tags });
      return {};
    }

    if ((m = rota.match(/^\/task\/([^/]+)$/))) {
      const p = await acharPost(m[1]);
      if (p) {
        if (metodo === "GET") return postParaTarefa(p, listas.central, await anexosDe(p.id));
        if (metodo === "PUT") {
          const patch: any = {};
          if (body.status) patch.status = String(body.status);
          if (body.name) patch.nome = String(body.name);
          if (body.due_date) patch.due_at = new Date(Number(body.due_date)).toISOString();
          if (typeof body.description === "string") patch.descricao = body.description;
          return postParaTarefa(await atualizar("central_posts", p, patch), listas.central);
        }
      }
      const e = await acharEvento(m[1]);
      if (e) {
        if (metodo === "GET") return eventoParaTarefa(e, listas.sistema);
        if (metodo === "PUT") {
          const patch: any = {};
          if (body.status) patch.status = String(body.status);
          if (typeof body.description === "string") patch.descricao = body.description;
          return eventoParaTarefa(await atualizar("central_eventos", e, patch), listas.sistema);
        }
      }
      throw new Error("Card não encontrado.");
    }

    throw new Error(`Caminho não suportado na fonte Supabase: ${metodo} ${rota}`);
  };
}
