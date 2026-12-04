/**
 * Dados FICTÍCIOS para a homologação da aba Publicidade (banco DEV).
 * Só imprime SQL; quem roda escolhe o banco. Nunca rodar no banco de produção.
 * Uso: npx tsx scripts/seedHomologPublicidade.ts listings.json > seed.sql
 * listings.json: [{owner_id,item_id,title,price}] de contas que existem no DEV.
 */
import { readFileSync } from "node:fs";
import { diferencas, montarEstado } from "../src/services/publicidade/foto";

type L = { owner_id: string; item_id: string; title: string; price: number };
const listings: L[] = JSON.parse(readFileSync(process.argv[2], "utf8"));
const AVISO = "Dados fictícios de homologação (não são do Mercado Livre).";
const sp = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const hoje = new Date(), addD = (s: string, n: number) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diaHoje = sp(hoje), ontem = addD(diaHoje, -1);
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const J = (o: unknown) => `${q(JSON.stringify(o))}::jsonb`;

// Cenários por posição do anúncio na conta: [campanha, 30d custo, receita, cliques, vendas, fator 7d receita, status hoje, campanha ontem]
const CEN: [string, number, number, number, number, number, string, string | null][] = [
    ["rent", 900, 14000, 700, 90, 1.0, "ACTIVE", null],      // rotina boa
    ["rent", 400, 5200, 320, 30, 0.55, "ACTIVE", null],      // piorando (S5)
    ["cres", 260, 3100, 240, 20, 1.4, "ACTIVE", null],       // pronto para rentabilidade (S6)
    ["cres", 180, 300, 260, 3, 0.8, "ACTIVE", null],         // ACOS alto (S4), conversão baixa (S3)
    ["vis", 120, 0, 70, 0, 0, "ACTIVE", null],               // cliques sem venda (S2)
    ["vis", 90, 700, 60, 6, 1.6, "ACTIVE", null],            // pronto para crescimento (S6)
    ["vis", 140, 420, 90, 3, 1.0, "ACTIVE", null],           // CPC alto em visibilidade vendendo (S1 consciente)
    ["incub", 60, 0, 40, 0, 0, "ACTIVE", "vis"],             // movido ontem para a incubadora (mudança)
    ["none", 600, 9000, 500, 60, 0, "IDLE", "rent"],         // saiu da campanha e é bom (S7, mudança)
    ["rent", 300, 4100, 260, 28, 0.9, "EMPTY", null],        // sem estoque (S8, mudança do sistema)
    ["cres", 200, 1700, 180, 15, 1.0, "ACTIVE", null],
    ["rent", 500, 6400, 420, 45, 1.05, "ACTIVE", null],
    ["vis", 40, 160, 45, 2, 1.0, "ACTIVE", null],
    ["cres", 150, 1500, 130, 12, 1.1, "PAUSED", null],       // pausado no Ads (mudança do gestor)
];

const out: string[] = ["begin;", "delete from ads_agent_mudancas; delete from ads_agent_estado; delete from ads_agent_inbox;"];
const owners = [...new Set(listings.map(l => l.owner_id))];
owners.forEach((owner, oi) => {
    const its = listings.filter(l => l.owner_id === owner).slice(0, CEN.length);
    const base = 1 + oi * 0.35;
    const camps: Record<string, any> = {
        rent: { id: `${9100 + oi}1`, name: "Rentabilidade (Curva A)", status: "active", strategy: "PROFITABILITY", roas_target: 12, budget: 80 },
        cres: { id: `${9100 + oi}2`, name: "Crescimento (Curva B)", status: "active", strategy: "INCREASE", roas_target: 8, budget: 45 },
        vis: { id: `${9100 + oi}3`, name: "Visibilidade (Curva C)", status: "active", strategy: "VISIBILITY", roas_target: 4.5, budget: 30 },
        incub: { id: `${9100 + oi}4`, name: "Incubadora", status: "active", strategy: "PROFITABILITY", roas_target: 20, budget: 10 },
    };
    const janelas: [string, number, number][] = [["30d", 30, -30], ["15d", 15, -15], ["7d", 7, -7], ["d1", 1, -1]];
    const fazAds = (statusHoje: boolean) => its.map((l, i) => {
        const [c, cost, rev, clk, un, f7, st, campOntem] = CEN[i];
        const camp = statusHoje ? (c === "none" ? null : camps[c]) : (campOntem ? camps[campOntem] : c === "none" ? null : camps[c]);
        return { l, i, c, cost: cost * base, rev: rev * base, clk: Math.round(clk * base), un: Math.round(un * base), f7, st: statusHoje ? st : (st === "EMPTY" || st === "PAUSED" ? "ACTIVE" : st === "IDLE" ? "ACTIVE" : st), camp };
    });
    const payloadDe = (dias: number, statusHoje: boolean) => {
        const ads = fazAds(statusHoje).map(a => {
            const k = dias === 30 ? 1 : dias === 15 ? 0.5 : dias === 7 ? 0.25 : 0.04;
            const fr = dias === 30 ? 1 : a.f7; // receita 7d/15d/ontem segue o fator de tendência
            const parado = a.c === "none" && dias < 30; // saiu da campanha: não gasta mais
            const metrics = parado ? { clicks: 0, cost: 0, units: 0, revenue: 0 } : (() => {
                const cost = +(a.cost * k).toFixed(2), revenue = +(a.rev * k * fr).toFixed(2), clicks = Math.max(0, Math.round(a.clk * k)), units = Math.round(a.un * k * fr);
                return { clicks, cost, units, revenue };
            })();
            return { item_id: a.l.item_id, mlb_id: a.l.item_id, title: a.l.title.slice(0, 42), status: a.st, campaign_id: a.camp ? a.camp.id : "", campaign_name: a.camp ? a.camp.name : "", metrics };
        });
        const campaigns = Object.values(camps).map((c: any) => {
            const mine = ads.filter(a => a.campaign_id === c.id);
            const s = (k: string) => +mine.reduce((t, a: any) => t + a.metrics[k], 0).toFixed(2);
            const cost = s("cost"), revenue = s("revenue"), clicks = s("clicks"), units = s("units");
            return { ...c, roas_target: statusHoje || c.name !== "Crescimento (Curva B)" ? c.roas_target : 7, budget: statusHoje || c.name !== "Rentabilidade (Curva A)" ? c.budget : 70,
                metrics: { clicks, cost, units, revenue } };
        });
        const tot = (arr: any[]) => arr.reduce((t, x) => ({ cost: t.cost + x.metrics.cost, revenue: t.revenue + x.metrics.revenue, units: t.units + x.metrics.units, clicks: t.clicks + x.metrics.clicks, impressions: 0 }), { cost: 0, revenue: 0, units: 0, clicks: 0, impressions: 0 });
        return { ads, campaigns, totals: { ads: tot(ads), campaigns: tot(campaigns) }, coverage: { cost_pct: 100, revenue_pct: 100 }, complete: true };
    };
    for (const [jan, dias] of janelas) {
        const p = payloadDe(dias, true);
        out.push(`insert into ads_agent_inbox (owner_id, janela, date_from, date_to, status, error, warnings, duration_ms, collected_at, payload) values (${q(owner)}, ${q(jan)}, ${q(addD(diaHoje, -dias))}, ${q(ontem)}, 'completo', null, ${J([AVISO])}, 1200, now(), ${J(p)});`);
    }
    const estOntem = montarEstado(payloadDe(1, false)), estHoje = montarEstado(payloadDe(1, true));
    out.push(`insert into ads_agent_estado (owner_id, dia, estado, dia_anterior, estado_anterior, atualizado_em) values (${q(owner)}, ${q(diaHoje)}, ${J(estHoje)}, ${q(ontem)}, ${J(estOntem)}, now());`);
    for (const m of diferencas(estOntem, estHoje))
        out.push(`insert into ads_agent_mudancas (owner_id, dia, dia_anterior, origem, tipo, entidade, entidade_id, nome, campanha, antes, depois) values (${q(owner)}, ${q(diaHoje)}, ${q(ontem)}, ${q(m.origem)}, ${q(m.tipo)}, ${q(m.entidade)}, ${q(m.entidade_id)}, ${q(m.nome)}, ${q(m.campanha)}, ${q(m.antes)}, ${q(m.depois)});`);
});
out.push("commit;");
console.log(out.join("\n"));
