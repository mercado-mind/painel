/**
 * Agente de Publicidade (decisor), banco e modelo. A lógica fica em agente.ts.
 *
 * Fase 1 (simulação): lê, decide, confere e grava. Nunca chama o Mercado Livre para alterar nada
 * e nunca escreve ao cliente. Grava só em agent_runs, agent_events e ads_agent_decisoes.
 *
 * Chave do modelo: ANTHROPIC_API_KEY_PUB (própria da Publicidade) ou, se não houver, ANTHROPIC_API_KEY.
 * Modelo: PUB_CLAUDE_MODEL (padrão claude-opus-5-5).
 */
import { createHash, randomUUID } from "node:crypto";
import { leituraDaConta } from "./leituraConta";
import { supabase } from "../../config/supabase";
import { ClickUpService } from "../clickupService";
import { analisarConta, nomesDasContas } from "./analiseDeps";
import { mensagensDoGrupo, relatorioDoGestor } from "./whatsappGestor";
import { secaoPadroes } from "./aprendizado";
import { planoDeExecucao } from "./execucao";
import { fichaDoCliente, ultimaFicha } from "./estrategicoDeps";
import { alertasDaConta, diaDaSemanaSP, diaSemanalDaConta, type Alerta } from "./monitor";
import {
    dividirEmLotes, estrategia, extrairDecisoes, historicoDasDecisoes, instrucoesDoGrupo, montarFatos, montarPedido, montarSistema, ritmoDoMes, validar,
    type Decisao, type Estrategia, type Fatos, type Metas, type TarefaResumo, type Validacao,
} from "./agente";

export const AGENTE_SLUG = "pub-decisor";
export { PRECOS, chamarModelo, custoUsd, pubChave, pubModelo } from "./modelo";
import { PRECOS, chamarModelo, custoUsd, pubChave, pubModelo } from "./modelo";
const spDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const curto = (e: unknown) => String((e as any)?.message || e).slice(0, 300);

/* ───────── Contexto do cliente ───────── */

export async function metasDoMes(ownerId: string, dia: string): Promise<Metas | null> {
    const { data } = await supabase.from("client_goals").select("revenue,ads_investment,roas,tacos").eq("owner_id", ownerId).eq("month", dia.slice(0, 7)).maybeSingle();
    if (!data) return null;
    const n = (v: any) => (v == null ? null : Number(v));
    return { faturamento: n(data.revenue), investimento: n(data.ads_investment), roas: n(data.roas), tacos: n(data.tacos) };
}

/** Listas do ClickUp da pasta do cliente (ml_tokens.list_id = pasta; clickup_folders guarda as listas). */
export async function listasDoCliente(ownerId: string): Promise<string[]> {
    const { data: tok } = await supabase.from("ml_tokens").select("list_id").eq("owner_id", ownerId).not("list_id", "is", null).limit(1).maybeSingle();
    if (!tok?.list_id) return [];
    const { data: f } = await supabase.from("clickup_folders").select("folder_data").eq("folder_id", String(tok.list_id)).maybeSingle();
    return ((f?.folder_data as any)?.lists || []).map((l: any) => String(l.id)).filter(Boolean);
}

async function tarefasRecentes(listas: string[], dia: string): Promise<TarefaResumo[]> {
    if (!listas.length) return [];
    const desde = new Date(`${dia}T00:00:00-03:00`).getTime() - 14 * 86400_000;
    const { data } = await supabase.from("clickup_tasks").select("task_id,name,status,date_done,clickup_updated_at,task_data")
        .in("list_id", listas).is("deleted_at", null).gte("clickup_updated_at", desde).order("clickup_updated_at", { ascending: false }).limit(60);
    return (data || []).filter(t => !/^MLB:/.test(String(t.name))).slice(0, 25).map(t => ({
        id: String(t.task_id), nome: String(t.name).slice(0, 140), status: String(t.status || ""),
        responsavel: ((t.task_data as any)?.assignees || []).map((a: any) => a.username).join(", "),
        data: new Date(Number(t.date_done || t.clickup_updated_at)).toISOString().slice(0, 10),
    }));
}

/**
 * O que o gestor anotou na análise semanal: o trecho "O que foi feito" da subtarefa "2. Análise da publicidade"
 * mais recente da pasta do cliente (lida no ClickUp, só leitura). Vazio ou modelo sem preencher → null.
 */
export async function notaDoGestor(listas: string[], ateDia: string): Promise<{ texto: string | null; tarefa: string | null; concluida: string | null } | null> {
    if (!listas.length) return null;
    const ate = new Date(`${ateDia}T23:59:59-03:00`).getTime();
    const { data } = await supabase.from("clickup_tasks").select("task_id,name,date_done,clickup_updated_at")
        .in("list_id", listas).ilike("name", "2. Análise da publicidade%").is("deleted_at", null)
        .lte("clickup_updated_at", ate).order("clickup_updated_at", { ascending: false }).limit(1);
    const t = data?.[0];
    if (!t) return null;
    const concluida = t.date_done ? new Date(Number(t.date_done)).toISOString() : null;
    try {
        const full: any = await ClickUpService.getTask(String(t.task_id));
        const desc = String(full?.markdown_description || full?.text_content || full?.description || "");
        const i = desc.search(/O que foi feito/i);
        let texto = i >= 0 ? desc.slice(i).replace(/^.*?O que foi feito[^\n]*\n/i, "").replace(/<sub>[\s\S]*$/i, "").replace(/_\(escreva aqui[^)]*\)_/i, "").trim() : "";
        const coment = await supabase.from("clickup_task_comments").select("author_name,comment_text").eq("task_id", String(t.task_id)).is("deleted_at", null).limit(10);
        const c = (coment.data || []).map(x => `${x.author_name}: ${x.comment_text}`).join("\n");
        if (c) texto = [texto, c].filter(Boolean).join("\n");
        return { texto: texto || null, tarefa: String(t.task_id), concluida };
    } catch { return { texto: null, tarefa: String(t.task_id), concluida }; }
}

/** Avaliações do dono com discordo ou comentário: as desta conta (últimas 20) e as gerais mais recentes (até 15). */
async function correcoesDoDono(ownerId: string) {
    const desde = new Date(Date.now() - 45 * 86400_000).toISOString().slice(0, 10);
    const { data } = await supabase.from("ads_agent_comparativos").select("owner_id,dia,alvo_id,acao_agente,veredito,comentario,decisao_id")
        .gte("dia", desde).or("veredito.eq.nenhum,comentario.not.is.null").order("avaliado_em", { ascending: false }).limit(60);
    const linhas = data || [];
    const ids = [...new Set(linhas.map(l => l.decisao_id).filter(Boolean))] as string[];
    const nomesAlvo = new Map<string, string>();
    if (ids.length) { const { data: ds } = await supabase.from("ads_agent_decisoes").select("id,alvo_nome").in("id", ids); for (const d of ds || []) nomesAlvo.set(String(d.id), String(d.alvo_nome || "")); }
    const nomes = await nomesDasContas([...new Set(linhas.map(l => String(l.owner_id)))]).catch(() => new Map<string, string>());
    const fmt = (l: any) => ({ dia: String(l.dia), conta: nomes.get(String(l.owner_id)) || "", alvo: nomesAlvo.get(String(l.decisao_id)) || String(l.alvo_id), acao_agente: String(l.acao_agente || ""), avaliacao: l.veredito === "nenhum" ? "discordo" : l.veredito === "agente_certo" ? "concordo" : "comentou", comentario: l.comentario || null });
    const daConta = linhas.filter(l => String(l.owner_id) === ownerId).slice(0, 20).map(fmt);
    const gerais = linhas.filter(l => String(l.owner_id) !== ownerId && l.comentario).slice(0, 15).map(fmt);
    return [...daConta, ...gerais];
}

/** Decisões anteriores da conta já medidas em D+7 (60 dias): viram o histórico de correções de cada alvo. */
async function historicoDaConta(ownerId: string) {
    const desde = new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10);
    const { data } = await supabase.from("ads_agent_comparativos").select("alvo_id,dia,acao_agente,resultado_d7").eq("owner_id", ownerId).gte("dia", desde).not("resultado_d7", "is", null).limit(1000);
    return (data || []).map(r => ({ alvo_id: String(r.alvo_id), dia: String(r.dia), acao: String(r.acao_agente || ""), resultado_d7: r.resultado_d7 }));
}

/**
 * Dia da análise semanal de cada conta pela grade do gestor: o dia da semana mais frequente da tarefa
 * "Análise semanal da conta" no ClickUp (últimos 45 dias). Sem tarefa, cai no dia espalhado por diaSemanalDaConta.
 */
export async function gradeSemanal(contas: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    const desde = Date.now() - 45 * 86400_000;
    // Em paralelo (8 por vez): em série eram 2 consultas por conta e a tela Decisões levava ~14 s.
    const uma = async (o: string) => {
        const listas = await listasDoCliente(o).catch(() => []);
        if (listas.length) {
            const { data } = await supabase.from("clickup_tasks").select("due_date").in("list_id", listas).ilike("name", "Análise semanal da conta%").is("deleted_at", null).not("due_date", "is", null).limit(60);
            const cont = new Map<number, number>();
            for (const t of data || []) {
                const ms = Number(t.due_date); if (!(ms > desde)) continue;
                const wd = diaDaSemanaSP(new Date(ms)); if (wd >= 1 && wd <= 5) cont.set(wd, (cont.get(wd) || 0) + 1);
            }
            const melhor = [...cont.entries()].sort((a, b) => b[1] - a[1])[0];
            if (melhor) { out.set(o, melhor[0]); return; }
        }
        out.set(o, diaSemanalDaConta(o));
    };
    for (let i = 0; i < contas.length; i += 8) await Promise.all(contas.slice(i, i + 8).map(o => uma(o).catch(() => { out.set(o, diaSemanalDaConta(o)); })));
    return out;
}

/** Padrões que o dono aprovou: entram nas instruções do decisor. */
export async function padroesAprovados(): Promise<string> {
    const { data } = await supabase.from("ads_agent_padroes").select("id,titulo,gatilho,acao").in("status", ["aprovado", "promovido"]).order("id");
    return secaoPadroes((data || []).map(p => ({ id: String(p.id), titulo: String(p.titulo), gatilho: String(p.gatilho), acao: String(p.acao) })));
}

/* ───────── Uma conta ───────── */

export interface ResultadoConta { owner_id: string; cliente: string; run_id: string | null; status: "concluido" | "rejeitado" | "erro" | "sem_dados"; decisoes: number; rejeitadas: number; erro?: string; usd?: number }

export type Frente = "otimizacao_semanal" | "acompanhamento_diario" | "reestruturacao";
export async function decidirConta(ownerId: string, opts: { agora?: Date; origem?: string; parentRunId?: string | null; traceId?: string; frente?: Frente; foco?: Set<string>; alertas?: Alerta[]; forcarFicha?: boolean; soFicha?: boolean } = {}): Promise<ResultadoConta> {
    const frente: Frente = opts.frente || "otimizacao_semanal";
    const agora = opts.agora || new Date(), dia = spDay(agora);
    const chave = pubChave(), modelo = pubModelo();
    const nome = (await nomesDasContas([ownerId]).catch(() => new Map())).get(ownerId) || "Conta sem nome";
    if (!chave) return { owner_id: ownerId, cliente: nome, run_id: null, status: "erro", decisoes: 0, rejeitadas: 0, erro: "Falta a chave da IA (ANTHROPIC_API_KEY_PUB ou ANTHROPIC_API_KEY) no servidor." };
    const metasAntes = await metasDoMes(ownerId, dia).catch(() => null);
    const a = await analisarConta(ownerId, { roasMeta: metasAntes?.roas ?? null });
    if (!a) return { owner_id: ownerId, cliente: nome, run_id: null, status: "sem_dados", decisoes: 0, rejeitadas: 0 };
    // Conta sem publicidade rodando (nenhuma campanha ativa e nada gasto em 30 dias): não é erro e não gasta IA.
    const ativa = (a.campanhas as any[]).some(c => String(c.status).toLowerCase() === "active") || (a.campanhas as any[]).some(c => (c.j?.["30d"]?.cost || 0) > 0);
    if (!ativa) return { owner_id: ownerId, cliente: a.cliente || nome, run_id: null, status: "sem_dados", decisoes: 0, rejeitadas: 0, erro: "sem publicidade ativa" };

    const listas = await listasDoCliente(ownerId).catch(() => []);
    const [metas, tarefas, notaClickup, msgs] = await Promise.all([Promise.resolve(metasAntes), tarefasRecentes(listas, dia).catch(() => []), notaDoGestor(listas, dia).catch(() => null), mensagensDoGrupo(ownerId, 30).catch(() => null)]);
    // Lado do gestor: anotação no ClickUp; se vazia, o relatório que ele mandou no grupo de WhatsApp do cliente.
    const rel = msgs ? relatorioDoGestor(msgs) : [];
    const nota = notaClickup?.texto ? { ...notaClickup, fonte: "clickup" } : rel.length
        ? { texto: rel.map(m => `[${new Date(m.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · ${m.autor}] ${m.texto}`).join("\n\n").slice(0, 6000), tarefa: notaClickup?.tarefa || null, concluida: rel[0].em, fonte: "whatsapp" }
        : notaClickup ? { ...notaClickup, fonte: msgs ? "clickup+whatsapp_vazio" : "clickup" } : null;
    const fatos: Fatos = montarFatos({ conta: a.cliente, ownerId, dia, regua: a.regua, comp: a, classificacao: a.classificacao, metas, tarefas, itemDe: a.itemDe, sinaisDe: (a as any).sinaisDe, foco: opts.foco, todos: frente === "reestruturacao", maxAnuncios: frente === "reestruturacao" ? 120 : undefined });
    fatos.frente = frente;
    if (opts.alertas?.length) fatos.alertas = opts.alertas;
    fatos.correcoes_dono = await correcoesDoDono(ownerId).catch(() => []);
    if (msgs?.length) fatos.instrucoes_externas = instrucoesDoGrupo(msgs);
    const hist = historicoDasDecisoes(await historicoDaConta(ownerId).catch(() => []));
    for (const [k, h] of hist) if (fatos.alvos[k]) fatos.alvos[k].historico_correcoes = h;
    // Ritmo do mês (livro do gasto diário) para projetar a meta de investimento.
    const livro = await supabase.from("ads_agent_gasto_dia").select("dia,custo").eq("owner_id", ownerId).gte("dia", `${dia.slice(0, 7)}-01`).lt("dia", dia).then(r => r.data || [], () => []);
    const exato = await supabase.from("ads_agent_gasto_mes").select("ate,custo").eq("owner_id", ownerId).eq("mes", dia.slice(0, 7)).maybeSingle().then(r => r.data as any, () => null);
    fatos.ritmo_mes = ritmoDoMes(livro as any[], fatos.totais["7d"]?.custo || 0, dia, metas?.investimento || null, exato);
    fatos.leitura_conta = leituraDaConta({ campanhas: a.campanhas as any, anuncios: a.anuncios as any, itemDe: a.itemDe, regua: a.regua, metaRoas: metas?.roas || a.regua.roasConta, hoje: dia });
    const est: Estrategia = estrategia(fatos);
    // Ficha do cliente (estratégico v1): nova 1x por semana; no acompanhamento diário só reaproveita a última.
    const traceId0 = opts.traceId || randomUUID();
    let usdFicha = 0;
    const fc = frente === "acompanhamento_diario"
        ? await ultimaFicha(ownerId).catch(() => null)
        : await fichaDoCliente(ownerId, { cliente: a.cliente, metas, numeros: { gasto30: est.gasto30, roas30: est.roas30, roas7: est.roas7, pctMeta: est.pctMeta, postura: est.postura, projecaoMes: est.projecaoMes, pctProjecao: est.pctProjecao }, msgs, listas, agora, traceId: traceId0, forcar: !!opts.forcarFicha }).catch(() => null);
    if (fc) { if (fc.ficha) fatos.ficha_cliente = fc.ficha; usdFicha = (fc as any).usd || 0; }
    // Só refazer a ficha (ex.: depois de mudar o que o estratégico lê), sem rodar o decisor.
    if (opts.soFicha) return { owner_id: ownerId, cliente: a.cliente, run_id: fc?.run_id || null, status: fc ? "concluido" : "erro", decisoes: 0, rejeitadas: 0, usd: usdFicha, ...(fc ? {} : { erro: "ficha não saiu" }) };
    const sistema = montarSistema(a.listas, a.regua, await padroesAprovados().catch(() => ""));
    // Versão das instruções: cada decisão fica ligada ao texto exato que o agente leu (régua, listas, padrões aprovados).
    const versaoInstrucoes = createHash("sha256").update(sistema).digest("hex").slice(0, 12);
    await supabase.from("ads_agent_instrucoes").upsert({ versao: versaoInstrucoes, agent_slug: AGENTE_SLUG, texto: sistema }, { onConflict: "versao", ignoreDuplicates: true }).then(() => null, () => null);
    const runId = randomUUID(), traceId = traceId0, inicio = Date.now();
    await supabase.from("agent_runs").insert({
        id: runId, trace_id: traceId, parent_run_id: opts.parentRunId || null, agent_slug: AGENTE_SLUG, operacao: frente, status: "em_execucao",
        entrada: { owner_id: ownerId, cliente: a.cliente, dia, origem: opts.origem || "cron", fatos, estrategia: est, nota_gestor: nota, grupo_whatsapp: msgs ? { mensagens: msgs.length, do_gestor: msgs.filter(m => m.doGestor).length } : null, cobertura: a.classificacao.cobertura, versao_instrucoes: versaoInstrucoes },
        modelo, erros: [], iniciado_em: new Date(inicio).toISOString(),
    });

    let usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } as Record<string, number>;
    const soma = (u: any) => { for (const k of Object.keys(usage)) usage[k] += Number(u?.[k] || 0); };
    let val: Validacao | null = null, decisoes: Decisao[] = [], tentativas = 0, erro: string | null = null;
    const stops: string[] = [], diag: any[] = [];
    // Conta grande vai em lotes (campanhas primeiro, depois anúncios em grupos), cada lote com o contexto da conta inteira.
    const lotes = frente === "reestruturacao" ? [{ fatos, n: 1, de: 1 }] : dividirEmLotes(fatos);
    const aprovTodas: Decisao[] = [], rejTodas: Validacao["rejeitadas"] = [], errosLote: string[] = [];
    for (const lote of lotes) {
        let valL: Validacao | null = null, erroL: string | null = null, t = 0, aceitasL: Decisao[] = [];
        try {
            let pedido = montarPedido(lote.fatos, est, undefined, a.listas);
            while (t < 2) {
                t++; tentativas++;
                const r = await chamarModelo(sistema, pedido, chave, modelo, frente === "reestruturacao" ? 32000 : 24000);
                stops.push(r.stop); diag.push({ blocos: r.blocos, saida_tokens: Number(r.usage?.output_tokens || 0), chars_texto: r.texto.length });
                soma(r.usage);
                const ds = extrairDecisoes(r.texto);
                if (!ds) { erroL = r.stop === "max_tokens" ? "resposta do modelo cortada pelo limite de tamanho, sem nenhuma decisão completa" : `resposta do modelo sem JSON de decisões (início: ${r.texto.slice(0, 120).replace(/\s+/g, " ")})`; pedido = montarPedido(lote.fatos, est, ["Responda só com o JSON {\"decisoes\": [...]}."], a.listas); continue; }
                // Na correção o modelo devolve só as decisões barradas: as já aceitas ficam, sem refazer (e sem pagar) o lote inteiro.
                const chaveDec = (d: any) => `${d?.alvo_id}|${d?.acao}`;
                const jaAceitas = new Set(aceitasL.map(chaveDec));
                const novas = ds.filter(d => !jaAceitas.has(chaveDec(d)));
                decisoes.push(...novas); erroL = null;
                valL = validar([...aceitasL, ...novas], lote.fatos, est);
                aceitasL = valL.aprovadas;
                if (valL.passou) break;
                pedido = montarPedido(lote.fatos, est, valL.rejeitadas.flatMap(x => x.motivos.map(m => `${x.decisao?.alvo_id} (${x.decisao?.acao}): ${m}`)).slice(0, 40), a.listas);
            }
        } catch (e) { erroL = curto(e); }
        if (valL) { aprovTodas.push(...valL.aprovadas); rejTodas.push(...valL.rejeitadas); }
        if (erroL) errosLote.push(lotes.length > 1 ? `lote ${lote.n}/${lote.de}: ${erroL}` : erroL);
    }
    if (aprovTodas.length || rejTodas.length) val = { aprovadas: aprovTodas, rejeitadas: rejTodas, passou: !rejTodas.length && !errosLote.length };
    erro = errosLote.length ? errosLote.join(" | ") : null;

    const preco = PRECOS[modelo] || PRECOS["claude-opus-5-5"];
    const usd = Math.round(((usage.input_tokens + usage.cache_creation_input_tokens * 1.25 + usage.cache_read_input_tokens * 0.1) * preco[0] + usage.output_tokens * preco[1]) / 1e6 * 1e4) / 1e4;
    const aprovadas = val?.aprovadas || [];
    // Concluído quando sai pelo menos uma decisão válida; as barradas pelo validador ficam registradas à parte (não derrubam a conta).
    const status: ResultadoConta["status"] = erro && !val ? "erro" : val?.passou || aprovadas.length ? "concluido" : "rejeitado";
    await supabase.from("agent_runs").update({
        status, saida: { decisoes: aprovadas, total_propostas: decisoes.length, tentativas, lotes: lotes.length, stop_reason: stops, diag },
        validacao: val ? { aprovadas: aprovadas.length, rejeitadas: val.rejeitadas } : null, passou: val?.passou ?? false,
        erros: erro ? [erro] : [], usage: { ...usage, usd }, terminado_em: new Date().toISOString(), duracao_ms: Date.now() - inicio,
    }).eq("id", runId);

    if (aprovadas.length) {
        const linhas = aprovadas.map(d => {
            const alvo = fatos.alvos[d.alvo_id];
            return {
                run_id: runId, trace_id: traceId, owner_id: ownerId, dia, fase: "simulacao", frente,
                alvo_tipo: alvo?.tipo || "anuncio", alvo_id: d.alvo_id, alvo_nome: alvo?.nome || d.alvo_id, acao: d.acao, regra: String(d.regra).slice(0, 60),
                evidencia: d.evidencia, tendencia: d.tendencia, confianca: d.confianca, alternativa_descartada: d.alternativa_descartada, muda_se: d.muda_se,
                // Retrato do alvo no dia da decisão: a tela mostra os números lado a lado sem depender do log.
                decisao: { ...d, plano_execucao: planoDeExecucao(d, fatos), alvo_snapshot: alvo ? { janelas: alvo.janelas, item: alvo.item || null, campanha_atual: alvo.campanha_atual || null, etapa: alvo.etapa, roas_objetivo: alvo.roas_objetivo ?? null, orcamento_diario: alvo.orcamento_diario ?? null, preco: alvo.preco ?? null, estoque: alvo.estoque ?? null } : null },
                validacao: { passou: true }, status: "registrada",
            };
        });
        const { error } = await supabase.from("ads_agent_decisoes").insert(linhas);
        if (error) console.error("[PUB-AGENTE] Falha ao gravar decisões:", error.message);
        await supabase.from("agent_events").insert({ tipo: "publicidade.decisao.registrada", setor_origem: "publicidade", agent_slug: AGENTE_SLUG, trace_id: traceId, payload: { run_id: runId, owner_id: ownerId, cliente: a.cliente, dia, frente, decisoes: aprovadas.length }, status: "pendente" });
    }
    return { owner_id: ownerId, cliente: a.cliente, run_id: runId, status, decisoes: aprovadas.length, rejeitadas: val?.rejeitadas.length || 0, erro: erro || undefined, usd: Math.round((usd + usdFicha) * 1e4) / 1e4 };
}

/* ───────── Todas as contas (cron) ───────── */

export const decisorLigado = () => process.env.ADS_AGENT_DECISOR_ENABLED === "true";

/** Monitor do acompanhamento diário (código): alertas de cada conta coletada hoje. Grava uma execução pub-monitor-diario. */
export const MONITOR_SLUG = "pub-monitor-diario";
export async function rodarMonitor(agora: Date, contas: string[]): Promise<Map<string, Alerta[]>> {
    const dia = spDay(agora), por = new Map<string, Alerta[]>();
    const runId = randomUUID(), inicio = Date.now();
    await supabase.from("agent_runs").insert({ id: runId, trace_id: randomUUID(), agent_slug: MONITOR_SLUG, operacao: "acompanhamento_diario", status: "em_execucao", entrada: { dia, contas: contas.length }, erros: [], iniciado_em: new Date(inicio).toISOString() });
    const nomes = await nomesDasContas(contas).catch(() => new Map<string, string>());
    const erros: string[] = [];
    for (const o of contas) {
        try {
            const a = await analisarConta(o);
            if (!a) continue;
            const al = alertasDaConta(a as any, a.regua);
            if (al.length) por.set(o, al);
        } catch (e) { erros.push(`${o}: ${curto(e)}`); }
    }
    const lista = [...por.entries()].map(([o, al]) => ({ owner_id: o, cliente: nomes.get(o) || "", alertas: al }));
    const total = lista.reduce((s, x) => s + x.alertas.length, 0), graves = lista.reduce((s, x) => s + x.alertas.filter(a => a.grave).length, 0);
    await supabase.from("agent_runs").update({ status: erros.length && !lista.length ? "erro" : "concluido", passou: true, saida: { dia, contas: contas.length, com_alerta: lista.length, alertas: total, graves, por_conta: lista }, erros: erros.slice(0, 20), terminado_em: new Date().toISOString(), duracao_ms: Date.now() - inicio }).eq("id", runId);
    if (graves) await supabase.from("agent_events").insert({ tipo: "publicidade.alerta.diario", setor_origem: "publicidade", agent_slug: MONITOR_SLUG, payload: { run_id: runId, dia, contas: lista.filter(x => x.alertas.some(a => a.grave)).map(x => x.owner_id), graves }, status: "pendente" });
    return por;
}

/**
 * Rodada do dia, depois da coleta das 10h40 (SOP: monitorar todo dia, alterar só no ciclo semanal, salvo estouro):
 *  1. Análise semanal completa nas contas cujo dia é hoje na grade do gestor (tarefa "Análise semanal da conta" no ClickUp;
 *     sem tarefa, dia espalhado por diaSemanalDaConta).
 *     ADS_AGENT_DECISOR_MODO=diario faz a análise completa em todas, todo dia. Com ownerId (teste), roda a conta pedida.
 *  2. Monitor em todas as contas coletadas; conta com alerta grave (e sem análise semanal hoje) chama o decisor
 *     focado nos alvos do alerta (frente acompanhamento_diario).
 * ADS_AGENT_DECISOR_CONTAS limita a um piloto. Uma conta por vez; erro de uma não derruba as outras.
 */
export async function rodarDecisor(agora: Date, ownerId?: string): Promise<{ contas: number; semanais: number; diarias: number; alertas: number; concluidas: number; rejeitadas: number; erros: number; usd: number }> {
    const dia = spDay(agora);
    let q = supabase.from("ads_agent_inbox").select("owner_id,collected_at").eq("janela", "7d").eq("status", "completo");
    if (ownerId) q = q.eq("owner_id", ownerId);
    const { data, error } = await q;
    if (error) throw error;
    const piloto = (process.env.ADS_AGENT_DECISOR_CONTAS || "").split(",").map(s => s.trim()).filter(Boolean);
    const contas = [...new Set((data || []).filter(r => spDay(new Date(r.collected_at)) === dia).map(r => String(r.owner_id)))]
        .filter(o => !piloto.length || piloto.includes(o));
    const diario = process.env.ADS_AGENT_DECISOR_MODO === "diario" || !!ownerId, wd = diaDaSemanaSP(agora);
    const grade = diario ? new Map<string, number>() : await gradeSemanal(contas).catch(() => new Map<string, number>());
    const semanais = diario ? contas : contas.filter(o => (grade.get(o) ?? diaSemanalDaConta(o)) === wd);
    const traceId = randomUUID();
    const r = { contas: contas.length, semanais: semanais.length, diarias: 0, alertas: 0, concluidas: 0, rejeitadas: 0, erros: 0, usd: 0 };
    const conta = (x: any, o: string, frente: Frente) => {
        if (x.status === "concluido") r.concluidas++; else if (x.status === "rejeitado") r.rejeitadas++; else if (x.status === "erro") r.erros++;
        r.usd += x.usd || 0;
        console.log("[PUB-AGENTE]", JSON.stringify({ owner_id: o, frente, cliente: x.cliente, status: x.status, decisoes: x.decisoes, rejeitadas: x.rejeitadas, erro: x.erro }));
    };
    // Contas em paralelo (padrão 3): uma por vez, 27 contas levavam ~2h30; uma conta grande travava a fila inteira.
    const paralelo = Math.max(1, Math.min(6, Number(process.env.ADS_AGENT_PARALELO) || 3));
    const fila = [...semanais];
    await Promise.all(Array.from({ length: Math.min(paralelo, fila.length) }, async () => {
        for (let o = fila.shift(); o; o = fila.shift()) {
            const id = o;
            conta(await decidirConta(id, { agora, origem: "cron", traceId, frente: "otimizacao_semanal" }).catch(e => ({ status: "erro", erro: curto(e), usd: 0 } as any)), id, "otimizacao_semanal");
        }
    }));
    const alertas = await rodarMonitor(agora, contas).catch(e => { console.error("[PUB-AGENTE] Falha no monitor:", curto(e)); return new Map<string, Alerta[]>(); });
    for (const [o, al] of alertas) {
        r.alertas += al.length;
        const graves = al.filter(a => a.grave);
        if (!graves.length || semanais.includes(o)) continue;
        r.diarias++;
        conta(await decidirConta(o, { agora, origem: "cron:alerta", traceId, frente: "acompanhamento_diario", foco: new Set(graves.map(a => a.alvo_id)), alertas: graves }).catch(e => ({ status: "erro", erro: curto(e), usd: 0 } as any)), o, "acompanhamento_diario");
    }
    r.usd = Math.round(r.usd * 100) / 100;
    return r;
}
