/**
 * Peças comuns da IA de atendimento e a rotina de 15 min.
 * Desde 26/11 a IA conversa SÓ pelo Evolution (decisão do Kaue: um caminho só, na hora, menos erro). Quem responde na hora é o
 * sdr-evo (sdrIaEvo.ts, disparado pelo webhook). A rotina de 15 min não lê mais o DataCrazy: só pega, no próprio painel, quem
 * escreveu fora do horário da IA ou cujo aviso se perdeu. Número desconectado = IA quieta (o painel mostra em vermelho).
 */
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "./comercialData";
import { bumpPulse } from "./sdrLead";
import { SDR_IA_CFG_KEY, IA_CFG_PADRAO, cleanIaCfg, dentroDoHorario, type IaCfg } from "./sdrIa";

export const SDR_IA_LOG_KEY = "sdr_ia_log", SDR_IA_DIAG_KEY = "sdr_ia_diag";
export type IaLog = { at: string; leadId: string; nome: string; lead: string; ia: string; iaOriginal?: string; bloqueada: boolean; motivos: string[]; intencao: string; ligacao?: string | null; erro?: string };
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
export async function marcarLigacao(lead: { id: string; name: string | null }, ligacao: { at: number; label: string }, corpo: string, now: number, meet = false, link: string | null = null, eventId: string | null = null): Promise<boolean> {
  const novo = new Date(ligacao.at).toISOString();
  const { data: abertas } = await supabase.from("sdr_agenda").select("id, at, history").eq("lead_id", lead.id).eq("status", "agendada");
  for (const o of (abertas || []) as any[]) await supabase.from("sdr_agenda").update({ status: "remarcada", updated_at: new Date(now).toISOString(), history: [...(Array.isArray(o.history) ? o.history : []), { at: new Date(now).toISOString(), by: "IA", action: "substituída", from: o.at, to: novo }] }).eq("id", o.id);
  const { error } = await supabase.from("sdr_agenda").insert({ lead_id: lead.id, lead_name: lead.name, at: novo, source: "ia", note: `${meet ? `Google Meet${link ? ` ${link}` : ""}${eventId ? ` · ev:${eventId}` : ""} · ` : eventId ? `Ligação · ev:${eventId} · ` : ""}Combinado pela IA com o lead (${ligacao.label})`, approx: false, created_by: "IA", history: [{ at: new Date(now).toISOString(), by: "IA", action: abertas?.length ? "remarcada" : "criada", to: novo, note: `o lead disse: "${corpo.slice(0, 60)}"` }] });
  if (error) return false;
  await bumpPulse("agenda");
  return true;
}


/** Rotina de 15 min (job "sdr-ia"): rede de segurança da IA pelo Evolution. Não lê nem escreve no DataCrazy. */
export async function runSdrIa(now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
  if (!cfg.ativa) return { ok: true, summary: "IA inativa" };
  if (!dentroDoHorario(cfg, now)) return { ok: true, summary: "fora do horário da IA" };
  const { instanciaConectada, sdrInstance } = await import("./sdrEvolution");
  const inst = sdrInstance();
  let r: { ok: boolean; summary: string };
  if (!inst || !(await instanciaConectada(inst))) r = { ok: false, summary: "número do atendimento desconectado: a IA está parada até reconectar" };
  else {
    const { varrerPendentes, retomarSilenciosos } = await import("./sdrIaEvo");
    r = await varrerPendentes(now);
    const ret = await retomarSilenciosos(now).catch((e) => `retomada: erro ${String(e?.message || e).slice(0, 80)}`);
    r = { ...r, summary: `${r.summary} · ${ret}` };
  }
  await writeCfg(SDR_IA_DIAG_KEY, { at: new Date(now).toISOString(), resumo: r.summary });
  return r;
}
