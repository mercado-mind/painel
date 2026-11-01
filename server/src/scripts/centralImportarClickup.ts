// PRJ-TI-008 — Importação única (idempotente) do export do ClickUp para as tabelas central_* e o bucket central-midias.
// Uso:  npx tsx src/scripts/centralImportarClickup.ts --dir ~/Backups/painel-2026-11-01/clickup            (simulação: só conta)
//       npx tsx src/scripts/centralImportarClickup.ts --dir ~/Backups/painel-2026-11-01/clickup --aplicar  (grava)
// Entrada: <dir>/lista_*.json (tarefas da API do ClickUp: array ou {tasks:[...]}; comentários em task.comments,
//          ou em <dir>/comentarios/<task_id>.json) e <dir>/anexos/<task_id>_<attachment_id>.<ext>_<titulo>.
// Rodar de novo não duplica nada: upsert por clickup_id / clickup_attachment_id / clickup_comment_id e upload com upsert.
import fs from "node:fs";
import path from "node:path";
import { BUCKET_CENTRAL, tipoEventoDe, tipoMidia } from "../services/centralSupabaseFonte";
import { tipoComentario } from "../services/centralMarketingService";

export const LISTA_CENTRAL = process.env.CENTRAL_MKT_CLICKUP_LIST || "901318391679";
export const LISTA_SISTEMA = process.env.CENTRAL_MKT_SISTEMA_LIST || "1400480000009940";
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", mp4: "video/mp4", mov: "video/quicktime", pdf: "application/pdf" };
const iso = (v: any) => (v ? new Date(Number(v)).toISOString() : null);

export function lerTarefas(dir: string): any[] {
  const arqs = fs.readdirSync(dir).filter((f) => /^lista_.*\.json$/.test(f));
  if (!arqs.length) throw new Error(`Nenhum lista_*.json em ${dir}. Exporte as listas ${LISTA_CENTRAL} e ${LISTA_SISTEMA} antes.`);
  return arqs.flatMap((f) => { const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); return Array.isArray(j) ? j : j.tasks || []; });
}
// "<task>_<attachment>.<ext>_<titulo>" -> partes
export function lerAnexo(nome: string) {
  const m = nome.match(/^([a-z0-9]+)_([0-9a-f-]{36})\.([a-z0-9]+)_(.+)$/i);
  return m ? { taskId: m[1], attachmentId: m[2], ext: m[3].toLowerCase(), titulo: m[4] } : null;
}
export function linhaPost(t: any) {
  return { clickup_id: String(t.id), nome: String(t.name || ""), status: normStatus(t.status?.status), tags: (t.tags || []).map((g: any) => String(g.name).toLowerCase()),
    due_at: iso(t.due_date), descricao: String(t.description || t.text_content || ""), descricao_md: String(t.markdown_description || ""), url_legado: t.url || null,
    criado_por: t.creator?.id != null ? String(t.creator.id) : null, criado_em: iso(t.date_created) || new Date().toISOString() };
}
export function normStatus(s: unknown) { const v = String(s || "").toLowerCase(); return v === "revisao" ? "revisão" : ["revisão", "aprovado", "postado", "stand-by"].includes(v) ? v : "fechado"; }
export function linhaEvento(t: any) {
  const tags = (t.tags || []).map((g: any) => String(g.name).toLowerCase());
  const desc = String(t.description || t.text_content || "");
  let dia: string | null = null;
  if (/^\[Caixinha\]/.test(t.name)) { try { dia = JSON.parse(desc.match(/\{[\s\S]*\}/)?.[0] || "{}").dia || null; } catch { /* sem dia */ } }
  return { clickup_id: String(t.id), tipo: tipoEventoDe(String(t.name || ""), tags), nome: String(t.name || ""), status: String(t.status?.status || ""), tags, descricao: desc,
    descricao_md: String(t.markdown_description || ""), dia, criado_por: t.creator?.id != null ? String(t.creator.id) : null, criado_em: iso(t.date_created) || new Date().toISOString() };
}

export async function importar(db: any, dir: string, aplicar: boolean, log = console.log) {
  const tarefas = lerTarefas(dir);
  const posts = tarefas.filter((t) => String(t.list?.id) === LISTA_CENTRAL);
  const eventos = tarefas.filter((t) => String(t.list?.id) === LISTA_SISTEMA);
  const anexosDir = path.join(dir, "anexos");
  const anexos = (fs.existsSync(anexosDir) ? fs.readdirSync(anexosDir) : []).map((f) => ({ f, a: lerAnexo(f) })).filter((x) => x.a);
  const r = { posts: posts.length, eventos: eventos.length, comentarios: 0, midias: 0, midiasSemPost: 0, midiasGrandes: 0, ignoradas: tarefas.length - posts.length - eventos.length };
  const idPorClickup = new Map<string, string>();
  const chk = (x: any) => { if (x.error) throw new Error(x.error.message || String(x.error)); return x.data; };

  for (const t of posts) {
    if (!aplicar) continue;
    const p = chk(await db.from("central_posts").upsert(linhaPost(t), { onConflict: "clickup_id" }).select("id").single());
    idPorClickup.set(String(t.id), p.id);
  }
  for (const t of eventos) if (aplicar) chk(await db.from("central_eventos").upsert(linhaEvento(t), { onConflict: "clickup_id" }));

  for (const t of posts) {
    const arq = path.join(dir, "comentarios", `${t.id}.json`);
    const cs: any[] = t.comments || t.comentarios || (fs.existsSync(arq) ? (JSON.parse(fs.readFileSync(arq, "utf8")).comments || []) : []);
    r.comentarios += cs.length;
    if (!aplicar || !cs.length) continue;
    chk(await db.from("central_comentarios").upsert(cs.map((c) => ({ post_id: idPorClickup.get(String(t.id)), clickup_comment_id: String(c.id), autor: String(c.user?.username || c.user?.email || ""),
      tipo: tipoComentario(String(c.comment_text || "")), texto: String(c.comment_text || "").slice(0, 20000) || "(vazio)", criado_em: iso(c.date) || new Date().toISOString() })), { onConflict: "clickup_comment_id" }));
  }

  const ordem = new Map<string, number>();
  for (const { f, a } of anexos.sort((x, y) => x.a!.titulo.localeCompare(y.a!.titulo, "pt-BR", { numeric: true }))) {
    const postId = idPorClickup.get(a!.taskId);
    if (!postId && aplicar) { r.midiasSemPost++; continue; }
    if (!aplicar) { if (!posts.some((t) => String(t.id) === a!.taskId)) r.midiasSemPost++; else r.midias++; continue; }
    const n = (ordem.get(a!.taskId) || 0) + 1; ordem.set(a!.taskId, n);
    const storage_path = `${a!.taskId}/${a!.attachmentId}.${a!.ext}`;
    const buf = fs.readFileSync(path.join(anexosDir, f));
    const up = await db.storage.from(BUCKET_CENTRAL).upload(storage_path, buf, { upsert: true, contentType: MIME[a!.ext] || "application/octet-stream" });
    if (up.error && /maximum allowed size/i.test(up.error.message)) { log(`GRANDE DEMAIS para o bucket (${(buf.length / 1048576).toFixed(0)} MB), pulado: ${f}`); r.midiasGrandes = (r.midiasGrandes || 0) + 1; continue; }
    chk(up);
    chk(await db.from("central_midias").upsert({ post_id: postId, clickup_attachment_id: a!.attachmentId, ordem: n, titulo: a!.titulo, extensao: a!.ext, tipo: tipoMidia(a!.ext),
      storage_path, tamanho: buf.length }, { onConflict: "clickup_attachment_id" }));
    r.midias++;
  }
  log(`${aplicar ? "IMPORTADO" : "SIMULAÇÃO (use --aplicar para gravar)"}: ${JSON.stringify(r)}`);
  return r;
}

if (process.argv[1] && /centralImportarClickup/.test(process.argv[1])) {
  const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  const dir = (arg("--dir") || path.join(process.env.HOME || "", "Backups/painel-2026-11-01/clickup")).replace(/^~/, process.env.HOME || "");
  const aplicar = process.argv.includes("--aplicar");
  (async () => {
    const db = aplicar ? (await import("../config/supabase")).supabase : null;
    await importar(db, dir, aplicar);
  })().catch((e) => { console.error(e.message); process.exit(1); });
}
