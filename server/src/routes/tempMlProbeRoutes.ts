// TEMPORÁRIO (teste pedido pelo Pedro em 03/11): verifica o que a API do Mercado Livre libera para a busca de mercado.
// Só leitura, token de aplicativo (client_credentials, não usa token de cliente). Será removido logo após o teste.
import { Router } from "express";
import { createHash } from "crypto";

const KEY_HASH = "678414df3799be70c626d507b6b37a4bf5ea4c9140cca33f8817f08e667fb73f";
const router = Router();
const ML = "https://api.mercadolibre.com";

async function call(path: string, token?: string) {
    const started = Date.now();
    try {
        const r = await fetch(`${ML}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        const text = await r.text();
        let body: any = null; try { body = JSON.parse(text); } catch { body = text.slice(0, 300); }
        return { status: r.status, ms: Date.now() - started, body };
    } catch (e: any) { return { status: 0, ms: Date.now() - started, body: String(e?.message || e) }; }
}

router.get("/", async (req, res) => {
    const key = String(req.query.k || "");
    if (createHash("sha256").update(key).digest("hex") !== KEY_HASH) return res.status(404).end();
    const q = String(req.query.q || "mesa de centro");
    const out: any = { q };
    // 1) token de aplicativo
    let appToken: string | undefined;
    try {
        const params = new URLSearchParams({ grant_type: "client_credentials", client_id: process.env.ML_CLIENT_ID || "", client_secret: process.env.ML_CLIENT_SECRET || "" });
        const r = await fetch(`${ML}/oauth/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: params });
        const j: any = await r.json().catch(() => ({}));
        appToken = j?.access_token;
        out.appToken = { status: r.status, ok: !!appToken, scope: j?.scope ?? null, error: j?.error ?? null, message: j?.message ?? null };
    } catch (e: any) { out.appToken = { status: 0, error: String(e?.message || e) }; }

    const qs = encodeURIComponent(q);
    // 2) busca por palavra-chave, com e sem token
    const searchNoToken = await call(`/sites/MLB/search?q=${qs}&limit=50`);
    const search = await call(`/sites/MLB/search?q=${qs}&limit=50`, appToken);
    const sum = (s: any) => ({
        status: s.status, ms: s.ms,
        total: s.body?.paging?.total ?? null, primaryResults: s.body?.paging?.primary_results ?? null, returned: Array.isArray(s.body?.results) ? s.body.results.length : null,
        error: s.status !== 200 ? (s.body?.message || s.body?.error || s.body) : null,
        filters: (s.body?.available_filters || []).map((f: any) => ({ id: f.id, values: (f.values || []).slice(0, 6).map((v: any) => `${v.id}:${v.results}`) })).slice(0, 25),
        firstResultKeys: s.body?.results?.[0] ? Object.keys(s.body.results[0]) : null,
        first5: (s.body?.results || []).slice(0, 5).map((r: any) => ({ id: r.id, title: r.title, price: r.price, sold_quantity: r.sold_quantity ?? null, catalog_product_id: r.catalog_product_id ?? null, logistic: r.shipping?.logistic_type ?? null, seller: r.seller?.nickname ?? r.seller?.id ?? null })),
    });
    out.searchWithoutToken = sum(searchNoToken);
    out.searchWithAppToken = sum(search);
    const page2 = await call(`/sites/MLB/search?q=${qs}&limit=50&offset=50`, appToken);
    out.searchPage2 = { status: page2.status, returned: Array.isArray(page2.body?.results) ? page2.body.results.length : null };

    // 3) categoria da palavra-chave e mais vendidos da categoria
    const disc = await call(`/sites/MLB/domain_discovery/search?q=${qs}&limit=3`, appToken);
    out.domainDiscovery = { status: disc.status, top: Array.isArray(disc.body) ? disc.body.map((d: any) => ({ category_id: d.category_id, category_name: d.category_name, domain_id: d.domain_id })) : disc.body };
    const cat = Array.isArray(disc.body) && disc.body[0]?.category_id;
    if (cat) {
        const hl = await call(`/highlights/MLB/category/${cat}`, appToken);
        out.highlights = { status: hl.status, error: hl.status !== 200 ? (hl.body?.message || hl.body) : null, count: hl.body?.content?.length ?? null, top: (hl.body?.content || []).slice(0, 20) };
        // nomes dos 5 primeiros
        const names: any[] = [];
        for (const c of (hl.body?.content || []).slice(0, 5)) {
            const p = c.type === "ITEM" ? await call(`/items/${c.id}`, appToken) : c.type === "USER_PRODUCT" ? await call(`/user-products/${c.id}`, appToken) : await call(`/products/${c.id}`, appToken);
            names.push({ id: c.id, type: c.type, status: p.status, name: p.body?.name || p.body?.title || null, price: p.body?.price ?? p.body?.buy_box_winner?.price ?? null, sold_quantity: p.body?.sold_quantity ?? null });
        }
        out.highlightsNames = names;
    }

    // 4) detalhe em lote: o campo de vendas aparece?
    const ids = (search.body?.results || []).slice(0, 5).map((r: any) => r.id).join(",");
    if (ids) {
        const bulk = await call(`/items/bulk?ids=${ids}`, appToken);
        const bodies = Array.isArray(bulk.body) ? bulk.body.map((b: any) => b.body || b) : [];
        out.itemsBulk = { status: bulk.status, error: bulk.status !== 200 ? bulk.body : null, soldQuantity: bodies.map((b: any) => ({ id: b?.id, sold_quantity: b?.sold_quantity ?? null, date_created: b?.date_created ?? null })) };
        const old = await call(`/items?ids=${ids}`, appToken);
        out.itemsMultigetOld = { status: old.status };
    }
    return res.json(out);
});

export default router;
