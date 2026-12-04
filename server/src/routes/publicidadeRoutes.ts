import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "../services/comercialData";
import {
    CFG_KEY, FONTES, FRENTES, GERAIS, HIST_KEY, PENDENCIAS_PADRAO, REGUA_CAMPOS, REGUA_PADRAO, RODADAS_KEY, VERSAO_PADRAO,
    aplicarMudanca, efetiva, padraoListas, registrarHist, rotuloCampo, type CfgSalva, type Hist,
} from "../services/publicidade/config";
import { JANELAS_VALIDAS, comparativo, resumoDaColeta, rodadasValidas } from "../services/publicidade/coleta";
import { ROTULO_TIPO } from "../services/publicidade/foto";
import { classificar, normalizarTitulo, type Listing } from "../services/publicidade/sinais";
import { precoEstoqueDoGrupo } from "../services/publicidade/itens";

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

async function nomesDasContas(owners: string[]) {
    const nomes = new Map<string, string>();
    if (!owners.length) return nomes;
    const { data, error } = await supabase.from("ml_tokens").select("owner_id,client_name").in("owner_id", owners);
    if (error) throw error;
    for (const t of data || []) if (t.client_name) nomes.set(String(t.owner_id), String(t.client_name));
    return nomes;
}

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

/** Análise de uma conta: as 4 janelas lado a lado, por campanha e por anúncio. */
router.get("/coleta/:ownerId", async (req, res) => {
    const ownerId = String(req.params.ownerId || "");
    if (!UUID.test(ownerId)) return res.status(400).json({ error: "Conta inválida." });
    try {
        const { data, error } = await supabase.from("ads_agent_inbox")
            .select("janela,date_from,date_to,status,error,warnings,collected_at,payload")
            .eq("owner_id", ownerId).in("janela", JANELAS_VALIDAS);
        if (error) throw error;
        if (!data?.length) return res.status(404).json({ error: "Ainda não há coleta para esta conta." });
        const hoje = new Date(), d = (n: number) => { const x = new Date(hoje); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
        const [nomes, mud, salva, lst, com, grp] = await Promise.all([
            nomesDasContas([ownerId]),
            supabase.from("ads_agent_mudancas").select("dia,dia_anterior,origem,tipo,entidade,entidade_id,nome,campanha,antes,depois")
                .eq("owner_id", ownerId).order("dia", { ascending: false }).limit(300),
            readCfg<CfgSalva>(CFG_KEY, {}),
            supabase.from("ml_listings").select("item_id,title,price,available_quantity").eq("owner_id", ownerId).limit(20000),
            supabase.from("ml_client_commerce_daily").select("metric_date,total_revenue").eq("owner_id", ownerId).gte("metric_date", d(30)).lte("metric_date", d(1)),
            supabase.from("ads_agent_itens").select("ad_group_id,item_id,price").eq("owner_id", ownerId).neq("item_id", "").limit(50000),
        ]);
        if (mud.error) throw mud.error;
        const mudancas = (mud.data || []).map(m => ({ ...m, rotulo: ROTULO_TIPO[m.tipo] || m.tipo }));
        const comp = comparativo(data as any[]);
        // Preço e estoque: por MLB quando casa; senão pelo título (a coleta ainda traz o id do grupo de anúncios, não o MLB).
        const porId = new Map<string, Listing>(), porTitulo = new Map<string, Listing | null>();
        for (const l of lst.data || []) {
            const v = { price: l.price != null ? Number(l.price) : null, estoque: l.available_quantity != null ? Number(l.available_quantity) : null };
            porId.set(String(l.item_id).toUpperCase(), v);
            const t = normalizarTitulo(String(l.title || ""));
            // Título repetido em mais de um anúncio: não dá para saber qual é; fica sem preço em vez de chutar.
            if (t) porTitulo.set(t, porTitulo.has(t) ? null : v);
        }
        const soma = (desde: string) => (com.data || []).filter(r => String(r.metric_date) >= desde).reduce((s, r) => s + Number(r.total_revenue || 0), 0);
        // Grupo do Ads → MLBs (catálogo e User Product), resolvido pela coleta.
        const itensPorGrupo = new Map<string, { item_id: string; price: number | null }[]>();
        for (const g of grp.data || []) itensPorGrupo.set(String(g.ad_group_id), [...(itensPorGrupo.get(String(g.ad_group_id)) || []), { item_id: String(g.item_id), price: g.price != null ? Number(g.price) : null }]);
        const precoDoGrupo = (gid: string): Listing | null => {
            const itens = itensPorGrupo.get(gid); if (!itens?.length) return null;
            const r = precoEstoqueDoGrupo(itens, mlb => porId.get(mlb));
            return r.price != null || r.estoque != null ? { price: r.price, estoque: r.estoque } : null;
        };
        const classificacao = classificar(comp.anuncios as any[], comp.campanhas as any[], efetiva(salva).regua,
            ad => porId.get(String(ad.mlb_id || ad.item_id).toUpperCase()) || precoDoGrupo(String((ad as any).ad_group_id || "")) || porTitulo.get(normalizarTitulo(ad.title)) || null,
            { fat30: com.data?.length ? soma(d(30)) : null, fat7: com.data?.length ? soma(d(7)) : null });
        return res.json({ owner_id: ownerId, cliente: nomes.get(ownerId) || "Conta sem nome", ...comp, mudancas, classificacao });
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

export default router;
