/**
 * Worker da IA de qualificação (só roda com a IA ATIVA no painel). A cada minuto olha as conversas mais recentes do WhatsApp,
 * responde o lead que está esperando, marca/remarca a ligação na Agenda e guarda um registro para auditoria.
 * Regras: escopo "teste" só atende os telefones de teste; não entra se um humano falou na conversa nas últimas 3 h; máx. 10 respostas por lead.
 */
import { supabase } from "../config/supabase";
import { dcGet, listOf, phoneKey, messageRow, COEX_INSTANCE_ID } from "./comercialSync";
import { readCfg, writeCfg } from "./comercialData";
import { sendConversationText, parseSlot } from "./sdrAgenda";
import { bumpPulse } from "./sdrLead";
import { formRevenue } from "./comercialSdr";
import { PRICES, sdrApiKey } from "./sdrRobot";
import { SDR_IA_CFG_KEY, SDR_IA_USO_KEY, IA_CFG_PADRAO, cleanIaCfg, dentroDoHorario, respostasFixas, turnoSimulado, faturamentoDoQuiz, type IaCfg, type Msg } from "./sdrIa";

export const SDR_IA_LOG_KEY = "sdr_ia_log", SDR_IA_DIAG_KEY = "sdr_ia_diag";
const ESTADO_KEY = "sdr_ia_estado";
export type IaLog = { at: string; leadId: string; nome: string; lead: string; ia: string; bloqueada: boolean; motivos: string[]; intencao: string; ligacao?: string | null; erro?: string };
type Estado = Record<string, { ate: string; n: number; parou?: boolean; enviados?: string[] }>;
export const norm = (t: unknown) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
const LEMBRETE = /eu te ligo|te ligando agora/i;
/** Tags que tiram o lead da IA. "Presencial 100k+" só bloqueia com o diagnóstico presencial ligado (desligado em 26/11). */
export function bloqueadoPorTag(tags: unknown, cfg: Pick<IaCfg, "presencialAtivo">): boolean {
  const bloqueia = cfg.presencialAtivo ? ["não contatar", "presencial 100k+"] : ["não contatar"];
  return (Array.isArray(tags) ? tags : []).some((t: any) => bloqueia.includes(String(t?.name ?? t).toLowerCase()));
}
export const MAX_RESPOSTAS = 10, HUMANO_MS = 3 * 3600_000;

/** Humano falou há pouco: mensagem de saída que não é automática, nem da própria IA, nem lembrete da agenda. */
export function humanoFalou(msgs: { m: any; r: any }[], enviados: string[], now: number): boolean {
  return msgs.some((x) => !x.r.inbound && !x.r.auto_msg && now - Date.parse(x.r.created_at) < HUMANO_MS && !enviados.includes(norm(x.m.body)) && !LEMBRETE.test(String(x.m.body ?? "")));
}

/** Marca (ou remarca) a ligação combinada pela IA na agenda. A anterior em aberto vira "remarcada". */
export async function marcarLigacao(lead: { id: string; name: string | null }, ligacao: { at: number; label: string }, corpo: string, now: number): Promise<boolean> {
  const novo = new Date(ligacao.at).toISOString();
  const { data: abertas } = await supabase.from("sdr_agenda").select("id, at, history").eq("lead_id", lead.id).eq("status", "agendada");
  for (const o of (abertas || []) as any[]) await supabase.from("sdr_agenda").update({ status: "remarcada", updated_at: new Date(now).toISOString(), history: [...(Array.isArray(o.history) ? o.history : []), { at: new Date(now).toISOString(), by: "IA", action: "substituída", from: o.at, to: novo }] }).eq("id", o.id);
  const { error } = await supabase.from("sdr_agenda").insert({ lead_id: lead.id, lead_name: lead.name, at: novo, source: "ia", note: `Combinado pela IA com o lead (${ligacao.label})`, approx: false, created_by: "IA", history: [{ at: new Date(now).toISOString(), by: "IA", action: abertas?.length ? "remarcada" : "criada", to: novo, note: `o lead disse: "${corpo.slice(0, 60)}"` }] });
  if (error) return false;
  await bumpPulse("agenda");
  return true;
}

export async function runSdrIa(now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
  if (!cfg.ativa) return { ok: true, summary: "IA inativa" };
  // Conversa pelo Evolution: quem responde na hora é o sdr-evo (webhook). Aqui só a rede de segurança: quem escreveu fora do horário ou cujo aviso se perdeu.
  // Se o número caiu (ou nunca conectou), nenhuma mensagem chega pelo Evolution: aí a IA volta a ler e responder pelo DataCrazy até reconectar.
  if (cfg.canal === "evolution") {
    if (!dentroDoHorario(cfg, now)) return { ok: true, summary: "IA inativa" };
    const { instanciaConectada, sdrInstance } = await import("./sdrEvolution");
    const inst = sdrInstance();
    const desde = await readCfg<{ at: number | null }>("sdr_evo_desconectado_desde", { at: null });
    if (inst && await instanciaConectada(inst)) {
      if (desde.at) await writeCfg("sdr_evo_desconectado_desde", { at: null });
      const { varrerPendentes } = await import("./sdrIaEvo"); return varrerPendentes(now);
    }
    // Só assume pelo DataCrazy se continuar desconectado na rodada seguinte (uma checagem que estourou o tempo não basta).
    if (!desde.at) { await writeCfg("sdr_evo_desconectado_desde", { at: now }); return { ok: true, summary: "Evolution não respondeu; confiro de novo na próxima rodada" }; }
    if (now - desde.at < 10 * 60_000) return { ok: true, summary: "Evolution desconectado há pouco; confiro de novo na próxima rodada" };
    console.warn("[SDR-IA] Evolution desconectado: respondendo pelo DataCrazy (plano B)");
  }
  if (!dentroDoHorario(cfg, now)) return { ok: true, summary: "IA inativa" }; // fora do horário configurado no painel: não lê o DataCrazy
  const key = process.env.DATACRAZY_API_KEY?.trim(), apiKey = sdrApiKey();
  if (!key || !apiKey) return { ok: false, summary: "sem chave do DataCrazy ou da IA" };
  const dia = new Date(now - 3 * 3600_000).toISOString().slice(0, 10);
  let uso = await readCfg<{ dia: string; tokens: number; usd: number }>(SDR_IA_USO_KEY, { dia, tokens: 0, usd: 0 });
  if (uso.dia !== dia) uso = { dia, tokens: 0, usd: 0 };
  if (uso.tokens >= cfg.tetoTokensDia) return { ok: true, summary: "teto diário de tokens atingido" };
  const estado = await readCfg<Estado>(ESTADO_KEY, {});
  const testes = new Set(cfg.telefonesTeste.map((t) => phoneKey(t)).filter(Boolean) as string[]);
  const wanted = process.env.SDR_IA_MODEL?.trim() || "claude-sonnet-5-5", model = wanted in PRICES ? wanted : "claude-sonnet-5-5";
  const convs = listOf(await dcGet("conversations", { take: "20", skip: "0", "filter[instances]": COEX_INSTANCE_ID }, key, now + 40_000));
  const logs: IaLog[] = [], diag: string[] = []; let respondidas = 0, lidas = 0;
  for (const c of convs) {
    if (lidas >= 8 || respondidas >= 3) break;
    const pk = phoneKey(c.contactPhone ?? c.contactId ?? c.contact?.phone ?? c.contact?.contactId ?? c.contact?.id);
    if (!pk || (cfg.escopo === "teste" && !testes.has(pk))) continue;
    lidas++;
    try {
      const raw = listOf(await dcGet(`conversations/${c.id}/messages`, { take: "20", skip: "0" }, key, now + 40_000));
      const msgs = raw.map((m: any) => ({ m, r: messageRow(m, String(c.id), null) })).filter((x: any) => x.r).sort((a: any, b: any) => a.r.created_at.localeCompare(b.r.created_at));
      const ultima = msgs.at(-1);
      if (!ultima || !ultima.r.inbound || ultima.r.auto_site) { diag.push(`${c.id}: o último a falar não foi o lead (${msgs.length} msgs)`); continue; } // só responde quando o lead é o último a falar
      const at = Date.parse(ultima.r.created_at);
      if (now - at > 23 * 3600_000 || now - at < 20_000) { diag.push(`${c.id}: mensagem fora da janela (${Math.round((now - at) / 1000)}s)`); continue; } // fora da janela de 24 h, ou ainda chegando
      // O lead da conversa é o que o DataCrazy aponta (c.leadId); o telefone pode ter vários leads (duplicados), então ele só serve de reserva.
      let lead: any = null;
      if (c.leadId) lead = (await supabase.from("crm_leads").select("id, name, tags, revenue, commercial").eq("id", String(c.leadId)).maybeSingle()).data;
      if (!lead) lead = (await supabase.from("crm_leads").select("id, name, tags, revenue, commercial").eq("phone_key", pk).order("created_at", { ascending: false }).limit(1).maybeSingle()).data;
      if (!lead) { diag.push(`${c.id}: lead não achado pelo telefone`); continue; }
      const st = estado[lead.id] || { ate: "", n: 0 };
      if (st.ate === ultima.r.created_at || st.parou || st.n >= MAX_RESPOSTAS) { diag.push(`${lead.name}: já tratada (${st.ate === ultima.r.created_at ? "mesma mensagem" : st.parou ? "parou" : "limite de respostas"})`); continue; }
      // Já respondida pelo Evolution (mensagem nossa depois da última do lead no painel): não responde de novo pelo DataCrazy.
      const { data: evo } = await supabase.from("sdr_wa_messages").select("from_me, at").eq("phone_key", pk).order("at", { ascending: false }).limit(1).maybeSingle();
      if (evo?.from_me && Date.parse(evo.at) >= Date.parse(ultima.r.created_at)) { diag.push(`${lead.name}: já respondida pelo Evolution`); continue; }
      if (bloqueadoPorTag(lead.tags, cfg)) { diag.push(`${lead.name}: tag que bloqueia`); continue; }
      if (cfg.escopo !== "teste" && humanoFalou(msgs, st.enviados || [], now)) { diag.push(`${lead.name}: humano ou fluxo falou há menos de 3 h`); continue; } // no escopo de teste a IA responde mesmo assim
      const corpo = String(ultima.m.body ?? "").trim();
      if (corpo.length <= 40 && parseSlot(corpo, at)) { diag.push(`${lead.name}: resposta de botão de horário (agenda trata)`); continue; } // botão de horário: quem trata é a agenda por botões
      const hist: Msg[] = msgs.slice(-12).filter((x: any) => String(x.m.body ?? "").trim()).map((x: any) => ({ de: x.r.inbound ? "lead" : "ia", texto: String(x.m.body) }));
      const t = await turnoSimulado(hist, apiKey, model, PRICES[model], now, cfg, faturamentoDoQuiz(formRevenue(lead) || lead.revenue));
      let resposta = t.resposta, ligacaoTxt: string | null = null;
      if (t.ligacaoInvalida) resposta = respostasFixas(cfg).horarioInvalido;
      const out = await sendConversationText(String(c.id), lead.id, resposta);
      uso = { dia, tokens: uso.tokens + t.tokens, usd: Math.round((uso.usd + t.usd) * 1e6) / 1e6 };
      if (!out.ok) { logs.push({ at: new Date(now).toISOString(), leadId: lead.id, nome: lead.name, lead: corpo.slice(0, 300), ia: resposta, bloqueada: t.bloqueada, motivos: t.motivos, intencao: t.intencao, erro: String(out.error || "falha").slice(0, 160) }); estado[lead.id] = { ...st, ate: ultima.r.created_at }; continue; } // não tenta de novo a mesma mensagem (gastaria token a cada minuto)
      if (t.ligacao && !t.ligacaoInvalida && await marcarLigacao(lead, t.ligacao, corpo, now)) ligacaoTxt = t.ligacao.label;
      estado[lead.id] = { ate: ultima.r.created_at, n: st.n + 1, enviados: [...(st.enviados || []), norm(resposta)].slice(-8), parou: t.intencao === "sem_interesse" ? true : undefined };
      logs.push({ at: new Date(now).toISOString(), leadId: lead.id, nome: lead.name, lead: corpo.slice(0, 300), ia: resposta, bloqueada: t.bloqueada, motivos: t.motivos, intencao: t.intencao, ligacao: ligacaoTxt });
      respondidas++;
    } catch (e: any) { diag.push(`${c.id}: ERRO ${String(e?.message || e).slice(0, 200)}`); console.error("[SDR-IA] erro:", e?.message || e); }
  }
  if (logs.length) { await writeCfg(SDR_IA_LOG_KEY, [...(await readCfg<IaLog[]>(SDR_IA_LOG_KEY, [])), ...logs].slice(-100)); }
  await writeCfg(ESTADO_KEY, estado); await writeCfg(SDR_IA_USO_KEY, uso);
  await writeCfg(SDR_IA_DIAG_KEY, { at: new Date(now).toISOString(), lidas, respondidas, motivos: diag.slice(0, 10) }).catch(() => undefined);
  return { ok: true, summary: `${lidas} conversas lidas · ${respondidas} respondidas` };
}
