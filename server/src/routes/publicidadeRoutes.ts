import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "../services/comercialData";
import {
    CFG_KEY, FONTES, FRENTES, GERAIS, HIST_KEY, PENDENCIAS_PADRAO, REGUA_CAMPOS, REGUA_PADRAO, RODADAS_KEY, VERSAO_PADRAO,
    aplicarMudanca, efetiva, padraoListas, registrarHist, rotuloCampo, type CfgSalva, type Hist,
} from "../services/publicidade/config";
import { resumoDaColeta, rodadasValidas } from "../services/publicidade/coleta";
import { analisarConta, nomesDasContas } from "../services/publicidade/analiseDeps";
import { ROTULO_TIPO } from "../services/publicidade/foto";
import { ROTULO_ACAO } from "../services/publicidade/agente";
import { AGENTE_SLUG, MONITOR_SLUG, decidirConta, decisorLigado, gradeSemanal, listasDoCliente, pubChave, pubModelo } from "../services/publicidade/agenteDeps";
import { ROTULO_ALERTA, diaSemanalDaConta } from "../services/publicidade/monitor";
import { APRENDIZ_SLUG, MEDIDOR_SLUG, rodarAprendiz } from "../services/publicidade/aprendizadoDeps";
import { placar } from "../services/publicidade/aprendizado";
import { ESTRATEGICO_SLUG } from "../services/publicidade/estrategicoDeps";
import { RELATORIO_SLUG, processarEventos } from "../services/publicidade/orquestracao";

/**
 * Publicidade (somente admin): configuração do Agente de Publicidade, coleta diária do Mercado Ads e rodadas.
 * Só lê o banco do painel (inclusive a foto diária e as mudanças, gravadas pelo cron). Única gravação: a configuração do agente (crm_config, chaves pub_agente_cfg e pub_agente_hist).
 * Nenhuma chamada ao Mercado Livre nem ao ClickUp sai daqui.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const falha = (onde: string, error: unknown) => console.error(`[PUBLICIDADE] ${onde}:`, String((error as any)?.message || error).slice(0, 200));

const router = Router();

/**
 * A rodada diária roda na Railway; a API do painel roda na Vercel e não enxerga as variáveis de lá.
 * Então "ligada" é lido do que aconteceu: houve execução do decisor pelo cron nas últimas 36 horas.
 */
async function rodadaLigada(): Promise<boolean> {
    if (decisorLigado()) return true;
    const { count } = await supabase.from("agent_runs").select("id", { count: "exact", head: true }).eq("agent_slug", "pub-decisor")
        .gte("iniciado_em", new Date(Date.now() - 36 * 3600_000).toISOString()).like("entrada->>origem", "cron%");
    return (count || 0) > 0;
}
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

/** Configuração do agente: estrutura das frentes, valores efetivos, padrões e histórico. */
/**
 * Fontes do cliente: o que o agente tem de cada conta (grupo de WhatsApp, mensagens guardadas, ClickUp, análise semanal,
 * ficha, ritmo do mês). Para conferir que ele está lendo os grupos e as tarefas certas.
 */
router.get("/fontes", async (_req, res) => {
    try {
        const desde30 = new Date(Date.now() - 30 * 86400_000);
        const { data: inbox } = await supabase.from("ads_agent_inbox").select("owner_id").eq("janela", "d1");
        const owners = [...new Set((inbox || []).map(r => String(r.owner_id)))];
        if (!owners.length) return res.json({ contas: [] });
        const [tok, msgs, fichas, decs] = await Promise.all([
            supabase.from("ml_tokens").select("owner_id,client_name,whatsapp_group_jid,list_id").in("owner_id", owners),
            supabase.from("pub_grupo_mensagens").select("owner_id,autor,texto,em,do_gestor").in("owner_id", owners).gte("em", desde30.toISOString()).order("em", { ascending: false }).limit(10000),
            supabase.from("agent_runs").select("iniciado_em,entrada,ficha:saida->ficha").eq("agent_slug", ESTRATEGICO_SLUG).eq("operacao", "ficha_cliente").eq("status", "concluido").in("entrada->>owner_id", owners).order("iniciado_em", { ascending: false }).limit(400),
            supabase.from("agent_runs").select("iniciado_em,owner:entrada->>owner_id,ritmo:entrada->fatos->ritmo_mes,est:entrada->estrategia").eq("agent_slug", AGENTE_SLUG).eq("status", "concluido").in("entrada->>owner_id", owners).order("iniciado_em", { ascending: false }).limit(400),
        ]);
        const contas = await Promise.all(owners.map(async o => {
            const t = (tok.data || []).find(x => String(x.owner_id) === o);
            const m = (msgs.data || []).filter(x => String(x.owner_id) === o);
            const doCliente = m.filter(x => !x.do_gestor);
            const listas = await listasDoCliente(o).catch(() => [] as string[]);
            const [tar, sem] = listas.length ? await Promise.all([
                supabase.from("clickup_tasks").select("task_id", { count: "exact", head: true }).in("list_id", listas).is("deleted_at", null).not("name", "like", "MLB:%").gte("clickup_updated_at", desde30.getTime()),
                supabase.from("clickup_tasks").select("name,clickup_updated_at,status").in("list_id", listas).ilike("name", "Análise semanal da conta%").is("deleted_at", null).order("clickup_updated_at", { ascending: false }).limit(1),
            ]) : [{ count: 0 } as any, { data: [] } as any];
            const f = (fichas.data || []).find((x: any) => String(x.entrada?.owner_id) === o) as any;
            const d = (decs.data || []).find((x: any) => String(x.owner) === o) as any;
            return {
                owner_id: o, cliente: t?.client_name || "Conta sem nome",
                whatsapp: { grupo: !!t?.whatsapp_group_jid, jid: t?.whatsapp_group_jid ? String(t.whatsapp_group_jid).slice(-26) : null, mensagens_30d: m.length, do_cliente_30d: doCliente.length,
                    ultima: m[0] ? { em: m[0].em, autor: m[0].autor, texto: String(m[0].texto || "").slice(0, 160), do_gestor: !!m[0].do_gestor } : null,
                    ultima_do_cliente: doCliente[0] ? { em: doCliente[0].em, autor: doCliente[0].autor, texto: String(doCliente[0].texto || "").slice(0, 160) } : null },
                clickup: { pasta: !!t?.list_id, listas: listas.length, tarefas_30d: tar.count || 0, analise_semanal: sem.data?.[0] ? { nome: sem.data[0].name, em: new Date(Number(sem.data[0].clickup_updated_at)).toISOString(), status: sem.data[0].status } : null },
                ficha: f ? { em: f.iniciado_em, mensagens: f.entrada?.mensagens ?? 0, tarefas: f.entrada?.tarefas ?? 0, analise_semanal: !!f.entrada?.analise_semanal, incremental: !!f.entrada?.incremental, desde: f.entrada?.desde || null,
                    resumo: f.ficha?.resumo || null, pedidos: (f.ficha?.pedidos_do_cliente || []).length, nao_mexer: (f.ficha?.nao_mexer || []).length, perguntas: (f.ficha?.perguntas_em_aberto || []).slice(0, 3), conversa: f.ficha?.conversa || null } : null,
                ritmo: d?.ritmo || null, postura: d?.est?.postura || null, ultima_analise: d?.iniciado_em || null,
            };
        }));
        contas.sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR"));
        return res.json({ contas });
    } catch (e) { falha("fontes", e); return res.status(503).json({ error: "Não foi possível ler as fontes." }); }
});

/** Versões das instruções que o agente leu (texto exato) e quantas execuções usaram cada uma. */
router.get("/instrucoes", async (_req, res) => {
    try {
        const [vs, rs] = await Promise.all([
            supabase.from("ads_agent_instrucoes").select("versao,agent_slug,texto,criado_em").order("criado_em", { ascending: false }).limit(10),
            supabase.from("agent_runs").select("versao:entrada->>versao_instrucoes,iniciado_em").eq("agent_slug", AGENTE_SLUG).not("entrada->>versao_instrucoes", "is", null).order("iniciado_em", { ascending: false }).limit(1000),
        ]);
        if (vs.error) throw vs.error;
        const uso = new Map<string, { n: number; ultima: string }>();
        for (const r of (rs.data || []) as any[]) { const u = uso.get(r.versao) || { n: 0, ultima: r.iniciado_em }; u.n++; uso.set(r.versao, u); }
        return res.json({ versoes: (vs.data || []).map(v => ({ ...v, execucoes: uso.get(v.versao)?.n || 0, ultima: uso.get(v.versao)?.ultima || null })) });
    } catch (e) { falha("instrucoes", e); return res.status(503).json({ error: "Não foi possível ler as instruções." }); }
});

router.get("/agente", async (_req, res) => {
    try {
        const [salva, hist] = await Promise.all([readCfg<CfgSalva>(CFG_KEY, {}), readCfg<Hist[]>(HIST_KEY, [])]);
        const ef = efetiva(salva);
        return res.json({
            versaoPadrao: VERSAO_PADRAO,
            reguaCampos: REGUA_CAMPOS, gerais: GERAIS, frentes: FRENTES, fontes: FONTES,
            padrao: { regua: REGUA_PADRAO, listas: padraoListas() },
            regua: ef.regua, listas: ef.listas, personalizados: ef.personalizados,
            pendenciasPadrao: PENDENCIAS_PADRAO,
            historico: (Array.isArray(hist) ? hist : []).slice(0, 30).map(h => ({ ...h, rotulos: h.campos.map(rotuloCampo) })),
        });
    } catch (e) { falha("agente", e); return res.status(503).json({ error: "Não foi possível ler a configuração do agente." }); }
});

/** Salva mudanças na configuração. Body: { regua?: {campo: número|null}, listas?: {bloco: string[]|null} }. null = voltar ao padrão. */
router.put("/agente", async (req, res) => {
    try {
        const [salva, hist] = await Promise.all([readCfg<CfgSalva>(CFG_KEY, {}), readCfg<Hist[]>(HIST_KEY, [])]);
        const out = aplicarMudanca(salva, req.body);
        if ("error" in out) return res.status(400).json({ error: out.error });
        const por = String((req as AuthenticatedRequest).user?.email || "admin");
        await writeCfg(CFG_KEY, out.salva);
        await writeCfg(HIST_KEY, registrarHist(hist, por, out.campos, new Date()));
        const ef = efetiva(out.salva);
        return res.json({ regua: ef.regua, listas: ef.listas, personalizados: ef.personalizados });
    } catch (e) { falha("agente/salvar", e); return res.status(503).json({ error: "Não foi possível salvar." }); }
});

/** Estado da coleta: por conta, as 4 janelas (sem anúncios) e as últimas rodadas. */
router.get("/coleta", async (_req, res) => {
    try {
        const [{ data, error }, rodadas] = await Promise.all([
            supabase.from("ads_agent_inbox").select("owner_id,janela,date_from,date_to,status,error,warnings,duration_ms,collected_at,totals:payload->totals,coverage:payload->coverage"),
            readCfg<unknown>(RODADAS_KEY, []),
        ]);
        if (error) throw error;
        const nomes = await nomesDasContas([...new Set((data || []).map(r => String(r.owner_id)))]);
        return res.json({ ...resumoDaColeta((data || []) as any[], nomes, new Date()), rodadas: rodadasValidas(rodadas) });
    } catch (e) { falha("coleta", e); return res.status(503).json({ error: "Não foi possível ler a coleta." }); }
});

/** Análise de uma conta: as 4 janelas lado a lado, por campanha e por anúncio, mudanças e sinais. */
router.get("/coleta/:ownerId", async (req, res) => {
    const ownerId = String(req.params.ownerId || "");
    if (!UUID.test(ownerId)) return res.status(400).json({ error: "Conta inválida." });
    try {
        const a = await analisarConta(ownerId);
        if (!a) return res.status(404).json({ error: "Ainda não há coleta para esta conta." });
        const { regua: _r, listas: _l, itemDe: _i, ...resto } = a;
        return res.json(resto);
    } catch (e) { falha("coleta/conta", e); return res.status(503).json({ error: "Não foi possível ler a coleta desta conta." }); }
});

/** Mudanças de um dia (padrão: o mais recente) em todas as contas, com resumo e os dias disponíveis. */
router.get("/mudancas", async (req, res) => {
    const pedido = String(req.query.dia || "");
    if (pedido && !/^\d{4}-\d{2}-\d{2}$/.test(pedido)) return res.status(400).json({ error: "Dia inválido." });
    try {
        const [estados, dias] = await Promise.all([
            supabase.from("ads_agent_estado").select("owner_id,dia,dia_anterior,atualizado_em"),
            supabase.from("ads_agent_mudancas").select("dia").order("dia", { ascending: false }).limit(2000),
        ]);
        if (estados.error) throw estados.error;
        if (dias.error) throw dias.error;
        const disponiveis = [...new Set((dias.data || []).map(d => String(d.dia)))].slice(0, 30);
        const fotos = estados.data || [];
        const ultimaFoto = fotos.reduce<string | null>((m, f) => (!m || String(f.atualizado_em) > m ? String(f.atualizado_em) : m), null);
        const diaFoto = fotos.reduce<string | null>((m, f) => (!m || String(f.dia) > m ? String(f.dia) : m), null);
        const dia = pedido || diaFoto;
        const comparaveis = fotos.filter(f => String(f.dia) === dia && f.dia_anterior).length;
        let itens: any[] = [];
        if (dia) {
            const { data, error } = await supabase.from("ads_agent_mudancas")
                .select("owner_id,dia,dia_anterior,origem,tipo,entidade,entidade_id,nome,campanha,antes,depois")
                .eq("dia", dia).order("owner_id").limit(2000);
            if (error) throw error;
            itens = data || [];
        }
        const nomes = await nomesDasContas([...new Set(itens.map(i => String(i.owner_id)))]);
        const lista = itens.map(i => ({ ...i, cliente: nomes.get(String(i.owner_id)) || "Conta sem nome", rotulo: ROTULO_TIPO[i.tipo] || i.tipo }))
            .sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR") || (a.origem === b.origem ? 0 : a.origem === "gestor" ? -1 : 1));
        return res.json({
            dia, diaAnterior: itens[0]?.dia_anterior || fotos.find(f => String(f.dia) === dia)?.dia_anterior || null,
            ultimaFoto, contasComFoto: fotos.length, contasComparadas: comparaveis,
            contasComMudanca: new Set(lista.map(i => i.owner_id)).size,
            gestor: lista.filter(i => i.origem === "gestor").length, sistema: lista.filter(i => i.origem === "sistema").length,
            dias: disponiveis, itens: lista,
        });
    } catch (e) { falha("mudancas", e); return res.status(503).json({ error: "Não foi possível ler as mudanças." }); }
});

/* ───────── Decisões do agente × gestor ───────── */

const VEREDITOS = new Set(["agente_certo", "gestor_certo", "nenhum", "pendente"]);

/**
 * Decisões de um dia (padrão: o mais recente), por conta: situação de hoje, sugestão, porquê, números e a avaliação do dono.
 * A comparação com o gestor está desligada (o gestor não registra o que faz). O comparador continua em agente.ts para religar depois.
 */
router.get("/decisoes", async (req, res) => {
    const pedido = String(req.query.dia || "");
    if (pedido && !/^\d{4}-\d{2}-\d{2}$/.test(pedido)) return res.status(400).json({ error: "Dia inválido." });
    try {
        const hojeSP = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
        // Consultas independentes em paralelo.
        const [diasQ, rodouQ, ligado] = await Promise.all([
            supabase.from("ads_agent_decisoes").select("dia").order("dia", { ascending: false }).limit(3000),
            supabase.from("agent_runs").select("id", { count: "exact", head: true }).eq("agent_slug", AGENTE_SLUG).gte("iniciado_em", new Date(`${hojeSP}T00:00:00-03:00`).toISOString()),
            rodadaLigada(),
        ]);
        if (diasQ.error) throw diasQ.error;
        const dias = [...new Set((diasQ.data || []).map(d => String(d.dia)))].slice(0, 30);
        const rodouHoje = rodouQ.count;
        // Padrão: hoje, se o agente já rodou hoje (mesmo que tenha falhado); senão o último dia com decisões.
        if ((rodouHoje || 0) > 0 && !dias.includes(hojeSP)) dias.unshift(hojeSP);
        const dia = pedido || ((rodouHoje || 0) > 0 ? hojeSP : dias[0]) || hojeSP;
        const base = { dia, dias, ligado, chave: !!pubChave(), modelo: pubModelo() };
        if (!dia) return res.json({ ...base, contas: [], resumo: null });
        const [dq, cq, mon] = await Promise.all([
            supabase.from("ads_agent_decisoes").select("id,run_id,owner_id,frente,alvo_tipo,alvo_id,alvo_nome,acao,regra,evidencia,tendencia,confianca,alternativa_descartada,muda_se,decisao,criado_em").eq("dia", dia).eq("status", "registrada").order("criado_em", { ascending: false }).limit(3000),
            supabase.from("ads_agent_comparativos").select("owner_id,alvo_id,veredito,veredito_por,comentario,resultado_d7").eq("dia", dia),
            // Alertas do monitor do dia (acompanhamento diário), por conta.
            supabase.from("agent_runs").select("saida").eq("agent_slug", MONITOR_SLUG).eq("entrada->>dia", dia).order("iniciado_em", { ascending: false }).limit(1),
        ]);
        if (dq.error) throw dq.error;
        const alertasPor = new Map<string, any[]>(((mon.data?.[0]?.saida as any)?.por_conta || []).map((x: any) => [String(x.owner_id), (x.alertas || []).map((a: any) => ({ ...a, rotulo: (ROTULO_ALERTA as any)[a.tipo] || a.tipo }))]));
        const ultimaRun = new Map<string, string>();
        for (const d of dq.data || []) if (!ultimaRun.has(String(d.owner_id))) ultimaRun.set(String(d.owner_id), String(d.run_id));
        const decs = (dq.data || []).filter(d => ultimaRun.get(String(d.owner_id)) === String(d.run_id));
        const owners = [...ultimaRun.keys()];
        const runIds = [...new Set(ultimaRun.values())].filter(x => x && x !== "null");
        const [nomes, runs, rels, grade] = await Promise.all([
            nomesDasContas(owners),
            runIds.length ? supabase.from("agent_runs").select("id,status,operacao,modelo,usage,duracao_ms,iniciado_em,entrada->estrategia,entrada->origem,cliente:entrada->>cliente,ficha:entrada->fatos->ficha_cliente,leitura:entrada->fatos->leitura_conta,validacao").in("id", runIds) : Promise.resolve({ data: [] as any[] }),
            runIds.length ? supabase.from("agent_runs").select("id,parent_run_id,status,saida,iniciado_em,erros").eq("agent_slug", RELATORIO_SLUG).in("parent_run_id", runIds).order("iniciado_em", { ascending: false }) : Promise.resolve({ data: [] as any[] }),
            gradeSemanal([...new Set([...owners, ...alertasPor.keys()])]).catch(() => new Map<string, number>()),
        ]);
        const runPor = new Map((runs.data || []).map((r: any) => [String(r.id), r]));
        const relPor = new Map<string, any>();
        for (const r of rels.data || []) if (!relPor.has(String(r.parent_run_id))) relPor.set(String(r.parent_run_id), r);
        const SEMANA = ["", "segunda", "terça", "quarta", "quinta", "sexta"];
        const diaDe = (o: string) => SEMANA[grade.get(o) ?? diaSemanalDaConta(o)];
        const aval = new Map((cq.data || []).map(v => [`${v.owner_id}|${v.alvo_id}`, v]));
        const ORDEM_ACAO = ["mover_campanha", "subir_roas_objetivo", "descer_roas_objetivo", "ajustar_orcamento", "pausar", "desligar_visibilidade", "abrir_tarefa_conversao", "abrir_tarefa_revisao", "aviso_reposicao", "manter", "observacao", "dados_insuficientes"];
        let mudancas = 0, avaliadas = 0, concordo = 0;
        const contas = owners.map(o => {
            const run: any = runPor.get(ultimaRun.get(o) || "");
            const decisoes = decs.filter(d => String(d.owner_id) === o).map(d => {
                const x: any = d.decisao || {};
                const v = aval.get(`${o}|${d.alvo_id}`);
                if (!["manter", "observacao", "dados_insuficientes", "abrir_tarefa_conversao", "abrir_tarefa_revisao", "aviso_reposicao"].includes(String(d.acao))) mudancas++;
                if (v && (v.veredito !== "pendente" || (v as any).comentario)) { avaliadas++; if (v.veredito === "agente_certo") concordo++; }
                return {
                    id: d.id, frente: (d as any).frente, plano: x.plano_execucao || null, alvo_id: d.alvo_id, alvo: d.alvo_nome, alvo_tipo: d.alvo_tipo, acao: d.acao, rotulo: (ROTULO_ACAO as any)[d.acao] || d.acao,
                    situacao: x.situacao || null, sugestao: x.sugestao || null, porque: Array.isArray(x.porque) ? x.porque : [], motivo: x.motivo || "",
                    regra: d.regra, confianca: d.confianca, tendencia: d.tendencia, evidencia: d.evidencia, alternativa: d.alternativa_descartada, muda_se: d.muda_se, proximo_passo: (d.decisao as any)?.proximo_passo || null, projecao: (d.decisao as any)?.projecao || null, fatores: Array.isArray((d.decisao as any)?.fatores) ? (d.decisao as any).fatores : [],
                    extra: { roas: x.roas_objetivo_proposto ?? null, etapa: x.etapa_destino ?? null, orcamento: x.orcamento_proposto ?? null },
                    snapshot: x.alvo_snapshot || null, avaliacao: v?.veredito || "pendente", avaliado_por: v?.veredito_por || null, comentario: (v as any)?.comentario || null,
                    d7: (v as any)?.resultado_d7 || null,
                };
            }).sort((a, b) => ORDEM_ACAO.indexOf(a.acao) - ORDEM_ACAO.indexOf(b.acao));
            return { owner_id: o, cliente: nomes.get(o) || run?.cliente || "Conta sem nome", run_id: ultimaRun.get(o), estrategia: run?.estrategia || null,
                alertas: alertasPor.get(o) || [], dia_semanal: diaDe(o), ficha: run?.ficha || null, leitura: run?.leitura || null, frente: run?.operacao || null,
                relatorio: (() => { const r = relPor.get(String(ultimaRun.get(o))); return r ? { run_id: r.id, status: r.status, em: r.iniciado_em, mensagem: r.saida?.mensagem || null, destaques: r.saida?.destaques || [], depende_do_cliente: r.saida?.depende_do_cliente || [], estado: r.saida?.estado || "rascunho", erros: r.erros || [] } : null; })(),
                run: run ? { status: run.status, modelo: run.modelo, usd: run.usage?.usd ?? null, duracao_ms: run.duracao_ms, iniciado_em: run.iniciado_em, origem: run.origem, rejeitadas: run.validacao?.rejeitadas?.length || 0 } : null,
                decisoes };
        }).sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR"));
        // Contas só com alerta (sem decisão no dia) também aparecem, para o dono ver o que o monitor viu.
        for (const [o, al] of alertasPor) if (!owners.includes(o)) contas.push({ owner_id: o, cliente: "", run_id: undefined, estrategia: null, alertas: al, dia_semanal: diaDe(o), run: null, decisoes: [] } as any);
        if (contas.some(c => !c.cliente)) { const n = await nomesDasContas(contas.filter(c => !c.cliente).map(c => c.owner_id)); for (const c of contas) if (!c.cliente) c.cliente = n.get(c.owner_id) || "Conta sem nome"; }
        contas.sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR"));
        const alertas = [...alertasPor.values()].reduce((s, a) => s + a.length, 0);
        // Rodada do dia (o que rodou, o que falhou) e o que espera o dono.
        const inicioDia = new Date(`${dia}T00:00:00-03:00`).toISOString(), fimDia = new Date(`${dia}T23:59:59-03:00`).toISOString();
        const [rd, pads] = await Promise.all([
            supabase.from("agent_runs").select("id,status,erros,usage,cliente:entrada->>cliente,origem:entrada->>origem,iniciado_em").eq("agent_slug", AGENTE_SLUG).gte("iniciado_em", inicioDia).lte("iniciado_em", fimDia).order("iniciado_em", { ascending: false }).limit(200),
            supabase.from("ads_agent_padroes").select("id", { count: "exact", head: true }).eq("status", "proposto"),
        ]);
        const runsDia = rd.data || [];
        const rodada = {
            execucoes: runsDia.length, concluidas: runsDia.filter((r: any) => r.status === "concluido").length, rodando: runsDia.filter((r: any) => r.status === "em_execucao").length,
            // Falha que já foi refeita com sucesso depois (mesma conta) não é mais pendência.
            falhas: runsDia.filter((r: any) => r.status === "erro" && !runsDia.some((o: any) => o.cliente === r.cliente && o.status === "concluido" && String(o.iniciado_em) > String(r.iniciado_em))).map((r: any) => ({ cliente: r.cliente, erro: (r.erros || [])[0] || "erro", em: r.iniciado_em, origem: r.origem })),
            usd: Math.round(runsDia.reduce((s: number, r: any) => s + Number(r.usage?.usd || 0), 0) * 100) / 100,
        };
        const totalDecisoes = contas.reduce((s, c: any) => s + (c.decisoes || []).length, 0);
        const pendencias = { avaliar: totalDecisoes - avaliadas, relatorios: contas.filter((c: any) => c.relatorio?.mensagem && c.relatorio.estado !== "aprovado").length, alertas_graves: [...alertasPor.values()].flat().filter((a: any) => a.grave).length, padroes: pads.count || 0 };
        return res.json({ ...base, modo: process.env.ADS_AGENT_DECISOR_MODO === "diario" ? "diario" : "semanal", contas, rodada, pendencias, resumo: { contas: contas.length, decisoes: decs.length, mudancas, avaliadas, concordo, alertas } });
    } catch (e) { falha("decisoes", e); return res.status(503).json({ error: "Não foi possível ler as decisões." }); }
});

/** Avaliação do dono em uma decisão: concordo (agente_certo) ou discordo (nenhum). Vira base para padrões (com aprovação). */
router.put("/decisoes/veredito", async (req, res) => {
    const { owner_id, dia, alvo_id, decisao_id, acao_agente, veredito, comentario } = req.body || {};
    if (!UUID.test(String(owner_id || "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(dia || "")) || !alvo_id || !VEREDITOS.has(String(veredito))) return res.status(400).json({ error: "Dados do veredito inválidos." });
    try {
        const por = String((req as AuthenticatedRequest).user?.email || "admin");
        const { error } = await supabase.from("ads_agent_comparativos").upsert({
            owner_id, dia, alvo_id: String(alvo_id).slice(0, 80), decisao_id: UUID.test(String(decisao_id || "")) ? decisao_id : null,
            lado: "so_agente", acao_agente: acao_agente ? String(acao_agente).slice(0, 120) : null,
            veredito, veredito_por: por, avaliado_em: new Date().toISOString(),
            comentario: typeof comentario === "string" && comentario.trim() ? comentario.trim().slice(0, 2000) : null,
        }, { onConflict: "owner_id,dia,alvo_id" });
        if (error) throw error;
        return res.json({ ok: true, veredito_por: por });
    } catch (e) { falha("decisoes/veredito", e); return res.status(503).json({ error: "Não foi possível salvar o veredito." }); }
});

/** Roda o agente agora para uma conta (simulação). Responde na hora; o resultado aparece em Execuções e Decisões. */
// Na Vercel a função congela depois da resposta: o waitUntil do contexto da requisição mantém o agente
// rodando até terminar (mesmo mecanismo do @vercel/functions, sem a dependência). Fora da Vercel, não faz nada.
function manterVivo(p: Promise<unknown>) {
    const ctx = (globalThis as any)[Symbol.for("@vercel/request-context")]?.get?.();
    ctx?.waitUntil?.(p);
}

router.post("/decisoes/rodar", async (req, res) => {
    const ownerId = String(req.body?.owner_id || "");
    if (!UUID.test(ownerId)) return res.status(400).json({ error: "Conta inválida." });
    const frente = req.body?.frente === "reestruturacao" ? "reestruturacao" : "otimizacao_semanal";
    try {
        // O worker da Railway executa (sem o limite de 5 min da Vercel). Aqui só entra o pedido.
        const { count } = await supabase.from("agent_events").select("id", { count: "exact", head: true }).eq("tipo", "publicidade.rodar.solicitado").in("status", ["pendente", "processando"]).eq("payload->>owner_id", ownerId);
        if ((count || 0) > 0) return res.status(409).json({ error: "Já há um pedido para esta conta na fila." });
        const por = String((req as AuthenticatedRequest).user?.email || "admin");
        const cliente = (await nomesDasContas([ownerId]).catch(() => new Map())).get(ownerId) || null;
        const { error } = await supabase.from("agent_events").insert({ tipo: "publicidade.rodar.solicitado", setor_origem: "publicidade", agent_slug: AGENTE_SLUG, payload: { owner_id: ownerId, cliente, frente, por }, status: "pendente" });
        if (error) throw error;
        return res.status(202).json({ ok: true, mensagem: frente === "reestruturacao" ? "Pedido na fila. A proposta de reestruturação leva de 3 a 8 minutos." : "Pedido na fila. O agente começa em até 20 s e leva de 2 a 6 minutos." });
    } catch (e) { falha("decisoes/rodar", e); return res.status(503).json({ error: "Não foi possível colocar o pedido na fila." }); }
});

/* ───────── Agentes e execuções ───────── */

const AGENTES = [
    { slug: "pub-coletor", nome: "Coletor", tipo: "código", papel: "Lê o Mercado Ads de cada conta todo dia às 10h40 (janelas 30, 15, 7 dias e ontem) e guarda a foto diária." },
    { slug: "pub-classificador", nome: "Classificador", tipo: "código", papel: "Aplica a régua por anúncio e campanha (sinais S1 a S12). Só mede, não decide." },
    { slug: ESTRATEGICO_SLUG, nome: "Estratégico", tipo: "agente (IA) + código", papel: "Uma vez por semana monta a ficha do cliente (pedidos no WhatsApp, o que não mexer, produtos foco, o que acontece fora do Ads). A postura da conta (crescer, conter, recuperar) sai das metas do mês, em código." },
    { slug: MONITOR_SLUG, nome: "Monitor diário", tipo: "código", papel: "Todo dia compara ontem com os 7 dias: estouro de orçamento, CPC disparado, cliques sem venda, campanha que parou. Alerta grave chama o decisor só naquele alvo." },
    { slug: AGENTE_SLUG, nome: "Decisor", tipo: "agente (IA)", papel: "Análise completa de cada conta uma vez por semana (dia fixo por conta) e, nos outros dias, só o que o monitor alertou. Fase 1: simulação, nada é executado." },
    { slug: "pub-validador", nome: "Validador", tipo: "código", papel: "Confere cada decisão: números citados existem, pausar e desligar visibilidade seguem as regras, ROAS dentro da faixa, nada executa." },
    { slug: RELATORIO_SLUG, nome: "Relatório semanal", tipo: "agente (IA)", papel: "Depois da análise semanal, escreve a mensagem da conta para o cliente. Fica como rascunho para você aprovar; nada é enviado na fase 1." },
    { slug: MEDIDOR_SLUG, nome: "Medidor D+7", tipo: "código", papel: "Sete dias depois, mede de novo cada decisão: o problema que o agente apontou continuou? A oportunidade se manteve? Alguém mexeu?" },
    { slug: APRENDIZ_SLUG, nome: "Aprendiz", tipo: "agente (IA)", papel: "Lê suas avaliações e o resultado D+7 e propõe padrões. Padrão só vira regra do decisor depois que você aprova." },
    { slug: "pub-comparador", nome: "Comparador", tipo: "código (desligado)", papel: "Cruza a decisão do agente com o que o gestor fez. Desligado até o gestor registrar o que faz." },
];

router.get("/execucoes", async (_req, res) => {
    try {
        const [runs, rodadas] = await Promise.all([
            supabase.from("agent_runs").select("id,agent_slug,operacao,status,passou,erros,usage,modelo,iniciado_em,terminado_em,duracao_ms,cliente:entrada->>cliente,dia:entrada->>dia,origem:entrada->>origem,postura:entrada->estrategia->>postura,aprovadas:validacao->aprovadas,rejeitadas:validacao->rejeitadas")
                .like("agent_slug", "pub-%").order("iniciado_em", { ascending: false }).limit(300),
            readCfg<unknown>(RODADAS_KEY, []),
        ]);
        if (runs.error) throw runs.error;
        const lista = (runs.data || []).map((r: any) => ({ ...r, rejeitadas: Array.isArray(r.rejeitadas) ? r.rejeitadas.length : 0, aprovadas: Number(r.aprovadas || 0), usd: r.usage?.usd ?? null, tokens: r.usage ? Number(r.usage.input_tokens || 0) + Number(r.usage.output_tokens || 0) + Number(r.usage.cache_read_input_tokens || 0) + Number(r.usage.cache_creation_input_tokens || 0) : null }));
        const rod = rodadasValidas(rodadas);
        const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
        const doDecisor = lista.filter(r => r.agent_slug === AGENTE_SLUG);
        const agentes = AGENTES.map(a => {
            if (a.slug === "pub-coletor") return { ...a, estado: rod[0] ? (rod[0].erros ? "com_erro" : "ok") : "sem_execucao", ultima: rod[0]?.inicio || null, resumo: rod[0] ? `${rod[0].contas} contas · ${rod[0].completas} janelas completas · ${rod[0].erros} erros` : "" };
            if (a.slug === RELATORIO_SLUG || (a.slug === ESTRATEGICO_SLUG && lista.some(r => r.agent_slug === ESTRATEGICO_SLUG))) {
                const doAg = lista.filter(r => r.agent_slug === a.slug), u = doAg[0], deHoje = doAg.filter(r => String(r.iniciado_em).slice(0, 10) === hoje);
                return { ...a, estado: !u ? "aguardando" : u.status === "erro" ? "com_erro" : u.status === "em_execucao" ? "rodando" : "ok", ultima: u?.iniciado_em || null, resumo: `${deHoje.length} hoje · US$ ${deHoje.reduce((s, r) => s + (r.usd || 0), 0).toFixed(2)}` };
            }
            if (a.slug === AGENTE_SLUG || a.slug === ESTRATEGICO_SLUG || a.slug === "pub-validador") {
                const u = doDecisor[0], deHoje = doDecisor.filter(r => r.dia === hoje);
                const resumo = a.slug === "pub-validador" ? `${deHoje.reduce((s, r) => s + r.aprovadas, 0)} aprovadas · ${deHoje.reduce((s, r) => s + r.rejeitadas, 0)} barradas hoje`
                    : a.slug === "pub-estrategico" ? `${deHoje.length} contas lidas hoje` : `${deHoje.length} execuções hoje · US$ ${deHoje.reduce((s, r) => s + (r.usd || 0), 0).toFixed(2)}`;
                const estado = !u ? "aguardando" : a.slug === AGENTE_SLUG ? (u.status === "erro" ? "com_erro" : u.status === "em_execucao" ? "rodando" : "ok") : "ok";
                return { ...a, estado, ultima: u?.iniciado_em || null, resumo };
            }
            if (a.slug === MONITOR_SLUG) {
                const u = lista.find(r => r.agent_slug === a.slug);
                return { ...a, estado: !u ? "aguardando" : u.status === "erro" ? "com_erro" : "ok", ultima: u?.iniciado_em || null, resumo: u ? "veja os alertas na aba Decisões" : "roda junto do decisor, depois da coleta" };
            }
            if (a.slug === MEDIDOR_SLUG || a.slug === APRENDIZ_SLUG) {
                const u = lista.find(r => r.agent_slug === a.slug);
                const resumo = !u ? (a.slug === MEDIDOR_SLUG ? "começa 7 dias depois da primeira decisão" : "roda quando houver avaliação nova sua") : a.slug === APRENDIZ_SLUG ? `${u.aprovadas} padrões propostos na última execução` : `última medição em ${String(u.iniciado_em).slice(0, 10)}`;
                return { ...a, estado: !u ? "aguardando" : u.status === "erro" ? "com_erro" : "ok", ultima: u?.iniciado_em || null, resumo };
            }
            return a.slug === "pub-comparador" ? { ...a, estado: "desligado", ultima: null, resumo: "religa quando houver registro do gestor" } : { ...a, estado: rod[0] ? "ok" : "sem_execucao", ultima: rod[0]?.inicio || null, resumo: "roda junto da tela Contas e do decisor" };
        });
        // Custo e volume por agente nos últimos 7 dias; o que está rodando agora.
        const desde7 = new Date(Date.now() - 7 * 86400_000).toISOString();
        const porAgente: Record<string, { execucoes: number; erros: number; usd: number; rodando: number }> = {};
        for (const r of lista) {
            if (String(r.iniciado_em) < desde7) continue;
            const x = (porAgente[r.agent_slug] ||= { execucoes: 0, erros: 0, usd: 0, rodando: 0 });
            x.execucoes++; if (r.status === "erro") x.erros++; if (r.status === "em_execucao") x.rodando++; x.usd = Math.round((x.usd + (r.usd || 0)) * 100) / 100;
        }
        const ev = await supabase.from("agent_events").select("id,tipo,agent_slug,status,payload,created_at,processado_em").eq("setor_origem", "publicidade").order("created_at", { ascending: false }).limit(60);
        return res.json({ agentes: agentes.map(a => ({ ...a, semana: porAgente[a.slug] || null, estado: porAgente[a.slug]?.rodando ? "rodando" : a.estado })), execucoes: lista, rodadas: rod.slice(0, 10), eventos: ev.data || [], ligado: await rodadaLigada(), chave: !!pubChave(), modelo: pubModelo() });
    } catch (e) { falha("execucoes", e); return res.status(503).json({ error: "Não foi possível ler as execuções." }); }
});

router.get("/execucoes/:id", async (req, res) => {
    const id = String(req.params.id || "");
    if (!UUID.test(id)) return res.status(400).json({ error: "Execução inválida." });
    try {
        const { data, error } = await supabase.from("agent_runs").select("*").eq("id", id).maybeSingle();
        if (error) throw error;
        if (!data) return res.status(404).json({ error: "Execução não encontrada." });
        return res.json(data);
    } catch (e) { falha("execucoes/id", e); return res.status(503).json({ error: "Não foi possível ler a execução." }); }
});

/* ───────── Relatório semanal e eventos ───────── */

/** Dados da apresentação semanal ao cliente (slides): o relatório, os números que ele usou e os anúncios da semana. */
router.get("/relatorios/:id/apresentacao", async (req, res) => {
    const id = String(req.params.id || "");
    if (!UUID.test(id)) return res.status(400).json({ error: "Relatório inválido." });
    try {
        const { data: r } = await supabase.from("agent_runs").select("id,parent_run_id,entrada,saida,iniciado_em").eq("id", id).eq("agent_slug", RELATORIO_SLUG).maybeSingle();
        if (!r) return res.status(404).json({ error: "Relatório não encontrado." });
        const { data: d } = r.parent_run_id ? await supabase.from("agent_runs").select("entrada").eq("id", r.parent_run_id).maybeSingle() : { data: null as any };
        const fatos: any = (d?.entrada as any)?.fatos || {};
        const anuncios = Object.entries(fatos.alvos || {}).filter(([, a]: any) => a?.tipo === "anuncio" && a?.janelas?.["7d"])
            .map(([k, a]: any) => ({ id: k, nome: String(a.nome || ""), campanha: a.campanha_atual?.nome || a.campanha || "", investimento: a.janelas["7d"].custo, receita: a.janelas["7d"].receita, roas: a.janelas["7d"].roas, vendas: a.janelas["7d"].unidades, curva: a.item?.curva || null }))
            .sort((a, b) => b.receita - a.receita).slice(0, 6);
        const ent: any = r.entrada || {};
        return res.json({ id: r.id, cliente: ent.cliente, dia: ent.dia, insumos: ent.insumos || {}, relatorio: r.saida || {}, anuncios, ficha: fatos.ficha_cliente ? { perguntas: fatos.ficha_cliente.perguntas_em_aberto || [], fora_do_ads: fatos.ficha_cliente.fora_do_ads || [] } : null });
    } catch (e) { falha("relatorios/apresentacao", e); return res.status(503).json({ error: "Não foi possível ler o relatório." }); }
});

/** Dono aprova ou edita o rascunho do relatório (fase 1: nada é enviado; aprovado fica pronto para o Suporte enviar na fase 2). */
router.put("/relatorios/:id", async (req, res) => {
    const id = String(req.params.id || ""), estado = String(req.body?.estado || "");
    if (!UUID.test(id) || !["aprovado", "rascunho"].includes(estado)) return res.status(400).json({ error: "Relatório ou estado inválido." });
    try {
        const { data: r, error: e1 } = await supabase.from("agent_runs").select("saida").eq("id", id).eq("agent_slug", RELATORIO_SLUG).maybeSingle();
        if (e1) throw e1;
        if (!r) return res.status(404).json({ error: "Relatório não encontrado." });
        const mensagem = typeof req.body?.mensagem === "string" && req.body.mensagem.trim() ? req.body.mensagem.trim().slice(0, 4000) : (r.saida as any)?.mensagem;
        const por = String((req as AuthenticatedRequest).user?.email || "admin");
        const { error } = await supabase.from("agent_runs").update({ saida: { ...(r.saida as any || {}), mensagem, estado, editado: mensagem !== (r.saida as any)?.mensagem, decidido_por: por, decidido_em: new Date().toISOString() } }).eq("id", id);
        if (error) throw error;
        if (estado === "aprovado") await supabase.from("agent_events").insert({ tipo: "publicidade.relatorio.aprovado", setor_origem: "publicidade", agent_slug: RELATORIO_SLUG, payload: { run_id: id, por }, status: "pendente" });
        return res.json({ ok: true });
    } catch (e) { falha("relatorios/id", e); return res.status(503).json({ error: "Não foi possível salvar." }); }
});

/** Processa agora os eventos pendentes (o cron também processa no fim da rodada). */
router.post("/eventos/processar", async (_req, res) => {
    const tarefa = processarEventos(60).then(r => console.log("[PUB-EVENTOS] manual", JSON.stringify(r))).catch(e => falha("eventos/processar", e));
    manterVivo(tarefa);
    return res.status(202).json({ ok: true, mensagem: "Processando os eventos pendentes." });
});

/* ───────── Aprendizado ───────── */

/** Placar D+7 (últimos 60 dias), padrões (propostos, aprovados, rejeitados) e a última execução do Aprendiz. */
router.get("/aprendizado", async (_req, res) => {
    try {
        const desde = new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10);
        const [d7, pads, ult, aval] = await Promise.all([
            supabase.from("ads_agent_comparativos").select("acao_agente,resultado_d7").gte("dia", desde).not("resultado_d7", "is", null).limit(5000),
            supabase.from("ads_agent_padroes").select("*").order("criado_em", { ascending: false }).limit(200),
            supabase.from("agent_runs").select("id,status,iniciado_em,usage,erros").eq("agent_slug", APRENDIZ_SLUG).order("iniciado_em", { ascending: false }).limit(1),
            supabase.from("ads_agent_comparativos").select("veredito,comentario").gte("dia", desde).limit(5000),
        ]);
        if (d7.error) throw d7.error;
        if (pads.error) throw pads.error;
        const pl = placar((d7.data || []).map(r => ({ acao: String(r.acao_agente || ""), previsao: (r.resultado_d7 as any)?.previsao })).filter(r => r.previsao));
        const av = aval.data || [];
        return res.json({
            placar: pl,
            avaliacoes: { total: av.filter(a => a.veredito !== "pendente" || a.comentario).length, concordo: av.filter(a => a.veredito === "agente_certo").length, discordo: av.filter(a => a.veredito === "nenhum").length, comentarios: av.filter(a => a.comentario).length },
            padroes: (pads.data || []).map((p: any) => ({ ...p, por_que: p.criterio_promocao?.por_que || "", confianca: p.criterio_promocao?.confianca || "", revisa: p.criterio_promocao?.revisa || null, decidido_por: p.criterio_promocao?.decidido_por || null })),
            aprendiz: ult.data?.[0] ? { status: ult.data[0].status, em: ult.data[0].iniciado_em, usd: (ult.data[0] as any).usage?.usd ?? null, erro: (ult.data[0] as any).erros?.[0] || null } : null,
            chave: !!pubChave(),
        });
    } catch (e) { falha("aprendizado", e); return res.status(503).json({ error: "Não foi possível ler o aprendizado." }); }
});

/** Dono aprova ou rejeita um padrão. Aprovado entra nas instruções do decisor na próxima rodada. */
router.put("/padroes/:id", async (req, res) => {
    const id = String(req.params.id || ""), status = String(req.body?.status || "");
    if (!/^AP-\d{3}$/.test(id) || !["aprovado", "rejeitado", "proposto"].includes(status)) return res.status(400).json({ error: "Padrão ou decisão inválida." });
    try {
        const { data: atual, error: e1 } = await supabase.from("ads_agent_padroes").select("criterio_promocao").eq("id", id).maybeSingle();
        if (e1) throw e1;
        if (!atual) return res.status(404).json({ error: "Padrão não encontrado." });
        const por = String((req as AuthenticatedRequest).user?.email || "admin");
        const nota = typeof req.body?.nota === "string" ? req.body.nota.trim().slice(0, 1000) : null;
        const crit = { ...((atual as any).criterio_promocao || {}), decidido_por: por, decidido_em: new Date().toISOString(), nota_dono: nota };
        const { error } = await supabase.from("ads_agent_padroes").update({ status, criterio_promocao: crit }).eq("id", id);
        if (error) throw error;
        await supabase.from("agent_events").insert({ tipo: `publicidade.padrao.${status}`, setor_origem: "publicidade", agent_slug: APRENDIZ_SLUG, payload: { id, por }, status: "pendente" });
        return res.json({ ok: true });
    } catch (e) { falha("padroes/id", e); return res.status(503).json({ error: "Não foi possível salvar." }); }
});

/** Roda o Aprendiz agora: o pedido vai para a fila do worker. */
router.post("/aprendizado/rodar", async (req, res) => {
    try {
        const { count } = await supabase.from("agent_events").select("id", { count: "exact", head: true }).eq("tipo", "publicidade.aprendiz.solicitado").in("status", ["pendente", "processando"]);
        if ((count || 0) > 0) return res.status(409).json({ error: "O Aprendiz já está na fila." });
        const { error } = await supabase.from("agent_events").insert({ tipo: "publicidade.aprendiz.solicitado", setor_origem: "publicidade", agent_slug: APRENDIZ_SLUG, payload: { por: String((req as AuthenticatedRequest).user?.email || "admin") }, status: "pendente" });
        if (error) throw error;
        return res.status(202).json({ ok: true, mensagem: "Pedido na fila. O Aprendiz começa em até 20 s." });
    } catch (e) { falha("aprendizado/rodar", e); return res.status(503).json({ error: "Não foi possível colocar o pedido na fila." }); }
});

export default router;
