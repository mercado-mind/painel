/**
 * Plano de execução (ponte para a fase 2), lógica pura. Para cada decisão, a chamada exata que a execução faria
 * no Mercado Ads e como desfazer. Em simulação o plano só é registrado e mostrado; nada é chamado.
 * Contrato: o mesmo do MLCampaignController do painel (já usado em produção para criar e editar campanhas):
 *  - PUT /marketplace/advertising/{site}/product_ads/campaigns/{id}  { roas_target | budget | status }
 *  - PUT /marketplace/advertising/{site}/advertisers/{adv}/product_ads/ad_groups  { ad_groups, status, campaign_id }
 * ROAS objetivo aceito pelo ML: 1x a 35x. Testado em server/tests/publicidadeExecucao.test.ts.
 */
import type { Decisao, Fatos } from "./agente";

export interface Chamada { metodo: "PUT" | "POST"; caminho: string; corpo: Record<string, unknown>; efeito: string }
export interface Plano { tipo: "ads" | "tarefa" | "nenhum" | "bloqueado"; chamadas: Chamada[]; desfazer: Chamada[]; nota: string; gate: string[] }

const CAMP = (id: string) => `/marketplace/advertising/{site}/product_ads/campaigns/${id}`;
const GRUPOS = "/marketplace/advertising/{site}/advertisers/{advertiser}/product_ads/ad_groups";
const ESTRATEGIA: Record<string, string> = { visibilidade: "visibility", crescimento: "increase", rentabilidade: "profitability", incubadora: "increase", catalogo: "profitability" };
const nada = (nota: string, tipo: Plano["tipo"] = "nenhum"): Plano => ({ tipo, chamadas: [], desfazer: [], nota, gate: [] });

/** Campanha ativa da etapa com maior gasto em 30 dias (destino de mover_campanha). */
export function campanhaDaEtapa(f: Fatos, etapa: string | undefined): { id: string; nome: string; roas: number | null } | null {
    if (!etapa) return null;
    const cs = Object.entries(f.alvos).filter(([k, a]) => k.startsWith("CAMP-") && a.etapa === etapa && a.status === "active")
        .sort((a, b) => (b[1].janelas["30d"]?.custo || 0) - (a[1].janelas["30d"]?.custo || 0));
    return cs[0] ? { id: cs[0][0].slice(5), nome: cs[0][1].nome, roas: cs[0][1].roas_objetivo ?? null } : null;
}

export function planoDeExecucao(d: Decisao, f: Fatos): Plano {
    const alvo = f.alvos[d.alvo_id];
    if (!alvo) return nada("Alvo fora dos fatos.", "bloqueado");
    const campId = alvo.tipo === "campanha" ? d.alvo_id.slice(5) : alvo.campanha_atual?.id || null;
    const gate = ["fase 2 liberada para este tipo de decisão", "autorização do cliente registrada", "limite diário de mudanças da conta"];
    switch (d.acao) {
        case "manter": case "observacao": case "dados_insuficientes": return nada("Nada a executar.");
        case "abrir_tarefa_conversao": case "abrir_tarefa_revisao": case "aviso_reposicao":
            return { ...nada("Vira tarefa no ClickUp, na lista do cliente (responsável: operação). Não mexe no Ads.", "tarefa"), gate: ["tarefa criada pelo agente de Suporte/Operação"] };
        case "subir_roas_objetivo": case "descer_roas_objetivo": {
            if (!campId) return nada("ROAS objetivo é da campanha, e o anúncio está sem campanha.", "bloqueado");
            const p = Number(d.roas_objetivo_proposto);
            if (!(p >= 1 && p <= 35)) return nada(`ROAS objetivo ${p} fora do que o Mercado Livre aceita (1x a 35x).`, "bloqueado");
            const atual = alvo.tipo === "campanha" ? alvo.roas_objetivo : alvo.campanha_atual?.roas_objetivo;
            return { tipo: "ads", gate, nota: alvo.tipo === "anuncio" ? "O ROAS é da campanha inteira: afeta os outros anúncios dela." : "",
                chamadas: [{ metodo: "PUT", caminho: CAMP(campId), corpo: { roas_target: p }, efeito: `ROAS objetivo ${atual ?? "?"} → ${p}` }],
                desfazer: atual != null ? [{ metodo: "PUT", caminho: CAMP(campId), corpo: { roas_target: atual }, efeito: `volta para ${atual}` }] : [] };
        }
        case "ajustar_orcamento": {
            if (alvo.tipo !== "campanha") return nada("Orçamento é da campanha.", "bloqueado");
            const p = Number(d.orcamento_proposto), atual = alvo.orcamento_diario ?? null;
            const g = atual && p > atual * 1.3 ? [...gate, "aumento acima de 30% num passo: exige aprovação humana"] : gate;
            return { tipo: "ads", gate: g, nota: "", chamadas: [{ metodo: "PUT", caminho: CAMP(campId!), corpo: { budget: p, automatic_budget: false }, efeito: `orçamento R$ ${atual ?? "?"} → R$ ${p}/dia` }],
                desfazer: atual != null ? [{ metodo: "PUT", caminho: CAMP(campId!), corpo: { budget: atual }, efeito: `volta para R$ ${atual}/dia` }] : [] };
        }
        case "mover_campanha": {
            if (alvo.tipo !== "anuncio") return nada("Só anúncio muda de campanha.", "bloqueado");
            if (!alvo.ad_group_id) return nada("Sem o grupo de anúncio (ad_group) na coleta: não dá para mover pela API.", "bloqueado");
            const dest = campanhaDaEtapa(f, d.etapa_destino);
            const grupo = Number(alvo.ad_group_id);
            if (!dest) return { tipo: "ads", gate: [...gate, "criar campanha nova exige aprovação humana"], nota: `Não há campanha ativa de ${d.etapa_destino}: a execução criaria uma (POST) e moveria o anúncio para ela.`,
                chamadas: [{ metodo: "POST", caminho: "/marketplace/advertising/{site}/advertisers/{advertiser}/product_ads/campaigns", corpo: { name: `${d.etapa_destino} (agente)`, status: "active", strategy: ESTRATEGIA[String(d.etapa_destino)] || "increase", budget: 20, roas_target: d.roas_objetivo_proposto ?? null, channel: "marketplace", automatic_budget: false }, efeito: `cria campanha de ${d.etapa_destino}` },
                    { metodo: "PUT", caminho: GRUPOS, corpo: { ad_groups: [grupo], status: "active", campaign_id: "{nova}" }, efeito: "move o anúncio para a campanha nova" }],
                desfazer: campId ? [{ metodo: "PUT", caminho: GRUPOS, corpo: { ad_groups: [grupo], status: "active", campaign_id: Number(campId) }, efeito: `volta para ${alvo.campanha_atual?.nome}` }] : [] };
            return { tipo: "ads", gate, nota: dest.roas != null && d.roas_objetivo_proposto != null && dest.roas !== d.roas_objetivo_proposto ? `A campanha de destino tem ROAS objetivo ${dest.roas}, não ${d.roas_objetivo_proposto}: o anúncio entra no ROAS dela.` : "",
                chamadas: [{ metodo: "PUT", caminho: GRUPOS, corpo: { ad_groups: [grupo], status: "active", campaign_id: Number(dest.id) }, efeito: `${alvo.campanha_atual?.nome || "sem campanha"} → ${dest.nome}` }],
                desfazer: campId ? [{ metodo: "PUT", caminho: GRUPOS, corpo: { ad_groups: [grupo], status: "active", campaign_id: Number(campId) }, efeito: `volta para ${alvo.campanha_atual?.nome}` }] : [] };
        }
        case "pausar": {
            if (alvo.tipo === "campanha") return { tipo: "ads", gate, nota: "", chamadas: [{ metodo: "PUT", caminho: CAMP(campId!), corpo: { status: "paused" }, efeito: "pausa a campanha" }], desfazer: [{ metodo: "PUT", caminho: CAMP(campId!), corpo: { status: "active" }, efeito: "reativa" }] };
            if (!alvo.ad_group_id || !campId) return nada("Sem grupo ou campanha do anúncio na coleta.", "bloqueado");
            return { tipo: "ads", gate, nota: "", chamadas: [{ metodo: "PUT", caminho: GRUPOS, corpo: { ad_groups: [Number(alvo.ad_group_id)], status: "paused", campaign_id: Number(campId) }, efeito: "pausa o anúncio no Ads (não exclui)" }],
                desfazer: [{ metodo: "PUT", caminho: GRUPOS, corpo: { ad_groups: [Number(alvo.ad_group_id)], status: "active", campaign_id: Number(campId) }, efeito: "reativa o anúncio" }] };
        }
        case "desligar_visibilidade":
            if (!campId) return nada("Sem campanha.", "bloqueado");
            return { tipo: "ads", gate: [...gate, "instrução externa citada"], nota: "", chamadas: [{ metodo: "PUT", caminho: CAMP(campId), corpo: { status: "paused" }, efeito: "pausa a campanha de visibilidade" }], desfazer: [{ metodo: "PUT", caminho: CAMP(campId), corpo: { status: "active" }, efeito: "reativa" }] };
        default: return nada(`Ação ${d.acao} sem plano.`, "bloqueado");
    }
}
