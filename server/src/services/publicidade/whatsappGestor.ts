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

/**
 * Instância da Publicidade na Evolution: a do número que está nos grupos dos clientes (MM GROUPS).
 * Nunca cai para a instância do SDR/atendimento: PUB_EVO_INSTANCE, senão "MM GROUPS".
 */
export const instanciaPublicidade = (env: NodeJS.ProcessEnv = process.env) => (env.PUB_EVO_INSTANCE || "MM GROUPS").trim();

export interface MsgGrupo { autor: string; texto: string; em: string; doGestor: boolean; id?: string }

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
        return { autor, texto: textoDe(m), em: ms ? new Date(ms).toISOString() : "", doGestor: nomes.some(n => autor.toLowerCase().includes(n)), id: m?.key?.id ? String(m.key.id) : undefined };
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
        const instance = pickInstance(instanciaPublicidade(), inst);
        if (!instance) return null;
        const r = await fetch(`${cfg.url}/chat/findMessages/${encodeURIComponent(instance)}`, {
            method: "POST", headers: h, signal: AbortSignal.timeout(20_000),
            body: JSON.stringify({ where: { key: { remoteJid: jid } }, limit: 300 }),
        });
        if (!r.ok) return null;
        const nomes = (process.env.PUB_GESTOR_NOMES || "Luan").split(",").map(s => s.trim());
        const novas = normalizarMensagens(await r.json(), nomes, Date.now() - 90 * 86400_000);
        // Memória: cada mensagem lida fica guardada (o grupo pode apagar ou a Evolution pode não devolver as antigas).
        const linhas = novas.filter(m => m.id).map(m => ({ owner_id: ownerId, msg_id: m.id, grupo_jid: jid, autor: m.autor, texto: m.texto.slice(0, 4000), em: m.em, do_gestor: m.doGestor }));
        for (let i = 0; i < linhas.length; i += 200) await supabase.from("pub_grupo_mensagens").upsert(linhas.slice(i, i + 200), { onConflict: "owner_id,msg_id", ignoreDuplicates: true }).then(() => null, () => null);
        const desde = new Date(Date.now() - dias * 86400_000).toISOString();
        const { data: guardadas } = await supabase.from("pub_grupo_mensagens").select("msg_id,autor,texto,em,do_gestor").eq("owner_id", ownerId).gte("em", desde).order("em").limit(2000);
        if (guardadas?.length) return guardadas.map(g => ({ id: String(g.msg_id), autor: String(g.autor || ""), texto: String(g.texto || ""), em: new Date(g.em).toISOString(), doGestor: !!g.do_gestor }));
        return novas.filter(m => new Date(m.em).getTime() >= Date.now() - dias * 86400_000);
    } catch { return null; }
}

/** Lê o grupo de todas as contas e guarda as mensagens novas (todo dia, depois da coleta). Só leitura, nada é enviado. */
export async function atualizarGrupos(): Promise<{ contas: number; com_grupo: number; lidas: number; falhas: number }> {
    const { data } = await supabase.from("ml_tokens").select("owner_id").not("whatsapp_group_jid", "is", null);
    const owners = [...new Set((data || []).map(r => String(r.owner_id)))];
    const out = { contas: owners.length, com_grupo: 0, lidas: 0, falhas: 0 };
    for (const o of owners) {
        const m = await mensagensDoGrupo(o, 30).catch(() => null);
        if (m == null) out.falhas++; else { out.com_grupo++; out.lidas += m.length; }
    }
    return out;
}
