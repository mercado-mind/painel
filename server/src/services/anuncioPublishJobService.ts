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
        const titulo = (copy.copy.titulos?.[0] || "Anúncio").slice(0, 60);
        const descricaoAnuncio = copy.copy.descricao || "";

        if (!ficha?.category_id) throw new Error("Tarefa sem category_id na ficha (FICHA_JSON) — não dá para publicar.");
        if (!data.imagens?.length) throw new Error("Nenhuma imagem gerada para publicar.");

        // 2) Monta o `data` e publica pelo MESMO caminho comprovado do painel:
        //    createItemFromZero ("criar do zero"). Ele detecta catálogo (family_name x title),
        //    sanitiza/remove atributos inválidos com retry, posta a descrição e persiste no banco.
        const pictures = [...data.imagens].sort((a, b) => a.ordem - b.ordem).map((i) => ({ source: i.url }));
        const itemData: any = {
            title: titulo,                 // createItemFromZero converte p/ family_name se a conta for catálogo
            category_id: ficha.category_id,
            price: PRECO_FIXO,
            currency_id: "BRL",
            available_quantity: QUANTIDADE,
            buying_mode: "buy_it_now",
            listing_type_id: LISTING_TYPE,
            condition: "new",
            pictures,
            attributes: mapAtributos(ficha.attributes),
            description_text: descricaoAnuncio || undefined,
        };

        let resultado: any;
        try {
            resultado = await MLListingService.createItemFromZero(ownerId, ownerId, itemData);
        } catch (e: any) {
            const detalhe = JSON.stringify(e?.response?.data || e?.message || e).slice(0, 900);
            await ClickUpService.postComment(taskId, `⚠️ Publicação do anúncio no ML falhou:\n${detalhe}`).catch(() => {});
            throw new Error(`ML createItemFromZero recusou: ${detalhe}`);
        }

        // 3) Lê o item criado (primeiro resultado com sucesso) e reporta
        const rows: any[] = Array.isArray(resultado?.results) ? resultado.results : [];
        const ok = rows.find((r) => r?.success) || rows[0];
        const itemId = ok?.item_id;
        const permalink = ok?.permalink;

        if (!itemId) {
            const detalhe = JSON.stringify(rows?.[0]?.error || resultado || {}).slice(0, 900);
            await ClickUpService.postComment(taskId, `⚠️ Anúncio não foi criado:\n${detalhe}`).catch(() => {});
            throw new Error(`createItemFromZero não retornou item_id: ${detalhe}`);
        }

        // 4) Comentário na tarefa + move para precificação
        await ClickUpService.postComment(taskId, `✅ Anúncio publicado no Mercado Livre (DEMO): ${permalink || itemId}`).catch(() => {});
        await ClickUpService.updateTaskStatus(taskId, STATUS_PRECIFICACAO);
        console.log(`[AnuncioPublish] Publicado ${itemId} — tarefa ${taskId} em precificação.`);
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
function parseFichaJson(desc: string): { category_id?: string; attributes?: any[] } | null {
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
