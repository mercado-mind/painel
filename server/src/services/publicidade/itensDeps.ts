/**
 * Resolve grupo do Mercado Ads → MLBs depois da coleta e guarda em ads_agent_itens (banco + ML).
 * Só leitura no Mercado Livre, prioridade de fundo (P4) e disjuntor: 429, 5xx seguido ou token
 * inválido param a conta; 3 contas paradas seguidas param a etapa. Nunca derruba a coleta.
 */
import { supabase } from "../../config/supabase";
import { MLMetricsService } from "../mlMetricsService";
import { MLTokenService } from "../mlTokenService";
import { ITENS_LIMITES, gruposParaResolver } from "./itens";

const spDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const status = (e: any) => Number(e?.response?.status || e?.status || 0);

export interface ResumoItens { contas: number; grupos: number; itens: number; semItens: number; erros: number; paradas: number }

export async function atualizarItens(agora: Date, ownerId?: string): Promise<ResumoItens> {
    const dia = spDay(agora);
    const r: ResumoItens = { contas: 0, grupos: 0, itens: 0, semItens: 0, erros: 0, paradas: 0 };
    let q = supabase.from("ads_agent_inbox").select("owner_id, collected_at, date_from, date_to, payload").eq("janela", "30d").eq("status", "completo");
    if (ownerId) q = q.eq("owner_id", ownerId);
    const { data: linhas, error } = await q;
    if (error) throw new Error(`Falha ao ler a coleta: ${error.message}`);
    const limite = new Date(agora.getTime() - ITENS_LIMITES.validadeDias * 86_400_000).toISOString();
    let paradasSeguidas = 0;
    // 429 congela o gateway do ML para o painel inteiro (o limite é do app): para a etapa toda, não só a conta.
    let limiteGlobal = false;

    for (const l of (linhas || []).filter(x => spDay(new Date(x.collected_at)) === dia)) {
        const owner = String(l.owner_id);
        if (limiteGlobal) { console.error("[ADS-AGENT] Itens: limite do Mercado Livre (429), etapa interrompida."); break; }
        if (paradasSeguidas >= 3) { console.error("[ADS-AGENT] Itens: 3 contas paradas seguidas, etapa interrompida."); break; }
        try {
            const [lst, rec] = await Promise.all([
                supabase.from("ml_listings").select("item_id").eq("owner_id", owner).limit(50000),
                supabase.from("ads_agent_itens").select("ad_group_id").eq("owner_id", owner).gte("atualizado_em", limite).limit(50000),
            ]);
            if (lst.error) throw lst.error;
            if (rec.error) throw rec.error;
            const conhecidos = new Set((lst.data || []).map(x => String(x.item_id).toUpperCase()));
            const recentes = new Set((rec.data || []).map(x => String(x.ad_group_id)));
            const grupos = gruposParaResolver(l.payload?.ads || [], conhecidos, recentes);
            r.contas++;
            if (!grupos.length) { paradasSeguidas = 0; continue; }

            const token = await MLTokenService.getValidAccessToken(owner, owner);
            const advertiser = await MLMetricsService.getAdvertiserStrict(token.accessToken);
            if (!advertiser) continue;
            let falhas5xx = 0, parou = false;
            for (const g of grupos) {
                try {
                    const itens = await MLMetricsService.getAdGroupItemsStrict(token.accessToken, advertiser.site_id, g.ad_group_id, l.date_from, l.date_to);
                    const agoraIso = new Date().toISOString();
                    const unicos = [...new Map(itens.map(i => [i.item_id, i])).values()]; // paginação pode repetir item
                    const rows = unicos.length
                        ? unicos.map(i => ({ owner_id: owner, ad_group_id: g.ad_group_id, item_id: i.item_id, price: i.price, status: i.status, atualizado_em: agoraIso }))
                        // Grupo sem anúncio na resposta: guarda a marca para não perguntar de novo antes de 7 dias.
                        : [{ owner_id: owner, ad_group_id: g.ad_group_id, item_id: "", price: null, status: "SEM_ITENS", atualizado_em: agoraIso }];
                    const { error: e1 } = await supabase.from("ads_agent_itens").delete().eq("owner_id", owner).eq("ad_group_id", g.ad_group_id);
                    if (e1) throw Object.assign(new Error(e1.message), { banco: true });
                    const { error: e2 } = await supabase.from("ads_agent_itens").insert(rows);
                    if (e2) throw Object.assign(new Error(e2.message), { banco: true });
                    r.grupos++; r.itens += itens.length; if (!itens.length) r.semItens++;
                    falhas5xx = 0;
                } catch (e: any) {
                    const st = status(e);
                    r.erros++;
                    if (st === 429 || String(e?.code || "").startsWith("ML_GATEWAY")) { limiteGlobal = true; parou = true; break; }
                    // Token inválido ou banco falhando: para a conta (não adianta seguir chamando o ML sem conseguir gravar).
                    if (st === 401 || st === 403 || e?.banco) { parou = true; break; }
                    if (st >= 500 && ++falhas5xx >= 3) { parou = true; break; }
                }
                await sleep(ITENS_LIMITES.esperaMs);
            }
            if (parou) { r.paradas++; paradasSeguidas++; console.error(`[ADS-AGENT] Itens: conta ${owner} parada pelo disjuntor.`); }
            else paradasSeguidas = 0;
        } catch (e: any) {
            r.erros++; r.paradas++; paradasSeguidas++;
            console.error(`[ADS-AGENT] Itens da conta ${owner} falharam:`, String(e?.message || e).slice(0, 200));
        }
    }
    return r;
}
