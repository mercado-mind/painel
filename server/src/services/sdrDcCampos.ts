/**
 * Variáveis dos templates das trilhas no DataCrazy (27/11). O fluxo de cada template lê {{1}}, {{2}} e {{3}} dos campos
 * do lead "Trilha var 1/2/3"; o painel grava esses campos logo antes de pôr a tag do passo.
 * A API do DataCrazy não documenta bem como gravar um campo adicional, então o painel descobre o jeito certo uma vez,
 * no lead do telefone de teste (escreve só nos campos "Trilha var"), confere lendo de volta e guarda o jeito que funcionou.
 */
import { readCfg, writeCfg } from "./comercialData";
import { dcGet } from "./comercialSync";

const BASE = "https://api.g1.datacrazy.io/api/v1";
export const CAMPOS_TRILHA = ["6694a93e-39f3-4305-ade6-c65d8eb1def3", "d8e29fe4-5561-4f40-859c-1e22e973c1b1", "82153636-6881-4abd-83eb-ea3c08631e44"] as const;
export const MODO_KEY = "sdr_dc_campo_modo";
type Modo = "put-campo" | "post-lead" | "patch-lista" | "patch-lead-ad" | "patch-lead-id"
  | "upsert-id" | "upsert-afid" | "upsert-nome" | "put-lead-ad" | "post-campo" | "put-lista" | "put-lead-afid"
  | "patch-lead-af" | "patch-lead-mapa" | "patch-lead-nome" | "patch-lead-mapa-nome";
// 28/11: os 5 primeiros não funcionaram; o conector MCP do DataCrazy grava (confirmado), então a API aceita de algum jeito.
// 28/11 14:15: só PATCH /leads/{id} responde 200 (os outros dão 404), mas ignorou {additionalFieldId|id, value}.
// Testa o formato em que o GET devolve o campo e as variações por mapa e por nome.
const MODOS: Modo[] = ["patch-lead-af", "patch-lead-mapa", "patch-lead-nome", "patch-lead-mapa-nome", "patch-lead-ad", "patch-lead-id"];
const NOMES_CAMPO: Record<string, string> = { "6694a93e-39f3-4305-ade6-c65d8eb1def3": "Trilha var 1", "d8e29fe4-5561-4f40-859c-1e22e973c1b1": "Trilha var 2", "82153636-6881-4abd-83eb-ea3c08631e44": "Trilha var 3" };
let ultimaResposta = "";

async function send(method: string, path: string, body: unknown, key: string): Promise<number> {
  const { paceCrmRequest } = await import("./marketingLeadsService");
  await paceCrmRequest(); // mesma fila de chamadas do DataCrazy (evita 429)
  const res = await fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  ultimaResposta = (await res.text().catch(() => "")).slice(0, 160);
  return res.status;
}
async function escrever(modo: Modo, leadId: string, fieldId: string, value: string, key: string): Promise<number> {
  switch (modo) {
    case "put-campo": return send("PUT", `leads/${leadId}/additional-fields/${fieldId}`, { value }, key);
    case "post-lead": return send("POST", `leads/${leadId}/additional-fields`, { additionalFieldId: fieldId, value }, key);
    case "patch-lista": return send("PATCH", `leads/${leadId}/additional-fields`, [{ additionalFieldId: fieldId, value }], key);
    case "patch-lead-ad": return send("PATCH", `leads/${leadId}`, { additionalFields: [{ additionalFieldId: fieldId, value }] }, key);
    case "patch-lead-id": return send("PATCH", `leads/${leadId}`, { additionalFields: [{ id: fieldId, value }] }, key);
    case "patch-lead-af": return send("PATCH", `leads/${leadId}`, { additionalFields: [{ additionalField: { id: fieldId }, value }] }, key);
    case "patch-lead-mapa": return send("PATCH", `leads/${leadId}`, { additionalFields: { [fieldId]: value } }, key);
    case "patch-lead-nome": return send("PATCH", `leads/${leadId}`, { additionalFields: [{ name: NOMES_CAMPO[fieldId] || fieldId, value }] }, key);
    case "patch-lead-mapa-nome": return send("PATCH", `leads/${leadId}`, { additionalFields: { [NOMES_CAMPO[fieldId] || fieldId]: value } }, key);
    case "upsert-id": return send("POST", "leads/additional-fields", { id: leadId, additionalFields: [{ id: fieldId, value }] }, key);
    case "upsert-afid": return send("POST", "leads/additional-fields", { id: leadId, additionalFields: [{ additionalFieldId: fieldId, value }] }, key);
    case "upsert-nome": return send("POST", "leads/additional-fields", { id: leadId, additionalFields: { [NOMES_CAMPO[fieldId] || fieldId]: value } }, key);
    case "post-campo": return send("POST", `leads/${leadId}/additional-fields/${fieldId}`, { value }, key);
    case "put-lead-afid": return send("PUT", `leads/${leadId}/additional-fields`, { additionalFieldId: fieldId, value }, key);
    case "put-lista": return send("PUT", `leads/${leadId}/additional-fields`, [{ additionalFieldId: fieldId, value }], key);
    case "put-lead-ad": return send("PUT", `leads/${leadId}`, { additionalFields: [{ additionalFieldId: fieldId, value }] }, key);
  }
}
/** Valor atual de um campo adicional do lead (lido do DataCrazy). */
export async function lerCampo(leadId: string, fieldId: string, key: string): Promise<{ valor: string | null; total: number }> {
  const l: any = await dcGet(`leads/${leadId}`, { "complete[additionalFields]": "true" }, key);
  const lista: any[] = l?.additionalFields ?? l?.data?.additionalFields ?? [];
  const f = lista.find((x: any) => String(x?.additionalField?.id ?? x?.additionalFieldId ?? x?.id ?? "") === fieldId);
  return { valor: f ? String(f.value ?? f?.additionalFieldValue ?? "") : null, total: lista.length };
}

/** Descobre (uma vez) como gravar campo adicional, no lead de teste. Só mexe no campo "Trilha var 1". */
export async function descobrirModo(leadTesteId: string, now = Date.now()): Promise<string> {
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return "sem chave do DataCrazy";
  const salvo = await readCfg<{ modo?: Modo | null; tentativas?: number; at?: string }>(MODO_KEY, {});
  if (salvo.modo) return `já descoberto: ${salvo.modo}`;
  // 3 tentativas por dia; no dia seguinte tenta de novo.
  if ((salvo.tentativas || 0) >= 3 && salvo.at && now - Date.parse(salvo.at) < 24 * 3600_000) return "não foi possível descobrir hoje (3 tentativas)";
  const antes = await lerCampo(leadTesteId, CAMPOS_TRILHA[0], key);
  const diag: string[] = [];
  for (const modo of MODOS) {
    const marca = `teste-${modo}-${now}`;
    ultimaResposta = "";
    const st = await escrever(modo, leadTesteId, CAMPOS_TRILHA[0], marca, key).catch(() => 0);
    diag.push(`${modo}: ${st} ${ultimaResposta.replace(/\s+/g, " ").slice(0, 90)}`);
    if (st < 200 || st >= 300) continue;
    const depois = await lerCampo(leadTesteId, CAMPOS_TRILHA[0], key).catch(() => ({ valor: null, total: 0 }));
    diag[diag.length - 1] += ` · leu: ${depois.valor ?? "nada"}`;
    if (depois.valor === marca) {
      // Um PATCH que troca a lista inteira apagaria os outros campos: só aceita se os demais continuaram lá.
      const seguro = depois.total >= antes.total || antes.total <= 1;
      if (!seguro) continue;
      await writeCfg(MODO_KEY, { modo, at: new Date(now).toISOString(), diag });
      return `descoberto: ${modo}`;
    }
  }
  const tent = salvo.at && now - Date.parse(salvo.at) >= 24 * 3600_000 ? 1 : (salvo.tentativas || 0) + 1;
  await writeCfg(MODO_KEY, { modo: null, tentativas: tent, at: new Date(now).toISOString(), diag });
  return "nenhum jeito funcionou ainda";
}

/** Grava {{1}}, {{2}}, {{3}} do passo nos campos "Trilha var" do lead. Os que o passo não usa ficam com "-". */
export async function gravarVariaveis(leadId: string, valores: string[]): Promise<{ ok: boolean; erro: string | null }> {
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return { ok: false, erro: "sem chave do DataCrazy" };
  const { modo } = await readCfg<{ modo?: Modo | null }>(MODO_KEY, {});
  if (!modo) return { ok: false, erro: "o painel ainda não sabe gravar os campos do DataCrazy (aguardando o teste)" };
  for (let i = 0; i < CAMPOS_TRILHA.length; i++) {
    const v = (valores[i] ?? "-").slice(0, 200);
    const st = await escrever(modo, leadId, CAMPOS_TRILHA[i], v, key).catch(() => 0);
    if (st < 200 || st >= 300) return { ok: false, erro: `DataCrazy recusou o campo Trilha var ${i + 1} (${st || "sem resposta"})` };
  }
  return { ok: true, erro: null };
}
