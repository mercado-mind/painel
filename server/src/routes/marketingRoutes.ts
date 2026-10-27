import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";

const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));

const GRAPH_VERSION = "v24.0";
async function graph(path: string, token: string, params: Record<string, string> = {}) {
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error(data.error?.message || "Falha na Meta Graph API");
  return data;
}

async function collect(path: string, token: string, params: Record<string, string>, maxPages = 10): Promise<any[]> {
  const values: any[] = [];
  let after: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const result = await graph(path, token, { ...params, limit: "100", ...(after ? { after } : {}) });
    values.push(...(result.data || []));
    after = result.paging?.cursors?.after;
    if (!result.paging?.next || !after) break;
  }
  return values;
}

router.get("/overview", async (req, res) => {
  const token = process.env.INST_API_KEY_KAUE?.trim();
  if (!token) return res.status(503).json({ error: "INST_API_KEY_KAUE não configurada." });
  const days = Number(req.query.days || 30);
  if (![7, 30, 90].includes(days)) return res.status(400).json({ error: "Período inválido." });
  const now = new Date();
  const since = new Date(now);
  since.setUTCDate(since.getUTCDate() - days + 1);
  const begin = since.toISOString().slice(0, 10);
  const end = now.toISOString().slice(0, 10);
  const errors: string[] = [];
  const accounts: Array<{ id: string; name: string; currency: string; spend: number; leads: number }> = [];
  const ads: any[] = [];
  const instagram: any[] = [];

  const [accountsResult, pagesResult] = await Promise.allSettled([
    collect("me/adaccounts", token, { fields: "id,name,currency" }, 5),
    collect("me/accounts", token, { fields: "id,name,instagram_business_account{id,username}" }, 5),
  ]);
  if (accountsResult.status === "rejected") errors.push("Sem acesso às contas de anúncio: verifique ads_read e vínculo com a conta.");
  if (pagesResult.status === "rejected") errors.push("Sem acesso às páginas e Instagram: verifique as permissões e vínculos.");

  for (const account of accountsResult.status === "fulfilled" ? accountsResult.value : []) {
    try {
      const range = JSON.stringify({ since: begin, until: end });
      const [insights, accountAds] = await Promise.all([
        collect(`${account.id}/insights`, token, { fields: "spend,actions", time_range: range, level: "account" }, 2),
        collect(`${account.id}/ads`, token, { fields: "id,name,status,effective_status,campaign{name}", limit: "100" }, 10),
      ]);
      const spend = insights.reduce((sum, row) => sum + Number(row.spend || 0), 0);
      const leadTypes = new Set(["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"]);
      const leads = insights.flatMap((row) => row.actions || []).filter((action: any) => leadTypes.has(action.action_type)).reduce((sum: number, action: any) => sum + Number(action.value || 0), 0);
      accounts.push({ id: account.id, name: account.name, currency: account.currency || "BRL", spend, leads });
      ads.push(...accountAds.map((ad) => ({ id: ad.id, name: ad.name, account: account.name, status: ad.effective_status || ad.status, campaign: ad.campaign?.name || "—" })));
    } catch (error) {
      console.error("[Marketing] Falha conta de anúncios:", account.id, error instanceof Error ? error.message : error);
      errors.push(`Falha ao consultar conta ${account.name}.`);
    }
  }
  const seen = new Set<string>();
  for (const page of pagesResult.status === "fulfilled" ? pagesResult.value : []) {
    const ig = page.instagram_business_account;
    if (!ig?.id || seen.has(ig.id)) continue;
    seen.add(ig.id);
    try {
      const media = await collect(`${ig.id}/media`, token, { fields: "id,caption,media_type,timestamp,permalink,like_count,comments_count" }, 10);
      const posts = media.filter((post) => post.timestamp?.slice(0, 10) >= begin && post.timestamp?.slice(0, 10) <= end);
      instagram.push({ id: ig.id, username: ig.username || ig.id, posts: posts.map((post) => ({
        id: post.id, caption: post.caption || "", type: post.media_type, date: post.timestamp,
        permalink: post.permalink, likes: post.like_count || 0, comments: post.comments_count || 0,
      })) });
    } catch (error) {
      console.error("[Marketing] Falha Instagram:", ig.id, error instanceof Error ? error.message : error);
      errors.push(`Falha ao consultar @${ig.username || ig.id}.`);
    }
  }
  res.json({ accounts, ads, instagram, errors, period: days, complete: errors.length === 0 });
});

export default router;
