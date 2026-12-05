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
import { ROTULO_ACAO, compararLinhas, type MudancaGestor } from "../services/publicidade/agente";
import { AGENTE_SLUG, decidirConta, decisorLigado, pubChave, pubModelo } from "../services/publicidade/agenteDeps";

/**
 * Publicidade (somente admin): configuração do Agente de Publicidade, coleta diária do Mercado Ads e rodadas.
 * Só lê o banco do painel (inclusive a foto diária e as mudanças, gravadas pelo cron). Única gravação: a configuração do agente (crm_config, chaves pub_agente_cfg e pub_agente_hist).
 * Nenhuma chamada ao Mercado Livre nem ao ClickUp sai daqui.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const falha = (onde: string, error: unknown) => console.error(`[PUBLICIDADE] ${onde}:`, String((error as any)?.message || error).slice(0, 200));

const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

/** Configuração do agente: estrutura das frentes, valores efetivos, padrões e histórico. */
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
        const { regua: _r, listas: _l, ...resto } = a;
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
const rodando = new Set<string>();

/**
 * Decisões de um dia (padrão: o mais recente), por conta, já cruzadas com o que o gestor fez na foto seguinte.
 * Lado do gestor: mudanças da foto diária (origem gestor) do primeiro dia depois da decisão + a anotação dele na análise semanal.
 */
router.get("/decisoes", async (req, res) => {
    const pedido = String(req.query.dia || "");
    if (pedido && !/^\d{4}-\d{2}-\d{2}$/.test(pedido)) return res.status(400).json({ error: "Dia inválido." });
    try {
        const diasQ = await supabase.from("ads_agent_decisoes").select("dia").order("dia", { ascending: false }).limit(3000);
        if (diasQ.error) throw diasQ.error;
        const dias = [...new Set((diasQ.data || []).map(d => String(d.dia)))].slice(0, 30);
        const dia = pedido || dias[0] || null;
        const base = { dia, dias, ligado: decisorLigado(), chave: !!pubChave(), modelo: pubModelo() };
        if (!dia) return res.json({ ...base, contas: [], placar: null });
        const [dq, cq, eq] = await Promise.all([
            supabase.from("ads_agent_decisoes").select("id,run_id,owner_id,alvo_tipo,alvo_id,alvo_nome,acao,regra,evidencia,tendencia,confianca,alternativa_descartada,muda_se,decisao,criado_em").eq("dia", dia).eq("status", "registrada").order("criado_em", { ascending: false }).limit(3000),
            supabase.from("ads_agent_comparativos").select("owner_id,alvo_id,veredito,veredito_por,avaliado_em").eq("dia", dia),
            supabase.from("ads_agent_estado").select("owner_id,dia"),
        ]);
        if (dq.error) throw dq.error;
        // Só a rodada mais recente de cada conta no dia.
        const ultimaRun = new Map<string, string>();
        for (const d of dq.data || []) if (!ultimaRun.has(String(d.owner_id))) ultimaRun.set(String(d.owner_id), String(d.run_id));
        const decs = (dq.data || []).filter(d => ultimaRun.get(String(d.owner_id)) === String(d.run_id));
        const owners = [...ultimaRun.keys()];
        const runIds = [...new Set(ultimaRun.values())].filter(x => x && x !== "null");
        const [nomes, runs, mud] = await Promise.all([
            nomesDasContas(owners),
            runIds.length ? supabase.from("agent_runs").select("id,status,modelo,usage,duracao_ms,iniciado_em,entrada->estrategia,entrada->nota_gestor,entrada->origem,cliente:entrada->>cliente,validacao").in("id", runIds) : Promise.resolve({ data: [] as any[] }),
            owners.length ? supabase.from("ads_agent_mudancas").select("owner_id,dia,origem,tipo,entidade,entidade_id,nome,antes,depois").in("owner_id", owners).gt("dia", dia).eq("origem", "gestor").order("dia").limit(3000) : Promise.resolve({ data: [] as any[] }),
        ]);
        const runPor = new Map((runs.data || []).map((r: any) => [String(r.id), r]));
        const veredito = new Map((cq.data || []).map(v => [`${v.owner_id}|${v.alvo_id}`, v]));
        const fotoDepois = new Set((eq.data || []).filter(e => String(e.dia) > dia).map(e => String(e.owner_id)));
        const placar = { os_dois: 0, diferente: 0, so_agente: 0, so_gestor: 0, aguardando: 0, decisoes: decs.length, contas: owners.length };
        const contas = owners.map(o => {
            const minhas = decs.filter(d => String(d.owner_id) === o);
            // Mudanças do primeiro dia de foto depois da decisão.
            const todas = (mud.data || []).filter((m: any) => String(m.owner_id) === o);
            const proximo = todas[0]?.dia;
            const ms: MudancaGestor[] | null = fotoDepois.has(o) ? todas.filter((m: any) => m.dia === proximo) : null;
            const linhas = compararLinhas(minhas.map(d => ({ alvo_id: String(d.alvo_id), acao: String(d.acao) })), ms).map(l => {
                const d = l.decisaoIdx != null ? minhas[l.decisaoIdx] : null;
                const v = veredito.get(`${o}|${l.alvo_id}`);
                (placar as any)[l.lado]++;
                return {
                    lado: l.lado, alvo_id: l.alvo_id, gestor: l.gestor, veredito: v?.veredito || "pendente", veredito_por: v?.veredito_por || null,
                    alvo: d?.alvo_nome || l.gestor.split(":")[0], alvo_tipo: d?.alvo_tipo || null,
                    decisao: d ? { id: d.id, acao: d.acao, rotulo: (ROTULO_ACAO as any)[d.acao] || d.acao, regra: d.regra, confianca: d.confianca, evidencia: d.evidencia, tendencia: d.tendencia, motivo: (d.decisao as any)?.motivo || "", alternativa: d.alternativa_descartada, muda_se: d.muda_se, extra: { roas: (d.decisao as any)?.roas_objetivo_proposto ?? null, etapa: (d.decisao as any)?.etapa_destino ?? null, orcamento: (d.decisao as any)?.orcamento_proposto ?? null } } : null,
                };
            });
            const run: any = runPor.get(ultimaRun.get(o) || "");
            return { owner_id: o, cliente: nomes.get(o) || run?.cliente || "Conta sem nome", run_id: ultimaRun.get(o), run: run ? { status: run.status, modelo: run.modelo, usd: run.usage?.usd ?? null, duracao_ms: run.duracao_ms, iniciado_em: run.iniciado_em, origem: run.origem, rejeitadas: run.validacao?.rejeitadas?.length || 0 } : null,
                estrategia: run?.estrategia || null, nota_gestor: run?.nota_gestor || null, foto_seguinte: proximo || (fotoDepois.has(o) ? "sem mudanças" : null), linhas };
        }).sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR"));
        return res.json({ ...base, contas, placar });
    } catch (e) { falha("decisoes", e); return res.status(503).json({ error: "Não foi possível ler as decisões." }); }
});

/** Veredito do dono em uma linha: agente certo, gestor certo ou nenhum. Vira base para padrões (com aprovação). */
router.put("/decisoes/veredito", async (req, res) => {
    const { owner_id, dia, alvo_id, decisao_id, lado, acao_agente, acao_gestor, veredito } = req.body || {};
    if (!UUID.test(String(owner_id || "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(dia || "")) || !alvo_id || !VEREDITOS.has(String(veredito))) return res.status(400).json({ error: "Dados do veredito inválidos." });
    try {
        const por = String((req as AuthenticatedRequest).user?.email || "admin");
        const { error } = await supabase.from("ads_agent_comparativos").upsert({
            owner_id, dia, alvo_id: String(alvo_id).slice(0, 80), decisao_id: UUID.test(String(decisao_id || "")) ? decisao_id : null,
            lado: ["os_dois", "diferente", "so_agente", "so_gestor"].includes(lado) ? lado : "so_agente",
            acao_agente: acao_agente ? String(acao_agente).slice(0, 120) : null, acao_gestor: acao_gestor ? String(acao_gestor).slice(0, 400) : null,
            veredito, veredito_por: por, avaliado_em: new Date().toISOString(),
        }, { onConflict: "owner_id,dia,alvo_id" });
        if (error) throw error;
        return res.json({ ok: true, veredito_por: por });
    } catch (e) { falha("decisoes/veredito", e); return res.status(503).json({ error: "Não foi possível salvar o veredito." }); }
});

/** Roda o agente agora para uma conta (simulação). Responde na hora; o resultado aparece em Execuções e Decisões. */
router.post("/decisoes/rodar", async (req, res) => {
    const ownerId = String(req.body?.owner_id || "");
    if (!UUID.test(ownerId)) return res.status(400).json({ error: "Conta inválida." });
    if (!pubChave()) return res.status(409).json({ error: "Falta a chave da IA (ANTHROPIC_API_KEY_PUB ou ANTHROPIC_API_KEY) no servidor." });
    if (rodando.has(ownerId)) return res.status(409).json({ error: "O agente já está rodando nesta conta." });
    if (rodando.size >= 3) return res.status(429).json({ error: "Já há 3 contas rodando. Espere terminar." });
    rodando.add(ownerId);
    decidirConta(ownerId, { origem: `manual:${(req as AuthenticatedRequest).user?.email || "admin"}` })
        .then(r => console.log("[PUB-AGENTE] manual", JSON.stringify(r)))
        .catch(e => falha("decisoes/rodar", e))
        .finally(() => rodando.delete(ownerId));
    return res.status(202).json({ ok: true, mensagem: "Agente rodando. Leva de 1 a 3 minutos." });
});

/* ───────── Agentes e execuções ───────── */

const AGENTES = [
    { slug: "pub-coletor", nome: "Coletor", tipo: "código", papel: "Lê o Mercado Ads de cada conta todo dia às 10h40 (janelas 30, 15, 7 dias e ontem) e guarda a foto diária." },
    { slug: "pub-classificador", nome: "Classificador", tipo: "código", papel: "Aplica a régua por anúncio e campanha (sinais S1 a S12). Só mede, não decide." },
    { slug: "pub-estrategico", nome: "Estratégico", tipo: "código (v0)", papel: "Lê metas do mês e tarefas do ClickUp e define a postura da conta: crescer, dentro do plano, contenção ou recuperar." },
    { slug: AGENTE_SLUG, nome: "Decisor", tipo: "agente (IA)", papel: "Decide só o que tem sinal e exige julgamento, no formato padrão. Fase 1: simulação, nada é executado." },
    { slug: "pub-validador", nome: "Validador", tipo: "código", papel: "Confere cada decisão: números citados existem, pausar e desligar visibilidade seguem as regras, ROAS dentro da faixa, nada executa." },
    { slug: "pub-comparador", nome: "Comparador", tipo: "código", papel: "Cruza a decisão do agente com o que o gestor fez na foto do dia seguinte, nos quatro lados." },
];

router.get("/execucoes", async (_req, res) => {
    try {
        const [runs, rodadas] = await Promise.all([
            supabase.from("agent_runs").select("id,agent_slug,operacao,status,passou,erros,usage,modelo,iniciado_em,terminado_em,duracao_ms,cliente:entrada->>cliente,dia:entrada->>dia,origem:entrada->>origem,postura:entrada->estrategia->>postura,aprovadas:validacao->aprovadas,rejeitadas:validacao->rejeitadas")
                .like("agent_slug", "pub-%").order("iniciado_em", { ascending: false }).limit(120),
            readCfg<unknown>(RODADAS_KEY, []),
        ]);
        if (runs.error) throw runs.error;
        const lista = (runs.data || []).map((r: any) => ({ ...r, rejeitadas: Array.isArray(r.rejeitadas) ? r.rejeitadas.length : 0, aprovadas: Number(r.aprovadas || 0), usd: r.usage?.usd ?? null, tokens: r.usage ? Number(r.usage.input_tokens || 0) + Number(r.usage.output_tokens || 0) + Number(r.usage.cache_read_input_tokens || 0) + Number(r.usage.cache_creation_input_tokens || 0) : null }));
        const rod = rodadasValidas(rodadas);
        const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
        const doDecisor = lista.filter(r => r.agent_slug === AGENTE_SLUG);
        const agentes = AGENTES.map(a => {
            if (a.slug === "pub-coletor") return { ...a, estado: rod[0] ? (rod[0].erros ? "com_erro" : "ok") : "sem_execucao", ultima: rod[0]?.inicio || null, resumo: rod[0] ? `${rod[0].contas} contas · ${rod[0].completas} janelas completas · ${rod[0].erros} erros` : "" };
            if (a.slug === AGENTE_SLUG || a.slug === "pub-estrategico" || a.slug === "pub-validador") {
                const u = doDecisor[0], deHoje = doDecisor.filter(r => r.dia === hoje);
                const resumo = a.slug === "pub-validador" ? `${deHoje.reduce((s, r) => s + r.aprovadas, 0)} aprovadas · ${deHoje.reduce((s, r) => s + r.rejeitadas, 0)} barradas hoje`
                    : a.slug === "pub-estrategico" ? `${deHoje.length} contas lidas hoje` : `${deHoje.length} execuções hoje · US$ ${deHoje.reduce((s, r) => s + (r.usd || 0), 0).toFixed(2)}`;
                return { ...a, estado: !u ? (decisorLigado() ? "aguardando" : "desligado") : u.status === "erro" ? "com_erro" : "ok", ultima: u?.iniciado_em || null, resumo };
            }
            return { ...a, estado: rod[0] ? "ok" : "sem_execucao", ultima: rod[0]?.inicio || null, resumo: a.slug === "pub-classificador" ? "roda junto da tela Contas e do decisor" : "roda ao abrir Decisões" };
        });
        return res.json({ agentes, execucoes: lista, rodadas: rod.slice(0, 10), ligado: decisorLigado(), chave: !!pubChave(), modelo: pubModelo() });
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

export default router;
