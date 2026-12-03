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

/**
 * Publicidade (somente admin): configuração do Agente de Publicidade, coleta diária do Mercado Ads e rodadas.
 * Só lê o banco do painel. Única gravação: a configuração do agente (crm_config, chaves pub_agente_cfg e pub_agente_hist).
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
        const nomes = await nomesDasContas([ownerId]);
        return res.json({ owner_id: ownerId, cliente: nomes.get(ownerId) || "Conta sem nome", ...comparativo(data as any[]) });
    } catch (e) { falha("coleta/conta", e); return res.status(503).json({ error: "Não foi possível ler a coleta desta conta." }); }
});

export default router;
