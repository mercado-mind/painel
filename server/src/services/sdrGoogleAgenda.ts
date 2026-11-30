/**
 * Agenda do Google do Kaue para o Google Meet da cadência (30/11).
 * Fala com um Google Apps Script publicado na conta dele (docs/agenda-google-apps-script.gs): ele lê os horários livres,
 * cria o evento com link do Meet e manda o convite por e-mail. Sem SDR_AGENDA_GOOGLE_URL e SDR_AGENDA_GOOGLE_SECRET,
 * tudo segue como antes (a IA marca na agenda do painel e você recebe o aviso para mandar o link).
 */
const BR_MS = 3 * 3600_000;
const url = () => process.env.SDR_AGENDA_GOOGLE_URL?.trim() || "";
const segredo = () => process.env.SDR_AGENDA_GOOGLE_SECRET?.trim() || "";
export const agendaGoogleAtiva = () => !!(url() && segredo());

async function chamar<T>(body: Record<string, unknown>, fetcher: typeof fetch = fetch): Promise<T> {
  const res = await fetcher(url(), { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...body, secret: segredo() }), redirect: "follow" });
  const txt = await res.text();
  let j: any = null;
  try { j = JSON.parse(txt); } catch { throw new Error(`agenda do Google respondeu ${res.status} sem JSON`); }
  if (!j?.ok) throw new Error(`agenda do Google: ${String(j?.erro || "erro")}`);
  return j as T;
}

let cache: { at: number; slots: number[] } | null = null;
/** Inícios livres (30 min) nos próximos dias úteis, a partir de 2 h de agora. Cache de 5 min. */
export async function horariosLivres(now = Date.now(), fetcher: typeof fetch = fetch): Promise<number[]> {
  if (cache && now - cache.at < 5 * 60_000) return cache.slots.filter((s) => s > now + 2 * 3600_000);
  const r = await chamar<{ slots: string[] }>({ action: "livres", desde: new Date(now + 2 * 3600_000).toISOString(), dias: 6, ini: "08:30", fim: "17:00", almoco: ["12:00", "13:00"], duracao: 30, passo: 30 }, fetcher);
  const slots = (r.slots || []).map((s) => Date.parse(s)).filter(Number.isFinite).sort((a, b) => a - b);
  cache = { at: now, slots };
  return slots;
}
export const limparCacheAgenda = () => { cache = null; };

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const rotuloHorario = (at: number) => { const p = new Date(at - BR_MS); return `${DIAS[p.getUTCDay()]} ${String(p.getUTCDate()).padStart(2, "0")}/${String(p.getUTCMonth() + 1).padStart(2, "0")} ${String(p.getUTCHours()).padStart(2, "0")}:${String(p.getUTCMinutes()).padStart(2, "0")}`; };
/** Até 3 horários por dia, nos 3 primeiros dias com vaga: o bastante para a IA propor dois sem despejar a agenda. */
export function resumoLivres(slots: number[]): string[] {
  const porDia = new Map<string, number[]>();
  for (const s of slots) { const k = new Date(s - BR_MS).toISOString().slice(0, 10); if (!porDia.has(k)) porDia.set(k, []); porDia.get(k)!.push(s); }
  const out: string[] = [];
  for (const [, l] of [...porDia.entries()].slice(0, 3)) {
    const escolha = l.length <= 3 ? l : [l[0], l[Math.floor(l.length / 2)], l[l.length - 1]];
    out.push(...escolha.map(rotuloHorario));
  }
  return out;
}

export type Marcado = { ok: true; id: string; link: string | null } | { ok: false; erro: string };
/** Cria o evento com Meet. Com e-mail, o Google manda o convite para o lead. "ocupado" = alguém pegou o horário. */
export async function marcarMeet(p: { inicio: number; nome: string; email: string | null; telefone: string | null; notas: string }, fetcher: typeof fetch = fetch): Promise<Marcado> {
  try {
    const r = await chamar<{ id: string; link?: string }>({
      action: "marcar", inicio: new Date(p.inicio).toISOString(), duracao: 30,
      titulo: `Análise de publicidade · ${p.nome} (Mercado Mind)`,
      descricao: [`Lead: ${p.nome}`, p.telefone ? `WhatsApp: ${p.telefone}` : "", p.notas, "Marcado pela IA do atendimento."].filter(Boolean).join("\n"),
      email: p.email || "",
    }, fetcher);
    limparCacheAgenda();
    return { ok: true, id: r.id, link: r.link || null };
  } catch (e: any) { return { ok: false, erro: String(e?.message || "falha").replace(/^agenda do Google: /, "") }; }
}

/** Último e-mail que o lead escreveu na conversa. */
export function emailDoLead(textos: string[]): string | null {
  for (const t of [...textos].reverse()) { const m = /[\w.+-]+@[\w-]+(\.[\w-]+)+/.exec(t); if (m) return m[0].toLowerCase().slice(0, 120); }
  return null;
}
