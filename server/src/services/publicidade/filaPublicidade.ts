/**
 * Fila da Publicidade no worker que roda o tempo todo (Railway, WORKER_TYPE=marketing).
 *
 * A API do painel roda na Vercel, que corta qualquer tarefa em 5 minutos: uma conta grande (ficha + lotes + relatório)
 * passa disso. Então "Rodar agora" e "Rodar o Aprendiz" só gravam um pedido em agent_events, e este laço, a cada 20 s:
 *  1. marca como interrompida a execução que ficou "em_execucao" há mais de 20 minutos;
 *  2. pega UM pedido pendente (reserva atômica) e executa: decisor da conta ou Aprendiz;
 *  3. roda o despachante de eventos (relatórios das decisões semanais).
 * Uma coisa por vez. Desliga com PUB_FILA_ENABLED=false.
 */
import { supabase } from "../../config/supabase";
import { decidirConta, type Frente } from "./agenteDeps";
import { rodarAprendiz } from "./aprendizadoDeps";
import { processarEventos } from "./orquestracao";
import { atualizarGrupos } from "./whatsappGestor";

export const PEDIDO_RODAR = "publicidade.rodar.solicitado";
export const PEDIDO_APRENDIZ = "publicidade.aprendiz.solicitado";
export const PEDIDO_GRUPOS = "publicidade.grupos.solicitado";
export const PEDIDO_FICHAS = "publicidade.fichas.solicitado";
export const PEDIDO_AVISO = "publicidade.aviso.solicitado";
export const PEDIDO_INSTANCIAS = "publicidade.instancias.solicitado";
export const PEDIDOS = [PEDIDO_RODAR, PEDIDO_APRENDIZ, PEDIDO_GRUPOS, PEDIDO_FICHAS, PEDIDO_AVISO, PEDIDO_INSTANCIAS];
const curto = (e: unknown) => String((e as any)?.message || e).slice(0, 300);

/** Execução presa (processo cortado no meio) não pode ficar "rodando" para sempre na tela. */
export async function limparTravadas(minutos = 20) {
    const ate = new Date(Date.now() - minutos * 60_000).toISOString();
    const { data } = await supabase.from("agent_runs").update({ status: "erro", passou: false, erros: ["execução interrompida (o processo parou antes de terminar)"], terminado_em: new Date().toISOString() })
        .like("agent_slug", "pub-%").eq("status", "em_execucao").lt("iniciado_em", ate).select("id");
    return data?.length || 0;
}

/** Pega e executa um pedido pendente. Devolve o que fez (ou null se não havia pedido). */
export async function atenderUmPedido(): Promise<Record<string, unknown> | null> {
    const { data } = await supabase.from("agent_events").select("id,tipo,payload").in("tipo", PEDIDOS).eq("status", "pendente").order("created_at").limit(1);
    const ev = data?.[0];
    if (!ev) return null;
    const { data: res } = await supabase.from("agent_events").update({ status: "processando" }).eq("id", ev.id).eq("status", "pendente").select("id");
    if (!res?.length) return null;
    const p: any = ev.payload || {};
    try {
        let r: any;
        if (ev.tipo === PEDIDO_RODAR) {
            const frente: Frente = p.frente === "reestruturacao" ? "reestruturacao" : "otimizacao_semanal";
            r = await decidirConta(String(p.owner_id), { origem: `manual:${p.por || "painel"}`, frente });
        } else if (ev.tipo === PEDIDO_INSTANCIAS) {
            const { diagnosticoInstancias } = await import("./avisoDono");
            const inst = await diagnosticoInstancias();
            await supabase.from("agent_events").update({ status: "processado", processado_em: new Date().toISOString(), payload: { ...p, _instancias: inst } }).eq("id", ev.id);
            return { pedido: ev.tipo, instancias: inst.length };
        } else if (ev.tipo === PEDIDO_AVISO) {
            // Aviso ao dono (só números de PUB_AVISO_NUMEROS): texto pronto no pedido, ou o resumo do dia.
            const { avisarDono, resumoDoDia } = await import("./avisoDono");
            const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
            const texto = typeof p.texto === "string" && p.texto.trim() ? p.texto.trim() : await resumoDoDia(String(p.dia || hoje));
            const x = await avisarDono(texto);
            r = { status: x.enviados ? "concluido" : "erro", decisoes: x.enviados, erro: x.falhas.join("; ") || undefined };
        } else if (ev.tipo === PEDIDO_FICHAS) {
            // Refaz a ficha do cliente (uma conta, ou todas as que têm coleta), sem rodar o decisor.
            const owners: string[] = p.owner_id ? [String(p.owner_id)] : [...new Set(((await supabase.from("ads_agent_inbox").select("owner_id").eq("janela", "d1")).data || []).map((x: any) => String(x.owner_id)))];
            let ok = 0, usd = 0;
            for (const o of owners) { const x: any = await decidirConta(o, { origem: `manual:${p.por || "painel"}`, forcarFicha: true, soFicha: true }).catch(() => null); if (x?.status === "concluido") ok++; usd += Number(x?.usd || 0); }
            r = { status: "concluido", decisoes: ok, lidas: owners.length, usd };
        } else if (ev.tipo === PEDIDO_GRUPOS) {
            r = { status: "concluido", ...(await atualizarGrupos()) };
        } else {
            r = await rodarAprendiz(new Date(), `manual:${p.por || "painel"}`);
        }
        await supabase.from("agent_events").update({ status: "processado", processado_em: new Date().toISOString(), payload: { ...p, _resultado: { status: r?.status, decisoes: r?.decisoes, run_id: r?.run_id, erro: r?.erro, lidas: r?.lidas, com_grupo: r?.com_grupo, falhas: r?.falhas } } }).eq("id", ev.id);
        return { pedido: ev.tipo, ...r };
    } catch (e) {
        await supabase.from("agent_events").update({ status: "erro", processado_em: new Date().toISOString(), payload: { ...p, _erro: curto(e) } }).eq("id", ev.id);
        return { pedido: ev.tipo, erro: curto(e) };
    }
}

let rodando = false;
export function iniciarFilaPublicidade(intervaloMs = 20_000) {
    if (process.env.PUB_FILA_ENABLED === "false") return null;
    const ciclo = async () => {
        if (rodando) return;
        rodando = true;
        try {
            const presas = await limparTravadas();
            if (presas) console.log(`[PUB-FILA] ${presas} execução(ões) presa(s) marcada(s) como interrompida(s).`);
            const r = await atenderUmPedido();
            if (r) console.log("[PUB-FILA]", JSON.stringify(r).slice(0, 400));
            // Poucos eventos por ciclo: um pedido "Rodar agora" não espera atrás de 20 relatórios (~40 s cada).
            const ev = await processarEventos(2);
            if (ev.lidos) console.log("[PUB-EVENTOS]", JSON.stringify(ev));
        } catch (e) { console.error("[PUB-FILA] Falha no ciclo:", curto(e)); }
        finally { rodando = false; }
    };
    console.log("[WORKER] Fila da Publicidade ligada (pedidos do painel e eventos dos agentes, a cada 20 s).");
    return setInterval(ciclo, intervaloMs);
}
