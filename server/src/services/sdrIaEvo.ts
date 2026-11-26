/**
 * IA de atendimento pelo Evolution (26/11). Roda no worker, disparada pelo webhook (8 s depois da última mensagem do lead)
 * e, como rede de segurança, pela rotina de 15 min (pega quem escreveu fora do horário ou se um aviso se perdeu).
 * Mesmas travas da IA pelo DataCrazy: escopo "teste", horário da aba IA, tag Não contatar, teto de tokens, até 10 respostas por lead,
 * e para quando um humano assume a conversa. Plano B: se o Evolution falhar, responde pelo DataCrazy (canal oficial).
 * O histórico dessas conversas fica no painel (sdr_wa_messages).
 */
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "./comercialData";
import { sendConversationText, parseSlot } from "./sdrAgenda";
import { PRICES, sdrApiKey } from "./sdrRobot";
import { phoneKey } from "./comercialSync";
import { SDR_IA_CFG_KEY, SDR_IA_USO_KEY, IA_CFG_PADRAO, cleanIaCfg, dentroDoHorario, respostasFixas, turnoSimulado, faturamentoDoQuiz, type IaCfg, type Msg } from "./sdrIa";
import { SDR_IA_LOG_KEY, MAX_RESPOSTAS, HUMANO_MS, norm, bloqueadoPorTag, marcarLigacao, type IaLog } from "./sdrIaRunner";
import { enviarTexto, instanciaConectada, sdrInstance, evoCfg } from "./sdrEvolution";

const ESTADO_KEY = "sdr_ia_evo_estado";
const JANELA_MS = 23 * 3600_000;
export type WaRow = { id: string; phone_key: string; phone?: string | null; lead_id: string | null; from_me: boolean; source: string; body: string; at: string; push_name?: string | null };
type Estado = Record<string, { ate: string; n: number; parou?: boolean }>;

/**
 * Responder agora? Só quando o lead foi o último a falar, há menos de 23 h, e nenhum humano assumiu.
 * "Humano assumiu" = alguém do time escreveu pelo app (não a IA) DEPOIS de o lead já ter falado com a gente nas 24 h anteriores
 * e há menos de 3 h. Template do DataCrazy (1º contato, cadência) chega antes de o lead responder, então não conta como humano.
 */
export function decidir(msgs: WaRow[], now: number, escopoTeste: boolean): { ok: boolean; ultima?: WaRow; motivo?: string } {
  const ord = [...msgs].sort((a, b) => a.at.localeCompare(b.at));
  const ultima = ord.at(-1);
  if (!ultima || ultima.from_me) return { ok: false, motivo: "o último a falar não foi o lead" };
  const at = Date.parse(ultima.at);
  if (now - at > JANELA_MS) return { ok: false, motivo: "mensagem com mais de 23 h" };
  if (!escopoTeste) {
    const humano = ord.some((m, i) => m.from_me && m.source === "whatsapp" && now - Date.parse(m.at) < HUMANO_MS
      && ord.slice(0, i).some((p) => !p.from_me && Date.parse(m.at) - Date.parse(p.at) < 24 * 3600_000));
    if (humano) return { ok: false, motivo: "alguém do time respondeu pelo app há menos de 3 h" };
  }
  return { ok: true, ultima };
}

/** Histórico para a IA: as últimas 12 mensagens com texto (o lead e o nosso número). */
export const historico = (msgs: WaRow[]): Msg[] =>
  [...msgs].sort((a, b) => a.at.localeCompare(b.at)).filter((m) => m.body.trim()).slice(-12).map((m) => ({ de: m.from_me ? "ia" : "lead", texto: m.body }));

async function gravarSaida(row: Omit<WaRow, "push_name"> & { instance: string }) {
  await supabase.from("sdr_wa_messages").upsert(row, { onConflict: "id" });
}

/** Responde um telefone (job "sdr-evo"). */
export async function runSdrIaEvo(pkRaw: string, now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const pk = phoneKey(pkRaw);
  if (!pk) return { ok: false, summary: "telefone inválido" };
  const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
  if (!cfg.ativa || cfg.canal !== "evolution") return { ok: true, summary: "IA pelo Evolution desligada" };
  if (!dentroDoHorario(cfg, now)) return { ok: true, summary: "fora do horário da IA (responde na abertura)" };
  const instance = sdrInstance();
  if (!instance || !evoCfg()) return { ok: false, summary: "Evolution não configurado no worker" };
  const testes = new Set(cfg.telefonesTeste.map((t) => phoneKey(t)).filter(Boolean) as string[]);
  if (cfg.escopo === "teste" && !testes.has(pk)) return { ok: true, summary: "fora do escopo de teste" };
  const apiKey = sdrApiKey();
  if (!apiKey) return { ok: false, summary: "sem chave da IA" };
  const dia = new Date(now - 3 * 3600_000).toISOString().slice(0, 10);
  let uso = await readCfg<{ dia: string; tokens: number; usd: number }>(SDR_IA_USO_KEY, { dia, tokens: 0, usd: 0 });
  if (uso.dia !== dia) uso = { dia, tokens: 0, usd: 0 };
  if (uso.tokens >= cfg.tetoTokensDia) return { ok: true, summary: "teto diário de tokens atingido" };

  const { data: rows } = await supabase.from("sdr_wa_messages").select("id, phone_key, phone, lead_id, from_me, source, body, at, push_name").eq("phone_key", pk).eq("instance", instance).order("at", { ascending: false }).limit(30);
  const msgs = (rows || []) as WaRow[];
  const d = decidir(msgs, now, cfg.escopo === "teste");
  if (!d.ok) return { ok: true, summary: d.motivo };
  const ultima = d.ultima;
  const estado = await readCfg<Estado>(ESTADO_KEY, {});
  const st = estado[pk] || { ate: "", n: 0 };
  if (st.ate >= ultima.at || st.parou || st.n >= MAX_RESPOSTAS) return { ok: true, summary: st.ate >= ultima.at ? "já respondida" : st.parou ? "lead pediu para parar" : "limite de respostas" };

  const { data: lead } = await supabase.from("crm_leads").select("id, name, tags, revenue").eq("phone_key", pk).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (lead && bloqueadoPorTag(lead.tags, cfg)) return { ok: true, summary: "tag que bloqueia" };
  if (!lead && cfg.escopo !== "teste") return { ok: true, summary: "telefone sem lead no CRM" }; // fora do teste, só fala com lead conhecido
  const corpo = msgs.filter((m) => !m.from_me && m.at > (st.ate || "")).map((m) => m.body).join("\n").trim() || ultima.body;
  if (corpo.length <= 40 && parseSlot(corpo, Date.parse(ultima.at))) return { ok: true, summary: "resposta de botão de horário (agenda trata)" };

  const wanted = process.env.SDR_IA_MODEL?.trim() || "claude-sonnet-5-5", model = wanted in PRICES ? wanted : "claude-sonnet-5-5";
  const t = await turnoSimulado(historico(msgs), apiKey, model, PRICES[model], now, cfg, faturamentoDoQuiz(lead?.revenue));
  const resposta = t.ligacaoInvalida ? respostasFixas(cfg).horarioInvalido : t.resposta;
  uso = { dia, tokens: uso.tokens + t.tokens, usd: Math.round((uso.usd + t.usd) * 1e6) / 1e6 };
  await writeCfg(SDR_IA_USO_KEY, uso);

  // Envio: Evolution; se a instância caiu ou o envio falhou, plano B pelo DataCrazy (conversa do lead no CRM).
  let canal: "evolution" | "datacrazy" = "evolution", erro: string | null = null;
  let out = (await instanciaConectada(instance)) ? await enviarTexto(instance, ultima.phone || ultima.phone_key, resposta) : { ok: false, error: "instância desconectada" };
  if (!out.ok && lead) {
    const { data: conv } = await supabase.from("crm_conversations").select("id").eq("lead_id", lead.id).order("last_message_at", { ascending: false }).limit(1).maybeSingle();
    if (conv?.id) {
      try { const r = await sendConversationText(String(conv.id), lead.id, resposta); out = { ok: r.ok, error: r.error }; canal = "datacrazy"; } catch (e: any) { out = { ok: false, error: String(e?.message || e).slice(0, 120) }; }
    }
  }
  if (!out.ok) erro = String(out.error || "falha no envio").slice(0, 160);
  else await gravarSaida({ id: (out as any).id || `ia-${pk}-${now}`, instance, phone_key: pk, phone: ultima.phone ?? null, lead_id: lead?.id ?? null, from_me: true, source: canal === "evolution" ? "ia" : "ia_datacrazy", body: resposta, at: new Date(now).toISOString() });

  let ligacaoTxt: string | null = null;
  if (out.ok && lead && t.ligacao && !t.ligacaoInvalida && await marcarLigacao(lead, t.ligacao, corpo, now)) ligacaoTxt = t.ligacao.label;
  // Não tenta de novo a mesma mensagem (gastaria token a cada rodada); a próxima mensagem do lead abre outra tentativa.
  estado[pk] = { ate: ultima.at, n: st.n + (out.ok ? 1 : 0), parou: t.intencao === "sem_interesse" ? true : undefined };
  await writeCfg(ESTADO_KEY, estado);
  const log: IaLog = { at: new Date(now).toISOString(), leadId: lead?.id ?? `tel:${pk.slice(-4)}`, nome: lead?.name || ultima.push_name || "Teste", lead: corpo.slice(0, 300), ia: resposta, bloqueada: t.bloqueada, motivos: canal === "datacrazy" ? [...t.motivos, "enviada pelo DataCrazy (plano B)"] : t.motivos, intencao: t.intencao, ligacao: ligacaoTxt, ...(erro ? { erro } : {}) };
  await writeCfg(SDR_IA_LOG_KEY, [...(await readCfg<IaLog[]>(SDR_IA_LOG_KEY, [])), log].slice(-100));
  return { ok: out.ok, summary: out.ok ? `respondida pelo ${canal === "evolution" ? "Evolution" : "DataCrazy (plano B)"}` : `não enviada: ${erro}` };
}

/** Rede de segurança (rotina de 15 min, canal Evolution): telefones cujo lead falou por último nas últimas 23 h e ainda não teve resposta. */
export async function varrerPendentes(now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const instance = sdrInstance();
  if (!instance) return { ok: true, summary: "Evolution não configurado" };
  const { data } = await supabase.from("sdr_wa_messages").select("phone_key, from_me, at").eq("instance", instance).gte("at", new Date(now - JANELA_MS).toISOString()).order("at", { ascending: false }).limit(500);
  const ultimo = new Map<string, boolean>();
  for (const r of (data || []) as { phone_key: string; from_me: boolean }[]) if (!ultimo.has(r.phone_key)) ultimo.set(r.phone_key, r.from_me);
  const pend = [...ultimo].filter(([, fromMe]) => !fromMe).map(([pk]) => pk).slice(0, 5);
  const res: string[] = [];
  for (const pk of pend) res.push((await runSdrIaEvo(pk, now)).summary);
  return { ok: true, summary: pend.length ? `${pend.length} pendente(s): ${res.join(" · ")}` : "nenhuma conversa esperando" };
}
