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

let cache: Record<string, { at: number; slots: number[] }> = {};
/** Inícios livres de 15 em 15 nos próximos dias úteis, a partir de 10 min de agora: o quanto antes, melhor. Cache de 2 min.
 *  Ligação: 30 min, até 17h30. Meet: 1 hora (é o tempo da análise), terminando até 17h (último início 16h). */
export async function horariosLivres(now = Date.now(), fetcher: typeof fetch = fetch, meet = false): Promise<number[]> {
  const k = meet ? "meet" : "ligacao", c = cache[k];
  if (c && now - c.at < 2 * 60_000) return c.slots.filter((s) => s >= now + 10 * 60_000);
  const r = await chamar<{ slots: string[] }>({ action: "livres", desde: new Date(Math.ceil((now + 10 * 60_000) / (5 * 60_000)) * 5 * 60_000).toISOString(), dias: 15, ini: "08:15", fim: meet ? "17:00" : "17:30", almoco: ["12:00", "13:00"], duracao: meet ? 60 : 30, passo: 15 }, fetcher);
  const slots = (r.slots || []).map((s) => Date.parse(s)).filter(Number.isFinite).sort((a, b) => a - b);
  cache[k] = { at: now, slots };
  return slots;
}
export const limparCacheAgenda = () => { cache = {}; };

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const rotuloHorario = (at: number) => { const p = new Date(at - BR_MS); return `${DIAS[p.getUTCDay()]} ${String(p.getUTCDate()).padStart(2, "0")}/${String(p.getUTCMonth() + 1).padStart(2, "0")} ${String(p.getUTCHours()).padStart(2, "0")}:${String(p.getUTCMinutes()).padStart(2, "0")}`; };
/** Os 6 horários livres mais cedo: a IA propõe sempre os primeiros (de preferência ainda hoje, daqui a minutos). */
export function resumoLivres(slots: number[]): string[] {
  return [...slots].sort((a, b) => a - b).slice(0, 6).map(rotuloHorario);
}
const hhmm = (at: number) => { const p = new Date(at - BR_MS); return `${String(p.getUTCHours()).padStart(2, "0")}:${String(p.getUTCMinutes()).padStart(2, "0")}`; };
/** Todas as janelas livres por dia útil (até 10 dias úteis = esta semana e a que vem), juntando inícios seguidos: "seg 30/11: 13:00 a 14:00, 15:00 a 17:00". Assim a IA nunca acha que a lista acabou. */
export function janelasLivres(slots: number[], dias = 10, passo = 15 * 60_000): string[] {
  const porDia = new Map<string, number[]>();
  for (const s of [...slots].sort((a, b) => a - b)) { const d = rotuloHorario(s).slice(0, 9); (porDia.get(d) || porDia.set(d, []).get(d)!).push(s); }
  return [...porDia.entries()].slice(0, dias).map(([d, l]) => {
    const j: string[] = []; let ini = l[0], ant = l[0];
    for (const s of l.slice(1).concat(NaN)) { if (s - ant === passo) { ant = s; continue; } j.push(ini === ant ? hhmm(ini) : `${hhmm(ini)} a ${hhmm(ant)}`); ini = ant = s; }
    return `${d}: ${j.join(", ")}`;
  });
}

export type Marcado = { ok: true; id: string; link: string | null } | { ok: false; erro: string };
/** Cria o evento com Meet. Com e-mail, o Google manda o convite para o lead. "ocupado" = alguém pegou o horário. */
export async function marcarMeet(p: { inicio: number; nome: string; email: string | null; telefone: string | null; notas: string; titulo?: string; duracao?: number; semMeet?: boolean }, fetcher: typeof fetch = fetch): Promise<Marcado> {
  try {
    const r = await chamar<{ id: string; link?: string }>({
      action: "marcar", inicio: new Date(p.inicio).toISOString(), duracao: p.duracao || 60,
      titulo: p.titulo || `Análise de publicidade · ${p.nome} (Mercado Mind)`,
      descricao: [`Lead: ${p.nome}`, p.telefone ? `WhatsApp: ${p.telefone}` : "", p.notas, "Marcado pela IA do atendimento."].filter(Boolean).join("\n"),
      email: p.email || "", semMeet: !!p.semMeet,
    }, fetcher);
    limparCacheAgenda();
    return { ok: true, id: r.id, link: r.link || null };
  } catch (e: any) { return { ok: false, erro: String(e?.message || "falha").replace(/^agenda do Google: /, "") }; }
}

/** Lead mandou o e-mail depois de marcar: põe ele como convidado no evento (o Google manda o convite). */
export async function convidarNoMeet(eventId: string, email: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  try { await chamar({ action: "convidar", id: eventId, email }, fetcher); return true; } catch { return false; }
}

/** Último e-mail que o lead escreveu na conversa. */
export function emailDoLead(textos: string[]): string | null {
  for (const t of [...textos].reverse()) { const m = /[\w.+-]+@[\w-]+(\.[\w-]+)+/.exec(t); if (m) return m[0].toLowerCase().slice(0, 120); }
  return null;
}

/** Remarcação no mesmo evento (o Meet e o convite continuam os mesmos; o convidado recebe a atualização). */
export async function moverEvento(id: string, inicio: number, duracao: number, fetcher: typeof fetch = fetch): Promise<Marcado> {
  try {
    const r = await chamar<{ ok: boolean; id: string; link?: string | null; erro?: string }>({ action: "mover", id, inicio: new Date(inicio).toISOString(), duracao }, fetcher);
    limparCacheAgenda();
    return { ok: true, id: r.id || id, link: r.link || null };
  } catch (e: any) { return { ok: false, erro: String(e?.message || "falha").replace(/^agenda do Google: /, "") }; }
}
/** Tira o evento antigo da agenda (troca de ligação para Meet). */
export async function cancelarEvento(id: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  try { await chamar({ action: "cancelar", id }, fetcher); limparCacheAgenda(); return true; } catch { return false; }
}

export type EventoAgenda = { titulo: string; inicio: string; fim: string; criador: string; convidados: string[]; meet: string };
/** 06/12: eventos da agenda do Kaue (precisa da ação "eventos" no Apps Script; sem ela, devolve null). */
export async function eventosDaAgenda(desde: number, ate: number, fetcher: typeof fetch = fetch): Promise<EventoAgenda[] | null> {
  if (!agendaGoogleAtiva()) return null;
  try { const r = await chamar<{ eventos: EventoAgenda[] }>({ action: "eventos", desde: new Date(desde).toISOString(), ate: new Date(ate).toISOString() }, fetcher); return r.eventos || []; }
  catch { return null; }
}
