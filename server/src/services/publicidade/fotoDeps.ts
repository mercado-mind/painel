/**
 * Grava a foto diária depois da coleta (banco). A lógica fica em foto.ts.
 * Só usa contas cuja janela foi coletada por completo hoje: conta sem dado do dia não gera
 * mudança falsa ("campanha removida") e mantém a foto anterior.
 */
import { supabase } from "../../config/supabase";
import { LinhaEstado, montarEstado, proximaFoto } from "./foto";

const spDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export interface ResumoFoto { contas: number; primeiras: number; mudancas: number; erros: number }

export async function atualizarFotos(agora: Date, ownerId?: string): Promise<ResumoFoto> {
    const dia = spDay(agora);
    const resumo: ResumoFoto = { contas: 0, primeiras: 0, mudancas: 0, erros: 0 };
    // O estado (campanha, ROAS objetivo, orçamento, status) é o atual em qualquer janela: lê só a de ontem, a mais leve.
    let q = supabase.from("ads_agent_inbox").select("owner_id, janela, status, collected_at, date_to, payload").eq("status", "completo").eq("janela", "d1");
    if (ownerId) q = q.eq("owner_id", ownerId);
    const { data: linhas, error } = await q;
    if (error) throw new Error(`Falha ao ler a coleta: ${error.message}`);

    const porConta = new Map<string, any>();
    for (const l of linhas || []) if (spDay(new Date(l.collected_at)) === dia) porConta.set(String(l.owner_id), l);

    for (const [owner, linha] of porConta) {
        try {
            // Livro do gasto diário (ontem): soma do mês para projetar a meta de investimento. Falha aqui não derruba a foto.
            const tot = (linha.payload as any)?.totals?.campaigns || (linha.payload as any)?.totals?.ads;
            if (tot && linha.date_to) await supabase.from("ads_agent_gasto_dia").upsert({ owner_id: owner, dia: String(linha.date_to), custo: Number(tot.cost) || 0, receita: Number(tot.revenue) || 0, atualizado_em: agora.toISOString() }, { onConflict: "owner_id,dia" }).then(() => null, () => null);
            const estado = montarEstado(linha.payload);
            const { data: atual, error: e1 } = await supabase.from("ads_agent_estado").select("owner_id, dia, estado, dia_anterior, estado_anterior").eq("owner_id", owner).maybeSingle();
            if (e1) throw e1;
            const { linha: nova, mudancas } = proximaFoto((atual as LinhaEstado | null) ?? null, owner, dia, estado);
            const { error: e2 } = await supabase.from("ads_agent_estado").upsert({ ...nova, atualizado_em: agora.toISOString() }, { onConflict: "owner_id" });
            if (e2) throw e2;
            resumo.contas++;
            if (mudancas === null) { resumo.primeiras++; continue; }
            // Rodada repetida no mesmo dia: refaz a lista do dia, sem duplicar.
            const { error: e3 } = await supabase.from("ads_agent_mudancas").delete().eq("owner_id", owner).eq("dia", dia);
            if (e3) throw e3;
            if (mudancas.length) {
                const rows = mudancas.map(m => ({ ...m, owner_id: owner, dia, dia_anterior: nova.dia_anterior }));
                const { error: e4 } = await supabase.from("ads_agent_mudancas").insert(rows);
                if (e4) throw e4;
            }
            resumo.mudancas += mudancas.length;
        } catch (e: any) {
            resumo.erros++;
            console.error(`[ADS-AGENT] Foto da conta ${owner} falhou:`, String(e?.message || e).slice(0, 200));
        }
    }
    return resumo;
}
