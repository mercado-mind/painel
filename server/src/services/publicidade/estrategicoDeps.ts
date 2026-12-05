/**
 * Estratégico (pub-estrategico v1), banco e modelo. A lógica fica em estrategico.ts.
 * A ficha do cliente é gravada em agent_runs (operacao "ficha_cliente", saida.ficha) e vale 7 dias:
 * o decisor reaproveita a última ficha válida e só pede uma nova quando ela venceu.
 */
import { randomUUID } from "node:crypto";
import { supabase } from "../../config/supabase";
import { chamarModelo, custoUsd, pubChave, pubModelo } from "./modelo";
import { extrairFicha, fichaValida, montarPedidoEstrategico, montarSistemaEstrategico, validarFicha, type Ficha, type InsumosFicha } from "./estrategico";
import type { MsgGrupo } from "./whatsappGestor";
import { ClickUpService } from "../clickupService";

export const ESTRATEGICO_SLUG = "pub-estrategico";
const curto = (e: unknown) => String((e as any)?.message || e).slice(0, 300);
export const idMensagem = (em: string) => `WA-${em.slice(0, 16).replace(/\D/g, "")}`;

export async function ultimaFicha(ownerId: string): Promise<{ ficha: Ficha; em: string; run_id: string } | null> {
    const { data } = await supabase.from("agent_runs").select("id,iniciado_em,saida").eq("agent_slug", ESTRATEGICO_SLUG).eq("operacao", "ficha_cliente")
        .eq("status", "concluido").eq("entrada->>owner_id", ownerId).order("iniciado_em", { ascending: false }).limit(1);
    const r = data?.[0];
    return r && (r.saida as any)?.ficha ? { ficha: (r.saida as any).ficha, em: String(r.iniciado_em), run_id: String(r.id) } : null;
}

async function tarefasComComentarios(listas: string[]) {
    if (!listas.length) return [];
    const desde = Date.now() - 30 * 86400_000;
    const { data } = await supabase.from("clickup_tasks").select("task_id,name,status,date_done,clickup_updated_at")
        .in("list_id", listas).is("deleted_at", null).gte("clickup_updated_at", desde).order("clickup_updated_at", { ascending: false }).limit(60);
    const ts = (data || []).filter(t => !/^MLB:/.test(String(t.name))).slice(0, 30);
    const ids = ts.map(t => String(t.task_id));
    const com = ids.length ? await supabase.from("clickup_task_comments").select("task_id,author_name,comment_text").in("task_id", ids).is("deleted_at", null).limit(300) : { data: [] as any[] };
    return ts.map(t => ({
        nome: String(t.name).slice(0, 160), status: String(t.status || ""),
        data: new Date(Number(t.date_done || t.clickup_updated_at)).toISOString().slice(0, 10),
        comentarios: (com.data || []).filter((c: any) => String(c.task_id) === String(t.task_id)).slice(0, 3).map((c: any) => `${c.author_name}: ${String(c.comment_text || "").slice(0, 300)}`),
    }));
}

/** Última "Análise semanal da conta" do gestor: a descrição gerada pelo painel, sem o bloco de cronômetro e metas de tempo. */
export async function analiseSemanalDoGestor(listas: string[]): Promise<string | null> {
    if (!listas.length) return null;
    const { data } = await supabase.from("clickup_tasks").select("task_id").in("list_id", listas).ilike("name", "Análise semanal da conta%").is("deleted_at", null).order("clickup_updated_at", { ascending: false }).limit(1);
    const id = data?.[0]?.task_id;
    if (!id) return null;
    const full: any = await ClickUpService.getTask(String(id));
    const d = String(full?.markdown_description || full?.text_content || "");
    const i = d.search(/\*\*N[úu]meros da conta/i);
    return (i >= 0 ? d.slice(i) : d).replace(/<sub>[\s\S]*?<\/sub>/g, "").slice(0, 7000).trim() || null;
}

/**
 * Ficha do cliente: reaproveita a última se tiver menos de 7 dias (e não for forçada); senão monta uma nova com o modelo.
 * Falha não derruba o decisor: devolve a última ficha que existir, ou null.
 */
export async function fichaDoCliente(ownerId: string, c: {
    cliente: string; metas: InsumosFicha["metas"]; numeros: InsumosFicha["numeros"]; msgs: MsgGrupo[] | null; listas: string[];
    agora?: Date; forcar?: boolean; traceId?: string; parentRunId?: string | null;
}): Promise<{ ficha: Ficha; run_id: string; em: string; usd: number; nova: boolean } | null> {
    const agora = c.agora || new Date();
    const ant = await ultimaFicha(ownerId).catch(() => null);
    if (ant && !c.forcar && fichaValida(ant.em, agora)) return { ...ant, usd: 0, nova: false };
    const chave = pubChave(), modelo = pubModelo();
    if (!chave) return ant ? { ...ant, usd: 0, nova: false } : null;
    // Incremental: a ficha anterior já resume o que veio antes. Se ela foi feita com o grupo lido (base completa),
    // só entram as mensagens e tarefas novas desde ela; senão (primeira vez, ou grupo indisponível na época) os 30 dias.
    const baseAnt = ant ? await supabase.from("agent_runs").select("entrada").eq("id", ant.run_id).maybeSingle().then(r => (r.data as any)?.entrada || null, () => null) : null;
    const incremental = !!(ant && baseAnt?.base_completa);
    const desdeMs = incremental ? new Date(ant!.em).getTime() : 0;
    const mensagens = (c.msgs || []).filter(m => m.em && m.texto.trim() && new Date(m.em).getTime() > desdeMs).slice(-120).map(m => ({ id: idMensagem(m.em), autor: m.autor, texto: m.texto.slice(0, 500), data: m.em.slice(0, 10), doGestor: m.doGestor }));
    const [tarefasTodas, analise] = await Promise.all([tarefasComComentarios(c.listas).catch(() => []), analiseSemanalDoGestor(c.listas).catch(() => null)]);
    const tarefas = incremental ? tarefasTodas.filter(t => t.data >= new Date(desdeMs).toISOString().slice(0, 10)) : tarefasTodas;
    const insumos: InsumosFicha = { conta: c.cliente, metas: c.metas, numeros: c.numeros, mensagens, tarefas, ficha_anterior: ant?.ficha || null, analise_semanal: analise, ...(incremental ? { so_novidades_desde: ant!.em.slice(0, 10) } : {}) };
    const id = randomUUID(), inicio = Date.now();
    await supabase.from("agent_runs").insert({ id, trace_id: c.traceId || randomUUID(), parent_run_id: c.parentRunId || null, agent_slug: ESTRATEGICO_SLUG, operacao: "ficha_cliente", status: "em_execucao",
        entrada: { owner_id: ownerId, cliente: c.cliente, mensagens: mensagens.length, tarefas: tarefas.length, analise_semanal: !!analise, ficha_anterior: ant?.run_id || null, incremental, desde: incremental ? ant!.em : null, base_completa: c.msgs != null || incremental }, modelo, erros: [], iniciado_em: new Date(inicio).toISOString() });
    let usoFalha: Record<string, number> | null = null;
    try {
        let r = await chamarModelo(montarSistemaEstrategico(), montarPedidoEstrategico(insumos), chave, modelo, 16000);
        let usd = custoUsd(r.usage, modelo);
        usoFalha = { ...r.usage, usd };
        let f = extrairFicha(r.texto);
        // JSON inválido (aspas sem escape, por exemplo): uma nova tentativa pedindo só JSON válido.
        if (!f && r.stop !== "max_tokens") {
            const r2 = await chamarModelo(montarSistemaEstrategico(), `${montarPedidoEstrategico(insumos)}\n\nSua resposta anterior não era um JSON válido. Responda de novo SÓ com o JSON, com aspas internas escapadas (\\") e sem texto fora dele.`, chave, modelo, 16000);
            usd = Math.round((usd + custoUsd(r2.usage, modelo)) * 1e4) / 1e4; usoFalha = { ...r2.usage, usd }; r = r2; f = extrairFicha(r2.texto);
        }
        if (!f) throw new Error(r.stop === "max_tokens" ? "ficha cortada pelo limite de tamanho" : `resposta sem JSON da ficha (início: ${r.texto.slice(0, 120).replace(/\s+/g, " ")})`);
        const v = validarFicha(f, mensagens, ant?.ficha || null);
        await supabase.from("agent_runs").update({ status: "concluido", passou: true, saida: { ficha: v.ficha, removidos: v.removidos }, usage: { ...usoFalha, usd }, terminado_em: new Date().toISOString(), duracao_ms: Date.now() - inicio }).eq("id", id);
        await supabase.from("agent_events").insert({ tipo: "publicidade.ficha.atualizada", setor_origem: "publicidade", agent_slug: ESTRATEGICO_SLUG, payload: { owner_id: ownerId, run_id: id }, status: "pendente" });
        return { ficha: v.ficha, run_id: id, em: new Date(inicio).toISOString(), usd, nova: true };
    } catch (e) {
        await supabase.from("agent_runs").update({ status: "erro", passou: false, erros: [curto(e)], usage: usoFalha, terminado_em: new Date().toISOString(), duracao_ms: Date.now() - inicio }).eq("id", id);
        return ant ? { ...ant, usd: Number(usoFalha?.usd || 0), nova: false } : (usoFalha ? { ficha: null as any, run_id: id, em: new Date(inicio).toISOString(), usd: Number(usoFalha.usd || 0), nova: false } : null);
    }
}
