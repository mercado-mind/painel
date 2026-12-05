/**
 * Relatórios do gestor e mensagens do cliente no grupo de WhatsApp da conta (só leitura).
 *
 * O número dedicado do painel (Evolution API, mesmo do diretório de grupos) está nos grupos dos clientes.
 * ml_tokens.whatsapp_group_jid liga a conta ao grupo. Daqui saem:
 * - o relatório que o gestor manda ao cliente (lado do gestor na aba Decisões);
 * - o que o cliente pediu ou combinou (contexto do estratégico).
 * Nada é enviado. Falha de rede ou configuração devolve null, sem derrubar o agente.
 * Quem é gestor: PUB_GESTOR_NOMES (nomes no WhatsApp, separados por vírgula; padrão "Luan").
 */
import { supabase } from "../../config/supabase";
import { evolutionDirectoryCfg, pickInstance } from "../whatsappGroupsDirectory";

export interface MsgGrupo { autor: string; texto: string; em: string; doGestor: boolean }

const textoDe = (m: any): string => String(
    m?.message?.conversation || m?.message?.extendedTextMessage?.text || m?.message?.imageMessage?.caption ||
    m?.message?.documentMessage?.caption || m?.message?.videoMessage?.caption || "",
).trim();

/** Normaliza os registros da Evolution (v1 ou v2) em mensagens com autor, texto e data. Pura, testável. */
export function normalizarMensagens(raw: any, nomesGestor: string[], desdeMs: number): MsgGrupo[] {
    const lista: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.messages?.records) ? raw.messages.records : Array.isArray(raw?.records) ? raw.records : Array.isArray(raw?.messages) ? raw.messages : [];
    const nomes = nomesGestor.map(n => n.toLowerCase()).filter(Boolean);
    return lista.map(m => {
        const ts = Number(m?.messageTimestamp || 0);
        const ms = ts > 1e12 ? ts : ts * 1000;
        const autor = String(m?.pushName || m?.key?.participant || "").trim();
        return { autor, texto: textoDe(m), em: ms ? new Date(ms).toISOString() : "", doGestor: nomes.some(n => autor.toLowerCase().includes(n)) };
    }).filter(m => m.texto && m.em && new Date(m.em).getTime() >= desdeMs)
        .sort((a, b) => a.em.localeCompare(b.em));
}

/** Relatório do gestor: as mensagens dele com corpo de relatório (mais de 120 caracteres), as mais recentes primeiro. */
export function relatorioDoGestor(msgs: MsgGrupo[]): MsgGrupo[] {
    return msgs.filter(m => m.doGestor && m.texto.length > 120).reverse().slice(0, 3);
}

export async function mensagensDoGrupo(ownerId: string, dias = 14): Promise<MsgGrupo[] | null> {
    const cfg = evolutionDirectoryCfg();
    if (!cfg) return null;
    const { data } = await supabase.from("ml_tokens").select("whatsapp_group_jid").eq("owner_id", ownerId).not("whatsapp_group_jid", "is", null).limit(1).maybeSingle();
    const jid = data?.whatsapp_group_jid ? String(data.whatsapp_group_jid) : "";
    if (!jid) return null;
    try {
        const h = { apikey: cfg.key, "Content-Type": "application/json" };
        const inst = await fetch(`${cfg.url}/instance/fetchInstances`, { headers: h, signal: AbortSignal.timeout(15_000) }).then(r => r.json());
        // Os grupos dos clientes ficam na instância de grupos (a mesma das trilhas do SDR).
        const instance = pickInstance(cfg.instance || (process.env.SDR_GRUPOS_INSTANCE || "MM GROUPS").trim(), inst);
        if (!instance) return null;
        const r = await fetch(`${cfg.url}/chat/findMessages/${encodeURIComponent(instance)}`, {
            method: "POST", headers: h, signal: AbortSignal.timeout(20_000),
            body: JSON.stringify({ where: { key: { remoteJid: jid } }, limit: 300 }),
        });
        if (!r.ok) return null;
        const nomes = (process.env.PUB_GESTOR_NOMES || "Luan").split(",").map(s => s.trim());
        return normalizarMensagens(await r.json(), nomes, Date.now() - dias * 86400_000);
    } catch { return null; }
}
