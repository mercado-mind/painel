// Base de Conhecimento: regras puras (sem banco), testadas em server/tests/kb.test.ts.
import crypto from "crypto";

export interface KbMedia { kind: "image" | "video"; path?: string; url?: string; caption?: string }
export interface KbStep { id: string; title: string; body: string; tip: string; mistake: string; media: KbMedia[] }
/** Quem vê o processo: só o time, só clientes (o time também vê) ou todos. */
export type KbAudience = "operacional" | "clientes" | "todos";
export const KB_AUDIENCES: KbAudience[] = ["operacional", "clientes", "todos"];
export type KbViewerKind = "time" | "cliente";
export const visibleTo = (audience: KbAudience | undefined, kind: KbViewerKind) => kind === "time" || audience === "clientes" || audience === "todos";

/** Etapa do onboarding do cliente em que o processo aparece (link do formulário). */
/** "extra" = o próprio processo vira uma etapa nova do onboarding (o cliente marca "Já fiz"). */
export type KbOnboardingStep = "ml" | "colaborador" | "custo" | "extra";
export const KB_ONBOARDING_STEPS: KbOnboardingStep[] = ["ml", "colaborador", "custo", "extra"];

export interface KbContent {
    audience: KbAudience;
    onboardingStep: KbOnboardingStep | null;
    /** Ordem da etapa extra (depois das etapas fixas). */
    onboardingOrder: number | null;
    title: string;
    summary: string;
    categoryId: string | null;
    executor: string;
    minutes: number | null;
    trailPosition: number | null;
    prerequisites: string[];
    warning: string;
    steps: KbStep[];
}

export const KB_LIMITS = { steps: 40, mediaPerStep: 6, prerequisites: 15 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const KB_IMAGE_PATH = /^kb\/[0-9a-f-]{36}\.(png|jpe?g|webp|gif)$/;

const text = (v: unknown, max: number) => String(v ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
const stepId = () => crypto.randomBytes(6).toString("hex");

export function emptyContent(): KbContent {
    return { audience: "operacional", onboardingStep: null, onboardingOrder: null, title: "", summary: "", categoryId: null, executor: "", minutes: null, trailPosition: null, prerequisites: [], warning: "", steps: [] };
}

/** Só https; o link vira player quando é YouTube, Loom, Vimeo ou Google Drive. */
export function videoEmbedUrl(raw: string): string | null {
    let u: URL;
    try { u = new URL(raw); } catch { return null; }
    if (u.protocol !== "https:") return null;
    const host = u.hostname.replace(/^www\./, "");
    const clean = (id: string | undefined | null) => (id && /^[\w-]{6,64}$/.test(id) ? id : null);
    if (host === "youtu.be") { const id = clean(u.pathname.slice(1)); return id ? `https://www.youtube.com/embed/${id}` : null; }
    if (host === "youtube.com" || host === "m.youtube.com") {
        const id = clean(u.searchParams.get("v") || u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1]);
        return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (host === "loom.com") { const id = clean(u.pathname.match(/^\/(?:share|embed)\/([\w-]+)/)?.[1]); return id ? `https://www.loom.com/embed/${id}` : null; }
    if (host === "vimeo.com") { const id = u.pathname.match(/^\/(\d{5,12})/)?.[1]; return id ? `https://player.vimeo.com/video/${id}` : null; }
    if (host === "drive.google.com") { const id = clean(u.pathname.match(/^\/file\/d\/([\w-]+)/)?.[1]); return id ? `https://drive.google.com/file/d/${id}/preview` : null; }
    return null;
}

/** Valida e limpa o conteúdo que vem do editor. Para publicar, exige título e ao menos um passo com título. */
export function sanitizeContent(raw: any, forPublish = false): { content: KbContent; errors: string[] } {
    const errors: string[] = [];
    const c = emptyContent();
    c.audience = KB_AUDIENCES.includes(raw?.audience) ? raw.audience : "operacional";
    c.onboardingStep = KB_ONBOARDING_STEPS.includes(raw?.onboardingStep) ? raw.onboardingStep : null;
    const order = Number(raw?.onboardingOrder);
    c.onboardingOrder = c.onboardingStep === "extra" && raw?.onboardingOrder !== null && raw?.onboardingOrder !== "" && raw?.onboardingOrder !== undefined && Number.isFinite(order)
        ? Math.min(50, Math.max(1, Math.round(order))) : null;
    c.title = text(raw?.title, 120);
    c.summary = text(raw?.summary, 300);
    c.categoryId = typeof raw?.categoryId === "string" && UUID.test(raw.categoryId) ? raw.categoryId : null;
    c.executor = text(raw?.executor, 60);
    const minutes = Number(raw?.minutes);
    c.minutes = raw?.minutes === null || raw?.minutes === "" || raw?.minutes === undefined || !Number.isFinite(minutes) ? null : Math.min(600, Math.max(1, Math.round(minutes)));
    const trail = Number(raw?.trailPosition);
    c.trailPosition = raw?.trailPosition === null || raw?.trailPosition === "" || raw?.trailPosition === undefined || !Number.isFinite(trail) ? null : Math.min(20, Math.max(1, Math.round(trail)));
    c.prerequisites = (Array.isArray(raw?.prerequisites) ? raw.prerequisites : []).map((p: unknown) => text(p, 200)).filter(Boolean).slice(0, KB_LIMITS.prerequisites);
    c.warning = text(raw?.warning, 500);
    const seen = new Set<string>();
    const steps = Array.isArray(raw?.steps) ? raw.steps : [];
    if (steps.length > KB_LIMITS.steps) errors.push(`No máximo ${KB_LIMITS.steps} passos por processo.`);
    for (const s of steps.slice(0, KB_LIMITS.steps)) {
        let id = typeof s?.id === "string" && /^[\w-]{4,40}$/.test(s.id) ? s.id : stepId();
        if (seen.has(id)) id = stepId();
        seen.add(id);
        const media: KbMedia[] = [];
        for (const m of (Array.isArray(s?.media) ? s.media : []).slice(0, KB_LIMITS.mediaPerStep)) {
            const caption = text(m?.caption, 140);
            if (m?.kind === "image" && typeof m.path === "string" && KB_IMAGE_PATH.test(m.path)) media.push({ kind: "image", path: m.path, caption });
            else if (m?.kind === "video" && typeof m.url === "string" && /^https:\/\//.test(m.url.trim())) media.push({ kind: "video", url: m.url.trim().slice(0, 500), caption });
        }
        c.steps.push({ id, title: text(s?.title, 120), body: text(s?.body, 5000), tip: text(s?.tip, 300), mistake: text(s?.mistake, 300), media });
    }
    if (forPublish) {
        if (!c.title) errors.push("Dê um título ao processo.");
        if (!c.categoryId) errors.push("Escolha a categoria.");
        if (!c.steps.length) errors.push("Adicione pelo menos um passo.");
        c.steps.forEach((s, i) => { if (!s.title) errors.push(`O passo ${i + 1} está sem título.`); });
    }
    return { content: c, errors };
}

export function slugify(title: string): string {
    const s = title.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70).replace(/-+$/g, "");
    return s || "processo";
}
/** Primeiro slug livre: titulo, titulo-2, titulo-3… */
export function uniqueSlug(title: string, taken: Iterable<string>): string {
    const base = slugify(title);
    const used = new Set(taken);
    if (!used.has(base)) return base;
    for (let i = 2; i < 1000; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`;
    return `${base}-${stepId()}`;
}

export const sameContent = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Importa um SOP em Markdown (formato do Cérebro):
 * "# Título", "**Objetivo:** …", lista numerada sob "Pré-Requisitos", bloco "> [!CAUTION]", passos em "### Passo N: …".
 * Sem "### Passo", cada "## " vira um passo.
 */
export function parseMarkdownSop(md: string): KbContent {
    const c = emptyContent();
    const lines = String(md || "").replace(/\r\n/g, "\n").replace(/^---\n[\s\S]*?\n---\n/, "").split("\n");
    const title = lines.find((l) => /^#\s+/.test(l));
    if (title) c.title = title.replace(/^#\s+/, "").replace(/^SOP\s*[—–-]\s*/i, "").trim().slice(0, 120);
    const objetivo = lines.find((l) => /\*\*Objetivo:\*\*/i.test(l));
    if (objetivo) c.summary = objetivo.replace(/^>\s*/, "").replace(/\*\*Objetivo:\*\*/i, "").replace(/\s+$/, "").trim().slice(0, 300);

    const sections: Array<{ level: number; title: string; body: string[] }> = [];
    for (const l of lines) {
        const h = l.match(/^(#{2,3})\s+(.*)$/);
        if (h) sections.push({ level: h[1].length, title: h[2].trim(), body: [] });
        else if (sections.length) sections[sections.length - 1].body.push(l);
    }
    const pre = sections.find((s) => /pr[ée]-?requisit/i.test(s.title));
    if (pre) {
        const out: string[] = [];
        const warn: string[] = [];
        let inWarn = false;
        for (const l of pre.body) {
            if (/^>\s*\[!/.test(l)) { inWarn = true; continue; }
            if (inWarn && /^>/.test(l)) { warn.push(l.replace(/^>\s?/, "")); continue; }
            inWarn = false;
            const m = l.match(/^\s*\d+\.\s+(.*)$/);
            if (m) out.push(m[1].replace(/\*\*/g, "").trim());
        }
        c.prerequisites = out.slice(0, KB_LIMITS.prerequisites).map((p) => p.slice(0, 200));
        c.warning = warn.join(" ").replace(/\*\*/g, "").replace(/\s+/g, " ").trim().slice(0, 500);
    }
    const passos = sections.filter((s) => s.level === 3 && /^passo\s*\d+/i.test(s.title));
    const chosen = passos.length ? passos : sections.filter((s) => s.level === 2 && s !== pre);
    c.steps = chosen.slice(0, KB_LIMITS.steps).map((s) => ({
        id: stepId(),
        title: s.title.replace(/^passo\s*\d+\s*[:.\-–—]\s*/i, "").replace(/^\d+\.\s*/, "").trim().slice(0, 120),
        body: s.body.join("\n").replace(/^\s*---\s*$/gm, "").replace(/\$\$?\\?rightarrow\$?\$?/g, "›").replace(/\\text\{([^}]*)\}/g, "$1").replace(/\$\$/g, "").replace(/\$([^$]+)\$/g, "$1").replace(/\n{3,}/g, "\n\n").trim().slice(0, 5000),
        tip: "", mistake: "", media: [],
    }));
    return c;
}
