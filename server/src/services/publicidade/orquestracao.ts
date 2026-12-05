/**
 * Orquestração por evento (barramento agent_events) e relatório semanal (banco e modelo).
 *
 * Cada agente publica um evento quando termina; o despachante lê os pendentes, reserva cada um (status "processando",
 * para dois despachantes não pegarem o mesmo) e chama quem assina:
 *   publicidade.decisao.registrada (frente semanal) → pub-relatorio: rascunho do relatório da conta
 *   demais eventos → marcados como processados (já tratados na própria rodada, ficam na linha do tempo)
 * Roda no fim da rodada diária e depois de "Rodar agora". Nada é enviado ao cliente (fase 1).
 */
import { randomUUID } from "node:crypto";
import { supabase } from "../../config/supabase";
import { readCfg } from "../comercialData";
import { CFG_KEY, efetiva, type CfgSalva } from "./config";
import { chamarModelo, custoUsd, pubChave, pubModelo } from "./modelo";
import { extrairRelatorio, montarPedidoRelatorio, montarSistemaRelatorio, semanaDe, validarRelatorio, type InsumosRelatorio } from "./relatorio";

export const RELATORIO_SLUG = "pub-relatorio";
const curto = (e: unknown) => String((e as any)?.message || e).slice(0, 300);
const SEM_MUDANCA = new Set(["manter", "observacao", "dados_insuficientes"]);
const TAREFA = new Set(["abrir_tarefa_conversao", "abrir_tarefa_revisao", "aviso_reposicao"]);

/** Rascunho do relatório semanal a partir de uma execução do decisor (frente semanal). */
export async function gerarRelatorio(decisorRunId: string, origem = "evento"): Promise<{ status: string; run_id?: string; usd: number; erro?: string }> {
    const chave = pubChave(), modelo = pubModelo();
    if (!chave) return { status: "erro", usd: 0, erro: "sem chave" };
    const { data: run } = await supabase.from("agent_runs").select("id,trace_id,entrada").eq("id", decisorRunId).maybeSingle();
    const ent: any = run?.entrada;
    if (!ent?.owner_id) return { status: "sem_dados", usd: 0 };
    const { data: decs } = await supabase.from("ads_agent_decisoes").select("alvo_nome,acao,decisao").eq("run_id", decisorRunId).eq("status", "registrada");
    const ficha = ent.fatos?.ficha_cliente || null;
    const est = ent.estrategia || {};
    const insumos: InsumosRelatorio = {
        conta: ent.cliente, semana: semanaDe(ent.fatos?.totais || {}, ent.dia),
        metas: ent.fatos?.metas ? { investimento: ent.fatos.metas.investimento ?? null, roas: ent.fatos.metas.roas ?? null } : null,
        postura: String(est.postura || ""),
        alinhar_com_cliente: est.conversaCliente || null,
        remanejamento: (ent.fatos?.leitura_conta?.remanejamento || []).slice(0, 2).map((r: any) => ({ de: r.de, para: r.para, valor_dia: r.valor_dia, faturamento_mes_perdido: r.faturamento_mes_perdido, faturamento_mes_ganho: r.faturamento_mes_ganho })),
        data_sazonal: ent.fatos?.leitura_conta?.data_sazonal || null,
        ritmo_mes: ent.fatos?.ritmo_mes ? { gasto_mes: ent.fatos.ritmo_mes.gasto_mes, projecao_mes: ent.fatos.ritmo_mes.projecao_mes, meta_investimento: ent.fatos.ritmo_mes.meta_investimento, pct_projecao: ent.fatos.ritmo_mes.pct_projecao } : null,
        mudancas: (decs || []).filter(d => !SEM_MUDANCA.has(d.acao) && !TAREFA.has(d.acao)).slice(0, 8).map(d => ({ alvo: String(d.alvo_nome || "").slice(0, 80), sugestao: String((d.decisao as any)?.sugestao || d.acao), porque: String(((d.decisao as any)?.porque || [])[0] || "") })),
        tarefas: (decs || []).filter(d => TAREFA.has(d.acao)).slice(0, 6).map(d => ({ alvo: String(d.alvo_nome || "").slice(0, 80), sugestao: String((d.decisao as any)?.sugestao || d.acao) })),
        pedidos_do_cliente: (ficha?.pedidos_do_cliente || []).slice(0, 4).map((p: any) => ({ id: p.id, pedido: p.pedido })),
        fora_do_ads: (ficha?.fora_do_ads || []).slice(0, 4),
    };
    const listas = efetiva(await readCfg<CfgSalva>(CFG_KEY, {})).listas;
    const id = randomUUID(), inicio = Date.now();
    await supabase.from("agent_runs").insert({ id, trace_id: run?.trace_id || randomUUID(), parent_run_id: decisorRunId, agent_slug: RELATORIO_SLUG, operacao: "relatorio_semanal", status: "em_execucao",
        entrada: { owner_id: ent.owner_id, cliente: ent.cliente, dia: ent.dia, origem, insumos }, modelo, erros: [], iniciado_em: new Date(inicio).toISOString() });
    let usage: Record<string, number> = {};
    try {
        const sistema = montarSistemaRelatorio(listas);
        let pedido = montarPedidoRelatorio(insumos), rel = null as ReturnType<typeof extrairRelatorio>, erros: string[] = [];
        for (let t = 0; t < 2; t++) {
            const r = await chamarModelo(sistema, pedido, chave, modelo, 6000);
            for (const [k, v] of Object.entries(r.usage)) usage[k] = (usage[k] || 0) + Number(v || 0);
            rel = extrairRelatorio(r.texto);
            erros = rel ? validarRelatorio(rel, insumos) : ["resposta sem JSON"];
            if (!erros.length) break;
            pedido = `${montarPedidoRelatorio(insumos)}\n\nO validador rejeitou a versão anterior. Corrija:\n${erros.map(e => `- ${e}`).join("\n")}`;
        }
        const usd = custoUsd(usage, modelo);
        const status = rel && !erros.length ? "concluido" : "rejeitado";
        await supabase.from("agent_runs").update({ status, passou: status === "concluido", saida: rel ? { ...rel, estado: "rascunho" } : null, validacao: { erros }, erros: status === "concluido" ? [] : erros.slice(0, 10), usage: { ...usage, usd }, terminado_em: new Date().toISOString(), duracao_ms: Date.now() - inicio }).eq("id", id);
        if (status === "concluido") await supabase.from("agent_events").insert({ tipo: "publicidade.relatorio.rascunho", setor_origem: "publicidade", agent_slug: RELATORIO_SLUG, trace_id: run?.trace_id || null, payload: { owner_id: ent.owner_id, run_id: id, dia: ent.dia }, status: "processado", processado_em: new Date().toISOString() });
        return { status, run_id: id, usd };
    } catch (e) {
        await supabase.from("agent_runs").update({ status: "erro", passou: false, erros: [curto(e)], usage, terminado_em: new Date().toISOString(), duracao_ms: Date.now() - inicio }).eq("id", id);
        return { status: "erro", run_id: id, usd: 0, erro: curto(e) };
    }
}

/** Lê os eventos pendentes da Publicidade e chama quem assina cada um. */
export async function processarEventos(limite = 60): Promise<{ lidos: number; processados: number; erros: number; relatorios: number; usd: number }> {
    const out = { lidos: 0, processados: 0, erros: 0, relatorios: 0, usd: 0 };
    // Pedidos do painel (rodar conta, rodar Aprendiz) são da fila do worker, não do despachante.
    const { data } = await supabase.from("agent_events").select("id,tipo,payload").eq("setor_origem", "publicidade").eq("status", "pendente")
        .not("tipo", "in", "(publicidade.rodar.solicitado,publicidade.aprendiz.solicitado,publicidade.grupos.solicitado,publicidade.fichas.solicitado,publicidade.aviso.solicitado,publicidade.instancias.solicitado)").order("created_at").limit(limite);
    for (const ev of data || []) {
        // Reserva: só um despachante pega cada evento.
        const { data: res } = await supabase.from("agent_events").update({ status: "processando" }).eq("id", ev.id).eq("status", "pendente").select("id");
        if (!res?.length) continue;
        out.lidos++;
        const p: any = ev.payload || {};
        try {
            let nota: Record<string, unknown> = {};
            if (ev.tipo === "publicidade.decisao.registrada" && (p.frente || "otimizacao_semanal") === "otimizacao_semanal" && p.run_id) {
                const r = await gerarRelatorio(String(p.run_id));
                out.usd += r.usd; if (r.status === "concluido") out.relatorios++;
                nota = { relatorio: r.run_id || null, status_relatorio: r.status };
            }
            await supabase.from("agent_events").update({ status: "processado", processado_em: new Date().toISOString(), payload: { ...p, _despacho: nota } }).eq("id", ev.id);
            out.processados++;
        } catch (e) {
            await supabase.from("agent_events").update({ status: "erro", processado_em: new Date().toISOString(), payload: { ...p, _erro: curto(e) } }).eq("id", ev.id);
            out.erros++;
        }
    }
    out.usd = Math.round(out.usd * 100) / 100;
    return out;
}
