import test from "node:test";
import assert from "node:assert/strict";
import { parseMarkdownSop, sanitizeContent, visibleTo, slugify, uniqueSlug, videoEmbedUrl } from "../src/services/kbRules";
import { canEditKb, canReadKb, kbViewerKind } from "../src/middlewares/requireAdmin";

test("acesso: leitura para o time interno, cadastro para admin ou função processos", () => {
    const u = (role: string, isActive = true, extraAccess: string[] = []) => ({ id: "1", role, isActive, extraAccess });
    assert.equal(canReadKb(u("admin")), true);
    assert.equal(canReadKb(u("funcionario")), true);
    assert.equal(canReadKb(u("acessos", true, ["marketing"])), true);
    assert.equal(kbViewerKind(u("cliente")), "cliente");
    assert.equal(kbViewerKind(u("cliente_saas")), "cliente");
    assert.equal(canReadKb(u("cliente", false)), false); // cliente inativo não entra
    assert.equal(canReadKb(u("aluno_white_label")), false);
    assert.equal(kbViewerKind(u("funcionario")), "time");
    assert.equal(canReadKb(u("funcionario", false)), false);
    assert.equal(canEditKb(u("admin")), true);
    assert.equal(canEditKb(u("funcionario")), false);
    assert.equal(canEditKb(u("funcionario", true, ["processos"])), true);
    assert.equal(canEditKb(u("funcionario", false, ["processos"])), false);
});

test("vídeo: vira player para YouTube, Loom, Vimeo e Drive; só https", () => {
    assert.equal(videoEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "https://www.youtube.com/embed/dQw4w9WgXcQ");
    assert.equal(videoEmbedUrl("https://youtu.be/dQw4w9WgXcQ"), "https://www.youtube.com/embed/dQw4w9WgXcQ");
    assert.equal(videoEmbedUrl("https://www.loom.com/share/abc123def456"), "https://www.loom.com/embed/abc123def456");
    assert.equal(videoEmbedUrl("https://vimeo.com/123456789"), "https://player.vimeo.com/video/123456789");
    assert.equal(videoEmbedUrl("https://drive.google.com/file/d/1AbCdEfGhIj/view"), "https://drive.google.com/file/d/1AbCdEfGhIj/preview");
    assert.equal(videoEmbedUrl("http://youtu.be/dQw4w9WgXcQ"), null);
    assert.equal(videoEmbedUrl("javascript:alert(1)"), null);
});

test("conteúdo: limpa, mantém ids dos passos e bloqueia mídia fora do padrão", () => {
    const { content } = sanitizeContent({
        title: "  Subir anúncio  ", minutes: "25", trailPosition: "", prerequisites: ["a", "", "b"],
        steps: [
            { id: "abc123", title: "Passo", body: "x", media: [{ kind: "image", path: "kb/11111111-1111-1111-1111-111111111111.png" }, { kind: "image", path: "../etc/passwd" }, { kind: "video", url: "http://x" }, { kind: "video", url: "https://youtu.be/dQw4w9WgXcQ" }] },
            { id: "abc123", title: "Duplicado" },
        ],
    });
    assert.equal(content.title, "Subir anúncio");
    assert.equal(content.minutes, 25);
    assert.equal(content.trailPosition, null);
    assert.deepEqual(content.prerequisites, ["a", "b"]);
    assert.equal(content.steps[0].id, "abc123");
    assert.notEqual(content.steps[1].id, "abc123");
    assert.equal(content.steps[0].media.length, 2);
});

test("publicar exige título, categoria e passos com título", () => {
    const r = sanitizeContent({ title: "", steps: [{ title: "" }] }, true);
    assert.equal(r.errors.length, 3);
    assert.equal(sanitizeContent({ title: "A", categoryId: "11111111-1111-1111-1111-111111111111", steps: [{ title: "B" }] }, true).errors.length, 0);
});

test("endereço do processo: sem acento e sem repetir", () => {
    assert.equal(slugify("Criação e Publicação de Anúncios"), "criacao-e-publicacao-de-anuncios");
    assert.equal(uniqueSlug("Full", ["full", "full-2"]), "full-3");
});

test("importa SOP do Cérebro: título, objetivo, pré-requisitos, aviso e passos", () => {
    const md = `---\nlote: 2\n---\n\n# SOP — Criação e Publicação de Anúncios\n\n> **Objetivo:** Publicar anúncios com qualidade.\n\n## 1. Pré-Requisitos\n\n1. **Material de imagens prontas:** 3 a 6 fotos.\n2. **Ficha técnica completa**\n\n> [!CAUTION] Regra de Devolução\n> Se faltar algo, **não adivinhe**.\n\n## 2. Passo a Passo\n\n### Passo 1: Triagem de Dados\n1. Acessar o link.\n\n### Passo 2: Criação\n1. Conta $\\rightarrow$ Anúncios.\n\n## 3. Finalização\nfim`;
    const c = parseMarkdownSop(md);
    assert.equal(c.title, "Criação e Publicação de Anúncios");
    assert.equal(c.summary, "Publicar anúncios com qualidade.");
    assert.deepEqual(c.prerequisites, ["Material de imagens prontas: 3 a 6 fotos.", "Ficha técnica completa"]);
    assert.equal(c.warning, "Se faltar algo, não adivinhe.");
    assert.deepEqual(c.steps.map((s) => s.title), ["Triagem de Dados", "Criação"]);
    assert.equal(c.steps[1].body, "1. Conta › Anúncios.");
});

test("público: o time vê tudo; cliente só vê processos para clientes ou para todos", () => {
    assert.equal(visibleTo("operacional", "time"), true);
    assert.equal(visibleTo("clientes", "time"), true);
    assert.equal(visibleTo("operacional", "cliente"), false);
    assert.equal(visibleTo("clientes", "cliente"), true);
    assert.equal(visibleTo("todos", "cliente"), true);
    assert.equal(visibleTo(undefined, "cliente"), false); // sem público definido = só o time
    assert.equal(sanitizeContent({ audience: "x" }).content.audience, "operacional");
    assert.equal(sanitizeContent({ audience: "clientes" }).content.audience, "clientes");
});

test("etapa extra do onboarding guarda a ordem; outras etapas não", () => {
    assert.equal(sanitizeContent({ onboardingStep: "extra", onboardingOrder: "3" }).content.onboardingOrder, 3);
    assert.equal(sanitizeContent({ onboardingStep: "extra", onboardingOrder: 999 }).content.onboardingOrder, 50);
    assert.equal(sanitizeContent({ onboardingStep: "ml", onboardingOrder: 2 }).content.onboardingOrder, null);
});
