/**
 * Calendário das aulas ao vivo da comunidade (02/12): tema, horário, descrição e banner de cada quinta.
 * A cadência (C3 e convite A1) e a IA usam a aula da semana; sem aula cadastrada, valem o tema e o horário padrão das trilhas.
 */
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "./comercialData";

export const AULAS_KEY = "sdr_aulas";
export type Aula = { data: string; hora: string; tema: string; descricao: string; imagem: string; semAula?: boolean };
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const hojeSp = (now: number) => new Date(now - 3 * 3600_000).toISOString().slice(0, 10);
const somaDias = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function limparAula(raw: any): Aula | null {
  const data = String(raw?.data || "");
  if (!DATA.test(data)) return null;
  const t = (v: any, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const img = t(raw?.imagem, 400);
  return { data, hora: t(raw?.hora, 20), tema: t(raw?.tema, 160), descricao: String(raw?.descricao ?? "").trim().slice(0, 800), imagem: /^https:\/\/\S+$/i.test(img) ? img : "", semAula: raw?.semAula === true };
}
export async function lerAulas(): Promise<Aula[]> {
  const raw = await readCfg<any[]>(AULAS_KEY, []);
  return (Array.isArray(raw) ? raw : []).map(limparAula).filter((a): a is Aula => !!a).sort((a, b) => a.data.localeCompare(b.data));
}
export async function salvarAula(a: Aula, now = Date.now()): Promise<Aula[]> {
  const todas = (await lerAulas()).filter((x) => x.data !== a.data && x.data >= somaDias(hojeSp(now), -60));
  const vazia = !a.tema && !a.descricao && !a.imagem && !a.hora && !a.semAula;
  const novas = vazia ? todas : [...todas, a].sort((x, y) => x.data.localeCompare(y.data));
  await writeCfg(AULAS_KEY, novas.slice(-60));
  return novas;
}

/** Próximas N quintas (a de hoje entra até o fim do dia), com o que já foi cadastrado em cada uma. */
export function proximasQuintas(salvas: Aula[], now = Date.now(), n = 8, horaPadrao = "20h", temaPadrao = ""): (Aula & { cadastrada: boolean })[] {
  const hoje = hojeSp(now);
  const dow = new Date(`${hoje}T12:00:00Z`).getUTCDay();
  let d = somaDias(hoje, (4 - dow + 7) % 7);
  const out: (Aula & { cadastrada: boolean })[] = [];
  // Aulas cadastradas fora de quinta (aula extra) também aparecem.
  const extras = salvas.filter((a) => a.data >= hoje && new Date(`${a.data}T12:00:00Z`).getUTCDay() !== 4);
  for (let i = 0; i < n; i++, d = somaDias(d, 7)) {
    const s = salvas.find((a) => a.data === d);
    out.push(s ? { ...s, hora: s.hora || horaPadrao, cadastrada: true } : { data: d, hora: horaPadrao, tema: i === 0 ? temaPadrao : "", descricao: "", imagem: "", semAula: false, cadastrada: false });
  }
  return [...out, ...extras.map((a) => ({ ...a, cadastrada: true }))].sort((a, b) => a.data.localeCompare(b.data));
}

/** A aula desta semana (a próxima a partir de hoje, até 7 dias), se cadastrada com tema. */
export function aulaDaSemana(salvas: Aula[], now = Date.now()): Aula | null {
  const hoje = hojeSp(now), lim = somaDias(hoje, 7);
  // A próxima aula marcada (a de hoje conta). Se ela está como "sem aula", não pula para a da semana seguinte.
  const a = salvas.find((x) => x.data >= hoje && x.data <= lim);
  return a && a.tema && !a.semAula ? a : null;
}
/** Trilhas com o tema e o horário da aula da semana (quando cadastrada). */
export async function comAulaDaSemana<T extends { aulaHora: string; aulaTema: string; aulaData?: string }>(cfg: T, now = Date.now()): Promise<T> {
  const salvas = await lerAulas().catch(() => null);
  if (!salvas) return cfg; // não conseguiu ler: mantém o que está nas trilhas
  const a = aulaDaSemana(salvas, now);
  // O calendário manda: semana sem aula (recesso) ou sem tema = sem tema (o C3 e o convite A1 não saem com tema velho).
  return a ? { ...cfg, aulaTema: a.tema, aulaHora: a.hora || cfg.aulaHora, aulaData: a.data } : { ...cfg, aulaTema: "", aulaData: "" };
}
const DIA_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
/** Linha para a IA: qual é a próxima aula ao vivo. */
export async function textoAulaParaIa(now = Date.now()): Promise<string> {
  const a = aulaDaSemana(await lerAulas().catch(() => []), now);
  if (!a) return "";
  const dia = DIA_SEMANA[new Date(`${a.data}T12:00:00Z`).getUTCDay()];
  return `\n- PRÓXIMA AULA AO VIVO DA COMUNIDADE: ${dia}, ${a.data.slice(8, 10)}/${a.data.slice(5, 7)}${a.hora ? `, às ${a.hora}` : ""}. Tema: "${a.tema}".${a.descricao ? ` Sobre: ${a.descricao.slice(0, 300)}` : ""} Cite quando for oferecer a comunidade ou quando o lead não quiser agora.`;
}

/** Banner da aula: guarda a imagem num bucket público e devolve o link. */
export async function subirImagemAula(base64: string, tipo: string, data: string): Promise<string> {
  if (!DATA.test(data)) throw new Error("data inválida");
  const ext = /png/i.test(tipo) ? "png" : /webp/i.test(tipo) ? "webp" : "jpg";
  const buf = Buffer.from(String(base64).replace(/^data:[^;]+;base64,/, ""), "base64");
  if (!buf.length || buf.length > 3 * 1024 * 1024) throw new Error("imagem vazia ou maior que 3 MB");
  const bucket = "sdr-aulas";
  const { data: b } = await supabase.storage.getBucket(bucket);
  if (!b) await supabase.storage.createBucket(bucket, { public: true, fileSizeLimit: 3 * 1024 * 1024 });
  const path = `${data}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, buf, { contentType: ext === "jpg" ? "image/jpeg" : `image/${ext}`, upsert: true });
  if (error) throw new Error(error.message);
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
