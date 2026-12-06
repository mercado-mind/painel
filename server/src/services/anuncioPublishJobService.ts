/**
 * Fase 2 do fluxo de anúncio — COPY + PUBLICAÇÃO no Mercado Livre.
 *
 * Encadeada pela Fase 1 (quando a tarefa entra em "criação de anúncio").
 * Fluxo:
 *   lê a tarefa (ficha técnica / FICHA_JSON + descrição da tarefa)
 *   → adCopyAgent (título, descrição, cauda) — blindado
 *   → monta o item e VALIDA no ML (/items/validate) antes de publicar
 *   → publica (/items) com as 6 imagens geradas (01..06), preço fixo R$200
 *   → grava a descrição e move a tarefa para "precificação"
 *
 * Telemetria: custo do copy no MESMO trace_id da tarefa (custo completo = imagem + copy).
 * Escopo: conta DEMO (DEMO_OWNER_ID). Publica no Mercado Livre da conta DEMO.
 */
import { supabase } from "../config/supabase";
import { ClickUpService } from "./clickupService";
import { gerarCopy } from "./adCopyAgent";
import { MLListingService } from "./mlListingService";
import { getAnuncioPublishQueue } from "../queues/anuncioPublishQueue";

const DEMO_OWNER_ID = "0acfd5f4-c31c-4b8e-a453-4512195df153";
const STATUS_PRECIFICACAO = "precificação";
const PRECO_FIXO = Number(process.env.AD_PRECO_FIXO || 200);
const LISTING_TYPE = (process.env.AD_LISTING_TYPE || "gold_special").trim();
const QUANTIDADE = Number(process.env.AD_QUANTIDADE || 1);
/** Quantos anúncios gerar por produto (1 original + cópias). Pedro: "um produto vira 3". */
const MULTIPLICAR = Math.max(1, Number(process.env.AD_MULTIPLICAR || 3));

export interface AnuncioPublishJobData {
    taskId: string;
    traceId: string;
    userId?: string | null;
    /** owner_id da conta ML onde publicar (vem do mapa AUTOMACAO_CONTAS). */
    ownerId?: string | null;
    imagens: { tipo: string; ordem: number; url: string }[];
}

export class AnuncioPublishJobService {
    static async enqueue(data: AnuncioPublishJobData): Promise<void> {
        await getAnuncioPublishQueue().add("ANUNCIO_PUBLISH", data, { jobId: `anuncio-publish-${data.taskId}` });
    }

    static async process(data: AnuncioPublishJobData): Promise<void> {
        const { taskId, traceId } = data;
        const ownerId = data.ownerId || DEMO_OWNER_ID; // conta ML onde publicar
        console.log(`[AnuncioPublish] Iniciando tarefa ${taskId} (trace ${traceId}, owner ${ownerId})`);

        const task = await ClickUpService.getTask(taskId);
        const desc = String(task?.markdown_description || task?.description || "");
        const ficha = parseFichaJson(desc);         // { category_id, attributes } | null
        const fichaTexto = extrairFicha(desc);       // bloco de ficha técnica (texto)
        const descricaoTarefa = extrairDescricaoTarefa(desc); // o que o cliente pediu

        // 1) Copy blindado (mesma disciplina do agente de texto)
        const t0 = Date.now();
        const copy = await gerarCopy({ titulo: undefined, ficha: fichaTexto, descricao: desc, descricaoTarefa });
        await registrar(data, copy.error, copy.usage?.usd, copy.model, t0);
        if (!copy.copy) throw new Error(copy.error || "Copy não gerado.");

        // 3 títulos + 3 caudas longas (o agente gera os três). Um produto vira N anúncios:
        // muda SÓ título e cauda longa; imagem e descrição são iguais para todos.
        const titulos = (copy.copy.titulos || []).map((t) => String(t).slice(0, 60)).filter(Boolean);
        const caudas = (copy.copy.caldas_longas || []).map((c) => String(c).trim()).filter(Boolean);
        const tituloPrincipal = (titulos[0] || "Anúncio").slice(0, 60);
        const caudaPrincipal = caudas[0] || "";
        const descricaoAnuncio = copy.copy.descricao || "";
        // SKU gerado pela IA (já sanitizado no adCopyAgent). Padrão da casa: o MESMO
        // SKU vai nos 3 anúncios (é o mesmo produto). Vazio = deixa o ML não exigir.
        const sku = (copy.copy.sku || "").trim();

        if (!ficha?.category_id) throw new Error("Tarefa sem category_id na ficha (FICHA_JSON) — não dá para publicar.");
        if (!data.imagens?.length) throw new Error("Nenhuma imagem gerada para publicar.");

        // 2) Monta o `data` e publica pelo MESMO caminho comprovado do painel:
        //    createItemFromZero ("criar do zero"). Ele detecta catálogo (family_name x title),
        //    sanitiza/remove atributos inválidos com retry, posta a descrição e persiste no banco.
        // Pré-upload das imagens para o ML (como no fluxo manual): sobe 1x e reusa o
        // MESMO picture_id nos 3 anúncios (o clone das cópias herda os ids). Anúncio
        // sobe mais rápido. Se o upload de alguma falhar, cai no source (ML baixa da URL).
        const imagensOrdenadas = [...data.imagens].sort((a, b) => a.ordem - b.ordem);
        const pictures: Array<{ id: string } | { source: string }> = [];
        for (const img of imagensOrdenadas) {
            try {
                const resp = await fetch(img.url);
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                const buf = Buffer.from(await resp.arrayBuffer());
                const ct = resp.headers.get("content-type") || "image/png";
                const up = await MLListingService.uploadPicture(ownerId, ownerId, buf, `${img.tipo || "img"}.png`, ct);
                if (up?.id) { pictures.push({ id: String(up.id) }); continue; }
                pictures.push({ source: img.url });
            } catch (e: any) {
                console.warn(`[AnuncioPublish] upload da imagem ${img.tipo} falhou, usando source: ${e?.message}`);
                pictures.push({ source: img.url });
            }
        }

        // Atributos do item ORIGINAL (anúncio 1) + sua cauda longa no MODEL/LINE + SKU.
        const attributesPrincipal = mapAtributos(ficha.attributes);
        aplicarCaudaLonga(attributesPrincipal, caudaPrincipal);
        if (sku) {
            const semSku = attributesPrincipal.filter((a) => a.id !== "SELLER_SKU");
            semSku.push({ id: "SELLER_SKU", value_name: sku });
            attributesPrincipal.length = 0;
            attributesPrincipal.push(...semSku);
        }

        // Cópias (anúncios 2..N): mesmo produto, muda só título + cauda longa.
        // createItemFromZero clona o payload, troca título/SKU, gera GTIN novo e põe a
        // cauda longa no MODEL (clonePayloadForScaling), e posta a MESMA descrição.
        const totalAnuncios = Math.max(1, Math.min(MULTIPLICAR, titulos.length || 1));
        const copias: { title: string; long_tail: string; custom_sku?: string; description_text?: string }[] = [];
        for (let i = 1; i < totalAnuncios; i++) {
            copias.push({
                title: (titulos[i] || tituloPrincipal).slice(0, 60),
                long_tail: caudas[i] || caudaPrincipal,
                custom_sku: sku || undefined,   // MESMO SKU nos 3 (padrão da casa)
                description_text: descricaoAnuncio || undefined,
            });
        }

        const itemData: any = {
            title: tituloPrincipal,        // createItemFromZero converte p/ family_name se a conta for catálogo
            category_id: ficha.category_id,
            price: PRECO_FIXO,
            currency_id: "BRL",
            available_quantity: (ficha.available_quantity && ficha.available_quantity > 0) ? ficha.available_quantity : QUANTIDADE,
            buying_mode: "buy_it_now",
            listing_type_id: LISTING_TYPE,
            condition: "new",
            seller_custom_field: sku || undefined,   // SKU do item original (mesmo das cópias)
            pictures,
            attributes: attributesPrincipal,
            description_text: descricaoAnuncio || undefined,
            scaling: copias.length ? { quantity: copias.length, items: copias } : null,
        };

        let resultado: any;
        try {
            resultado = await MLListingService.createItemFromZero(ownerId, ownerId, itemData);
        } catch (e: any) {
            const detalhe = JSON.stringify(e?.response?.data || e?.message || e).slice(0, 900);
            await ClickUpService.postComment(taskId, `⚠️ Publicação do anúncio no ML falhou:\n${detalhe}`).catch(() => {});
            throw new Error(`ML createItemFromZero recusou: ${detalhe}`);
        }

        // 3) Lê os itens criados (original + cópias) e reporta todos
        const rows: any[] = Array.isArray(resultado?.results) ? resultado.results : [];
        const sucessos = rows.filter((r) => r?.success && r?.item_id);
        const falhas = rows.filter((r) => !r?.success);
        const principal = sucessos[0];
        const itemId = principal?.item_id;

        if (!itemId) {
            const detalhe = JSON.stringify(rows?.[0]?.error || resultado || {}).slice(0, 900);
            await ClickUpService.postComment(taskId, `⚠️ Anúncio não foi criado:\n${detalhe}`).catch(() => {});
            throw new Error(`createItemFromZero não retornou item_id: ${detalhe}`);
        }

        // 4) Comentário na tarefa (lista os N anúncios) + move para precificação
        const linhas = sucessos.map((r, i) => `  ${i + 1}. ${r.permalink || r.item_id} — ${r.title || ""}`.trimEnd());
        let comentario = `✅ ${sucessos.length} anúncio(s) publicado(s) no Mercado Livre:\n${linhas.join("\n")}`;
        if (falhas.length) {
            const motivo = JSON.stringify(falhas[0]?.error || {}).slice(0, 300);
            comentario += `\n\n⚠️ ${falhas.length} cópia(s) falharam (ex.: ${motivo}).`;
        }
        await ClickUpService.postComment(taskId, comentario).catch(() => {});
        await ClickUpService.updateTaskStatus(taskId, STATUS_PRECIFICACAO);
        console.log(`[AnuncioPublish] ${sucessos.length} publicado(s) (${falhas.length} falha(s)) — tarefa ${taskId} em precificação.`);
    }

    static async markFailed(taskId: string, message: string): Promise<void> {
        console.error(`[AnuncioPublish] Job falhou para a tarefa ${taskId}: ${message}`);
    }
}

/** Telemetria do copy, mesmo trace_id da tarefa. */
async function registrar(data: AnuncioPublishJobData, erro: string | undefined, custoUsd: number | undefined, modelo: string | undefined, inicio: number): Promise<void> {
    try {
        await supabase.from("agent_runs").insert({
            trace_id: data.traceId,
            agent_slug: "anuncio-copy",
            operacao: "invoke",
            status: erro ? "erro" : "ok",
            entrada: { tipo: "copy", task_id: data.taskId },
            passou: !erro,
            erros: erro ? [erro] : [],
            custo_usd: custoUsd ?? null,
            modelo: modelo ?? null,
            user_id: data.userId ?? null,
            duracao_ms: Date.now() - inicio,
            terminado_em: new Date().toISOString(),
        });
    } catch (e: any) {
        console.error("[AnuncioPublish] registrar telemetria:", e?.message);
    }
}

/* ---------------- parsing da ficha / descrição ---------------- */

/** Des-escapa o markdown e extrai o objeto FICHA_JSON (category_id + attributes). */
function parseFichaJson(desc: string): { category_id?: string; attributes?: any[]; available_quantity?: number | null } | null {
    const clean = desc.replace(/\\([_\[\]<>])/g, "$1");
    const m = clean.match(/FICHA_JSON([\s\S]*?)FICHA_JSON/);
    if (!m) return null;
    let raw = m[1].replace(/<!--|-->/g, "").trim();
    const i = raw.indexOf("{"), j = raw.lastIndexOf("}");
    if (i < 0 || j < 0) return null;
    try { return JSON.parse(raw.slice(i, j + 1)); } catch { return null; }
}

/** Mapeia atributos do FICHA_JSON para o formato do ML ({id,value_id} ou {id,value_name}). */
function mapAtributos(attrs: any[] | undefined): any[] {
    if (!Array.isArray(attrs)) return [];
    return attrs
        .filter((a) => a?.id)
        .map((a) => (a.value_id ? { id: a.id, value_id: String(a.value_id) } : { id: a.id, value_name: String(a.value_name ?? "") }))
        .filter((a) => a.value_id || a.value_name);
}

/**
 * Coloca a cauda longa no anúncio ORIGINAL, no atributo MODEL (prioridade) ou LINE.
 * Mesma técnica/lógica do clonePayloadForScaling (que trata as cópias): o ML indexa
 * MODEL/LINE na busca, então é onde a cauda longa de palavras-chave entra.
 * Muta o array recebido. No-op se a cauda vier vazia.
 */
function aplicarCaudaLonga(attributes: any[], caudaLonga: string): void {
    if (!caudaLonga?.trim() || !Array.isArray(attributes)) return;
    const modelAttr = attributes.find((a) => a?.id === "MODEL");
    const lineAttr = attributes.find((a) => a?.id === "LINE");
    if (modelAttr) {
        modelAttr.value_name = caudaLonga;
        delete modelAttr.value_id;
    } else if (lineAttr) {
        lineAttr.value_name = caudaLonga;
        delete lineAttr.value_id;
    } else {
        attributes.push({ id: "MODEL", value_name: caudaLonga });
    }
}

/** O pedido do cliente (texto antes da ficha). */
function extrairDescricaoTarefa(desc: string): string | undefined {
    const corte = desc.search(/📦|🧩|FICHA_JSON|Dimensões da embalagem/i);
    const t = (corte > 0 ? desc.slice(0, corte) : desc).trim();
    return t || undefined;
}

/** Bloco de ficha técnica em texto (para o copy). */
function extrairFicha(desc: string): string | undefined {
    const a = desc.search(/🧩|Ficha técnica/i);
    const b = desc.search(/FICHA_JSON|<!--/i);
    if (a >= 0 && b > a) return desc.slice(a, b).replace(/\\([_\[\]<>])/g, "$1").trim();
    return undefined;
}
