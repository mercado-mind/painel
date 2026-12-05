/**
 * Orquestrador do fluxo de anúncio — etapa de IMAGEM (Fase 1).
 *
 * Disparado quando uma tarefa de anúncio é criada (enfileira no createTask).
 * Roda no worker (BullMQ), não na request, porque gerar 6 imagens é demorado.
 *
 * Fluxo:
 *   move status "geração de imagem"
 *   → Scavio: pega a foto de CAPA (pictures[0]) e anexa na tarefa
 *   → adImageAgent: 6 prompts + 6 imagens (capa como referência)
 *   → anexa as 6 imagens na tarefa
 *   → move status "criação de anúncio"
 *
 * Telemetria: cada etapa grava em agent_runs com custo_usd + o MESMO trace_id
 * (= a tarefa). Custo do anúncio = SUM(custo_usd) por trace_id.
 *
 * Escopo de SEGURANÇA: só roda para a lista DEMO (ver DEMO_LIST_ID). O gatilho
 * no createTask só enfileira quando a lista é a do DEMO.
 */
import axios from "axios";
import { supabase } from "../config/supabase";
import { ClickUpService } from "./clickupService";
import { scavioProduct } from "./scavioService";
import { gerarPrompts, gerarImagem } from "./adImageAgent";
import { getAnuncioFlowQueue } from "../queues/anuncioFlowQueue";
import { AnuncioPublishJobService } from "./anuncioPublishJobService";

const BUCKET_IMAGENS = "test-agente-imagens";

/** Lista "Demanda Anúncio" do DEMO Mercado Mind — único alvo nesta fase. */
export const DEMO_LIST_ID = "1400480000018648";
const STATUS_GERACAO_IMAGEM = "geração de imagem";
const STATUS_CRIACAO_ANUNCIO = "criação de anúncio";

export interface AnuncioFlowJobData {
    taskId: string;
    listId: string;
    traceId: string;
    userId?: string | null;
    /** owner_id da conta ML onde publicar (vem do mapa AUTOMACAO_CONTAS). */
    ownerId?: string | null;
}

export class AnuncioFlowJobService {
    /** Enfileira o fluxo para uma tarefa (chamado no gatilho do createTask). */
    static async enqueue(data: AnuncioFlowJobData): Promise<void> {
        await getAnuncioFlowQueue().add("ANUNCIO_FLOW", data, { jobId: `anuncio-flow-${data.taskId}` });
    }

    /** Processa o job (worker). */
    static async process(data: AnuncioFlowJobData): Promise<void> {
        const { taskId, traceId } = data;
        console.log(`[AnuncioFlow] Iniciando tarefa ${taskId} (trace ${traceId})`);

        // 1) move para "geração de imagem"
        await ClickUpService.updateTaskStatus(taskId, STATUS_GERACAO_IMAGEM)
            .catch((e) => console.error(`[AnuncioFlow] falha ao mover status inicial:`, e?.message));

        // 2) lê a tarefa: link de referência (p/ Scavio) + descrição da tarefa (cliente)
        const task = await ClickUpService.getTask(taskId);
        const link = extrairLink(task);
        const descricaoTarefa = (task?.description || "").toString().trim() || undefined;
        if (!link) throw new Error("Tarefa sem link de referência (Scavio) — não dá para gerar imagem.");

        // 3) Scavio: dados do anúncio de referência + foto de capa
        const { normalized } = await scavioProduct({ url: link });
        const cover = normalized.pictures?.[0];
        if (!cover) throw new Error("Anúncio de referência sem foto de capa (pictures[0]).");
        const titulo = normalized.title || task?.name || undefined;
        const ficha = normalized.specs?.length ? normalized.specs.map((s) => `${s.name}: ${s.value}`).join("\n") : undefined;
        const descricaoAnuncio = normalized.description || undefined;

        // 4) baixa só a CAPA (pictures[0]) e anexa na tarefa
        const coverBuf = Buffer.from(
            (await axios.get(cover, { responseType: "arraybuffer", timeout: 30_000 })).data as ArrayBuffer,
        );
        const coverB64 = coverBuf.toString("base64");
        await ClickUpService.attachBufferToTask(taskId, coverBuf, "00-referencia.png")
            .catch((e) => console.error(`[AnuncioFlow] falha ao anexar referência:`, e?.message));

        // 5) gera os 6 prompts (capa como referência)
        let t0 = Date.now();
        const pr = await gerarPrompts({ titulo, ficha, descricao: descricaoAnuncio, descricaoTarefa, imagemBase64: coverB64 });
        await this.registrar(data, "prompts", null, pr.error, pr.model, t0, pr.custoUsd);
        if (!pr.prompts.length) throw new Error(pr.error || "Agente não devolveu os prompts.");

        // 6) gera cada imagem: anexa na tarefa (01..06) e sobe pro storage (URL pública p/ o ML na Fase 2)
        const imagensGeradas: { tipo: string; ordem: number; url: string }[] = [];
        let ordem = 0;
        for (const p of pr.prompts) {
            ordem++;
            t0 = Date.now();
            const img = await gerarImagem({ prompt: p.prompt, imagemBase64: coverB64 });
            if (img.b64) {
                const buf = Buffer.from(img.b64, "base64");
                const nome = `0${ordem}-${p.tipo}.png`;
                await ClickUpService.attachBufferToTask(taskId, buf, nome)
                    .catch((e) => console.error(`[AnuncioFlow] falha ao anexar ${nome}:`, e?.message));
                try {
                    const path = `${taskId}/${nome}`;
                    const { error: upErr } = await supabase.storage.from(BUCKET_IMAGENS).upload(path, buf, { contentType: "image/png", upsert: true });
                    if (!upErr) {
                        const { data: pub } = supabase.storage.from(BUCKET_IMAGENS).getPublicUrl(path);
                        if (pub?.publicUrl) imagensGeradas.push({ tipo: p.tipo, ordem, url: pub.publicUrl });
                    }
                } catch (e: any) {
                    console.error(`[AnuncioFlow] falha ao subir ${nome} no storage:`, e?.message);
                }
            }
            await this.registrar(data, p.tipo, img.b64 ? "ok" : null, img.error, img.model, t0, img.custoUsd);
        }

        // 7) move para "criação de anúncio" e encadeia a Fase 2 (copy + publicação)
        await ClickUpService.updateTaskStatus(taskId, STATUS_CRIACAO_ANUNCIO);
        await AnuncioPublishJobService.enqueue({ taskId, traceId, userId: data.userId, ownerId: data.ownerId, imagens: imagensGeradas });
        console.log(`[AnuncioFlow] Concluído tarefa ${taskId} — Fase 2 enfileirada (${imagensGeradas.length} imagens).`);
    }

    static async markFailed(taskId: string, message: string): Promise<void> {
        console.error(`[AnuncioFlow] Job falhou para a tarefa ${taskId}: ${message}`);
    }

    /** Telemetria: um span por etapa, mesmo trace_id (= tarefa). Fire-and-forget. */
    private static async registrar(
        data: AnuncioFlowJobData,
        tipo: string,
        resultado: string | null,
        erro: string | undefined,
        modelo: string | undefined,
        inicio: number,
        custoUsd?: number,
    ): Promise<void> {
        try {
            await supabase.from("agent_runs").insert({
                trace_id: data.traceId,
                agent_slug: "anuncio-imagem",
                operacao: tipo === "prompts" ? "prompts" : "invoke",
                status: erro ? "erro" : "ok",
                entrada: { tipo, task_id: data.taskId },
                saida: resultado ? { resultado } : null,
                passou: !erro,
                erros: erro ? [erro] : [],
                modelo: modelo ?? null,
                custo_usd: custoUsd ?? null,
                user_id: data.userId ?? null,
                duracao_ms: Date.now() - inicio,
                terminado_em: new Date().toISOString(),
            });
        } catch (e: any) {
            console.error("[AnuncioFlow] registrar telemetria:", e?.message);
        }
    }
}

/** Acha o link de referência do anúncio: custom field com "link"/"referência" ou uma URL de ML na descrição. */
function extrairLink(task: any): string | null {
    const campos: any[] = Array.isArray(task?.custom_fields) ? task.custom_fields : [];
    for (const f of campos) {
        const nome = String(f?.name || "").toLowerCase();
        const val = typeof f?.value === "string" ? f.value : "";
        if ((nome.includes("link") || nome.includes("refer")) && /^https?:\/\//i.test(val)) return val.trim();
    }
    const texto = `${task?.description || ""}\n${task?.text_content || ""}`;
    const m = texto.match(/https?:\/\/[^\s)]+mercadolivre[^\s)]*/i) || texto.match(/https?:\/\/\S+/i);
    return m ? m[0] : null;
}
