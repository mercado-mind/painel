/**
 * Ciclo de aprendizado (banco e modelo). A lógica fica em aprendizado.ts.
 *
 * - medirD7: código. Mede de novo as decisões de 7 a 14 dias atrás com a coleta de hoje e grava
 *   ads_agent_comparativos.resultado_d7. Roda todo dia depois do decisor.
 * - rodarAprendiz: agente (pub-aprendiz). Lê as avaliações do dono e os resultados D+7 e propõe padrões
 *   em ads_agent_padroes (status "proposto"). Só vira regra quando o dono aprova no painel.
 * Ambos registram a execução em agent_runs, para aparecerem na aba Agentes.
 */
import { randomUUID } from "node:crypto";
import { supabase } from "../../config/supabase";
import { metricas, type Metricas } from "./agente";
import { analisarConta, nomesDasContas } from "./analiseDeps";
import { chamarModelo, custoUsd, pubChave, pubModelo } from "./agenteDeps";
import {
    avaliarD7, extrairPadroes, montarPedidoAprendiz, montarSistemaAprendiz, placar, validarPadroes,
    type CasoAvaliado, type MudancaAlvo, type Previsao, type ResultadoD7,
} from "./aprendizado";

export const MEDIDOR_SLUG = "pub-medidor-d7";
export const APRENDIZ_SLUG = "pub-aprendiz";
const spDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const menos = (dia: string, n: number) => { const x = new Date(`${dia}T12:00:00-03:00`); x.setDate(x.getDate() - n); return spDay(x); };
const curto = (e: unknown) => String((e as any)?.message || e).slice(0, 300);

async function abrirRun(slug: string, operacao: string, entrada: unknown, modelo: string | null = null) {
    const id = randomUUID();
    await supabase.from("agent_runs").insert({ id, trace_id: randomUUID(), agent_slug: slug, operacao, status: "em_execucao", entrada, modelo, erros: [], iniciado_em: new Date().toISOString() });
    return { id, inicio: Date.now() };
}
async function fecharRun(r: { id: string; inicio: number }, campos: Record<string, unknown>) {
    await supabase.from("agent_runs").update({ ...campos, terminado_em: new Date().toISOString(), duracao_ms: Date.now() - r.inicio }).eq("id", r.id);
}

/* ───────── D+7 ───────── */

/** Métricas de 7 dias de todos os alvos da conta hoje (campanhas como CAMP-<id>, anúncios pelo MLB). */
async function janelas7DeHoje(ownerId: string): Promise<Map<string, Metricas> | null> {
    const a = await analisarConta(ownerId);
    if (!a) return null;
    const m = new Map<string, Metricas>();
    for (const c of a.campanhas as any[]) { const x = metricas(c.j?.["7d"]); if (x) m.set(`CAMP-${c.id}`, x); }
    for (const ad of a.anuncios as any[]) { const x = metricas(ad.j?.["7d"]); if (x) m.set(String(ad.mlb_id || ad.item_id), x); }
    return m;
}

export async function medirD7(agora = new Date()): Promise<{ contas: number; medidas: number; confirmou: number; nao_confirmou: number; inconclusivo: number; puladas: number }> {
    const hoje = spDay(agora), de = menos(hoje, 14), ate = menos(hoje, 7);
    const out = { contas: 0, medidas: 0, confirmou: 0, nao_confirmou: 0, inconclusivo: 0, puladas: 0 };
    const { data: decs, error } = await supabase.from("ads_agent_decisoes").select("id,owner_id,dia,alvo_id,acao,decisao").gte("dia", de).lte("dia", ate).eq("status", "registrada").limit(5000);
    if (error) throw error;
    if (!decs?.length) return out;
    const run = await abrirRun(MEDIDOR_SLUG, "d7", { dia: hoje, de, ate, decisoes: decs.length });
    try {
        const { data: feitas } = await supabase.from("ads_agent_comparativos").select("owner_id,dia,alvo_id").gte("dia", de).lte("dia", ate).not("resultado_d7", "is", null);
        const ja = new Set((feitas || []).map(f => `${f.owner_id}|${f.dia}|${f.alvo_id}`));
        const pend = decs.filter(d => !ja.has(`${d.owner_id}|${d.dia}|${d.alvo_id}`));
        // Só mede conta com coleta completa de hoje (senão a "depois" seria de outro dia).
        const { data: col } = await supabase.from("ads_agent_inbox").select("owner_id,collected_at").eq("janela", "7d").eq("status", "completo");
        const coletadas = new Set((col || []).filter(c => spDay(new Date(c.collected_at)) === hoje).map(c => String(c.owner_id)));
        const porConta = new Map<string, typeof pend>();
        for (const d of pend) porConta.set(String(d.owner_id), [...(porConta.get(String(d.owner_id)) || []), d]);
        for (const [owner, lista] of porConta) {
            if (!coletadas.has(owner)) { out.puladas += lista.length; continue; }
            const agoraJ = await janelas7DeHoje(owner).catch(() => null);
            if (!agoraJ) { out.puladas += lista.length; continue; }
            out.contas++;
            const { data: mud } = await supabase.from("ads_agent_mudancas").select("dia,tipo,entidade_id,antes,depois").eq("owner_id", owner).gt("dia", de).lte("dia", hoje).limit(5000);
            const linhas: any[] = [];
            for (const d of lista) {
                const dec: any = d.decisao || {}, snap = dec.alvo_snapshot || {};
                const ent = String(d.alvo_id).replace(/^CAMP-/, "");
                const mudancas: MudancaAlvo[] = (mud || []).filter(m => String(m.dia) > String(d.dia) && String(m.entidade_id) === ent)
                    .map(m => ({ dia: String(m.dia), tipo: String(m.tipo), antes: m.antes, depois: m.depois }));
                const r: ResultadoD7 = avaliarD7({
                    dia_decisao: String(d.dia), dia_medido: hoje, acao: String(d.acao),
                    antes: snap.janelas?.["7d"] || null, depois: agoraJ.get(String(d.alvo_id)) || null, mudancas,
                    proposta: { roas: dec.roas_objetivo_proposto ?? null, orcamento: dec.orcamento_proposto ?? null, orcamentoAtual: snap.orcamento_diario ?? null },
                });
                out.medidas++; out[r.previsao]++;
                linhas.push({ owner_id: owner, dia: d.dia, alvo_id: String(d.alvo_id).slice(0, 80), decisao_id: d.id, lado: "so_agente", acao_agente: String(d.acao).slice(0, 120), resultado_d7: r });
            }
            if (linhas.length) {
                const { error: e2 } = await supabase.from("ads_agent_comparativos").upsert(linhas, { onConflict: "owner_id,dia,alvo_id" });
                if (e2) throw e2;
            }
        }
        await fecharRun(run, { status: "concluido", passou: true, saida: out });
        if (out.medidas) await supabase.from("agent_events").insert({ tipo: "publicidade.d7.medido", setor_origem: "publicidade", agent_slug: MEDIDOR_SLUG, payload: { dia: hoje, ...out }, status: "pendente" });
    } catch (e) { await fecharRun(run, { status: "erro", passou: false, erros: [curto(e)], saida: out }); throw e; }
    return out;
}

/* ───────── Aprendiz ───────── */

async function casosAvaliados(desde: string): Promise<CasoAvaliado[]> {
    const { data, error } = await supabase.from("ads_agent_comparativos").select("id,owner_id,dia,alvo_id,decisao_id,acao_agente,veredito,comentario,resultado_d7")
        .gte("dia", desde).order("dia", { ascending: false }).limit(400);
    if (error) throw error;
    const uteis = (data || []).filter(c => c.veredito !== "pendente" || c.comentario || (c.resultado_d7 as any)?.previsao === "nao_confirmou");
    const ids = [...new Set(uteis.map(c => c.decisao_id).filter(Boolean))] as string[];
    const decs = new Map<string, any>();
    for (let i = 0; i < ids.length; i += 200) {
        const { data: ds } = await supabase.from("ads_agent_decisoes").select("id,alvo_nome,regra,decisao").in("id", ids.slice(i, i + 200));
        for (const d of ds || []) decs.set(String(d.id), d);
    }
    const nomes = await nomesDasContas([...new Set(uteis.map(c => String(c.owner_id)))]).catch(() => new Map<string, string>());
    return uteis.slice(0, 120).map(c => {
        const d = decs.get(String(c.decisao_id)), x = d?.decisao || {}, r: any = c.resultado_d7;
        return {
            id: String(c.id), dia: String(c.dia), conta: nomes.get(String(c.owner_id)) || "", alvo: String(d?.alvo_nome || c.alvo_id),
            acao: String(c.acao_agente || x.acao || ""), regra: String(d?.regra || x.regra || ""),
            situacao: x.situacao || null, sugestao: x.sugestao || null, porque: Array.isArray(x.porque) ? x.porque : [],
            avaliacao: c.veredito === "agente_certo" ? "concordo" : c.veredito === "nenhum" ? "discordo" : "comentou",
            comentario: c.comentario || null,
            d7: r?.previsao ? { previsao: r.previsao as Previsao, leitura: String(r.leitura || "") } : null,
        };
    });
}

export async function rodarAprendiz(agora = new Date(), origem = "cron"): Promise<{ status: string; propostos: number; rejeitados: number; casos: number; usd: number; erro?: string }> {
    const chave = pubChave(), modelo = pubModelo();
    if (!chave) return { status: "erro", propostos: 0, rejeitados: 0, casos: 0, usd: 0, erro: "Falta a chave da IA (ANTHROPIC_API_KEY_PUB)." };
    const hoje = spDay(agora);
    const casos = await casosAvaliados(menos(hoje, 45));
    const comVoz = casos.filter(c => c.avaliacao !== "comentou" || c.comentario || c.d7?.previsao === "nao_confirmou");
    if (!comVoz.length) return { status: "sem_dados", propostos: 0, rejeitados: 0, casos: 0, usd: 0 };
    const { data: ex } = await supabase.from("ads_agent_padroes").select("id,titulo,status");
    const existentes = (ex || []).map(p => ({ id: String(p.id), titulo: String(p.titulo), status: String(p.status) }));
    const { data: d7 } = await supabase.from("ads_agent_comparativos").select("acao_agente,resultado_d7").gte("dia", menos(hoje, 60)).not("resultado_d7", "is", null).limit(5000);
    const pl = placar((d7 || []).map(r => ({ acao: String(r.acao_agente || ""), previsao: (r.resultado_d7 as any)?.previsao })).filter(r => r.previsao));
    const run = await abrirRun(APRENDIZ_SLUG, "propor_padroes", { dia: hoje, origem, casos: casos.length, placar: pl }, modelo);
    try {
        const r = await chamarModelo(montarSistemaAprendiz(), montarPedidoAprendiz(casos, existentes, pl), chave, modelo);
        const usd = custoUsd(r.usage, modelo);
        const ps = extrairPadroes(r.texto);
        if (!ps) { await fecharRun(run, { status: "erro", passou: false, erros: ["resposta sem JSON de padrões"], usage: { ...r.usage, usd } }); return { status: "erro", propostos: 0, rejeitados: 0, casos: casos.length, usd, erro: "resposta sem JSON" }; }
        const v = validarPadroes(ps, casos, existentes);
        // Padrão já aprovado não é sobrescrito: a revisão entra como proposta com o próximo id livre.
        const usados = new Set(existentes.map(e => e.id));
        const proximo = () => { let n = 1; while (usados.has(`AP-${String(n).padStart(3, "0")}`)) n++; const id = `AP-${String(n).padStart(3, "0")}`; usados.add(id); return id; };
        const linhas = v.aprovados.map(p => {
            const atual = existentes.find(e => e.id === p.id);
            const id = atual && atual.status !== "proposto" ? proximo() : (usados.add(p.id), p.id);
            const revisa = atual && atual.status !== "proposto" ? p.id : null;
            return {
                id, titulo: p.titulo.slice(0, 200), gatilho: p.gatilho.slice(0, 1000), acao: p.acao.slice(0, 1000), status: "proposto",
                evidencia: casos.filter(c => p.casos.includes(c.id)).map(c => ({ caso: c.id, dia: c.dia, conta: c.conta, alvo: c.alvo, acao: c.acao, avaliacao: c.avaliacao, comentario: c.comentario, d7: c.d7 })),
                criterio_promocao: { por_que: p.por_que, confianca: p.confianca, revisa, proposto_em: hoje, run_id: run.id },
                origem_comparativos: p.casos.filter(x => /^[0-9a-f-]{36}$/i.test(x)),
            };
        });
        if (linhas.length) { const { error } = await supabase.from("ads_agent_padroes").upsert(linhas, { onConflict: "id" }); if (error) throw error; }
        await fecharRun(run, { status: "concluido", passou: true, saida: { propostos: linhas.map(l => l.id), rejeitados: v.rejeitados }, validacao: { aprovadas: linhas.length, rejeitadas: v.rejeitados }, usage: { ...r.usage, usd } });
        if (linhas.length) await supabase.from("agent_events").insert({ tipo: "publicidade.padrao.proposto", setor_origem: "publicidade", agent_slug: APRENDIZ_SLUG, payload: { ids: linhas.map(l => l.id), run_id: run.id }, status: "pendente" });
        return { status: "concluido", propostos: linhas.length, rejeitados: v.rejeitados.length, casos: casos.length, usd };
    } catch (e) {
        await fecharRun(run, { status: "erro", passou: false, erros: [curto(e)] });
        return { status: "erro", propostos: 0, rejeitados: 0, casos: casos.length, usd: 0, erro: curto(e) };
    }
}

/** Roda o Aprendiz no cron só quando há avaliação nova desde a última execução (ou toda segunda-feira). */
export async function aprendizDevido(agora = new Date()): Promise<boolean> {
    const { data: ult } = await supabase.from("agent_runs").select("iniciado_em").eq("agent_slug", APRENDIZ_SLUG).eq("status", "concluido").order("iniciado_em", { ascending: false }).limit(1);
    const desde = ult?.[0]?.iniciado_em || "1970-01-01";
    const { count } = await supabase.from("ads_agent_comparativos").select("id", { count: "exact", head: true }).gt("avaliado_em", desde);
    const segunda = new Date(agora.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" })).getDay() === 1;
    return (count || 0) >= 5 || (segunda && (count || 0) > 0);
}
