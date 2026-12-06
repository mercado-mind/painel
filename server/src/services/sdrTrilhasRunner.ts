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
  TRILHAS_CFG_KEY, cleanTrilhasCfg, trilhaDoQuiz, proximoPasso, valoresDoPasso, textoPrazo, conviteAulaAgora, conviteAulaHoje, PASSO_AULA, LEMBRETE_AULA_HORA, CONVITE_AULA_HORA,
  enviosReaisNoMes, mesBr, PASSOS_POS,
  type TrilhasCfg, type EstadoTrilha, type Envio, type Passo, type Trilha,
} from "./sdrTrilhas";
import { enviarTexto, alertaInstance, alertaNumero, sdrInstance } from "./sdrEvolution";

export type TrilhaRow = {
  lead_id: string; phone_key: string | null; nome: string | null; trilha: Trilha; faturamento: string | null; ads: string | null;
  entrou_em: string; enviados: Envio[]; prazo_at: string | null; proximo_cod: string | null; proximo_em: string | null;
  saiu_em: string | null; motivo_saida: string | null; pausado_em?: string | null; retomado_em?: string | null;
  /** 02/12: "instagram" = pegou material no Instagram (roteiro próprio); material = palavra do post (VILAO, FULL...). */
  origem?: string | null; material?: string | null;
};
/** Config das trilhas com o tema e o horário da aula da semana (calendário de aulas), quando cadastrada. */
export const trilhasCfg = async (): Promise<TrilhasCfg> => (await import("./sdrAulas")).comAulaDaSemana(cleanTrilhasCfg(await readCfg(TRILHAS_CFG_KEY, {})));
const estadoDe = (r: TrilhaRow): EstadoTrilha => ({ trilha: r.trilha, entrouEm: Date.parse(r.entrou_em), enviados: r.enviados || [], prazoAt: r.prazo_at ? Date.parse(r.prazo_at) : null, origem: r.origem === "instagram" || r.origem === "reativacao" ? r.origem : null });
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

/** Uma vez: descobre no lead do telefone de teste como gravar os campos "Trilha var" no DataCrazy. */
async function descobrirCampos(cfg: TrilhasCfg, now: number) {
  const { MODO_KEY, descobrirModo } = await import("./sdrDcCampos");
  const { crmWriteEnabled } = await import("./sdrCrmWrite");
  if (!crmWriteEnabled()) return; // só descobre com a gravação no DataCrazy ligada
  const salvo = await readCfg<{ modo?: string | null; at?: string }>(MODO_KEY, {});
  if (salvo.modo || (salvo.at && now - Date.parse(salvo.at) < 2 * 3600_000)) return;
  const t = cfg.soTelefones[0] || "19971188365";
  const { data } = await supabase.from("crm_leads").select("id, phone_key").ilike("phone_key", `%${finais(t)}`).order("created_at", { ascending: false }).limit(1);
  if (!data?.[0]?.id) return;
  console.log("[SDR-TRILHAS] campos do DataCrazy:", await descobrirModo(String(data[0].id), now));
}

/* ---------- Entrada ---------- */
/** Lead novo: entra na trilha do faturamento (se a trilha estiver ligada e o telefone passar no filtro de teste). */
export async function inscreverNaTrilha(l: { leadId: string; nome: string; phoneKey: string | null; faturamento: string | null; ads: string | null; origem?: string | null; material?: string | null }, now = Date.now()): Promise<string> {
  const cfg = await trilhasCfg();
  if (!cfg.ativa) return "trilhas desligadas";
  if (cfg.soTelefones.length && !cfg.soTelefones.some((t) => finais(t) === finais(tel(l.phoneKey)))) return "fora do teste (só os telefones de teste entram)";
  const trilha = trilhaDoQuiz(l.faturamento);
  const row = { lead_id: l.leadId, phone_key: l.phoneKey, nome: l.nome, trilha, faturamento: l.faturamento, ads: l.ads, entrou_em: new Date(now).toISOString(), origem: l.origem || null, material: l.material || null };
  let { error } = await supabase.from("sdr_trilhas").insert(row);
  if (error && (error as any).code === "23505") {
    // Já passou por uma trilha: se terminou/saiu, ou entrou há mais de 30 dias, recomeça do zero na trilha do quiz novo.
    const { data: ant } = await supabase.from("sdr_trilhas").select("saiu_em, entrou_em").eq("lead_id", l.leadId).maybeSingle();
    const recomeca = ant && (ant.saiu_em || now - Date.parse(String(ant.entrou_em)) > 30 * 86_400_000);
    if (!recomeca) return "já estava numa trilha";
    ({ error } = await supabase.from("sdr_trilhas").update({ ...row, enviados: [], prazo_at: null, proximo_cod: null, proximo_em: null, saiu_em: null, motivo_saida: null, pausado_em: null, retomado_em: new Date(now).toISOString(), updated_at: new Date(now).toISOString() }).eq("lead_id", l.leadId));
  }
  if (error) return `não entrou: ${error.message}`;
  const r = await rodarLead({ ...row, enviados: [], prazo_at: null, proximo_cod: null, proximo_em: null, saiu_em: null, motivo_saida: null }, cfg, now, null);
  return `entrou na trilha ${trilha}${l.origem === "instagram" ? ` (Instagram, material ${l.material})` : ""}: ${r}`;
}

/* ---------- Envio ---------- */
async function enviarPasso(r: TrilhaRow, p: Passo, cfg: TrilhasCfg, prazo: string | null, now: number): Promise<Envio> {
  const material = p.vars.includes("material") ? await import("./sdrMateriaisIg").then((m) => m.materialIg(r.material)).catch(() => null) : null;
  const v = valoresDoPasso(p, { nome: r.nome || "", faturamento: r.faturamento, ads: r.ads, prazo, material }, cfg);
  const at = new Date(now).toISOString();
  if (!v.ok) return { cod: p.cod, at, modo: cfg.modo, erro: `falta ${v.falta}` };
  if (cfg.modo === "simulacao") return { cod: p.cod, at, modo: "simulacao" };
  const teto = await dentroDoOrcamento(cfg, now);
  if (!teto) return { cod: p.cod, at, modo: "real", erro: `orçamento do mês atingido (R$ ${cfg.orcamentoMes})` };
  const out = await dispararNoDataCrazy(r, p, v.valores, now);
  return { cod: p.cod, at, modo: "real", erro: out.ok ? null : out.erro };
}

/* ---------- Teto de gasto do mês ---------- */
const AVISO_KEY = "sdr_trilhas_orcamento_aviso";
/** Gasto do mês com templates reais das trilhas (R$). */
export async function gastoDoMes(cfg: TrilhasCfg, now = Date.now()): Promise<{ envios: number; gasto: number }> {
  const desde = new Date(Date.parse(`${mesBr(now)}-01T00:00:00-03:00`)).toISOString();
  const { data } = await supabase.from("sdr_trilhas").select("enviados").gte("updated_at", desde).limit(5000);
  const envios = enviosReaisNoMes((data || []) as any[], now);
  return { envios, gasto: Math.round(envios * cfg.custo * 100) / 100 };
}
/** Ainda cabe mais um envio no teto? Avisa no seu WhatsApp ao passar de 80% e ao bater 100% (uma vez por mês cada). */
async function dentroDoOrcamento(cfg: TrilhasCfg, now: number): Promise<boolean> {
  if (!cfg.orcamentoMes) return false; // teto 0 = nada sai
  let gasto: number;
  try { gasto = (await gastoDoMes(cfg, now)).gasto; } catch { return false; } // sem conseguir somar o gasto, não arrisca
  const pct = ((gasto + cfg.custo) / cfg.orcamentoMes) * 100;
  const marco = pct > 100 ? 100 : pct >= 80 ? 80 : 0;
  if (marco) {
    const av = await readCfg<{ mes: string; marcos: number[] }>(AVISO_KEY, { mes: "", marcos: [] });
    const marcos = av.mes === mesBr(now) ? av.marcos : [];
    if (!marcos.includes(marco)) {
      await writeCfg(AVISO_KEY, { mes: mesBr(now), marcos: [...marcos, marco] });
      const numero = alertaNumero();
      if (numero && alertaInstance()) await enviarTexto(alertaInstance(), numero, marco === 100
        ? `⛔ *Cadência pausada*: as trilhas chegaram ao teto do mês (R$ ${cfg.orcamentoMes}). Nenhum template sai até o mês virar ou o teto subir na aba Trilhas.`
        : `⚠️ *Cadência*: as trilhas já usaram 80% do teto do mês (R$ ${gasto.toFixed(2).replace(".", ",")} de R$ ${cfg.orcamentoMes}).`).catch(() => undefined);
    }
  }
  return pct <= 100;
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
  // "Não contatar" conferido ao vivo no DataCrazy (o espelho do painel só atualiza de madrugada).
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (key) {
    const { dcGet } = await import("./comercialSync");
    const vivo: any = await dcGet(`leads/${r.lead_id}`, {}, key).catch(() => null);
    const tags = (vivo?.tags || vivo?.data?.tags || []).map((t: any) => String(t?.name ?? t));
    if (tags.some((t: string) => /n[aã]o contatar/i.test(t))) return { ok: false, erro: NAO_CONTATAR };
  }
  // Variáveis do template ({{1}}, {{2}}, {{3}}): 28/11 a API do DataCrazy não grava campo adicional (só o conector
  // interno grava), então o painel guarda os valores aqui e o fluxo "Trilhas · templates" busca por HTTP
  // (POST /api/comercial-webhook/sdr/vars com o id do lead) logo antes de mandar o template.
  await guardarVars(r.lead_id, p.cod, valores, now);
  const pedir = async (add: string[], remove: string[], sufixo: string) => {
    // Um pedido por tentativa (id único): um erro antigo não trava as próximas.
    const writeId = `trilha-${r.lead_id}-${p.cod}-${now}-${sufixo}`;
    const log = await readCfg<any[]>(SDR_CRM_WRITES_KEY, []);
    await writeCfg(SDR_CRM_WRITES_KEY, [...log, { id: writeId, at: new Date(now).toISOString(), by: "robo-trilhas", leadId: r.lead_id, kind: "tags", status: "pedido", mode: "real", tags: add.length ? add : remove }].slice(-500));
    return runSdrWrite({ kind: "tags", writeId, leadId: r.lead_id, add, remove, note: sufixo === "add" ? `Trilha ${r.trilha}: ${p.cod} (${p.tpl}) · ${valores.join(" | ").slice(0, 120)}` : "", by: "robo-trilhas" });
  };
  const jaTeve = (r.enviados || []).some((x) => x.cod === p.cod && !x.erro && !x.pulado);
  const anteriores = [...new Set((r.enviados || []).filter((x) => !x.pulado).map((x) => tagDoPasso(x.cod)))];
  // Passo que se repete (convite da aula): tira a tag primeiro, para o fluxo "tag adicionada" disparar de novo.
  if (jaTeve || anteriores.length) {
    const rem = await pedir([], anteriores, "tira");
    if (!rem.ok && jaTeve) return { ok: false, erro: `não tirou a tag anterior: ${rem.summary.slice(0, 80)}` };
  }
  const res = await pedir([tagDoPasso(p.cod)], [], "add");
  return res.ok ? { ok: true, erro: null } : { ok: false, erro: res.summary.slice(0, 120) };
}
export const NAO_CONTATAR = "tag Não contatar (conferida no DataCrazy)";
export const VARS_KEY = "sdr_trilhas_vars";
export type VarsLead = { cod: string; v: string[]; at: string };
// 02/12: uma chave por lead. Antes era um objeto único para todos: dois leads ao mesmo tempo (ler, mudar, gravar)
// podiam apagar as variáveis um do outro, e o template saía com campo vazio (a Meta recusa).
const varsKey = (leadId: string) => `${VARS_KEY}:${leadId}`;
async function guardarVars(leadId: string, cod: string, valores: string[], now: number) {
  await writeCfg(varsKey(leadId), { cod, v: valores.map((x) => String(x ?? "").slice(0, 200)), at: new Date(now).toISOString() } as VarsLead);
}
/** Valores do último passo pedido para o lead (o fluxo do DataCrazy lê var1..var3). */
export async function varsDoLead(leadId: string): Promise<{ cod: string | null; var1: string; var2: string; var3: string }> {
  const x = (await readCfg<VarsLead | null>(varsKey(leadId), null)) || (await readCfg<Record<string, VarsLead>>(VARS_KEY, {}))[leadId];
  const v = (i: number) => (x?.v?.[i] && x.v[i].trim()) || "-";
  return { cod: x?.cod ?? null, var1: v(0), var2: v(1), var3: v(2) };
}

/**
 * Quarta, 15h: pergunta no WhatsApp do dono se vai ter a aula de amanhã (uma vez por aula).
 * Ele responde "sem aula" ali mesmo (o modo conversa com o sistema marca no calendário) ou desmarca no painel até as 19h.
 */
export async function lembreteAula(now = Date.now()): Promise<string> {
  const p = new Date(now - 3 * 3600_000), min = p.getUTCHours() * 60 + p.getUTCMinutes();
  const m = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  if (p.getUTCDay() !== 3 || min < m(LEMBRETE_AULA_HORA) || min >= m(CONVITE_AULA_HORA)) return "lembrete da aula: fora da hora";
  const amanha = new Date(now - 3 * 3600_000 + 86_400_000).toISOString().slice(0, 10);
  const { lerAulas } = await import("./sdrAulas");
  const a = (await lerAulas()).find((x) => x.data === amanha);
  if (!a || a.semAula) return "lembrete da aula: sem aula amanhã";
  const feito = await readCfg<{ data?: string }>("sdr_aula_lembrete", {});
  if (feito.data === amanha) return "lembrete da aula: já enviado";
  const n = alertaNumero(), i = alertaInstance();
  if (!n || !i || !evoCfg()) return "lembrete da aula: sem número";
  const r: any = await enviarTexto(i, n, `📚 *Amanhã tem aula?* Quinta${a.hora ? ` às ${a.hora}` : ""}: ${a.tema || "SEM TEMA cadastrado"}.\nO convite sai para os leads hoje às 19h. Se NÃO for ter aula, responda *sem aula* até lá (ou desmarque no painel). Se vai ter, não precisa responder.`).catch(() => ({ ok: false }));
  if (r?.ok) await writeCfg("sdr_aula_lembrete", { data: amanha });
  return r?.ok ? "lembrete da aula enviado" : "lembrete da aula: falhou";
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

/** Saída de vez: Não contatar, entrou no grupo ou ligação marcada na Agenda. (Responder só pausa: ver conversaDoLead.) */
async function motivoParaSair(r: TrilhaRow, grupo: Grupo | null, estadoIa?: Record<string, { parou?: boolean }>): Promise<string | null> {
  const { data: cad } = await supabase.from("crm_leads").select("tags").eq("id", r.lead_id).maybeSingle();
  if ((cad?.tags || []).some((t: any) => /n[aã]o contatar/i.test(String(t?.name ?? t)))) return "tag Não contatar";
  if (grupo && !grupo.erro && r.phone_key && grupo.telefones.includes(finais(tel(r.phone_key)))) return "entrou no grupo da comunidade";
  if (r.phone_key && (estadoIa ?? await readCfg<Record<string, { parou?: boolean }>>("sdr_ia_evo_estado", {}))[r.phone_key]?.parou) return "disse que não tem interesse";
  const { data: ag } = await supabase.from("sdr_agenda").select("id, status").eq("lead_id", r.lead_id).gte("created_at", r.entrou_em).limit(5);
  if ((ag || []).some((a: any) => !/cancel/i.test(String(a.status || "")))) return "ligação marcada na Agenda";
  return null;
}

/** Dias úteis (seg a sex) inteiros entre dois instantes. */
export function diasUteisEntre(a: number, b: number): number {
  let n = 0;
  for (let t = a + 86_400_000; t <= b; t += 86_400_000) { const w = new Date(t - 3 * 3600_000).getUTCDay(); if (w >= 1 && w <= 5) n++; }
  return n;
}
/** 02/12: a cadência volta no dia útil seguinte à última conversa (no mesmo dia quem retoma é a IA: 40 min e 3 h). */
export const DIAS_UTEIS_PARA_VOLTAR = 1;
/**
 * O lead respondeu: a trilha pausa (a IA conversa). Se ele some por 3 dias úteis depois da última mensagem dele,
 * a trilha volta de onde parou. Volta: "pausou" | "pausado" | "retomou" | null (seguir normal).
 */
async function conversaDoLead(r: TrilhaRow, now: number): Promise<"pausou" | "pausado" | "retomou" | null> {
  if (!r.phone_key) return null;
  const base = r.pausado_em ? r.entrou_em : (r.retomado_em || r.entrou_em);
  // Resposta automática do WhatsApp Business do lead (chega segundos depois do nosso template) não conta como conversa.
  const { numerosDoLead } = await import("./sdrIaEvo");
  const nums = await numerosDoLead(r.lead_id, r.phone_key);
  const { data: msgs } = await supabase.from("sdr_wa_messages").select("at, from_me, body").in("phone_key", nums).gt("at", base).order("at", { ascending: true }).limit(200);
  let lastIn: number | null = null, ultimaNossa = 0, ultimaConversa = 0;
  for (const m of (msgs || []) as any[]) {
    const t = Date.parse(m.at);
    if (m.from_me) { if (m.body === "[template]") ultimaNossa = t; else ultimaConversa = t; continue; }
    if (ultimaNossa && t - ultimaNossa < 20_000) continue;
    lastIn = t;
  }
  const iso = new Date(now).toISOString();
  if (!r.pausado_em) {
    if (!lastIn) return null;
    await supabase.from("sdr_trilhas").update({ pausado_em: iso, updated_at: iso }).eq("lead_id", r.lead_id);
    return "pausou";
  }
  // Conta da última mensagem da conversa (do lead, da IA ou do time): a cadência não volta logo depois de uma retomada da IA.
  const ultimaAtividade = Math.max(lastIn || 0, ultimaConversa);
  if (ultimaAtividade && diasUteisEntre(ultimaAtividade, now) < DIAS_UTEIS_PARA_VOLTAR) return "pausado";
  await supabase.from("sdr_trilhas").update({ pausado_em: null, retomado_em: iso, updated_at: iso }).eq("lead_id", r.lead_id);
  r.pausado_em = null; r.retomado_em = iso;
  return "retomou";
}

/**
 * Confirmação do envio real: o template que o DataCrazy manda aparece no WhatsApp (Evolution) como mensagem nossa.
 * Achou depois da tag = confirmado. 20 min sem aparecer = "não confirmado" (não reenvia, para não duplicar; avisa você).
 */
async function confirmarEnvios(r: TrilhaRow, now: number): Promise<{ mudou: boolean; falhas: string[] }> {
  const pend = (r.enviados || []).filter((x) => x.modo === "real" && !x.erro && !x.pulado && x.confirmado == null);
  if (!pend.length || !r.phone_key) return { mudou: false, falhas: [] };
  const desde = new Date(Math.min(...pend.map((x) => Date.parse(x.at))) - 60_000).toISOString();
  // Só o eco de um template conta (não confunde com resposta da IA, alerta ou aviso no mesmo número).
  const { data } = await supabase.from("sdr_wa_messages").select("at").eq("phone_key", r.phone_key).eq("from_me", true).eq("body", "[template]").gte("at", desde).limit(50);
  const saidas = (data || []).map((x: any) => Date.parse(x.at));
  let mudou = false; const falhas: string[] = [];
  for (const x of pend) {
    const t = Date.parse(x.at);
    if (saidas.some((s) => s >= t - 60_000)) { x.confirmado = true; mudou = true; }
    else if (now - t > (D0_PLANO_B.has(x.cod) ? 6 : 20) * 60_000) { x.confirmado = false; mudou = true; falhas.push(x.cod); }
  }
  return { mudou, falhas };
}
/** Primeiras mensagens: se o template não sair, o lead não pode ficar sem contato. */
const D0_PLANO_B = new Set(["P0a", "P0b", "C1", "I1", "G0", "G0D"]);
const TEXTO_PLANO_B: Record<string, (nome: string) => string> = {
  publicidade: (n) => `Oi ${n}, tudo bem? Aqui é da Mercado Mind. Vi que você preencheu nosso formulário de gestão de publicidade. Posso te fazer umas perguntas rápidas por aqui pra entender sua conta?`,
  comunidade: (n) => `Oi ${n}, tudo bem? Aqui é da Mercado Mind. Vi que você preencheu nosso formulário. Pelo que você marcou, tenho um caminho que faz mais sentido pro seu momento agora. Posso te explicar rapidinho por aqui?`,
  curso: (n) => `Oi ${n}, tudo bem? Aqui é da Mercado Mind. Vi que você preencheu nosso formulário. Pelo que você marcou, tenho um caminho que faz mais sentido pro seu momento agora. Posso te explicar rapidinho por aqui?`,
};
/**
 * Plano B (02/12): o template de boas-vindas não apareceu (Meta recusou, fluxo falhou). Manda a abertura como mensagem
 * normal pelo número do atendimento e avisa o Kaue com o telefone para ligar. Uma vez por lead.
 */
export async function planoB(r: TrilhaRow, cods: string[], now: number): Promise<string> {
  const cod = cods.find((c) => D0_PLANO_B.has(c));
  if (!cod) return "";
  if ((r.enviados || []).some((x: any) => x.cod === "B0")) return "plano B já feito";
  // crm_leads não tem o telefone completo (só phone_key = DDD + 8 dígitos): monta o celular com o 9.
  const { data: l } = await supabase.from("crm_leads").select("phone_key, name").eq("id", r.lead_id).maybeSingle();
  const pkL = String((l as any)?.phone_key || r.phone_key || "").replace(/\D/g, "");
  const tel = pkL.length === 10 ? `55${pkL.slice(0, 2)}9${pkL.slice(2)}` : "";
  const inst = sdrInstance();
  const nome = String(r.nome || (l as any)?.name || "").trim().split(/\s+/)[0] || "tudo bem";
  let enviado = false;
  if (tel && inst && evoCfg()) {
    let texto = (TEXTO_PLANO_B[r.trilha] || TEXTO_PLANO_B.comunidade)(nome);
    // Instagram: o plano B entrega o material (é o que ele pediu), sem falar de formulário de gestão.
    if (r.origem === "instagram") {
      const m = await import("./sdrMateriaisIg").then((x) => x.materialIg(r.material)).catch(() => null);
      texto = m
        ? `Oi ${nome}! Aqui é o Kaue 👋 Seu material, ${m.nome}, tá aqui: ${m.link}\n\nPra eu te mandar só o que fizer sentido: hoje, qual é a sua maior dificuldade no Mercado Livre?`
        : `Oi ${nome}! Aqui é o Kaue 👋 Vi que você pegou um material no meu Instagram. Hoje, qual é a sua maior dificuldade no Mercado Livre?`;
    }
    const o = await enviarTexto(inst, tel, texto).catch(() => ({ ok: false } as any));
    if (o?.ok) {
      enviado = true;
      const { gravarSaida } = await import("./sdrIaEvo");
      await gravarSaida({ id: o.id || `planob-${r.lead_id}-${now}`, instance: inst, phone_key: r.phone_key || "", phone: tel, lead_id: r.lead_id, from_me: true, source: "ia", body: texto, at: new Date().toISOString() }).catch(() => undefined);
    }
  }
  r.enviados = [...(r.enviados || []), { cod: "B0", at: new Date(now).toISOString(), modo: "real", erro: enviado ? null : "plano B não saiu", confirmado: enviado } as any];
  await supabase.from("sdr_trilhas").update({ enviados: r.enviados, updated_at: new Date(now).toISOString() }).eq("lead_id", r.lead_id);
  const numero = alertaNumero(), ai = alertaInstance();
  if (numero && ai) await enviarTexto(ai, numero, `⚠️ *Boas-vindas não saiu* para *${r.nome || "lead"}* (${r.trilha}${r.faturamento ? `, ${r.faturamento}` : ""}).\n${enviado ? "Mandei a abertura como mensagem normal pelo atendimento; se ele responder, a IA segue." : "Também não consegui mandar pelo atendimento."}\nTelefone: ${tel ? `+${tel}` : "sem telefone"}. Se puder, liga.`).catch(() => undefined);
  return enviado ? "plano B enviado" : "plano B falhou";
}

const FALHAS_KEY = "sdr_trilhas_falhas_aviso";
async function avisarFalhas(nome: string, cods: string[], now: number) {
  const numero = alertaNumero(), inst = alertaInstance();
  if (!numero || !inst || !cods.length) return;
  const av = await readCfg<{ dia: string; n: number }>(FALHAS_KEY, { dia: "", n: 0 });
  const dia = new Date(now - 3 * 3600_000).toISOString().slice(0, 10);
  const n = av.dia === dia ? av.n : 0;
  if (n >= 5) return; // no máximo 5 avisos por dia
  await writeCfg(FALHAS_KEY, { dia, n: n + 1 });
  await enviarTexto(inst, numero, `⚠️ *Cadência*: o template ${cods.join(", ")} de *${nome}* não apareceu no WhatsApp 20 min depois de pedido ao DataCrazy. Confira o fluxo "Trilha ${cods[0]}" no DataCrazy (a mensagem não será reenviada sozinha).`).catch(() => undefined);
}

/** Passos que só fazem sentido perto da entrada: se atrasarem mais que isso, são pulados (não promete ligação horas depois). */
const VALIDADE_MS: Record<string, number> = { P0a: 2 * 3600_000, P0b: 14 * 3600_000, C1: 24 * 3600_000, I1: 24 * 3600_000, P1: 30 * 3600_000, G0: 24 * 3600_000, G0D: 24 * 3600_000 };
const MAX_TENTATIVAS = 6;

async function rodarLead(r: TrilhaRow, cfg: TrilhasCfg, now: number, grupo: Grupo | null, opts: { semEnvioReal?: boolean; estadoIa?: Record<string, { parou?: boolean }> } = {}): Promise<string> {
  const iso = new Date(now).toISOString();
  const conf = await confirmarEnvios(r, now);
  if (conf.mudou) {
    await supabase.from("sdr_trilhas").update({ enviados: r.enviados, updated_at: iso }).eq("lead_id", r.lead_id);
    if (conf.falhas.length) {
      const b = await planoB(r, conf.falhas, now).catch(() => "");
      const resto = conf.falhas.filter((c) => !D0_PLANO_B.has(c));
      if (resto.length || !b) await avisarFalhas(r.nome || "lead", resto.length ? resto : conf.falhas, now);
    }
  }
  const sairDeVez = async (motivo: string) => { await supabase.from("sdr_trilhas").update({ saiu_em: iso, motivo_saida: motivo, proximo_cod: null, proximo_em: null, updated_at: iso }).eq("lead_id", r.lead_id).is("saiu_em", null); return `saiu: ${motivo}`; };
  const sair = await motivoParaSair(r, grupo, opts.estadoIa);
  if (sair) return sairDeVez(sair);
  // Entrou em simulação e agora o modo é real: não continua a trilha de quem nunca recebeu o começo de verdade.
  if (cfg.modo === "real" && (r.enviados || []).some((x) => x.modo === "simulacao" && !x.pulado)) return sairDeVez("entrou na trilha em simulação");
  const conv = await conversaDoLead(r, now);
  if (conv === "pausou" || conv === "pausado") return conv === "pausou" ? "pausou: respondeu (a IA conversa)" : "próximo: pausado (em conversa)";
  const e = estadoDe(r), enviados = [...e.enviados];
  let prazoAt = e.prazoAt ?? null, feito = "";
  // Erro repetido conta tentativas na mesma linha; na 6ª o passo é pulado (o lead não fica preso) e você é avisado.
  const registrar = (x: Envio) => {
    if (!x.erro) { enviados.push(x); return; }
    const igual = enviados.find((y) => y.cod === x.cod && y.erro === x.erro);
    if (igual) (igual as any).n = ((igual as any).n || 1) + 1; else enviados.push({ ...x, n: 1 } as any);
  };
  const pular = (cod: string, motivo: string) => enviados.push({ cod, at: iso, modo: cfg.modo, pulado: true, erro: motivo });
  const podeEnviar = !(cfg.modo === "real" && opts.semEnvioReal);
  // A aula do calendário tem que ser amanhã (quarta → quinta) ou hoje (aviso de quinta); "sem aula" = nada sai.
  const diaSp = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10);
  const aulaAmanha = !!cfg.aulaData && cfg.aulaData === diaSp(now + 86_400_000), aulaHoje = !!cfg.aulaData && cfg.aulaData === diaSp(now);
  if (podeEnviar && aulaAmanha && conviteAulaAgora(e, now)) {
    const x = await enviarPasso(r, PASSO_AULA, cfg, null, now);
    if (x.erro?.startsWith("falta ")) pular("A1", x.erro); else registrar(x);
    feito = x.erro ? `convite da aula não saiu (${x.erro})` : "convite da aula";
  } else if (podeEnviar && cfg.modo === "real" && aulaHoje && conviteAulaHoje(e, now) && cfg.aulaTema) {
    const pk = String(r.phone_key || "").replace(/\D/g, ""), inst = sdrInstance();
    const tel = pk.length === 10 ? `55${pk.slice(0, 2)}9${pk.slice(2)}` : "";
    const nome = String(r.nome || "").trim().split(/\s+/)[0] || "tudo bem";
    const texto = `Oi ${nome}, hoje tem aula ao vivo da comunidade, às ${cfg.aulaHora}. O tema é ${cfg.aulaTema}. Traz sua dúvida que a gente resolve lá!`;
    const o: any = tel && inst && evoCfg() ? await enviarTexto(inst, tel, texto).catch(() => ({ ok: false })) : { ok: false, error: "sem telefone ou atendimento" };
    if (o?.ok) {
      const { gravarSaida } = await import("./sdrIaEvo");
      await gravarSaida({ id: o.id || `a1h-${r.lead_id}-${now}`, instance: inst!, phone_key: r.phone_key || "", phone: tel, lead_id: r.lead_id, from_me: true, source: "ia", body: texto, at: iso }).catch(() => undefined);
    }
    enviados.push({ cod: "A1h", at: iso, modo: "real", erro: o?.ok ? null : String(o?.error || "não saiu").slice(0, 80), confirmado: o?.ok ? true : undefined } as any);
    feito = o?.ok ? "convite da aula (hoje, pelo atendimento)" : "convite de hoje não saiu";
  }
  let prox = proximoPasso({ ...e, enviados }, cfg, now);
  // Passos de boas-vindas atrasados demais, ou "tentamos te ligar" depois de uma conversa: pula e segue para o próximo.
  for (let guarda = 0; prox && guarda < 4; guarda++) {
    const val = VALIDADE_MS[prox.passo.cod];
    const atrasado = val != null && now - Math.max(prox.em, e.entrouEm) > val;
    const depoisDeConversa = prox.passo.cod === "P1" && !!r.retomado_em;
    if (!atrasado && !depoisDeConversa) break;
    pular(prox.passo.cod, atrasado ? "passou da hora (pulado)" : "já houve conversa (pulado)");
    prox = proximoPasso({ ...e, enviados }, cfg, now);
  }
  if (podeEnviar && prox && prox.em <= now) {
    let prazo: string | null = null;
    if (prox.passo.abrePrazo) {
      // O prazo é o fim do dia em que o passo "termina hoje" vai sair.
      const depois = proximoPasso({ ...e, enviados: [...enviados, { cod: prox.passo.cod, at: iso, modo: cfg.modo }] }, cfg, now);
      const fim = depois ? depois.em : now + 86_400_000;
      prazo = textoPrazo(fim);
      prazoAt = Date.parse(new Date(fim - 3 * 3600_000).toISOString().slice(0, 10) + "T23:59:00-03:00");
    }
    // Envio real: relê a linha logo antes (pode ter saído pelo Hubla/painel, ou outro processo já ter mandado o passo).
    if (cfg.modo === "real") {
      const { data: atual } = await supabase.from("sdr_trilhas").select("saiu_em, enviados").eq("lead_id", r.lead_id).maybeSingle();
      if (!atual || atual.saiu_em) return "saiu enquanto rodava";
      if (((atual.enviados || []) as Envio[]).some((x) => x.cod === prox!.passo.cod && !x.erro && !x.pulado)) return "passo já enviado por outra rodada";
    }
    const envio = await enviarPasso(r, prox.passo, cfg, prazo, now);
    if (envio.erro === NAO_CONTATAR) return sairDeVez("tag Não contatar");
    if (envio.erro?.startsWith("falta ")) pular(prox.passo.cod, `${envio.erro} (pulado)`);
    else registrar(envio);
    const tent = envio.erro ? ((enviados.find((y) => y.cod === prox!.passo.cod && y.erro === envio.erro) as any)?.n || 1) : 0;
    if (envio.erro && !envio.erro.startsWith("falta ") && tent >= MAX_TENTATIVAS) {
      pular(prox.passo.cod, `desistiu depois de ${MAX_TENTATIVAS} tentativas: ${envio.erro}`.slice(0, 160));
      await avisarFalhas(r.nome || "lead", [prox.passo.cod], now);
    }
    feito = [feito, envio.erro ? `${prox.passo.cod} não saiu (${envio.erro})` : `${prox.passo.cod} ${envio.modo === "simulacao" ? "simulado" : "enviado"}`].filter(Boolean).join(" + ");
    if (envio.erro) prazoAt = e.prazoAt ?? null;
  }
  const seguinte = proximoPasso({ ...e, enviados, prazoAt }, cfg, now);
  const fim = !seguinte && r.trilha !== "comunidade";
  const { error } = await supabase.from("sdr_trilhas").update({
    enviados, prazo_at: prazoAt ? new Date(prazoAt).toISOString() : null, proximo_cod: seguinte?.passo.cod ?? null, proximo_em: seguinte ? new Date(seguinte.em).toISOString() : null,
    ...(fim ? { saiu_em: iso, motivo_saida: r.trilha === "publicidade" ? "terminou a trilha (de molho 15 dias)" : "terminou a trilha" } : {}),
    updated_at: iso,
  }).eq("lead_id", r.lead_id).is("saiu_em", null);
  if (error) console.error("[SDR-TRILHAS] não gravou a trilha de", r.lead_id, error.message);
  return [conv === "retomou" ? "voltou para a trilha (sumiu 3 dias úteis)" : "", feito].filter(Boolean).join(" + ") || (seguinte ? `próximo: ${seguinte.passo.cod}` : "sem próximo passo");
}

/** Rotina (a cada 15 min). Comunidade sem próximo passo continua só para o convite da aula, até 2 convites ou 21 dias. */
/* ---------- Vigia do número do atendimento ---------- */
export const VIGIA_KEY = "sdr_evo_vigia";
/**
 * A cada 15 min confere se o número do atendimento (Evolution) está conectado. Caiu há 15 min ou mais: avisa por e-mail
 * (o WhatsApp não serve, porque o aviso sairia pelo número que caiu). Voltou: avisa de novo.
 */
export async function vigiarNumero(now = Date.now()): Promise<string> {
  const { sdrInstance, instanciaConectada } = await import("./sdrEvolution");
  const inst = sdrInstance();
  if (!inst) return "sem instância";
  const ok = await instanciaConectada(inst).catch(() => false);
  const st = await readCfg<{ caiuEm: string | null; avisado: boolean }>(VIGIA_KEY, { caiuEm: null, avisado: false });
  const para = (process.env.SDR_VIGIA_EMAIL || "gestaomercadomind@gmail.com").trim();
  const mandar = async (assunto: string, html: string) => {
    try { const { EmailService } = await import("./emailService"); const r: any = await EmailService.sendEmail({ to: para, subject: assunto, html }); return r?.success !== false; }
    catch (e: any) { console.error("[SDR-VIGIA] e-mail falhou:", e?.message || e); return false; }
  };
  if (!ok) {
    const caiuEm = st.caiuEm || new Date(now).toISOString();
    let avisado = st.avisado;
    if (!avisado && now - Date.parse(caiuEm) >= 15 * 60_000) {
      avisado = await mandar("⚠️ Número do atendimento desconectado: IA e alertas parados",
        `<p>O número do atendimento (<b>${inst}</b>) está desconectado do Evolution desde ${new Date(caiuEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.</p><p>Enquanto isso, a IA não responde os leads e os alertas de ligação não chegam no seu WhatsApp. Os templates do DataCrazy continuam saindo.</p><p>Para voltar: painel › Comercial › Operação SDR › IA › Número do atendimento › conectar (escanear o QR Code no WhatsApp do número).</p>`);
      console.log("[SDR-VIGIA] número desconectado; aviso por e-mail:", avisado ? "enviado" : "falhou");
    }
    await writeCfg(VIGIA_KEY, { caiuEm, avisado });
    return "desconectado";
  }
  if (st.caiuEm) {
    if (st.avisado) await mandar("✅ Número do atendimento reconectado", `<p>O número do atendimento (<b>${inst}</b>) voltou a se conectar. A IA e os alertas voltaram a funcionar.</p>`);
    await writeCfg(VIGIA_KEY, { caiuEm: null, avisado: false });
    return "reconectou";
  }
  return "conectado";
}

export async function rodarTrilhas(now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const vigia = await vigiarNumero(now).catch((e) => `vigia: erro ${String(e?.message || e).slice(0, 60)}`);
  if (vigia !== "conectado") console.log("[SDR-VIGIA]", vigia);
  // Rede de segurança: lead novo cujo aviso do fluxo se perdeu ainda ganha alerta e trilha.
  try { const { varrerLeadsNovos } = await import("./sdrAlerta"); const v = await varrerLeadsNovos(now); if (!/nenhum lead novo|todos já com alerta/.test(v.summary)) console.log("[SDR-ALERTA]", v.summary); }
  catch (e: any) { console.log("[SDR-ALERTA] varredura: erro", String(e?.message || e).slice(0, 80)); }
  const lembrete = await lembreteAula(now).catch((e) => `lembrete da aula: erro ${String(e?.message || e).slice(0, 60)}`);
  if (lembrete === "lembrete da aula enviado") console.log("[SDR-AULA]", lembrete);
  // 02/12: fechamento do dia no WhatsApp do dono (só leitura; não mexe no atendimento).
  const fech = await import("./sdrRelatorioDono").then((m) => m.fechamentoDoDia(now)).catch((e) => `fechamento: erro ${String(e?.message || e).slice(0, 60)}`);
  if (!/fora da hora|desligado/.test(fech)) console.log("[SDR-FECHAMENTO]", fech);
  // 06/12: assistente do Kaue manda o bom dia e a checagem da tarde (só quando tem algo útil).
  const ass = await import("./sdrAssistente").then((m) => m.assistenteProativo(now)).catch((e) => `assistente: erro ${String(e?.message || e).slice(0, 60)}`);
  if (ass) console.log("[SDR-ASSISTENTE]", ass);
  const cfg = await trilhasCfg();
  if (!cfg.ativa) return { ok: true, summary: "trilhas desligadas" };
  const { data, error } = await supabase.from("sdr_trilhas").select("*").is("saiu_em", null).order("entrou_em", { ascending: true }).limit(2000);
  if (error) return { ok: false, summary: `não leu as trilhas: ${error.message}` };
  const rows = (data || []) as TrilhaRow[];
  const estadoIa = await readCfg<Record<string, { parou?: boolean }>>("sdr_ia_evo_estado", {});
  const grupo = await lerGrupo();
  await descobrirCampos(cfg, now).catch(() => undefined);
  await writeCfg(GRUPO_KEY, { ...grupo, telefones: grupo.telefones.length, jid: grupo.jid }).catch(() => undefined);
  const res: string[] = [];
  for (const r of rows) {
    if (r.trilha === "comunidade" && !r.proximo_cod && now - Date.parse(r.entrou_em) > 21 * 86_400_000) {
      await supabase.from("sdr_trilhas").update({ saiu_em: new Date(now).toISOString(), motivo_saida: "terminou a trilha", updated_at: new Date(now).toISOString() }).eq("lead_id", r.lead_id);
      continue;
    }
    try { const s = await rodarLead(r, cfg, now, grupo, { semEnvioReal: vigia === "desconectado", estadoIa }); if (!s.startsWith("próximo")) res.push(`${r.nome || r.lead_id}: ${s}`); }
    catch (e: any) { res.push(`${r.nome || r.lead_id}: erro ${String(e?.message || e).slice(0, 80)}`); }
  }
  res.push(...(await rodarPos(cfg, now).catch((e) => [`pós-trilha: erro ${String(e?.message || e).slice(0, 60)}`])));
  const rea = await reativarLote(cfg, now).catch((e) => `reativação: erro ${String(e?.message || e).slice(0, 60)}`);
  if (rea) res.push(rea);
  return { ok: true, summary: `${rows.length} na trilha${grupo.erro ? ` · grupo: ${grupo.erro}` : ""}${res.length ? ` · ${res.slice(0, 8).join("; ")}` : ""}` };
}

/** Depois da trilha: 14 dias depois de entrar no grupo/comprar (ou 15 dias de molho na Publicidade), uma mensagem de próximo passo. */
async function rodarPos(cfg: TrilhasCfg, now: number): Promise<string[]> {
  const ini = new Date(now - 45 * 86_400_000).toISOString(), fim = new Date(now - 14 * 86_400_000).toISOString();
  const { data } = await supabase.from("sdr_trilhas").select("*").not("saiu_em", "is", null).gte("saiu_em", ini).lte("saiu_em", fim).limit(300);
  const res: string[] = [];
  for (const r of (data || []) as TrilhaRow[]) {
    if (r.origem === "reativacao") continue; // reativação: dois toques e só (o resto é conversa com a IA)
    const p = PASSOS_POS.find((x) => x.motivo.test(r.motivo_saida || ""));
    if (!p || (r.enviados || []).some((x) => x.cod === p.cod && !x.erro)) continue;
    if (now - Date.parse(r.saiu_em!) < p.diasDepois * 86_400_000) continue;
    if (proximoPermitidoAgora(cfg, now) === false) continue;
    const { data: cad } = await supabase.from("crm_leads").select("tags").eq("id", r.lead_id).maybeSingle();
    if ((cad?.tags || []).some((t: any) => /n[aã]o contatar/i.test(String(t?.name ?? t)))) continue;
    const enviados = [...(r.enviados || [])];
    const envio = await enviarPasso(r, p, cfg, null, now);
    if (envio.erro && enviados.some((y) => y.cod === envio.cod && y.erro === envio.erro)) continue;
    enviados.push(envio);
    await supabase.from("sdr_trilhas").update({ enviados, updated_at: new Date(now).toISOString() }).eq("lead_id", r.lead_id);
    res.push(`${r.nome || r.lead_id}: ${p.cod} ${envio.erro ? `não saiu (${envio.erro})` : envio.modo === "simulacao" ? "simulado" : "enviado"}`);
  }
  return res;
}
/** Agora está dentro da janela de envio (dia da lista, entre a janela e o fim)? */
function proximoPermitidoAgora(cfg: TrilhasCfg, now: number): boolean {
  const d = new Date(now - 3 * 3600_000), w = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes();
  const mm = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
  return cfg.dias.includes(w) && m >= mm(cfg.janela) && m < mm(cfg.fimEnvio);
}

/** Alguém do time tira o lead da trilha pelo painel (ex.: falou com ele por telefone). */
export async function tirarDaTrilha(leadId: string, motivo: string, now = Date.now()) {
  const { error } = await supabase.from("sdr_trilhas").update({ saiu_em: new Date(now).toISOString(), motivo_saida: motivo.slice(0, 120), proximo_cod: null, proximo_em: null, updated_at: new Date(now).toISOString() }).eq("lead_id", leadId).is("saiu_em", null);
  return !error;
}

/* ---------- Leads antigos (entraram antes das trilhas) ---------- */
const PULA_ANTIGO: Record<Trilha, string[]> = { publicidade: ["P0a", "P0b", "P1"], comunidade: [], curso: [] };
/**
 * Leads dos últimos N dias que ficaram sem cadência: entram na trilha agora. Publicidade começa na dica (P2), porque
 * as boas-vindas e o "tentamos te ligar" não valem para quem chegou há dias. Fica de fora: interno, quiz abandonado,
 * sem telefone, quem já está numa trilha, tag que bloqueia (Não contatar, Ligação agendada...) e quem falou com a gente nas últimas 72 h.
 * `previa` = só conta, não grava.
 */
export async function inscreverAntigos(dias: number, previa: boolean, now = Date.now()): Promise<{ total: number; porTrilha: Record<Trilha, number>; nomes: string[]; motivo?: string }> {
  const cfg = await trilhasCfg();
  const vazio = { total: 0, porTrilha: { publicidade: 0, comunidade: 0, curso: 0 } as Record<Trilha, number>, nomes: [] as string[] };
  if (!cfg.ativa) return { ...vazio, motivo: "trilhas desligadas" };
  const { isInternalLead, isAbandoned, formRevenue } = await import("./comercialSdr");
  const { TAGS_BLOQUEIAM } = await import("./sdrCadencia");
  const desde = new Date(now - Math.min(60, Math.max(1, dias)) * 86_400_000).toISOString();
  const { data: leads } = await supabase.from("crm_leads").select("id, name, phone_key, tags, revenue, commercial, created_at").gte("created_at", desde).order("created_at", { ascending: true }).limit(1000);
  const { data: ja } = await supabase.from("sdr_trilhas").select("lead_id, phone_key");
  const jaLead = new Set((ja || []).map((x: any) => x.lead_id)), jaTel = new Set((ja || []).map((x: any) => finais(tel(x.phone_key))));
  const { data: falou } = await supabase.from("sdr_wa_messages").select("phone_key").eq("from_me", false).gte("at", new Date(now - 72 * 3600_000).toISOString()).limit(2000);
  const falouTel = new Set((falou || []).map((x: any) => finais(tel(x.phone_key))));
  const bloq = TAGS_BLOQUEIAM.map((t) => t.toLowerCase());
  const out = { ...vazio, porTrilha: { ...vazio.porTrilha } };
  const vistos = new Set<string>();
  for (const l of (leads || []) as any[]) {
    const f = finais(tel(l.phone_key));
    if (!l.phone_key || f.length < 8 || vistos.has(f) || jaLead.has(l.id) || jaTel.has(f) || falouTel.has(f)) continue;
    if (isInternalLead(l) || isAbandoned(l)) continue;
    const tags = (Array.isArray(l.tags) ? l.tags : []).map((t: any) => String(t?.name ?? t).toLowerCase());
    if (tags.some((t: string) => bloq.includes(t))) continue;
    if (cfg.soTelefones.length && !cfg.soTelefones.some((t) => finais(t) === f)) continue;
    vistos.add(f);
    const fat = formRevenue(l) || l.revenue || null;
    const ads = (Array.isArray(l.commercial) ? l.commercial : []).find((c: any) => /investe|ads/i.test(String(c?.label || "")))?.value ?? null;
    const trilha = trilhaDoQuiz(fat);
    out.total++; out.porTrilha[trilha]++; if (out.nomes.length < 15) out.nomes.push(String(l.name || "Sem nome"));
    if (previa) continue;
    const at = new Date(now).toISOString();
    const enviados: Envio[] = PULA_ANTIGO[trilha].map((cod) => ({ cod, at, modo: "simulacao", pulado: true }));
    const row = { lead_id: l.id, phone_key: l.phone_key, nome: l.name, trilha, faturamento: fat ? String(fat) : null, ads: ads ? String(ads) : null, entrou_em: at, enviados };
    const { error } = await supabase.from("sdr_trilhas").insert(row);
    if (!error) await rodarLead({ ...row, prazo_at: null, proximo_cod: null, proximo_em: null, saiu_em: null, motivo_saida: null } as TrilhaRow, cfg, now, null).catch(() => undefined);
  }
  return out;
}

/* ---------- 04/12: reativação de leads antigos (lote diário, à noite) ---------- */
export const REATIVA_KEY = "sdr_reativacao_cfg";
export type ReativaCfg = { ativa: boolean; porDia: number; hora: string; feitoEm?: string; total?: number };
/** Ordem de prioridade: quem já vende (até 30 mil), depois quem não informou, depois quem não fatura. Mais recentes primeiro. */
export function prioridadeReativa(revenue: string | null | undefined): number {
  const r = String(revenue || "").toLowerCase();
  if (/10\s*[–-]\s*30|at[ée]\s*10/.test(r)) return 0;
  if (/30\s*[–-]|50\s*[–-]|100/.test(r)) return 1;
  if (!r || /n[ãa]o informad/.test(r)) return 2;
  return 3; // não fatura
}
/**
 * Uma vez por dia, a partir da hora configurada (padrão 18:30, quando o pessoal está online), coloca N leads antigos na
 * trilha de reativação (RA1 sai na hora; RA2 três dias depois). Nunca quem: já esteve em trilha, tem tag que bloqueia,
 * pediu para parar, falou com a gente nos últimos 7 dias. O teto do mês das trilhas vale também aqui.
 */
export async function reativarLote(cfg: TrilhasCfg, now = Date.now()): Promise<string> {
  const rc = await readCfg<ReativaCfg>(REATIVA_KEY, { ativa: false, porDia: 40, hora: "18:30" });
  if (!rc.ativa || cfg.modo !== "real") return "";
  const p = new Date(now - 3 * 3600_000), dia = p.toISOString().slice(0, 10);
  const min = p.getUTCHours() * 60 + p.getUTCMinutes(), [hh, mm] = String(rc.hora || "18:30").split(":").map(Number);
  if (rc.feitoEm === dia || min < hh * 60 + mm || min >= 21 * 60 + 30) return "";
  if (!(await dentroDoOrcamento(cfg, now))) return "reativação: teto do mês atingido";
  const { isInternalLead } = await import("./comercialSdr");
  const { TAGS_BLOQUEIAM } = await import("./sdrCadencia");
  const bloq = TAGS_BLOQUEIAM.map((t) => t.toLowerCase());
  const [{ data: leads }, { data: ja }, { data: falou }] = await Promise.all([
    supabase.from("crm_leads").select("id, name, phone_key, tags, revenue, commercial, created_at").not("phone_key", "is", null).lt("created_at", new Date(now - 3 * 86_400_000).toISOString()).order("created_at", { ascending: false }).limit(3000),
    supabase.from("sdr_trilhas").select("lead_id, phone_key"),
    supabase.from("sdr_wa_messages").select("phone_key").gte("at", new Date(now - 7 * 86_400_000).toISOString()).limit(5000),
  ]);
  const estado = await readCfg<Record<string, { parou?: boolean }>>("sdr_ia_evo_estado", {});
  const jaLead = new Set((ja || []).map((x: any) => x.lead_id)), jaTel = new Set((ja || []).map((x: any) => finais(tel(x.phone_key))));
  const falouTel = new Set((falou || []).map((x: any) => finais(tel(x.phone_key))));
  const vistos = new Set<string>();
  const pool = ((leads || []) as any[]).filter((l) => {
    const f = finais(tel(l.phone_key));
    if (f.length < 8 || vistos.has(f) || jaLead.has(l.id) || jaTel.has(f) || falouTel.has(f) || estado[String(l.phone_key)]?.parou) return false;
    if (isInternalLead(l)) return false;
    const tags = (Array.isArray(l.tags) ? l.tags : []).map((t: any) => String(t?.name ?? t).toLowerCase());
    if (tags.some((t: string) => bloq.includes(t) || /n[aã]o contatar/.test(t))) return false;
    vistos.add(f); return true;
  }).sort((a, b) => prioridadeReativa(a.revenue) - prioridadeReativa(b.revenue));
  const lote = pool.slice(0, Math.max(1, Math.min(150, rc.porDia || 40)));
  let ok = 0, erro = 0;
  for (const l of lote) {
    const { formRevenue } = await import("./comercialSdr");
    const fat = formRevenue(l) || l.revenue || null;
    const ads = (Array.isArray(l.commercial) ? l.commercial : []).find((c: any) => /investe|ads/i.test(String(c?.label || "")))?.value ?? null;
    const at = new Date(now).toISOString();
    const row = { lead_id: l.id, phone_key: l.phone_key, nome: l.name, trilha: trilhaDoQuiz(fat), faturamento: fat ? String(fat) : null, ads: ads ? String(ads) : null, entrou_em: at, enviados: [] as Envio[], origem: "reativacao" };
    const { error } = await supabase.from("sdr_trilhas").insert(row);
    if (error) { erro++; continue; }
    const r = await rodarLead({ ...row, prazo_at: null, proximo_cod: null, proximo_em: null, saiu_em: null, motivo_saida: null, material: null } as any, cfg, now, null).catch(() => "erro");
    if (/RA1 enviado/.test(r)) ok++; else erro++;
  }
  await writeCfg(REATIVA_KEY, { ...rc, feitoEm: dia, total: (rc.total || 0) + ok });
  return `reativação: ${ok} de ${lote.length} enviados (sobram ${pool.length - lote.length})`;
}
