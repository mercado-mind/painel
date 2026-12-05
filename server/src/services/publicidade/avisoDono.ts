/**
 * Aviso no WhatsApp para o dono da agência, pelo número de grupos (Evolution, instância MM GROUPS).
 * TRAVA: só envia para números privados listados em PUB_AVISO_NUMEROS (55 + DDD + número). Nunca para grupo,
 * nunca para cliente: qualquer destino fora da lista, ou com cara de grupo (@g.us), é recusado no código.
 */
import { supabase } from "../../config/supabase";
import { enviarTexto, evoCfg } from "../sdrEvolution";
import { evolutionDirectoryCfg, pickInstance } from "../whatsappGroupsDirectory";
import { instanciaPublicidade } from "./whatsappGestor";
import { AGENTE_SLUG, MONITOR_SLUG } from "./agenteDeps";
import { RELATORIO_SLUG } from "./orquestracao";
import { proximaDataSazonal } from "./leituraConta";

export function destinosPermitidos(env: NodeJS.ProcessEnv = process.env): string[] {
    return String(env.PUB_AVISO_NUMEROS || "").split(",").map(x => x.replace(/\D/g, "")).filter(x => /^55\d{10,11}$/.test(x));
}

/** Só número privado da lista. Pura, testável. */
export function destinoValido(numero: string, permitidos: string[]): boolean {
    const n = String(numero || "");
    if (/@|g\.us|-/i.test(n)) return false;
    const d = n.replace(/\D/g, "");
    return /^55\d{10,11}$/.test(d) && permitidos.includes(d);
}

/** Só a instância da Publicidade, e só conectada: desconectada, não envia (nunca troca por outra). */
async function instancia(): Promise<string | null> {
    const cfg = evolutionDirectoryCfg();
    if (!cfg) return null;
    const inst: any[] = await fetch(`${cfg.url}/instance/fetchInstances`, { headers: { apikey: cfg.key }, signal: AbortSignal.timeout(15_000) }).then(r => r.json()).catch(() => []);
    const nome = pickInstance(instanciaPublicidade(), inst);
    const i = (Array.isArray(inst) ? inst : []).find(x => String(x?.name ?? x?.instance?.instanceName ?? x?.instanceName ?? "") === nome);
    const estado = String(i?.connectionStatus ?? i?.instance?.status ?? i?.status ?? "");
    return nome && /open|connected/i.test(estado) ? nome : null;
}

/** Envia o texto para todos os números permitidos. */
export async function avisarDono(texto: string): Promise<{ enviados: number; falhas: string[] }> {
    const permitidos = destinosPermitidos(), out = { enviados: 0, falhas: [] as string[] };
    if (!permitidos.length) return { enviados: 0, falhas: ["PUB_AVISO_NUMEROS vazio"] };
    const inst = await instancia(), cfg = evoCfg();
    if (!inst || !cfg) return { enviados: 0, falhas: [`instância da Publicidade (${instanciaPublicidade()}) desconectada ou não encontrada: nada enviado`] };
    for (const n of permitidos) {
        if (!destinoValido(n, permitidos)) { out.falhas.push(`destino recusado: ${n}`); continue; }
        const r = await enviarTexto(inst, n, texto, cfg, fetch, 1200);
        if (r.ok) out.enviados++; else out.falhas.push(r.error || "falha");
    }
    return out;
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** Resumo da rodada do dia, em poucas linhas. */
export async function resumoDoDia(dia: string): Promise<string> {
    const desde = new Date(`${dia}T00:00:00-03:00`).toISOString();
    const [runs, decs, mon, rels] = await Promise.all([
        supabase.from("agent_runs").select("status,entrada->>cliente,usage").eq("agent_slug", AGENTE_SLUG).gte("iniciado_em", desde),
        supabase.from("ads_agent_decisoes").select("acao,owner_id").eq("dia", dia).eq("status", "registrada"),
        supabase.from("agent_runs").select("saida").eq("agent_slug", MONITOR_SLUG).eq("entrada->>dia", dia).order("iniciado_em", { ascending: false }).limit(1),
        supabase.from("agent_runs").select("status").eq("agent_slug", RELATORIO_SLUG).gte("iniciado_em", desde),
    ]);
    const rs = (runs.data || []) as any[];
    const ok = rs.filter(r => r.status === "concluido").length, falhas = rs.filter(r => r.status === "erro").length;
    const usd = rs.reduce((t, r) => t + Number(r.usage?.usd || 0), 0);
    const ds = (decs.data || []) as any[];
    const MUDA = new Set(["mover_campanha", "subir_roas_objetivo", "descer_roas_objetivo", "ajustar_orcamento", "pausar", "desligar_visibilidade"]);
    const TAREFA = new Set(["abrir_tarefa_conversao", "abrir_tarefa_revisao", "aviso_reposicao"]);
    const porConta = ((mon.data?.[0]?.saida as any)?.por_conta || []) as any[];
    const graves = porConta.flatMap(c => (c.alertas || []).filter((a: any) => a.grave).map((a: any) => ({ ...a, cliente: c.cliente })));
    const contasGraves = [...new Set(graves.map(a => String(a.cliente || "")).filter(Boolean))];
    const relOk = (rels.data || []).filter((r: any) => r.status === "concluido").length;
    const saz = proximaDataSazonal(dia, 30);
    const linhas = [
        `*Publicidade · ${dia.split("-").reverse().join("/")}*`,
        ok || falhas ? `Rodada: ${ok} conta(s) analisada(s)${falhas ? `, ${falhas} com falha` : ""}.` : "Rodada: nenhuma análise completa hoje (só o monitor).",
        ds.length ? `Decisões para avaliar: *${ds.length}* (${ds.filter(d => MUDA.has(d.acao)).length} mudanças no Ads, ${ds.filter(d => TAREFA.has(d.acao)).length} tarefas).` : "",
        graves.length ? `Alertas graves do monitor: *${graves.length}*${contasGraves.length ? ` (${contasGraves.slice(0, 4).join(", ")})` : ""}.` : "Nenhum alerta grave do monitor.",
        relOk ? `Relatórios para aprovar: ${relOk}.` : "",
        saz ? `${saz.nome} em ${saz.dias} dias.` : "",
        usd ? `Custo de IA: US$ ${usd.toFixed(2)}.` : "",
        "Painel: https://painel.mercadomind.com.br/publicidade/agente?aba=decisoes",
    ].filter(Boolean);
    return linhas.join("\n");
}

/**
 * Diagnóstico (só leitura): instâncias da Evolution com nome, perfil, número, status e quantos grupos de clientes
 * do painel cada uma enxerga. Para escolher o número da Publicidade sem misturar com o SDR.
 */
export async function diagnosticoInstancias(): Promise<any[]> {
    const cfg = evolutionDirectoryCfg();
    if (!cfg) return [];
    const h = { apikey: cfg.key };
    const lista: any[] = await fetch(`${cfg.url}/instance/fetchInstances`, { headers: h, signal: AbortSignal.timeout(15_000) }).then(r => r.json()).catch(() => []);
    const { data: toks } = await supabase.from("ml_tokens").select("whatsapp_group_jid").not("whatsapp_group_jid", "is", null);
    const jids = new Set((toks || []).map(t => String(t.whatsapp_group_jid)));
    const out: any[] = [];
    for (const i of Array.isArray(lista) ? lista : []) {
        const nome = String(i?.name ?? i?.instance?.instanceName ?? i?.instanceName ?? "");
        const estado = String(i?.connectionStatus ?? i?.instance?.status ?? i?.status ?? "");
        const numero = String(i?.ownerJid ?? i?.instance?.owner ?? i?.owner ?? "").replace(/@.*/, "");
        let grupos = 0, deClientes = 0;
        if (nome && /open|connected/i.test(estado)) {
            const gs: any = await fetch(`${cfg.url}/group/fetchAllGroups/${encodeURIComponent(nome)}?getParticipants=false`, { headers: h, signal: AbortSignal.timeout(30_000) }).then(r => r.json()).catch(() => []);
            const arr = Array.isArray(gs) ? gs : [];
            grupos = arr.length; deClientes = arr.filter((g: any) => jids.has(String(g?.id || g?.jid || ""))).length;
        }
        out.push({ instancia: nome, perfil: String(i?.profileName ?? i?.instance?.profileName ?? ""), numero: numero ? `…${numero.slice(-4)}` : "", estado, grupos, grupos_de_clientes: deClientes, de_clientes_no_painel: jids.size });
    }
    return out;
}
