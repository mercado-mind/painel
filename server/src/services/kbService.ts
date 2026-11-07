/**
 * Base de Conhecimento do operacional. Leitura (time interno) e cadastro (admin ou acesso "processos").
 * O time só vê a versão publicada; o rascunho fica com quem cadastra até "Publicar".
 */
import crypto from "crypto";
import { supabase } from "../config/supabase";
import { isMissingTableError } from "./capacityRules";
import { KB_IMAGE_PATH, KbContent, KbViewerKind, parseMarkdownSop, sameContent, sanitizeContent, uniqueSlug, videoEmbedUrl, visibleTo } from "./kbRules";

export const KB_BUCKET = "base-conhecimento";
export class KbTablesMissingError extends Error {
    constructor() { super("As tabelas da Base de Conhecimento ainda não foram criadas neste banco."); }
}
type Viewer = { id: string; canEdit: boolean; kind: KbViewerKind };

const chk = <T>(r: { data: T; error: any }): T => {
    if (r.error) {
        if (isMissingTableError(r.error)) throw new KbTablesMissingError();
        throw r.error;
    }
    return r.data;
};

async function userName(userId: string): Promise<string> {
    const { data } = await supabase.from("user_roles").select("user_name").eq("user_id", userId).maybeSingle();
    return (data as any)?.user_name || "Time Mercado Mind";
}

/** Prints viram URL assinada (1 h); vídeos ganham o link do player quando possível. */
async function withMedia(content: KbContent | null) {
    if (!content) return null;
    const paths = [...new Set(content.steps.flatMap((s) => s.media.filter((m) => m.kind === "image" && m.path).map((m) => m.path!)))];
    const signed = new Map<string, string>();
    if (paths.length) {
        const { data } = await supabase.storage.from(KB_BUCKET).createSignedUrls(paths, 3600);
        for (const item of data || []) if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl);
    }
    return {
        ...content,
        steps: content.steps.map((s) => ({
            ...s,
            media: s.media.map((m) => (m.kind === "image" ? { ...m, src: m.path ? signed.get(m.path) || null : null } : { ...m, embed: m.url ? videoEmbedUrl(m.url) : null })),
        })),
    };
}

const cardOf = (p: any, categories: Map<string, string>) => {
    const c = p.published as KbContent;
    return {
        id: p.id, slug: p.slug, title: c.title, summary: c.summary, category: categories.get(p.category_id) || "Sem categoria", categoryId: p.category_id,
        steps: c.steps.length, minutes: c.minutes, publishedAt: p.published_at, trailPosition: c.trailPosition, audience: c.audience || "operacional",
    };
};

export class KbService {
    static async categories() {
        return chk(await supabase.from("kb_categories").select("id, name, position").order("position").order("name")) as Array<{ id: string; name: string; position: number }>;
    }

    /** Início: categorias, todos os publicados e a trilha de entrada. */
    static async home(viewer: Viewer) {
        const [cats, rows] = await Promise.all([
            this.categories(),
            supabase.from("kb_processes").select("id, slug, category_id, published, published_at").eq("archived", false).not("published", "is", null).then(chk),
        ]);
        const catName = new Map(cats.map((c) => [c.id, c.name]));
        const cards = (rows as any[]).filter((p) => visibleTo((p.published as KbContent).audience, viewer.kind)).map((p) => cardOf(p, catName))
            .sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
        const trail = cards.filter((c) => c.trailPosition !== null).sort((a, b) => (a.trailPosition! - b.trailPosition!) || a.title.localeCompare(b.title, "pt-BR"));
        return {
            canEdit: viewer.canEdit,
            kind: viewer.kind,
            name: await userName(viewer.id),
            categories: cats.map((c) => ({ ...c, count: cards.filter((p) => p.categoryId === c.id).length })).filter((c) => viewer.kind === "time" || c.count > 0),
            processes: cards,
            trail,
        };
    }

    /** Um processo para ler. preview = rascunho (só quem cadastra). */
    static async process(slug: string, viewer: Viewer, preview = false) {
        const row: any = chk(await supabase.from("kb_processes").select("*").eq("slug", slug).maybeSingle());
        if (!row || (row.archived && !viewer.canEdit)) return null;
        const usePreview = preview && viewer.canEdit;
        const content = (usePreview ? row.draft : row.published) as KbContent | null;
        if (!content || !visibleTo(content.audience, viewer.kind)) return null;
        const [related, questions, cats] = await Promise.all([
            row.category_id
                ? supabase.from("kb_processes").select("slug, published").eq("category_id", row.category_id).eq("archived", false).not("published", "is", null).neq("id", row.id).limit(12).then(chk)
                : Promise.resolve([]),
            // Cliente só vê as respostas de dúvidas de clientes; o time vê todas.
            (viewer.kind === "cliente"
                ? supabase.from("kb_questions").select("id, step_id, text, answer, answered_by_name, answered_at").eq("process_id", row.id).eq("from_client", true)
                : supabase.from("kb_questions").select("id, step_id, text, answer, answered_by_name, answered_at").eq("process_id", row.id)
            ).not("answered_at", "is", null).order("answered_at", { ascending: false }).limit(20).then(chk),
            this.categories(),
        ]);
        return {
            id: row.id, slug: row.slug, preview: usePreview, canEdit: viewer.canEdit, kind: viewer.kind, audience: content.audience || "operacional",
            category: cats.find((c) => c.id === (content.categoryId || row.category_id))?.name || "Sem categoria",
            version: row.version, publishedAt: row.published_at, publishedBy: row.published_by_name,
            content: await withMedia(content),
            related: (related as any[]).filter((r) => visibleTo((r.published as KbContent).audience, viewer.kind)).slice(0, 4).map((r) => ({ slug: r.slug, title: (r.published as KbContent).title })),
            answered: questions,
        };
    }

    /** Dúvida num passo, sugestão de correção ou pedido de processo novo. */
    static async ask(viewer: Viewer, body: any) {
        const kind = ["duvida", "correcao", "pedido"].includes(body?.kind) ? body.kind : "duvida";
        const text = String(body?.text || "").trim().slice(0, 2000);
        if (!text) return { errors: ["Escreva a sua dúvida."] };
        const processId = kind === "pedido" ? null : String(body?.processId || "");
        if (kind !== "pedido" && !processId) return { errors: ["Processo não informado."] };
        if (processId && viewer.kind === "cliente") {
            const row: any = chk(await supabase.from("kb_processes").select("published").eq("id", processId).maybeSingle());
            if (!row?.published || !visibleTo((row.published as KbContent).audience, "cliente")) return { errors: ["Processo não encontrado."] };
        }
        chk(await supabase.from("kb_questions").insert({
            process_id: processId, step_id: body?.stepId ? String(body.stepId).slice(0, 40) : null, kind, text,
            user_id: viewer.id, user_name: await userName(viewer.id), from_client: viewer.kind === "cliente",
        }));
        return { ok: true };
    }

    // ---------- Cadastro (admin ou acesso "processos") ----------

    static async manage() {
        const [cats, rows, open] = await Promise.all([
            this.categories(),
            supabase.from("kb_processes").select("id, slug, category_id, draft, published, version, published_at, updated_at, updated_by_name, archived").order("updated_at", { ascending: false }).then(chk),
            supabase.from("kb_questions").select("id, process_id, step_id, kind, text, user_name, from_client, created_at").is("answered_at", null).order("created_at", { ascending: false }).limit(100).then(chk),
        ]);
        const catName = new Map(cats.map((c) => [c.id, c.name]));
        const title = new Map((rows as any[]).map((r) => [r.id, (r.draft as KbContent).title]));
        return {
            categories: cats,
            processes: (rows as any[]).map((r) => ({
                id: r.id, slug: r.slug, title: (r.draft as KbContent).title || "(sem título)", category: catName.get((r.draft as KbContent).categoryId || r.category_id) || "Sem categoria",
                steps: (r.draft as KbContent).steps.length, version: r.version, archived: r.archived, audience: (r.draft as KbContent).audience || "operacional",
                status: !r.published ? "rascunho" : sameContent(r.draft, r.published) ? "publicado" : "alterado",
                publishedAt: r.published_at, updatedAt: r.updated_at, updatedBy: r.updated_by_name,
            })),
            questions: (open as any[]).map((q) => ({ ...q, processTitle: q.process_id ? title.get(q.process_id) || null : null })),
        };
    }

    static async forEdit(id: string) {
        const row: any = chk(await supabase.from("kb_processes").select("*").eq("id", id).maybeSingle());
        if (!row) return null;
        const [versions, questions] = await Promise.all([
            supabase.from("kb_versions").select("version, note, published_by_name, published_at").eq("process_id", id).order("version", { ascending: false }).limit(20).then(chk),
            supabase.from("kb_questions").select("id, step_id, kind, text, user_name, from_client, created_at, answer, answered_at").eq("process_id", id).order("created_at", { ascending: false }).limit(50).then(chk),
        ]);
        return {
            id: row.id, slug: row.slug, version: row.version, archived: row.archived,
            status: !row.published ? "rascunho" : sameContent(row.draft, row.published) ? "publicado" : "alterado",
            draft: await withMedia(row.draft), updatedAt: row.updated_at, updatedBy: row.updated_by_name,
            versions, questions,
        };
    }

    static async create(viewer: Viewer, raw: any) {
        const { content } = sanitizeContent(raw);
        if (!content.title) content.title = "Novo processo";
        const taken = (chk(await supabase.from("kb_processes").select("slug")) as any[]).map((r) => r.slug);
        const name = await userName(viewer.id);
        const row: any = chk(await supabase.from("kb_processes").insert({
            slug: uniqueSlug(content.title, taken), category_id: content.categoryId, draft: content,
            created_by: viewer.id, updated_by: viewer.id, updated_by_name: name,
        }).select("id, slug").single());
        return { id: row.id, slug: row.slug };
    }

    static async saveDraft(viewer: Viewer, id: string, raw: any) {
        const { content, errors } = sanitizeContent(raw);
        if (errors.length) return { errors };
        const row: any = chk(await supabase.from("kb_processes").update({
            draft: content, updated_by: viewer.id, updated_by_name: await userName(viewer.id), updated_at: new Date().toISOString(),
        }).eq("id", id).select("id, updated_at").maybeSingle());
        if (!row) return { errors: ["Processo não encontrado."] };
        return { id: row.id, updatedAt: row.updated_at };
    }

    /** Publica o rascunho: vira a versão que o time vê e entra no histórico. */
    static async publish(viewer: Viewer, id: string, note?: string) {
        const row: any = chk(await supabase.from("kb_processes").select("draft, version").eq("id", id).maybeSingle());
        if (!row) return { errors: ["Processo não encontrado."] };
        const { content, errors } = sanitizeContent(row.draft, true);
        if (errors.length) return { errors };
        const name = await userName(viewer.id);
        const now = new Date().toISOString();
        const version = Number(row.version || 0) + 1;
        chk(await supabase.from("kb_versions").insert({ process_id: id, version, content, note: note ? String(note).slice(0, 300) : null, published_by: viewer.id, published_by_name: name, published_at: now }));
        chk(await supabase.from("kb_processes").update({
            draft: content, published: content, version, category_id: content.categoryId, trail_position: content.trailPosition,
            published_at: now, published_by: viewer.id, published_by_name: name, updated_at: now, updated_by: viewer.id, updated_by_name: name,
        }).eq("id", id));
        return { version };
    }

    static async setArchived(id: string, archived: boolean) {
        chk(await supabase.from("kb_processes").update({ archived, updated_at: new Date().toISOString() }).eq("id", id));
        return { ok: true };
    }

    /** Volta o rascunho para uma versão publicada antes. */
    static async restore(viewer: Viewer, id: string, version: number) {
        const v: any = chk(await supabase.from("kb_versions").select("content").eq("process_id", id).eq("version", version).maybeSingle());
        if (!v) return { errors: ["Versão não encontrada."] };
        return this.saveDraft(viewer, id, v.content);
    }

    static async answer(viewer: Viewer, questionId: string, answer: string) {
        const text = String(answer || "").trim().slice(0, 2000);
        if (!text) return { errors: ["Escreva a resposta."] };
        chk(await supabase.from("kb_questions").update({ answer: text, answered_by_name: await userName(viewer.id), answered_at: new Date().toISOString() }).eq("id", questionId));
        return { ok: true };
    }

    static async saveCategory(body: any, id?: string) {
        const name = String(body?.name || "").trim().slice(0, 60);
        if (!name) return { errors: ["Dê um nome à categoria."] };
        const position = Number.isFinite(Number(body?.position)) ? Math.round(Number(body.position)) : 99;
        if (id) chk(await supabase.from("kb_categories").update({ name, position }).eq("id", id));
        else chk(await supabase.from("kb_categories").insert({ name, position }));
        return { ok: true };
    }
    static async deleteCategory(id: string) {
        const used = chk(await supabase.from("kb_processes").select("id").eq("category_id", id).limit(1)) as any[];
        if (used.length) return { errors: ["Há processos nesta categoria. Mude a categoria deles antes de excluir."] };
        chk(await supabase.from("kb_categories").delete().eq("id", id));
        return { ok: true };
    }

    static async uploadImage(file: { buffer: Buffer; mimetype: string; size: number }) {
        const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" } as Record<string, string>)[file.mimetype];
        if (!ext) return { errors: ["Envie PNG, JPG, WEBP ou GIF."] };
        const path = `kb/${crypto.randomUUID()}.${ext}`;
        if (!KB_IMAGE_PATH.test(path)) return { errors: ["Arquivo inválido."] };
        const { error } = await supabase.storage.from(KB_BUCKET).upload(path, file.buffer, { contentType: file.mimetype, upsert: false });
        if (error) throw error;
        const { data } = await supabase.storage.from(KB_BUCKET).createSignedUrl(path, 3600);
        return { path, src: data?.signedUrl || null };
    }

    /**
     * Passo a passo de cada etapa do onboarding do cliente: o processo publicado mais recente ligado à etapa
     * e visível para clientes. Sem processo ligado, a etapa usa o texto padrão do link.
     */
    static async onboardingGuides() {
        const { data, error } = await supabase.from("kb_processes").select("published, published_at")
            .eq("archived", false).not("published", "is", null).not("published->>onboardingStep", "is", null)
            .order("published_at", { ascending: false });
        if (error) { if (isMissingTableError(error)) return {}; throw error; }
        const guides: Record<string, any> = {};
        for (const row of (data || []) as any[]) {
            const c = row.published as KbContent;
            if (!c?.onboardingStep || c.onboardingStep === "extra" || guides[c.onboardingStep] || !visibleTo(c.audience, "cliente")) continue;
            guides[c.onboardingStep] = await withMedia(c);
        }
        return guides;
    }

    /** Etapas extras do onboarding: processos publicados marcados como "extra", na ordem definida. */
    static async onboardingExtras(withGuides = true) {
        const { data, error } = await supabase.from("kb_processes").select("id, published, published_at")
            .eq("archived", false).not("published", "is", null).eq("published->>onboardingStep", "extra");
        if (error) { if (isMissingTableError(error)) return []; throw error; }
        const rows = ((data || []) as any[])
            .filter((r) => visibleTo((r.published as KbContent).audience, "cliente"))
            .sort((a, b) => ((a.published.onboardingOrder ?? 99) - (b.published.onboardingOrder ?? 99)) || String(a.published.title).localeCompare(String(b.published.title)));
        const out: Array<{ id: string; title: string; summary: string; guide: any }> = [];
        for (const r of rows) {
            const c = r.published as KbContent;
            out.push({ id: String(r.id), title: c.title, summary: c.summary, guide: withGuides ? await withMedia(c) : null });
        }
        return out;
    }

    static importMarkdown(md: string) {
        return { content: parseMarkdownSop(md) };
    }
}
