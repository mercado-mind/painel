/**
 * Visão geral do Marketing: números e séries por dia já salvos no banco,
 * montados para "bater o olho" (sem chamar API aqui).
 */
import { pickResult } from "./marketingIncremental";

type Day = string;
export type DailyMeta = { day: Day; spend: number; actions: Record<string, number> };
export type PostLite = { date: string; format?: string };
export type LeadLite = { createdAt: string };

export const daysOf = (since: Day, until: Day) => {
    const out: Day[] = [];
    for (let d = new Date(`${since}T12:00:00Z`); d.toISOString().slice(0, 10) <= until; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
    return out;
};
/** Dia em São Paulo de um timestamp ISO. */
const spDay = (iso: string) => new Date(Date.parse(iso) - 3 * 3_600_000).toISOString().slice(0, 10);
const r2 = (n: number) => Math.round(n * 100) / 100;
/** Período anterior com o mesmo número de dias. */
export function previousPeriod(since: Day, until: Day) {
    const n = daysOf(since, until).length;
    const end = new Date(`${since}T12:00:00Z`); end.setUTCDate(end.getUTCDate() - 1);
    const start = new Date(end); start.setUTCDate(start.getUTCDate() - (n - 1));
    return { since: start.toISOString().slice(0, 10), until: end.toISOString().slice(0, 10) };
}
const delta = (cur: number | null, prev: number | null) => (cur === null || prev === null || prev === 0 ? null : Math.round(((cur - prev) / prev) * 1000) / 10);

export function buildSummary(input: {
    since: Day; until: Day;
    meta: DailyMeta[]; metaPrev: DailyMeta[];
    leads: LeadLite[]; leadsPrev: LeadLite[];
    posts: PostLite[]; postsPrev: number;
    followers: { current: number | null; net: number | null; gainedByDay: Record<Day, number> | null };
    funds: { available: number | null; remainingLimit: number | null; currency: string | null } | null;
    bestCampaign?: { name: string; cpl: number } | null;
}) {
    const days = daysOf(input.since, input.until);
    const daily = days.map((day) => {
        const m = input.meta.filter((r) => r.day === day);
        const spend = r2(m.reduce((t, r) => t + Number(r.spend || 0), 0));
        const results = m.reduce((t, r) => t + pickResult(r.actions || {}).count, 0);
        const posts = input.posts.filter((p) => spDay(p.date) === day);
        const count = (f: string) => posts.filter((p) => (p.format || "foto") === f).length;
        return {
            day, spend, results, leads: input.leads.filter((l) => spDay(l.createdAt) === day).length,
            costPerResult: results ? r2(spend / results) : null,
            followersGained: input.followers.gainedByDay ? input.followers.gainedByDay[day] ?? null : null,
            reels: count("reels"), carrossel: count("carrossel"), foto: count("foto"), story: count("story"),
        };
    });
    const spend = r2(daily.reduce((t, d) => t + d.spend, 0));
    const spendPrev = r2(input.metaPrev.reduce((t, r) => t + Number(r.spend || 0), 0));
    const results = daily.reduce((t, d) => t + d.results, 0);
    const resultsPrev = input.metaPrev.reduce((t, r) => t + pickResult(r.actions || {}).count, 0);
    const leads = input.leads.length, leadsPrev = input.leadsPrev.length;
    const cpl = leads ? r2(spend / leads) : null, cplPrev = leadsPrev ? r2(spendPrev / leadsPrev) : null;
    const cpr = results ? r2(spend / results) : null, cprPrev = resultsPrev ? r2(spendPrev / resultsPrev) : null;
    const hasPrevMeta = input.metaPrev.length > 0;
    // Média dos últimos 7 dias com gasto, para estimar quando o saldo acaba.
    const recent = daily.filter((d) => d.spend > 0).slice(-7);
    const avgDaily = recent.length ? recent.reduce((t, d) => t + d.spend, 0) / recent.length : 0;
    const balance = input.funds?.available ?? null;
    const highlights: string[] = [];
    if (input.bestCampaign) highlights.push(`Melhor campanha por custo por lead: ${input.bestCampaign.name} (R$ ${input.bestCampaign.cpl.toFixed(2).replace(".", ",")}).`);
    if (balance !== null && avgDaily > 0) highlights.push(`No ritmo atual (≈ R$ ${Math.round(avgDaily)}/dia), o saldo dura cerca de ${Math.max(0, Math.floor(balance / avgDaily))} dias.`);
    else if (input.funds?.remainingLimit != null && avgDaily > 0) highlights.push(`No ritmo atual (≈ R$ ${Math.round(avgDaily)}/dia), o limite de gastos acaba em cerca de ${Math.max(0, Math.floor(input.funds.remainingLimit / avgDaily))} dias.`);
    const topDay = [...daily].sort((a, b) => b.leads - a.leads)[0];
    if (topDay && topDay.leads > 0 && highlights.length < 3) highlights.push(`Dia com mais leads: ${topDay.day.split("-").reverse().slice(0, 2).join("/")} (${topDay.leads}).`);
    return {
        since: input.since, until: input.until, daily,
        kpis: {
            spend: { value: spend, delta: hasPrevMeta ? delta(spend, spendPrev) : null },
            funds: input.funds,
            leads: { value: leads, delta: delta(leads, leadsPrev) },
            costPerLead: { value: cpl, delta: hasPrevMeta ? delta(cpl, cplPrev) : null },
            costPerResult: { value: cpr, results, delta: hasPrevMeta ? delta(cpr, cprPrev) : null },
            followers: { value: input.followers.current, net: input.followers.net },
            posts: { value: input.posts.length, delta: delta(input.posts.length, input.postsPrev) },
        },
        highlights: highlights.slice(0, 3),
    };
}
