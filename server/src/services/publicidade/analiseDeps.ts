/**
 * Análise de uma conta (banco): coleta nas 4 janelas, mudanças, preço/estoque e sinais da régua.
 * Usada pela rota /coleta/:ownerId (tela Contas) e pelo agente (decisor). Só leitura.
 */
import { supabase } from "../../config/supabase";
import { readCfg } from "../comercialData";
import { CFG_KEY, efetiva, type CfgSalva } from "./config";
import { JANELAS_VALIDAS, comparativo } from "./coleta";
import { ROTULO_TIPO } from "./foto";
import { precoEstoqueDoGrupo } from "./itens";
import { classificar, normalizarTitulo, type Listing } from "./sinais";
import { contextoDosItens, somarContextos, type ItemContexto } from "./agente";

export async function nomesDasContas(owners: string[]) {
    const nomes = new Map<string, string>();
    if (!owners.length) return nomes;
    const { data, error } = await supabase.from("ml_tokens").select("owner_id,client_name").in("owner_id", owners);
    if (error) throw error;
    for (const t of data || []) if (t.client_name) nomes.set(String(t.owner_id), String(t.client_name));
    return nomes;
}

export async function analisarConta(ownerId: string, opts: { roasMeta?: number | null } = {}) {
    const { data, error } = await supabase.from("ads_agent_inbox")
        .select("janela,date_from,date_to,status,error,warnings,collected_at,payload")
        .eq("owner_id", ownerId).in("janela", JANELAS_VALIDAS);
    if (error) throw error;
    if (!data?.length) return null;
    const hoje = new Date(), d = (n: number) => { const x = new Date(hoje); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
    const [nomes, mud, salva, lst, com, grp, ven] = await Promise.all([
        nomesDasContas([ownerId]),
        supabase.from("ads_agent_mudancas").select("dia,dia_anterior,origem,tipo,entidade,entidade_id,nome,campanha,antes,depois")
            .eq("owner_id", ownerId).order("dia", { ascending: false }).limit(300),
        readCfg<CfgSalva>(CFG_KEY, {}),
        supabase.from("ml_listings").select("item_id,title,price,available_quantity").eq("owner_id", ownerId).limit(20000),
        supabase.from("ml_client_commerce_daily").select("metric_date,total_revenue").eq("owner_id", ownerId).gte("metric_date", d(30)).lte("metric_date", d(1)),
        supabase.from("ads_agent_itens").select("ad_group_id,item_id,price").eq("owner_id", ownerId).neq("item_id", "").limit(50000),
        // Vendas de todos os canais por item (aba Métricas): curva ABC e tendência do item, não só do Ads.
        supabase.from("ml_item_sales_daily").select("item_id,title,metric_date,revenue,units").eq("owner_id", ownerId).gte("metric_date", d(60)).lte("metric_date", d(1)).limit(50000),
    ]);
    if (mud.error) throw mud.error;
    const mudancas = (mud.data || []).map(m => ({ ...m, rotulo: ROTULO_TIPO[m.tipo] || m.tipo }));
    const comp = comparativo(data as any[]);
    // Preço e estoque: por MLB quando casa; senão pelo grupo do Ads; por último pelo título (sem chutar título repetido).
    const porId = new Map<string, Listing>(), porTitulo = new Map<string, Listing | null>();
    for (const l of lst.data || []) {
        const v = { price: l.price != null ? Number(l.price) : null, estoque: l.available_quantity != null ? Number(l.available_quantity) : null };
        porId.set(String(l.item_id).toUpperCase(), v);
        const t = normalizarTitulo(String(l.title || ""));
        if (t) porTitulo.set(t, porTitulo.has(t) ? null : v);
    }
    const soma = (desde: string) => (com.data || []).filter(r => String(r.metric_date) >= desde).reduce((s, r) => s + Number(r.total_revenue || 0), 0);
    const itensPorGrupo = new Map<string, { item_id: string; price: number | null }[]>();
    for (const g of grp.data || []) itensPorGrupo.set(String(g.ad_group_id), [...(itensPorGrupo.get(String(g.ad_group_id)) || []), { item_id: String(g.item_id), price: g.price != null ? Number(g.price) : null }]);
    const precoDoGrupo = (gid: string): Listing | null => {
        const itens = itensPorGrupo.get(gid); if (!itens?.length) return null;
        const r = precoEstoqueDoGrupo(itens, mlb => porId.get(mlb));
        return r.price != null || r.estoque != null ? { price: r.price, estoque: r.estoque } : null;
    };
    const ef = efetiva(salva);
    // A meta de ROAS do mês do cliente manda na régua: o ACOS aceitável passa a ser 100 / meta (cliente que aceita ROAS menor para faturar mais).
    if (opts.roasMeta && opts.roasMeta > 0) ef.regua = { ...ef.regua, roasConta: opts.roasMeta, acosMax: Math.round((100 / opts.roasMeta) * 10) / 10 };
    const classificacao = classificar(comp.anuncios as any[], comp.campanhas as any[], ef.regua,
        ad => porId.get(String(ad.mlb_id || ad.item_id).toUpperCase()) || precoDoGrupo(String((ad as any).ad_group_id || "")) || porTitulo.get(normalizarTitulo(ad.title)) || null,
        { fat30: com.data?.length ? soma(d(30)) : null, fat7: com.data?.length ? soma(d(7)) : null });
    const ctx = contextoDosItens((ven.data || []) as any[], d(1));
    // Item do anúncio: todas as variações do grupo do Ads somadas (catálogo traz o código do produto, não do anúncio);
    // sem grupo, o MLB direto; por último o título.
    const itemDe = (ad: any): ItemContexto | null => {
        const ids = new Set<string>();
        for (const it of itensPorGrupo.get(String(ad.ad_group_id || "")) || []) ids.add(String(it.item_id).toUpperCase());
        const direto = String(ad.mlb_id || ad.item_id || "").toUpperCase();
        if (direto) ids.add(direto);
        const achados = [...ids].map(i => ctx.porId.get(i)).filter(Boolean) as ItemContexto[];
        const fat30 = com.data?.length ? soma(d(30)) : 0;
        if (achados.length) { const it = somarContextos(achados)!; if (fat30 > 0) (it as any).participacao_faturamento_pct = Math.round((it.receita_30d / fat30) * 1000) / 10; return it; }
        const t = ctx.porTitulo.get(normalizarTitulo(ad.title || ""));
        return t ? { ...t } : null;
    };
    const sinaisDe = await sinaisDoPainel(ownerId, [...new Set([...(grp.data || []).map(g => String(g.item_id).toUpperCase()), ...(comp.anuncios as any[]).map(a => String(a.mlb_id || a.item_id || "").toUpperCase())])].filter(x => /^MLB/.test(x)), itensPorGrupo).catch(() => null);
    return { owner_id: ownerId, cliente: nomes.get(ownerId) || "Conta sem nome", ...comp, mudancas, classificacao, regua: ef.regua, listas: ef.listas, itemDe, sinaisDe: sinaisDe || undefined };
}

/** Pendências de saúde do Mercado Livre que pesam na conversão (as genéricas, como vídeo e parcelamento, ficam de fora). */
const PENDENCIA_RELEVANTE = /pre[çc]o|promo|cat[áa]logo|estoque|fotos|caracter[íi]stic|frete gr[áa]tis/i;

/**
 * Sinais do painel por anúncio, os mesmos da "Análise semanal da conta" do gestor: experiência de compra e pendências
 * de saúde (ml_item_health_cache) e as tarefas do robô por MLB no ClickUp (subtarefas "MLB: ..." de "[ROBÔ] ...").
 * Anúncio de catálogo junta as variações do grupo do Ads.
 */
export async function sinaisDoPainel(ownerId: string, mlbs: string[], itensPorGrupo: Map<string, { item_id: string }[]>) {
    const saude = new Map<string, { cor: string | null; resumo: string | null; pend: string[] }>();
    const robo = new Map<string, string[]>();
    for (let i = 0; i < mlbs.length; i += 300) {
        const lote = mlbs.slice(i, i + 300);
        const [h, t] = await Promise.all([
            supabase.from("ml_item_health_cache").select("item_id,experience_color,experience_summary,health_pending_titles").eq("owner_id", ownerId).in("item_id", lote),
            supabase.from("clickup_tasks").select("name,status,parent_id").in("name", lote.map(m => `MLB: ${m}`)).is("deleted_at", null).not("status", "in", "(concluido,complete,closed,Closed,concluído)").limit(2000),
        ]);
        for (const r of h.data || []) {
            const pend = (Array.isArray(r.health_pending_titles) ? r.health_pending_titles : []).map(String).filter(x => PENDENCIA_RELEVANTE.test(x));
            saude.set(String(r.item_id).toUpperCase(), { cor: r.experience_color ? String(r.experience_color) : null, resumo: r.experience_summary ? String(r.experience_summary).slice(0, 160) : null, pend });
        }
        const pais = [...new Set((t.data || []).map(x => String(x.parent_id || "")).filter(Boolean))];
        const nomes = new Map<string, string>();
        if (pais.length) for (const p of (await supabase.from("clickup_tasks").select("task_id,name").in("task_id", pais)).data || []) nomes.set(String(p.task_id), String(p.name).replace(/^\[ROB[ÔO]\]\s*/i, ""));
        for (const x of t.data || []) {
            const mlb = String(x.name).replace(/^MLB:\s*/, "").toUpperCase();
            robo.set(mlb, [...(robo.get(mlb) || []), `${nomes.get(String(x.parent_id)) || "tarefa do robô"} (${x.status})`]);
        }
    }
    const COR: Record<string, string> = { red: "ruim", orange: "em alerta", green: "boa" };
    return (ad: any) => {
        const ids = new Set<string>([String(ad.mlb_id || ad.item_id || "").toUpperCase()]);
        for (const it of itensPorGrupo.get(String(ad.ad_group_id || "")) || []) ids.add(String(it.item_id).toUpperCase());
        const exp: string[] = [], pend = new Set<string>(), rb = new Set<string>();
        for (const id of ids) {
            const s = saude.get(id);
            if (s?.cor && COR[s.cor] && s.cor !== "green") exp.push(`${COR[s.cor]}${s.resumo ? `: ${s.resumo}` : ""}`);
            s?.pend.forEach(x => pend.add(x));
            robo.get(id)?.forEach(x => rb.add(x));
        }
        if (!exp.length && !pend.size && !rb.size) return null;
        return { experiencia_de_compra: exp[0] || null, pendencias_ml: [...pend].slice(0, 5), tarefas_do_robo: [...rb].slice(0, 5) };
    };
}
