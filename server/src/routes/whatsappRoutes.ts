import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { supabase } from "../config/supabase";
import { GROUP_JID, evolutionDirectoryCfg, listWhatsappGroups } from "../services/whatsappGroupsDirectory";

/** Grupo de WhatsApp de cada cliente (aba Clientes). Só o time vê e altera. */
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => {
    const user = (req as AuthenticatedRequest).user;
    return user?.isActive && (user.role === "funcionario" || user.role === "admin") ? next() : res.status(403).json({ error: "Acesso exclusivo para o time" });
});

/** Grupos do número dedicado, com a conta já ligada a cada um. */
router.get("/groups", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!evolutionDirectoryCfg()) return res.json({ configured: false, groups: [] });
    try {
        const { groups } = await listWhatsappGroups(req.query.fresh === "1");
        const { data: links } = await supabase.from("ml_tokens").select("client_name, whatsapp_group_jid").not("whatsapp_group_jid", "is", null);
        const byJid = new Map<string, string[]>();
        for (const l of links || []) byJid.set(l.whatsapp_group_jid, [...(byJid.get(l.whatsapp_group_jid) || []), l.client_name || "Sem nome"]);
        return res.json({ configured: true, groups: groups.map((g) => ({ ...g, clients: byJid.get(g.jid) || [] })) });
    } catch (error: any) {
        console.error("[WhatsApp] Falha ao listar grupos:", error?.message || error);
        return res.status(error?.status || 502).json({ error: error?.status ? error.message : "Não foi possível listar os grupos do WhatsApp agora." });
    }
});

/** Liga (ou desliga, com jid null) o grupo de um cliente. */
router.put("/client-group", async (req, res) => {
    const ownerId = String(req.body?.owner_id || "").trim();
    const jid = req.body?.jid == null || req.body?.jid === "" ? null : String(req.body.jid).trim();
    if (!ownerId) return res.status(400).json({ error: "owner_id é obrigatório." });
    if (jid && !GROUP_JID.test(jid)) return res.status(400).json({ error: "ID de grupo inválido (formato 120363...@g.us)." });
    let name: string | null = null;
    if (jid) {
        if (evolutionDirectoryCfg()) {
            try {
                const { groups } = await listWhatsappGroups(true);
                const g = groups.find((x) => x.jid === jid);
                if (!g) return res.status(400).json({ error: "O número da Mercado Mind não está nesse grupo." });
                name = g.name;
            } catch (error: any) {
                return res.status(502).json({ error: "Não foi possível conferir o grupo no WhatsApp agora. Tente de novo." });
            }
        } else {
            name = req.body?.name ? String(req.body.name).trim().slice(0, 200) : null;
        }
    }
    const { data, error } = await supabase.from("ml_tokens").update({ whatsapp_group_jid: jid, whatsapp_group_name: name }).eq("owner_id", ownerId).select("owner_id");
    if (error) {
        console.error("[WhatsApp] Falha ao salvar grupo do cliente:", error.message);
        return res.status(500).json({ error: "Não foi possível salvar o grupo." });
    }
    if (!data?.length) return res.status(404).json({ error: "Cliente não encontrado." });
    console.log(`[WhatsApp] Grupo do cliente ${ownerId} ${jid ? "ligado" : "removido"} por ${(req as AuthenticatedRequest).user?.email || "?"}`);
    return res.json({ ok: true, whatsapp_group_jid: jid, whatsapp_group_name: name });
});

export default router;
