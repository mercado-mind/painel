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
import { PRICES, sdrApiKey } from "./sdrRobot";
import { carregaContexto, montaContexto, motivoSilencio, papelDe, ehAudio, ehMidiaSemTexto, RESPOSTA_AUDIO, type MsgPapel } from "./sdrIaContexto";
import { RESPOSTA_POR_MOTIVO, SDR_IA_CFG_KEY, SDR_IA_USO_KEY, IA_CFG_PADRAO, cleanIaCfg, turnoSimulado, type IaCfg, type Msg } from "./sdrIa";

export const SDR_IA_LOG_KEY = "sdr_ia_log", SDR_IA_DIAG_KEY = "sdr_ia_diag", SDR_IA_DECISOES_KEY = "sdr_ia_decisoes";
/** Cada vez que a IA olhou uma mensagem de lead: respondeu ou ficou quieta (e por quê), com a conversa e o contexto que ela viu. */
export type Decisao = { at: string; leadId: string; nome: string; acao: "respondeu" | "silencio" | "erro"; motivo: string; lead: string; ia?: string; intencao?: string; ligacao?: string | null; bloqueada?: boolean; filtro?: string[]; tokens?: number; historico: MsgPapel[]; contexto?: string };
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Pausa antes de enviar, proporcional ao texto, para não responder em 1 segundo como robô. */
export const pausaDigitando = (texto: string) => Math.min(7000, 1500 + texto.length * 35);
const ESTADO_KEY = "sdr_ia_estado";
export type IaLog = { at: string; leadId: string; nome: string; lead: string; ia: string; bloqueada: boolean; motivos: string[]; intencao: string; ligacao?: string | null; erro?: string };
type Estado = Record<string, { ate: string; n: number; parou?: boolean; enviados?: string[]; sil?: string }>;
const norm = (t: unknown) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
const LEMBRETE = /eu te ligo|te ligando agora/i;
const BLOQUEIA = ["não contatar", "presencial 100k+"];
const MAX_RESPOSTAS = 10, HUMANO_MS = 3 * 3600_000;

/** Humano falou há pouco: mensagem de saída que não é automática, nem da própria IA, nem lembrete da agenda. */
export function humanoFalou(msgs: { m: any; r: any }[], enviados: string[], now: number): boolean {
  return msgs.some((x) => !x.r.inbound && !x.r.auto_msg && now - Date.parse(x.r.created_at) < HUMANO_MS && !enviados.includes(norm(x.m.body)) && !LEMBRETE.test(String(x.m.body ?? "")));
}

export async function runSdrIa(now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
  if (!cfg.ativa) return { ok: true, summary: "IA inativa" };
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
  const logs: IaLog[] = [], decisoes: Decisao[] = [], diag: string[] = []; let respondidas = 0, lidas = 0;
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
      if (c.leadId) lead = (await supabase.from("crm_leads").select("id, name, tags").eq("id", String(c.leadId)).maybeSingle()).data;
      if (!lead) lead = (await supabase.from("crm_leads").select("id, name, tags").eq("phone_key", pk).order("created_at", { ascending: false }).limit(1).maybeSingle()).data;
      if (!lead) { diag.push(`${c.id}: lead não achado pelo telefone`); continue; }
      const st = estado[lead.id] || { ate: "", n: 0 };
      if (st.ate === ultima.r.created_at || st.parou || st.n >= MAX_RESPOSTAS) { diag.push(`${lead.name}: já tratada (${st.ate === ultima.r.created_at ? "mesma mensagem" : st.parou ? "parou" : "limite de respostas"})`); continue; }
      const corpo = String(ultima.m.body ?? "").trim();
      const historico: MsgPapel[] = msgs.slice(-14).filter((x: any) => String(x.m.body ?? "").trim()).map((x: any) => ({ de: papelDe(x.r, String(x.m.body), st.enviados || [], norm), texto: String(x.m.body).slice(0, 600), at: x.r.created_at }));
      const nowIso = new Date(now).toISOString();
      // Ficar quieta: registra uma vez por mensagem do lead (o robô relê a mesma conversa a cada minuto).
      const quieta = (motivo: string) => { diag.push(`${lead.name}: ${motivo}`); if (st.sil !== ultima.r.created_at) { decisoes.push({ at: nowIso, leadId: lead.id, nome: lead.name, acao: "silencio", motivo, lead: corpo.slice(0, 300), historico }); estado[lead.id] = { ...st, sil: ultima.r.created_at }; } };
      if ((lead.tags || []).some((t: string) => BLOQUEIA.includes(String(t).toLowerCase()))) { quieta("tem etiqueta que bloqueia a IA"); continue; }
      if (cfg.escopo !== "teste" && humanoFalou(msgs, st.enviados || [], now)) { quieta("o Henrique ou um fluxo falou há menos de 3 h: a IA espera"); continue; } // no escopo de teste a IA responde mesmo assim
      if (!corpo && ehMidiaSemTexto(ultima.m)) { quieta("o lead mandou imagem/arquivo sem texto: deixa para o Henrique ver"); continue; }
      if (corpo.length <= 40 && parseSlot(corpo, at)) { quieta("resposta de botão de horário: quem trata é a agenda por botões"); continue; } // botão de horário: quem trata é a agenda por botões
      const ctx = await carregaContexto(lead.id, now);
      const sil = motivoSilencio({ ctx, texto: corpo, teste: cfg.escopo === "teste" });
      if (sil && !(sil.ignoravel && cfg.escopo === "teste")) { quieta(sil.motivo); continue; }
      const contexto = montaContexto(ctx, lead.name) + (sil ? `\n(Aviso do painel, ignorado só porque é teste: ${sil.motivo})` : "");
      if (!corpo && ehAudio(ultima.m)) {
        await dormir(pausaDigitando(RESPOSTA_AUDIO));
        const o = await sendConversationText(String(c.id), lead.id, RESPOSTA_AUDIO);
        estado[lead.id] = { ...st, ate: ultima.r.created_at, n: st.n + 1, enviados: [...(st.enviados || []), norm(RESPOSTA_AUDIO)].slice(-8) };
        decisoes.push({ at: nowIso, leadId: lead.id, nome: lead.name, acao: o.ok ? "respondeu" : "erro", motivo: o.ok ? "áudio do lead: pediu para escrever (a IA ainda não ouve áudio)" : String(o.error || "falha ao enviar").slice(0, 160), lead: "[áudio]", ia: RESPOSTA_AUDIO, historico, contexto });
        if (o.ok) respondidas++; continue;
      }
      const hist: Msg[] = historico.map((x) => ({ de: x.de === "lead" ? "lead" : "ia", texto: x.texto }));
      const t = await turnoSimulado(hist, apiKey, model, PRICES[model], now, contexto);
      let resposta = t.resposta, ligacaoTxt: string | null = null;
      if (t.ligacaoInvalida) resposta = t.respostaLigacao || RESPOSTA_POR_MOTIVO.formato;
      await dormir(pausaDigitando(resposta));
      const out = await sendConversationText(String(c.id), lead.id, resposta);
      uso = { dia, tokens: uso.tokens + t.tokens, usd: Math.round((uso.usd + t.usd) * 1e6) / 1e6 };
      if (!out.ok) { logs.push({ at: new Date(now).toISOString(), leadId: lead.id, nome: lead.name, lead: corpo.slice(0, 300), ia: resposta, bloqueada: t.bloqueada, motivos: t.motivos, intencao: t.intencao, erro: String(out.error || "falha").slice(0, 160) }); estado[lead.id] = { ...st, ate: ultima.r.created_at }; decisoes.push({ at: nowIso, leadId: lead.id, nome: lead.name, acao: "erro", motivo: String(out.error || "falha ao enviar").slice(0, 160), lead: corpo.slice(0, 300), ia: resposta, historico, contexto, tokens: t.tokens }); continue; } // não tenta de novo a mesma mensagem (gastaria token a cada minuto)
      if (t.ligacao && !t.ligacaoInvalida) {
        const novo = new Date(t.ligacao.at).toISOString();
        const { data: abertas } = await supabase.from("sdr_agenda").select("id, at, history").eq("lead_id", lead.id).eq("status", "agendada");
        for (const o of (abertas || []) as any[]) await supabase.from("sdr_agenda").update({ status: "remarcada", updated_at: new Date(now).toISOString(), history: [...(Array.isArray(o.history) ? o.history : []), { at: new Date(now).toISOString(), by: "IA", action: "substituída", from: o.at, to: novo }] }).eq("id", o.id);
        const { error } = await supabase.from("sdr_agenda").insert({ lead_id: lead.id, lead_name: lead.name, at: novo, source: "ia", note: `Combinado pela IA com o lead (${t.ligacao.label})`, approx: false, created_by: "IA", history: [{ at: new Date(now).toISOString(), by: "IA", action: abertas?.length ? "remarcada" : "criada", to: novo, note: `o lead disse: "${corpo.slice(0, 60)}"` }] });
        if (!error) { ligacaoTxt = t.ligacao.label; await bumpPulse("agenda"); }
      }
      estado[lead.id] = { ate: ultima.r.created_at, n: st.n + 1, enviados: [...(st.enviados || []), norm(resposta)].slice(-8), parou: t.intencao === "sem_interesse" ? true : undefined };
      logs.push({ at: new Date(now).toISOString(), leadId: lead.id, nome: lead.name, lead: corpo.slice(0, 300), ia: resposta, bloqueada: t.bloqueada, motivos: t.motivos, intencao: t.intencao, ligacao: ligacaoTxt });
      decisoes.push({ at: nowIso, leadId: lead.id, nome: lead.name, acao: "respondeu", motivo: t.origem === "regra" ? "respondeu por regra do código (sem IA)" : ligacaoTxt ? `respondeu e marcou ligação ${ligacaoTxt}` : "respondeu", lead: corpo.slice(0, 300), ia: resposta, intencao: t.intencao, ligacao: ligacaoTxt, bloqueada: t.bloqueada, filtro: t.motivos, tokens: t.tokens, historico, contexto });
      respondidas++;
    } catch (e: any) { diag.push(`${c.id}: ERRO ${String(e?.message || e).slice(0, 200)}`); console.error("[SDR-IA] erro:", e?.message || e); }
  }
  if (logs.length) { await writeCfg(SDR_IA_LOG_KEY, [...(await readCfg<IaLog[]>(SDR_IA_LOG_KEY, [])), ...logs].slice(-300)); }
  if (decisoes.length) { await writeCfg(SDR_IA_DECISOES_KEY, [...(await readCfg<Decisao[]>(SDR_IA_DECISOES_KEY, [])), ...decisoes].slice(-200)); }
  await writeCfg(ESTADO_KEY, estado); await writeCfg(SDR_IA_USO_KEY, uso);
  await writeCfg(SDR_IA_DIAG_KEY, { at: new Date(now).toISOString(), lidas, respondidas, motivos: diag.slice(0, 10) }).catch(() => undefined);
  return { ok: true, summary: `${lidas} conversas lidas · ${respondidas} respondidas` };
}
