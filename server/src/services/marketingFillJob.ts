import { marketingIncremental } from "./marketingIncremental";
import { ensureFunds, igAccount } from "./marketingFill";
import type { MarketingFillJob } from "../queues/marketingQueue";

/** Executa no worker do Railway uma busca pedida pela API (Meta Ads, Instagram, DataCrazy). */
export async function runMarketingFill(job: MarketingFillJob) {
    const period = job.since && job.until ? { since: job.since, until: job.until } : null;
    const force = !!job.force;
    switch (job.kind) {
        case "meta": return period && marketingIncremental.ensureMeta(period, force);
        case "instagram": return period && marketingIncremental.ensureInstagram(period, force);
        case "crm": return period && marketingIncremental.ensureCrm(period, force);
        case "funds": return ensureFunds(force);
        case "igaccount": {
            const token = process.env.ACESS_TOKEN_INST?.trim();
            if (!period || !token) return null;
            return igAccount(period, await marketingIncremental.instagramProfiles(token), force);
        }
    }
}
