/**
 * Motor da cadência por trilha (worker). Entrada: o aviso de lead novo (o mesmo do alerta de ligação). Rotina: a cada 15 min
 * confere quem saiu (respondeu, entrou no grupo, Não contatar) e manda o passo que venceu.
 * Modo simulação: grava o envio como "simulacao" e não manda nada. Modo real: pede ao DataCrazy o template do passo
 * (ainda não ligado: o painel recusa o modo real até os fluxos por template existirem no DataCrazy).
 */
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "./comercialData";
import { evoCfg } from "./sdrEvolution";
import {
  TRILHAS_CFG_KEY, cleanTrilhasCfg, trilhaDoQuiz, proximoPasso, valoresDoPasso, textoPrazo, conviteAulaAgora, PASSO_AULA,
  type TrilhasCfg, type EstadoTrilha, type Envio, type Passo, type Trilha,
} from "./sdrTrilhas";

export type TrilhaRow = {
  lead_id: string; phone_key: string | null; nome: string | null; trilha: Trilha; faturamento: string | null; ads: string | null;
  entrou_em: string; enviados: Envio[]; prazo_at: string | null; proximo_cod: string | null; proximo_em: string | null;
  saiu_em: string | null; motivo_saida: string | null;
};
export const trilhasCfg = async (): Promise<TrilhasCfg> => cleanTrilhasCfg(await readCfg(TRILHAS_CFG_KEY, {}));
const estadoDe = (r: TrilhaRow): EstadoTrilha => ({ trilha: r.trilha, entrouEm: Date.parse(r.entrou_em), enviados: r.enviados || [], prazoAt: r.prazo_at ? Date.parse(r.prazo_at) : null });
const tel = (pk: string | null) => String(pk || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");

/* ---------- Grupo da comunidade (só leitura, pelo número dos grupos) ---------- */
export const GRUPO_KEY = "sdr_grupo_comunidade";
export const CONVITE_GRUPO = "I7tukPWifTzJcMPLoltOrn";
type Grupo = { at: string; jid: string | null; telefones: string[]; semTelefone: number; erro: string | null };
const finais = (s: string) => s.replace(/\D/g, "").replace(/^55/, "").slice(-8); // compara pelos 8 últimos dígitos (o 9 extra varia)

/** Lê os participantes do grupo da comunidade no Evolution (instância dos grupos). Não muda nada no grupo. */
export async function lerGrupo(fetcher: typeof fetch = fetch): Promise<Grupo> {
  const cfg = evoCfg(), inst = (process.env.SDR_GRUPOS_INSTANCE || "MM GROUPS").trim();
  const base: Grupo = { at: new Date().toISOString(), jid: null, telefones: [], semTelefone: 0, erro: null };
  if (!cfg) return { ...base, erro: "Evolution não configurado" };
  const get = async (path: string) => {
    const res = await fetcher(`${cfg.url}${path}`, { headers: { apikey: cfg.key }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`${res.status} em ${path.split("?")[0]}`);
    return res.json();
  };
  try {
    const salvo = await readCfg<Partial<Grupo>>(GRUPO_KEY, {});
    let jid = salvo.jid || null;
    if (!jid) { const info: any = await get(`/group/inviteInfo/${encodeURIComponent(inst)}?inviteCode=${CONVITE_GRUPO}`); jid = String(info?.id || info?.groupJid || "") || null; }
    if (!jid) return { ...base, erro: "não achou o grupo pelo convite" };
    const p: any = await get(`/group/participants/${encodeURIComponent(inst)}?groupJid=${encodeURIComponent(jid)}`);
    const lista: any[] = Array.isArray(p?.participants) ? p.participants : Array.isArray(p) ? p : [];
    const telefones: string[] = [];
    let semTelefone = 0;
    for (const x of lista) {
      const cands = [x?.phoneNumber, x?.jid, x?.id].map((v) => String(v || "")).filter((v) => /@s\.whatsapp\.net$/.test(v) || /^\+?\d{10,15}$/.test(v));
      if (cands.length) telefones.push(finais(cands[0].split("@")[0])); else semTelefone++;
    }
    return { ...base, jid, telefones: [...new Set(telefones)], semTelefone };
  } catch (e: any) { return { ...base, erro: String(e?.message || e).slice(0, 160) }; }
}

/* ---------- Entrada ---------- */
/** Lead novo: entra na trilha do faturamento (se a trilha estiver ligada e o telefone passar no filtro de teste). */
export async function inscreverNaTrilha(l: { leadId: string; nome: string; phoneKey: string | null; faturamento: string | null; ads: string | null }, now = Date.now()): Promise<string> {
  const cfg = await trilhasCfg();
  if (!cfg.ativa) return "trilhas desligadas";
  if (cfg.soTelefones.length && !cfg.soTelefones.some((t) => finais(t) === finais(tel(l.phoneKey)))) return "fora do teste (só os telefones de teste entram)";
  const trilha = trilhaDoQuiz(l.faturamento);
  const row = { lead_id: l.leadId, phone_key: l.phoneKey, nome: l.nome, trilha, faturamento: l.faturamento, ads: l.ads, entrou_em: new Date(now).toISOString() };
  const { error } = await supabase.from("sdr_trilhas").insert(row);
  if (error) return (error as any).code === "23505" ? "já estava numa trilha" : `não entrou: ${error.message}`;
  const r = await rodarLead({ ...row, enviados: [], prazo_at: null, proximo_cod: null, proximo_em: null, saiu_em: null, motivo_saida: null }, cfg, now, null);
  return `entrou na trilha ${trilha}: ${r}`;
}

/* ---------- Envio ---------- */
async function enviarPasso(r: TrilhaRow, p: Passo, cfg: TrilhasCfg, prazo: string | null, now: number): Promise<Envio> {
  const v = valoresDoPasso(p, { nome: r.nome || "", faturamento: r.faturamento, ads: r.ads, prazo }, cfg);
  const at = new Date(now).toISOString();
  if (!v.ok) return { cod: p.cod, at, modo: cfg.modo, erro: `falta ${v.falta}` };
  if (cfg.modo === "simulacao") return { cod: p.cod, at, modo: "simulacao" };
  const out = await dispararNoDataCrazy(r, p, v.valores, now);
  return { cod: p.cod, at, modo: "real", erro: out.ok ? null : out.erro };
}

/** Tag que dispara o fluxo do passo no DataCrazy (um fluxo por template, gatilho "tag adicionada"). */
export const tagDoPasso = (cod: string) => `Trilha ${cod}`;
/**
 * Envio real: põe no lead a tag do passo (e tira a do passo anterior). O fluxo do DataCrazy com essa tag manda o template.
 * Só com SDR_TRILHAS_REAL=true (o painel recusa o modo real sem isso) e com a gravação no CRM ligada (SDR_CRM_WRITE=true).
 */
async function dispararNoDataCrazy(r: TrilhaRow, p: Passo, valores: string[], now: number): Promise<{ ok: boolean; erro: string | null }> {
  if (process.env.SDR_TRILHAS_REAL?.trim() !== "true") return { ok: false, erro: "envio real desligado no servidor (SDR_TRILHAS_REAL)" };
  const { runSdrWrite, crmWriteEnabled, SDR_CRM_WRITES_KEY } = await import("./sdrCrmWrite");
  if (!crmWriteEnabled()) return { ok: false, erro: "gravação no DataCrazy desligada (SDR_CRM_WRITE)" };
  const anteriores = (r.enviados || []).filter((x) => !x.erro && x.cod !== p.cod).map((x) => tagDoPasso(x.cod));
  const writeId = `trilha-${r.lead_id}-${p.cod}`;
  const log = await readCfg<any[]>(SDR_CRM_WRITES_KEY, []);
  if (!log.some((w) => w.id === writeId)) {
    await writeCfg(SDR_CRM_WRITES_KEY, [...log, { id: writeId, at: new Date(now).toISOString(), by: "robo-trilhas", leadId: r.lead_id, kind: "tags", status: "pedido", mode: "real", tags: [tagDoPasso(p.cod)] }].slice(-500));
  }
  const res = await runSdrWrite({ kind: "tags", writeId, leadId: r.lead_id, add: [tagDoPasso(p.cod)], remove: anteriores, note: `Trilha ${r.trilha}: ${p.cod} (${p.tpl}) · ${valores.join(" | ").slice(0, 120)}`, by: "robo-trilhas" });
  return res.ok ? { ok: true, erro: null } : { ok: false, erro: res.summary.slice(0, 120) };
}

/* ---------- Compra no Hubla ---------- */
/** Produtos que tiram da trilha quando pagos: curso Mercado Livre na prática e comunidade (ids e legacyIds do Hubla). */
export const PRODUTOS_HUBLA: Record<string, string> = {
  "2XFtuS1S0QZbw1gR4Ryy": "curso", TLpsMNgAYyLijEKmflJP: "curso",
  "8gOVgCCISmdd61ii6SdM": "comunidade", PNJ34Snwtk0N6zCfywez: "comunidade",
};
/** Aviso do Hubla (o mesmo webhook da extensão): compra paga de curso ou comunidade tira o lead da trilha, pelo telefone. */
export async function registrarCompraHubla(e: { type: string; status: string | null; phone: string | null; productIds: string[] }, now = Date.now()): Promise<string> {
  const pago = e.type === "invoice.payment_succeeded" || (e.type === "invoice.status_updated" && e.status === "paid");
  const produto = e.productIds.map((id) => PRODUTOS_HUBLA[id]).find(Boolean);
  if (!pago || !produto) return "não é compra de curso/comunidade";
  const f = finais(String(e.phone || ""));
  if (f.length < 8) return "compra sem telefone";
  const { data } = await supabase.from("sdr_trilhas").select("lead_id, phone_key").is("saiu_em", null).limit(500);
  const alvo = (data || []).filter((x: any) => finais(tel(x.phone_key)) === f);
  for (const x of alvo) await tirarDaTrilha(x.lead_id, `comprou ${produto === "curso" ? "o curso" : "a comunidade"} no Hubla`, now);
  return alvo.length ? `tirou ${alvo.length} da trilha (comprou ${produto})` : "comprador não está em nenhuma trilha";
}

/** Saída da trilha por algo que o lead fez. Ordem: Não contatar, respondeu, entrou no grupo. */
async function motivoParaSair(r: TrilhaRow, grupo: Grupo | null): Promise<string | null> {
  const { data: cad } = await supabase.from("crm_leads").select("tags").eq("id", r.lead_id).maybeSingle();
  if ((cad?.tags || []).some((t: string) => /n[aã]o contatar/i.test(t))) return "tag Não contatar";
  if (r.phone_key) {
    const { data: resp } = await supabase.from("sdr_wa_messages").select("id").eq("phone_key", r.phone_key).eq("from_me", false).gt("at", r.entrou_em).limit(1);
    if (resp?.length) return "respondeu (a IA assumiu a conversa)";
  }
  if (grupo && !grupo.erro && r.phone_key && grupo.telefones.includes(finais(tel(r.phone_key)))) return "entrou no grupo da comunidade";
  return null;
}

async function rodarLead(r: TrilhaRow, cfg: TrilhasCfg, now: number, grupo: Grupo | null): Promise<string> {
  const sair = await motivoParaSair(r, grupo);
  if (sair) {
    await supabase.from("sdr_trilhas").update({ saiu_em: new Date(now).toISOString(), motivo_saida: sair, proximo_cod: null, proximo_em: null, updated_at: new Date(now).toISOString() }).eq("lead_id", r.lead_id);
    return `saiu: ${sair}`;
  }
  const e = estadoDe(r), enviados = [...e.enviados];
  let prazoAt = e.prazoAt ?? null, feito = "";
  // Um envio que não saiu fica registrado uma vez só (o painel mostra o motivo); o passo é tentado de novo a cada rodada.
  const registrar = (x: Envio) => { if (!x.erro || !enviados.some((y) => y.cod === x.cod && y.erro === x.erro)) enviados.push(x); };
  if (conviteAulaAgora(e, now)) { const x = await enviarPasso(r, PASSO_AULA, cfg, null, now); registrar(x); feito = x.erro ? `convite da aula não saiu (${x.erro})` : "convite da aula"; }
  const prox = proximoPasso({ ...e, enviados }, cfg, now);
  if (prox && prox.em <= now) {
    let prazo: string | null = null;
    if (prox.passo.abrePrazo) {
      // O prazo é o fim do dia em que o passo "termina hoje" vai sair.
      const depois = proximoPasso({ ...e, enviados: [...enviados, { cod: prox.passo.cod, at: new Date(now).toISOString(), modo: cfg.modo }] }, cfg, now);
      const fim = depois ? depois.em : now + 86_400_000;
      prazo = textoPrazo(fim);
      prazoAt = Date.parse(new Date(fim - 3 * 3600_000).toISOString().slice(0, 10) + "T23:59:00-03:00");
    }
    const envio = await enviarPasso(r, prox.passo, cfg, prazo, now);
    registrar(envio);
    feito = [feito, envio.erro ? `${prox.passo.cod} não saiu (${envio.erro})` : `${prox.passo.cod} ${envio.modo === "simulacao" ? "simulado" : "enviado"}`].filter(Boolean).join(" + ");
    if (envio.erro) prazoAt = e.prazoAt ?? null;
  }
  const seguinte = proximoPasso({ ...e, enviados, prazoAt }, cfg, now);
  const fim = !seguinte && r.trilha !== "comunidade";
  await supabase.from("sdr_trilhas").update({
    enviados, prazo_at: prazoAt ? new Date(prazoAt).toISOString() : null, proximo_cod: seguinte?.passo.cod ?? null, proximo_em: seguinte ? new Date(seguinte.em).toISOString() : null,
    ...(fim ? { saiu_em: new Date(now).toISOString(), motivo_saida: r.trilha === "publicidade" ? "terminou a trilha (de molho 15 dias)" : "terminou a trilha" } : {}),
    updated_at: new Date(now).toISOString(),
  }).eq("lead_id", r.lead_id);
  return feito || (seguinte ? `próximo: ${seguinte.passo.cod}` : "sem próximo passo");
}

/** Rotina (a cada 15 min). Comunidade sem próximo passo continua só para o convite da aula, até 2 convites ou 21 dias. */
export async function rodarTrilhas(now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const cfg = await trilhasCfg();
  if (!cfg.ativa) return { ok: true, summary: "trilhas desligadas" };
  const { data, error } = await supabase.from("sdr_trilhas").select("*").is("saiu_em", null).order("entrou_em", { ascending: true }).limit(500);
  if (error) return { ok: false, summary: `não leu as trilhas: ${error.message}` };
  const rows = (data || []) as TrilhaRow[];
  const grupo = await lerGrupo();
  await writeCfg(GRUPO_KEY, { ...grupo, telefones: grupo.telefones.length, jid: grupo.jid }).catch(() => undefined);
  const res: string[] = [];
  for (const r of rows) {
    if (r.trilha === "comunidade" && !r.proximo_cod && now - Date.parse(r.entrou_em) > 21 * 86_400_000) {
      await supabase.from("sdr_trilhas").update({ saiu_em: new Date(now).toISOString(), motivo_saida: "terminou a trilha", updated_at: new Date(now).toISOString() }).eq("lead_id", r.lead_id);
      continue;
    }
    try { const s = await rodarLead(r, cfg, now, grupo); if (!s.startsWith("próximo")) res.push(`${r.nome || r.lead_id}: ${s}`); }
    catch (e: any) { res.push(`${r.nome || r.lead_id}: erro ${String(e?.message || e).slice(0, 80)}`); }
  }
  return { ok: true, summary: `${rows.length} na trilha${grupo.erro ? ` · grupo: ${grupo.erro}` : ""}${res.length ? ` · ${res.slice(0, 8).join("; ")}` : ""}` };
}

/** Alguém do time tira o lead da trilha pelo painel (ex.: falou com ele por telefone). */
export async function tirarDaTrilha(leadId: string, motivo: string, now = Date.now()) {
  const { error } = await supabase.from("sdr_trilhas").update({ saiu_em: new Date(now).toISOString(), motivo_saida: motivo.slice(0, 120), proximo_cod: null, proximo_em: null, updated_at: new Date(now).toISOString() }).eq("lead_id", leadId).is("saiu_em", null);
  return !error;
}
