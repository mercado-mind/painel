/**
 * Gasto de Ads do mês até ontem, exato (uma leitura das campanhas no Mercado Ads com o período do dia 1 até ontem).
 * Substitui a estimativa do livro diário nos dias que ele ainda não tem. Só lê o Mercado Livre.
 */
import { supabase } from "../../config/supabase";
import { MLTokenService } from "../mlTokenService";
import { MLMetricsService } from "../mlMetricsService";
import { addDays, saoPauloToday, toAgentMetrics } from "../agentAdsSnapshot";

export async function atualizarGastoDoMes(agora: Date = new Date(), ownerId?: string): Promise<{ contas: number; ok: number; falhas: number }> {
    const hoje = saoPauloToday(agora), ontem = addDays(hoje, -1), mes = hoje.slice(0, 7);
    const out = { contas: 0, ok: 0, falhas: 0 };
    if (ontem.slice(0, 7) !== mes) return out; // dia 1: o mês ainda não tem dia fechado
    let q = supabase.from("ads_agent_inbox").select("owner_id").eq("janela", "d1").eq("status", "completo");
    if (ownerId) q = q.eq("owner_id", ownerId);
    const owners = [...new Set(((await q).data || []).map(r => String(r.owner_id)))];
    out.contas = owners.length;
    for (const o of owners) {
        try {
            const token = (await MLTokenService.getValidAccessToken(o, o)).accessToken;
            const adv = await MLMetricsService.getAdvertiserStrict(token);
            if (!adv) continue;
            const camps = await MLMetricsService.getCampaignsStrict(token, adv, `${mes}-01`, ontem);
            const ms = camps.map((c: any) => toAgentMetrics(c.metrics));
            const custo = ms.reduce((t, m) => t + (m.cost || 0), 0), receita = ms.reduce((t, m) => t + (m.revenue || 0), 0);
            await supabase.from("ads_agent_gasto_mes").upsert({ owner_id: o, mes, ate: ontem, custo: Math.round(custo * 100) / 100, receita: Math.round(receita * 100) / 100, atualizado_em: new Date().toISOString() }, { onConflict: "owner_id,mes" });
            out.ok++;
        } catch { out.falhas++; }
        await new Promise(r => setTimeout(r, 1200));
    }
    return out;
}
