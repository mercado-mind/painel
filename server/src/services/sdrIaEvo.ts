/**
 * IA de atendimento pelo Evolution (26/11): o ÚNICO canal da conversa (o DataCrazy fica só com templates). Roda no worker,
 * disparada pelo webhook (8 s depois da última mensagem do lead) e pela rotina de 15 min (quem escreveu fora do horário ou se um aviso se perdeu).
 * Regra de segurança do número: a IA só responde quem JÁ recebeu uma mensagem nossa (template) antes e respondeu; nunca inicia conversa.
 * Mesmas travas da IA pelo DataCrazy: escopo "teste", horário da aba IA, tag Não contatar (em qualquer cadastro do telefone),
 * teto de tokens, trava de ritmo contra outra automação + tetos de 40/15 min e 150/24 h, "sem interesse" para de vez, e silêncio quando um humano
 * do time respondeu (pelo app OU pela caixa do DataCrazy) há menos de 3 h.
 * Envio: só pelo Evolution. Número desconectado ou envio recusado = não responde (o painel mostra a IA parada); nada vai pelo DataCrazy.
 * O histórico dessas conversas fica no painel (sdr_wa_messages).
 */
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "./comercialData";
import { PRICES, sdrApiKey } from "./sdrRobot";
import { dcGet, listOf, leadRow, messageRow, phoneKey } from "./comercialSync";
import { formRevenue } from "./comercialSdr";
import { SDR_IA_CFG_KEY, SDR_IA_USO_KEY, IA_CFG_PADRAO, cleanIaCfg, dentroDoHorario, respostasFixas, turnoSimulado, faturamentoDoQuiz, gestaoCompletaAtiva, type IaCfg, type Msg, type TurnoIa } from "./sdrIa";
import { SDR_IA_LOG_KEY, HUMANO_MS, norm, bloqueadoPorTag, marcarLigacao, type IaLog } from "./sdrIaRunner";
import { agendaGoogleAtiva, horariosLivres, marcarMeet, moverEvento, cancelarEvento, resumoLivres, janelasLivres, rotuloHorario, emailDoLead, convidarNoMeet, type Marcado } from "./sdrGoogleAgenda";
import { enviarTexto, instanciaConectada, sdrInstance, evoCfg, mostrarDigitando, digitando, midiaBase64, type EvoMsg } from "./sdrEvolution";

/** Fila só quando precisa (abrir no import prenderia o processo nos testes). */
const fila = async () => (await import("../queues/comercialQueue")).getSdrRoundQueue();
const ESTADO_KEY = "sdr_ia_evo_estado", ESTADO_DC_KEY = "sdr_ia_estado";
const JANELA_MS = 23 * 3600_000;
const ms = (iso: string) => Date.parse(iso);
// Limites anti-loop (janela móvel, não acumulam). Conversa quente gera muita mensagem: o teto é alto (40 em 15 min, 150 em 24h).
// O que pega robô de verdade é o ritmo: "lead" respondendo em menos de 4 s depois da IA, várias vezes seguidas.
const RAJADA_MS = 15 * 60_000, MAX_RAJADA = 40, DIA_MS = 24 * 3600_000, MAX_POR_DIA = 150, RITMO_ROBO_MS = 4_000, MAX_RESPOSTAS_ROBO = 5;
/** Quantas vezes o "lead" respondeu em menos de 4 s depois de uma mensagem da IA (humano lê e digita; automação responde na hora). */
export function respostasDeRobo(msgs: { at: string; source: string; from_me: boolean }[]): number {
  const l = [...msgs].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)); let n = 0;
  for (let i = 1; i < l.length; i++) if (!l[i].from_me && l[i - 1].source === "ia" && Date.parse(l[i].at) - Date.parse(l[i - 1].at) < RITMO_ROBO_MS) n++;
  return n;
}

/** Contexto para a IA: respostas do quiz e a trilha com o último template que o lead recebeu (27/11). */
export async function contextoDoLead(lead: { id: string; commercial?: any }): Promise<string> {
  const quiz = (Array.isArray(lead.commercial) ? lead.commercial : [])
    .map((f: any) => ({ l: String(f?.label || "").replace(/\s+/g, " ").trim().slice(0, 60), v: String(f?.value ?? "").replace(/\s+/g, " ").trim().slice(0, 120) }))
    .filter((f: { l: string; v: string }) => f.l && f.v && !/^meta\b|controle|utm|fbclid|gclid/i.test(f.l)).slice(0, 12);
  const linhas = quiz.map((f: { l: string; v: string }) => `- ${f.l}: ${f.v}`);
  // Começou o formulário e não terminou: a IA retoma e coleta (uma pergunta por vez) antes de decidir o caminho.
  if (!quiz.some((f: { l: string }) => /fatur/i.test(f.l))) linhas.push('- FORMULÁRIO INCOMPLETO: ele começou e não terminou; não temos faturamento nem investimento em anúncios. Ele recebeu a mensagem "vi que você começou o nosso quiz e não chegou ao final". Retome leve ("vi que você começou o formulário e não finalizou, me conta rapidinho") e descubra, UMA pergunta por mensagem: o que ele vende no Mercado Livre, quanto fatura por mês e se já investe em anúncios. Não ofereça reunião, comunidade ou curso antes de saber o faturamento. Com o faturamento, siga o caminho normal.');
  try {
    const { data: tr } = await supabase.from("sdr_trilhas").select("trilha, enviados, origem, material").eq("lead_id", lead.id).maybeSingle();
    if (tr) {
      const { TODOS_PASSOS, PASSO_AULA, PASSOS_POS, NOME_TRILHA } = await import("./sdrTrilhas");
      const env = (Array.isArray(tr.enviados) ? tr.enviados : []).filter((x: any) => !x.erro);
      const ult = env[env.length - 1], passo = ult ? [...TODOS_PASSOS(), PASSO_AULA, ...PASSOS_POS].find((p) => p.cod === ult.cod) : null;
      linhas.push(`- Trilha: ${NOME_TRILHA[tr.trilha as keyof typeof NOME_TRILHA] || tr.trilha}${passo ? ` (última mensagem recebida: ${passo.titulo})` : ""}`);
      if ((tr as any).origem === "instagram") linhas.push(await contextoInstagram((tr as any).material, tr.trilha));
      if ((tr as any).origem === "reativacao") linhas.push(CONTEXTO_REATIVACAO);
    }
  } catch { /* sem trilha */ }
  const fat = quiz.find((f: { l: string }) => /fatur/i.test(f.l))?.v, ads = quiz.find((f: { l: string }) => /investe|ads|an[uú]ncio/i.test(f.l))?.v;
  const t = tacosEstimado(fat, ads);
  // Não passa a faixa calculada para a IA (ex.: "entre 15% e 66%" soa chute): só a conclusão contra a referência de 5%.
  if (t) linhas.push(t.min > 5
    ? "- TACOS (investimento em ads ÷ faturamento) pelo que ele preencheu: ACIMA de 5%. Nossos clientes rodam abaixo de 5%. Diga assim, sem citar faixa ou percentual calculado: \"pelo que você preencheu, seu TACOS tá acima de 5%, e acima disso já é dinheiro saindo pelo ralo\"."
    : t.max > 5
      ? "- TACOS pelo que ele preencheu: pode estar acima de 5% (nossos clientes rodam abaixo de 5%). Não cite faixa nem percentual calculado: diga que pode estar acima de 5% e pergunte quanto ele vende de fato pelos anúncios por mês para cravar."
      : "- TACOS pelo que ele preencheu: abaixo de 5%, dentro do que nossos clientes rodam. O ângulo é escalar as vendas com o mesmo nível de investimento. Não cite percentual calculado.");
  return linhas.join("\n") + await import("./sdrAulas").then((a) => a.textoAulaParaIa()).catch(() => "");
}

/**
 * 02/12: lead que pegou material no Instagram. Não preencheu o formulário de gestão; pediu um material. A IA ajuda primeiro,
 * sempre aponta o próximo passo (curso, comunidade ou análise) e faz o mini-diagnóstico quando ele já vende.
 */
async function contextoInstagram(chave: string | null, trilha: string): Promise<string> {
  const { materialIg, bibliotecaParaIa } = await import("./sdrMateriaisIg");
  const m = await materialIg(chave).catch(() => null);
  const destino = trilha === "curso" ? "o curso Mercado Livre na prática" : trilha === "publicidade" ? "a análise gratuita da publicidade por Google Meet (gestão)" : "a comunidade";
  return [
    `- ORIGEM: Instagram do Kaue. Ele pegou ${m ? `${m.nome} (${m.link})` : "um material"} pelo formulário curto. NÃO veio do formulário de gestão: nunca diga "vi que você preencheu o formulário de gestão" nem "o quiz".`,
    `- Se disser que o material não abriu, reenvie o link acima na hora.`,
    `- Caminho deste lead: ${destino}. Ajude de verdade primeiro (uma dica ou um número sobre o que ele contou) e termine apontando esse próximo passo, sem empurrar. "Agora não" se respeita.`,
    trilha !== "curso" ? `- Mini-diagnóstico (se ele já vende e ainda não contou): pergunte, UMA por mensagem, quanto fatura por mês e quanto gasta com anúncio no Mercado Livre por mês. Com os dois, diga em palavras simples "de cada 100 reais que você vende, uns X vão pra anúncio" e compare com a referência de até 5 a cada 100. Não use a sigla TACOS sem explicar.` : "",
    `- Biblioteca (pode mandar 1 material por dia, o que combinar com a dúvida dele, sempre com o link):\n${bibliotecaParaIa()}`,
  ].filter(Boolean).join("\n");
}

/** 04/12: lead antigo que recebeu a mensagem de reativação ("lembrei de você, como estão as vendas?"). */
export const CONTEXTO_REATIVACAO = `- ORIGEM: REATIVAÇÃO. Ele deixou contato com a gente há um tempo e não avançou. Agora recebeu "lembrei de você, como estão as vendas por aí hoje?". Não fale do formulário antigo como se fosse ontem; trate como retomada de contato, leve, de quem lembrou dele.
- O que ele contar AGORA vale mais que o formulário antigo. Descubra primeiro, uma pergunta por mensagem: se já vende no Mercado Livre, há quanto tempo, quantas vendas por mês, o que trava.
- Fatura a partir de 30 mil: gestão de publicidade (o diagnóstico do TACOS e a reunião, como no CAMINHO DO LEAD).
- Já vende, mas abaixo de 30 mil: comunidade; se a GESTÃO COMPLETA estiver ligada em PRODUTOS E SERVIÇOS, antes veja se ele tem perfil para ela (como descrito lá). Nunca fale valor da gestão.
- Ainda não vende: o caminho é o curso, com a mesma calma (entender o momento antes de oferecer).
- Se ele sumir no meio, as retomadas são cutucadas leves de quem quer ajudar ("e aí, conseguiu ver?"), nunca cobrança.`;

/** Faixa em reais a partir do texto do quiz ("R$ 50.000 - R$ 100.000", "R$ 2 mil a 5 mil", "Acima de R$ 100 mil"). */
export function faixaReais(txt: string | undefined | null): [number, number] | null {
  if (!txt) return null;
  const nums = [...String(txt).toLowerCase().matchAll(/(\d+(?:[.,]\d+)*)\s*(mil|k)?/g)].map((m) => { let n = Number(m[1].replace(/\.(?=\d{3}\b)/g, "").replace(",", ".")); if (m[2]) n *= 1000; return n; }).filter((n) => n > 0);
  if (!nums.length) return null;
  if (nums.length === 1) return /acima|mais de|\+/i.test(txt) ? [nums[0], nums[0] * 2] : /at[ée]|menos de/i.test(txt) ? [0, nums[0]] : [nums[0], nums[0]];
  return [Math.min(nums[0], nums[1]), Math.max(nums[0], nums[1])];
}
/** TACOS estimado em % (faixa): mínimo = menor investimento ÷ maior faturamento; máximo = maior investimento ÷ menor faturamento. */
export function tacosEstimado(fat: string | undefined | null, ads: string | undefined | null): { min: number; max: number; texto: string } | null {
  const f = faixaReais(fat), a = faixaReais(ads);
  if (!f || !a || f[1] <= 0 || a[1] <= 0) return null;
  const min = Math.round((a[0] / f[1]) * 1000) / 10, max = f[0] > 0 ? Math.round((a[1] / f[0]) * 1000) / 10 : Math.round((a[1] / f[1]) * 1000) / 10;
  return { min, max, texto: min === max ? `cerca de ${min}%` : `entre ${min}% e ${max}%` };
}

export type WaRow = { id: string; phone_key: string; phone?: string | null; lead_id: string | null; from_me: boolean; source: string; body: string; at: string; push_name?: string | null };
type Estado = Record<string, { ate: string; n: number; parou?: boolean; gestao?: boolean }>;
type Fala = { at: string; nossa: boolean; humana: boolean };

/**
 * Um humano do time assumiu? Alguém escreveu (não a IA, não template) DEPOIS de o lead já ter falado com a gente nas 24 h
 * anteriores, e há menos de 3 h. Template (1º contato, cadência) sai antes de o lead responder, então não conta.
 */
/** Avisos do sistema para quem liga (alerta, ligação marcada, lembrete). No telefone de teste, que também recebe os avisos, não contam como humano. */
/** Respostas automáticas dos fluxos do DataCrazy (botões do template de quiz incompleto etc.): saem do nosso número, mas não são alguém do time. */
const AUTO_DO_FLUXO = /^\s*(Tranquilo! Me conta por aqui|Claro! Me conta aqui qual é a sua dúvida|Perfeito! Quando fica melhor pra eu te ligar|Sem problema! Qual desses horários|Combinado! Qual horário do próximo dia útil|Combinado, .{1,40}! (Te ligo|No próximo dia útil)|Perfeito, .{1,40}! Já vou te ligar agora)/i;
export const ehAvisoDoSistema = (body: unknown) => /^\s*(📞|📅|📹|⏰|🔥|✅|☀️|⚠️)/u.test(String(body ?? "")) || AUTO_DO_FLUXO.test(String(body ?? ""));
export function humanoAssumiu(falas: Fala[], now: number): boolean {
  const ord = [...falas].sort((a, b) => ms(a.at) - ms(b.at));
  return ord.some((m, i) => m.nossa && m.humana && now - ms(m.at) < HUMANO_MS && ord.slice(0, i).some((p) => !p.nossa && ms(m.at) - ms(p.at) < 24 * 3600_000));
}

/**
 * 04/12 (Ozeias, Ferdinando): mensagem automática do WhatsApp Business do lead ("Olá! Você está em contato com a V-tec",
 * "não estamos disponíveis no momento"). Chega segundos depois da nossa, ou tem cara de automático. Não é o lead falando.
 */
const AUTO_RE = /(agradecemos (o seu |seu |a sua |sua |pelo )?(contato|mensagem)|n[ãa]o estamos dispon[ií]ve(l|is)|responderemos (assim que|o mais|em breve|logo)|retornaremos (assim que|o mais|em breve|logo)|hor[áa]rio de (atendimento|funcionamento)|mensagem autom[áa]tica|resposta autom[áa]tica|em que (podemos|posso) (te )?ajudar|como (podemos|posso) (te )?ajudar|obrigad[oa] por (entrar em contato|nos contatar|sua mensagem|seu contato)|seja bem[- ]?vind[oa]|voc[êe] est[áa] (falando|em contato) com|no momento (n[ãa]o|estamos)|fora do (nosso )?hor[áa]rio)/i;
export function automaticasDoLead<T extends { id?: string; from_me: boolean; at: string; body?: string | null }>(ord: T[]): Set<T> {
  const auto = new Set<T>();
  let ultimaNossa = 0;
  for (const m of ord) {
    if (m.from_me) { ultimaNossa = ms(m.at); continue; }
    const rapida = ultimaNossa && ms(m.at) - ultimaNossa >= 0 && ms(m.at) - ultimaNossa < 8_000;
    if (AUTO_RE.test(String(m.body || "")) || (rapida && String(m.body || "").length > 25)) auto.add(m);
  }
  return auto;
}

/** Responder agora? Só quando o lead foi o último a falar, há menos de 23 h, e nenhum humano assumiu (fora do escopo de teste). */
export function decidir(msgs: WaRow[], now: number, escopoTeste: boolean): { ok: boolean; ultima?: WaRow; motivo?: string; automatica?: WaRow } {
  const todas = [...msgs].sort((a, b) => ms(a.at) - ms(b.at));
  const auto = automaticasDoLead(todas);
  // 05/12 (Pedro): o lead mandou "vim através do site" e o template de boas-vindas saiu 10 s depois. O template não é
  // resposta: o lead continua esperando a gente.
  const ord = todas.filter((m, i) => {
    if (auto.has(m)) return false;
    if (m.from_me && m.body === "[template]") {
      const antes = todas.slice(0, i).reverse().find((x) => !auto.has(x));
      if (antes && !antes.from_me && ms(m.at) - ms(antes.at) < 10 * 60_000) return false;
    }
    return true;
  });
  // Só o automático dele falou depois da nossa mensagem: não é conversa (nada a responder).
  if (todas.at(-1) && auto.has(todas.at(-1)!) && (!ord.at(-1) || ord.at(-1)!.from_me)) return { ok: false, motivo: "só a resposta automática do WhatsApp do lead", automatica: todas.at(-1) };
  const ultima = ord.at(-1);
  if (!ultima || ultima.from_me) return { ok: false, motivo: "o último a falar não foi o lead" };
  if (now - ms(ultima.at) > JANELA_MS) return { ok: false, motivo: "mensagem com mais de 23 h" };
  if (!escopoTeste && humanoAssumiu(ord.map((m) => ({ at: m.at, nossa: m.from_me, humana: m.from_me && m.source === "whatsapp" && m.body !== "[template]" && !ehAvisoDoSistema(m.body) })), now))
    return { ok: false, motivo: "alguém do time respondeu pelo app há menos de 3 h" };
  return { ok: true, ultima };
}

/** Histórico para a IA: as últimas 12 mensagens com texto (o lead e o nosso número). O automático do lead vai marcado. */
export const historico = (msgs: WaRow[]): Msg[] => {
  const ord = [...msgs].sort((a, b) => ms(a.at) - ms(b.at)).filter((m) => m.body.trim());
  const auto = automaticasDoLead(ord);
  const doTime = (m: WaRow) => m.from_me && m.source !== "ia" && m.body !== "[template]" && !ehAvisoDoSistema(m.body);
  return ord.slice(-12).map((m) => ({ de: m.from_me ? "ia" : "lead", texto: auto.has(m) ? `(resposta automática do WhatsApp dele, não foi ele quem escreveu) ${m.body}` : doTime(m) ? `(mensagem do TIME, escrita à mão por alguém do comercial) ${m.body}` : m.body }));
};

/**
 * Confere a caixa do DataCrazy (Cloud API), que pode não aparecer no Evolution, antes de a IA falar:
 * - "respondida": já saiu QUALQUER mensagem nossa (IA pelo plano B, humano ou template) depois da última do lead → não responde de novo;
 * - "humano": alguém do time respondeu ali há menos de 3 h → a IA fica quieta.
 */
type Conferencia = { situacao: "respondida" | "humano" | null; nossaAntes: boolean };
async function conferirDataCrazy(leadId: string, textosIa: string[], ultimaAt: string, now: number, templatesAt: number[] = []): Promise<Conferencia> {
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return { situacao: null, nossaAntes: false };
  const { data: conv } = await supabase.from("crm_conversations").select("id").eq("lead_id", leadId).order("last_message_at", { ascending: false }).limit(1).maybeSingle();
  if (!conv?.id) return { situacao: null, nossaAntes: false };
  let raw: any[];
  try { raw = listOf(await dcGet(`conversations/${conv.id}/messages`, { take: "15", skip: "0" }, key, now + 30_000)); }
  catch (e: any) { if (/erro 404/.test(String(e?.message))) return { situacao: null, nossaAntes: false }; throw e; } // conversa que não existe mais no DataCrazy
  const ia = new Set(textosIa.map(norm));
  // Template da cadência (sai pelo DataCrazy e aparece no Evolution como "[template]") não é alguém do time respondendo.
  const ehTemplate = (at: string) => templatesAt.some((t) => Math.abs(ms(at) - t) < 120_000);
  const falas: Fala[] = raw.map((m: any) => ({ m, r: messageRow(m, String(conv.id), leadId) })).filter((x: any) => x.r)
    .map((x: any) => ({ at: x.r.created_at, nossa: !x.r.inbound, humana: !x.r.inbound && !x.r.auto_msg && !ia.has(norm(x.m.body)) && !ehTemplate(x.r.created_at) && !ehAvisoDoSistema(x.m.body) && !/eu te ligo|te ligando agora/i.test(String(x.m.body ?? "")) }));
  // Mensagem nossa depois da última do lead, sem contar o espelho das respostas da própria IA (o DataCrazy pode registrá-las atrasado).
  const ordenadas = raw.map((m: any) => ({ m, r: messageRow(m, String(conv.id), leadId) })).filter((x: any) => x.r);
  const nossaAntes = ordenadas.some((x: any) => !x.r.inbound && ms(x.r.created_at) < ms(ultimaAt));
  if (ordenadas.some((x: any) => !x.r.inbound && ms(x.r.created_at) > ms(ultimaAt) && !ia.has(norm(x.m.body)))) return { situacao: "respondida", nossaAntes };
  return { situacao: humanoAssumiu(falas, now) ? "humano" : null, nossaAntes };
}

/** Trava por telefone (Redis, 90 s): dois workers ao mesmo tempo nunca respondem o mesmo lead duas vezes. */
async function travar(pk: string, ate: string): Promise<boolean> {
  try { const c: any = await (await fila()).client; return (await c.set(`sdr-evo-trava:${pk}:${ate}`, "1", "PX", 90_000, "NX")) === "OK"; }
  catch { return true; } // sem Redis o worker nem estaria rodando; não trava por isso
}

/** Saída definitiva (tag, limite, parou, já respondida): marca a mensagem como tratada para a varredura não voltar nela. */
async function marcarAte(pk: string, at: string) {
  const e = await readCfg<Estado>(ESTADO_KEY, {});
  e[pk] = { ...(e[pk] || { n: 0 }), ate: at };
  await writeCfg(ESTADO_KEY, e);
}

/** O lead mandou mensagem nova depois de `at`? (conferência antes de enviar, como no agente dos grupos) */
async function chegouNova(pk: string, instance: string, at: string): Promise<boolean> {
  const { data } = await supabase.from("sdr_wa_messages").select("id").eq("phone_key", pk).eq("instance", instance).eq("from_me", false).gt("at", at).limit(1);
  return !!data?.length;
}
/** Espera o lead parar de digitar: só começa quando a última mensagem dele tem pelo menos este tempo. */
export const SILENCIO_MS = 6_000;

export async function gravarSaida(row: Omit<WaRow, "push_name"> & { instance: string }) {
  await supabase.from("sdr_wa_messages").upsert(row, { onConflict: "id" });
}

/** Se há um Meet marcado (com evento no Google) e o lead mandou o e-mail agora, convida e devolve a confirmação. */
async function convidarSeMarcado(leadId: string, email: string | null): Promise<string | null> {
  if (!email || !agendaGoogleAtiva()) return null;
  const { data: rows } = await supabase.from("sdr_agenda").select("id, at, note").eq("lead_id", leadId).eq("status", "agendada").gte("at", new Date().toISOString()).order("at").limit(1);
  const r: any = rows?.[0];
  const ev = /ev:([\w-]+)/.exec(String(r?.note || ""))?.[1];
  if (!r || !ev || /convidado:/.test(String(r.note))) return null;
  if (!(await convidarNoMeet(ev, email))) return null;
  await supabase.from("sdr_agenda").update({ note: `${r.note} · convidado:${email}`, updated_at: new Date().toISOString() }).eq("id", r.id);
  return `pronto, te mandei o convite no ${email}\n\nnos vemos ${(() => { const d = rotuloHorario(Date.parse(r.at)); const hj = rotuloHorario(Date.now()).slice(0, 9) === d.slice(0, 9); return `${hj ? "hoje" : `dia ${d.slice(4, 9)}`} às ${d.slice(10).replace(":00", "h")}`; })()}`;
}

/** Na cadência com a agenda do Google ligada, a IA recebe os horários livres de verdade (e só propõe esses). */
const cheio = (at: number) => new Date(at).getUTCMinutes() === 0;
export async function livresParaIa(meet: boolean, now: number, email: string | null = null): Promise<string> {
  if (!agendaGoogleAtiva()) return "";
  try {
    // Meet: 1 hora, terminando até 17h. Ligação: 30 min, até 17h30.
    // Horários cheios (9h, 10h, 14h...): fica fácil o lead escolher. Exceção: se dá para fazer JÁ (próximos 30 min), oferece "agora".
    const brutos = await horariosLivres(now, fetch, meet);
    const todos = brutos.filter(cheio);
    const ja = !meet && brutos[0] && brutos[0] - now <= 30 * 60_000 && !cheio(brutos[0]) ? brutos[0] : null;
    const l = resumoLivres(todos);
    if (!l.length && !ja) return "";
    const oque = meet ? "o Google Meet (a análise leva até 1 hora; se ele perguntar, diga isso)" : "a ligação do Kaue";
    const fala = (at: number) => { const r = rotuloHorario(at), hoje = rotuloHorario(now).slice(0, 9) === r.slice(0, 9), amanha = rotuloHorario(now + 86_400_000).slice(0, 9) === r.slice(0, 9); const h = r.slice(10).replace(":00", "h"); return hoje ? `hoje às ${h}` : amanha ? `amanhã às ${h}` : `${r.slice(0, 9)} às ${h}`; };
    const porDia = new Map<string, number[]>(); for (const x of todos) { const d = rotuloHorario(x).slice(0, 9); (porDia.get(d) || porDia.set(d, []).get(d)!).push(x); }
    const doisPorDia = [...porDia.values()].slice(0, 10).map((v) => v.slice(0, 2).map(fala).join(" ou ")).join(" | ");
    const oferta = ja ? `agora mesmo (ligacao = ${rotuloHorario(ja)})${todos[0] ? ` ou ${fala(todos[0])}` : ""}` : todos.slice(0, 2).map(fala).join(" ou ");
    const base = `\n- AGENDA DO KAUE para ${oque}. CONFIDENCIAL: só para você escolher; nada desta lista (nem regras de horário) vai para o lead. Os horários que você ofereceu antes nesta conversa podem estar errados: vale SÓ o que está aqui agora.\n- OFERTA PADRÃO (os mais próximos de agora, sempre a preferência): ${oferta}. Sempre que for oferecer horário (inclusive quando ele perguntar "quais horários?" ou "não tem outro?"), ofereça exatamente esses dois. Se a ÚLTIMA mensagem dele pedir OUTRO DIA ("e amanhã?", "quinta", "semana que vem"), ofereça os dois mais cedo daquele dia, desta lista pronta: ${doisPorDia}. Se pedir um HORÁRIO específico que ESTÁ nas horas livres abaixo, aceite esse horário (não ofereça outros). Se pedir um que não dá ("só consigo às 19h"), ofereça os 2 livres mais próximos daquele horário no mesmo dia. Pedido de horário antigo não vale para outro dia e, se ele aceitar outro depois, tudo bem. Um pedido antigo dele não vale mais se ele voltou a perguntar.\n- Horas livres (uso interno): ${janelasLivres(todos, 10, 60 * 60_000).join(" | ")}.\n- COMO FALAR: direto e comercial, como uma pessoa ocupada que achou um encaixe: "Tenho hoje às 13h ou às 14h, qual fica melhor pra você?". No máximo 2 horários por mensagem. Nunca liste a agenda, nunca diga quantos horários tem, nunca explique regras (horas cheias, até que horas o Kaue liga), nunca narre o que está fazendo ("vou te passar", "pra ficar mais simples", "pra facilitar"). Se errou antes, não peça desculpas nem fale em confusão: só ofereça o certo. Diga "o Kaue, nosso especialista" só na primeira vez; depois é só "o Kaue". A data vai no campo ligacao.`;
    if (!meet) return base;
    // 06/12: o link da reunião não vai agora; quem manda é o lembrete, 10 min antes.
    // 06/12 (Kaue): processo certo ao marcar = confirma o horário, pede o e-mail para o convite na agenda dele, e avisa do lembrete e do link.
    return base + (email
      ? `\n- O e-mail dele já está aqui (${email}): o convite da agenda vai para ele automaticamente ao marcar. Não peça o e-mail de novo.`
      : "\n- AO MARCAR (na mesma resposta em que confirma o horário): peça o e-mail dele para mandar o convite na agenda (\"me passa seu e-mail que eu já te mando o convite na agenda\"). Não espere o e-mail para marcar. Se ele disser que não precisa, tudo bem, não insista.")
      + "\n- Ao marcar, diga também que você confirma com ele 1 hora antes e manda o link da reunião por aqui uns minutos antes. NUNCA invente nem mande link agora.";
  } catch { return ""; }
}

/** Palavras de uma frase, sem acento, pontuação, emoji e palavras curtas. */
const VAZIAS = new Set(["com", "que", "pra", "para", "por", "uma", "voce", "aqui", "ele", "ela", "mais", "isso", "esse", "essa", "dos", "das", "nos", "nas", "tem", "tah", "sim", "nao", "seu", "sua", "show", "beleza", "entao"]);
const palavrasDe = (t: string) => new Set(String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/https?:\/\/\S+/g, " link ").split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !VAZIAS.has(w)));
/** Tira as partes que repetem (≥ 75% das palavras da menor iguais) algo que a IA já mandou há pouco. Partes curtas ("show", "beleza") passam. */
export function semRepetir(partes: string[], anteriores: string[]): string[] {
  const ant = anteriores.map(palavrasDe);
  return partes.filter((p) => {
    const w = palavrasDe(p);
    if (w.size < 4) return true;
    return !ant.some((a) => { if (a.size < 4) return false; let c = 0; for (const x of w) if (a.has(x)) c++; return c / Math.min(w.size, a.size) >= 0.75; });
  });
}

/** Divide a resposta em até 3 mensagens (linha em branco = nova mensagem); o resto vai junto na última. */
export function partesDaResposta(texto: string): string[] {
  // Quebra como gente no WhatsApp: cada parágrafo/linha vira uma mensagem; parte longa (> 140) quebra nas frases. Até 4 balões.
  const linhas = String(texto || "").split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const p: string[] = [];
  for (const l of linhas) {
    if (l.length <= 140) { p.push(l); continue; }
    const frases = l.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g)?.map((f) => f.trim()).filter(Boolean) || [l];
    let atual = "";
    for (const f of frases) { if (atual && (atual + " " + f).length > 140) { p.push(atual); atual = f; } else atual = atual ? `${atual} ${f}` : f; }
    if (atual) p.push(atual);
  }
  const limpas = p.map(humanizar).filter(Boolean);
  if (!limpas.length) return [String(texto || "").trim()];
  return limpas.length <= 4 ? limpas : [...limpas.slice(0, 3), limpas.slice(3).join(" ")];
}

/** Tira a cara de texto de IA: sem travessão, sem ponto e vírgula, sem ponto final no fim do balão, no máximo uma exclamação. */
export function humanizar(t: string): string {
  let x = String(t || "").trim()
    .replace(/\s*[—–]\s*/g, ", ").replace(/;\s*/g, ", ").replace(/!{2,}/g, "!").replace(/\.{4,}/g, "...")
    .replace(/,\s*,/g, ",").replace(/\s{2,}/g, " ");
  let n = 0; x = x.replace(/!/g, () => (++n > 1 ? "" : "!"));
  if (/[^.]\.$/.test(x) && !/\b[A-Z]\.$/.test(x)) x = x.slice(0, -1); // ponto final no fim do balão fica de fora (reticências ficam)
  return x.trim();
}

/** Passos da cadência depois da tentativa de ligação: quem já recebeu algum deles e responde recebe a oferta do Google Meet. */
const PASSOS_MEET = new Set(["P1", "P2", "P3", "P4", "P5", "P6", "P7", "R1", "M1"]);
/** Primeiro contato (lead criado há menos de 3 min, ou ainda nem chegou ao CRM) sem template enviado: aguarda o template. */
export async function esperarTemplate(pk: string, instance: string, maxMs = 50_000, passoMs = 4_000): Promise<"sem_espera" | "chegou" | "desistiu"> {
  const inicio = Date.now();
  const { data: ja } = await supabase.from("sdr_wa_messages").select("id").eq("phone_key", pk).eq("instance", instance).eq("from_me", true).limit(1);
  if (ja?.length) return "sem_espera"; // já falamos com ele antes: conversa normal
  const { data: l } = await supabase.from("crm_leads").select("created_at").eq("phone_key", pk).order("created_at", { ascending: false }).limit(1);
  const criado = l?.[0]?.created_at ? Date.parse(String(l[0].created_at)) : null;
  if (criado != null && Date.now() - criado > 3 * 60_000) return "sem_espera"; // lead antigo escrevendo: não é o caso
  while (Date.now() - inicio < maxMs) {
    await new Promise((r) => setTimeout(r, passoMs));
    const { data: t } = await supabase.from("sdr_wa_messages").select("id").eq("phone_key", pk).eq("instance", instance).eq("from_me", true).limit(1);
    if (t?.length) return "chegou";
  }
  return "desistiu";
}

/** Evento da agenda ainda aberto para este lead (sdr_agenda agendada com "ev:" na nota). */
async function eventoAberto(leadId: string): Promise<{ ev: string; meet: boolean } | null> {
  const { data } = await supabase.from("sdr_agenda").select("note, at").eq("lead_id", leadId).eq("status", "agendada").order("at", { ascending: false }).limit(1);
  const note = String(data?.[0]?.note || ""), ev = /ev:([\w-]+)/.exec(note)?.[1];
  return ev ? { ev, meet: /^Google Meet/i.test(note) } : null;
}

/** O lead pediu para cancelar/desmarcar o horário marcado? */
export function pediuCancelar(t: string): boolean {
  return /\b(cancel[ae]r?|desmarc[ae]r?|n[ãa]o vou (conseguir|poder)|n[ãa]o (consigo|posso) mais|n[ãa]o vai dar|surgiu (um |uns )?(imprevisto|compromisso)|tive um imprevisto)/i.test(t);
}

/** Faturamento que o lead disse em qualquer ponto da conversa (até 300 mensagens): vale mais que o do formulário e não se perde quando a conversa cresce. */
async function faturamentoDaConversa(pk: string, instance: string): Promise<number | null> {
  const { data } = await supabase.from("sdr_wa_messages").select("body, at").eq("phone_key", pk).eq("instance", instance).eq("from_me", false).order("at", { ascending: true }).limit(300);
  const { faturamentoDoTexto } = await import("./sdrIa");
  return ((data || []) as any[]).map((m) => faturamentoDoTexto(String(m.body || ""))).filter((n): n is number => n != null).pop() ?? null;
}

/* ---------- Lead que escreve de outro número (02/12: Cida preencheu 13 99603-7251 e escreveu do 13 99798-3986) ---------- */
const ALIAS_KEY = "sdr_tel_alias";
/** Cadastros do telefone; se o número não está no CRM, usa o lead ligado a ele (escreveu de outro número). */
export async function cadastrosDoTelefone(pk: string): Promise<any[]> {
  const { data } = await supabase.from("crm_leads").select("id, name, tags, revenue, commercial, created_at, phone_masked").eq("phone_key", pk).order("created_at", { ascending: false }).limit(10);
  if (data?.length) return data as any[];
  const alias = (await readCfg<Record<string, string>>(ALIAS_KEY, {}))[pk];
  if (!alias) return [];
  const { data: l } = await supabase.from("crm_leads").select("id, name, tags, revenue, commercial, created_at, phone_masked").eq("id", alias).limit(1);
  return (l || []) as any[];
}
/** Todos os números de um lead: o do formulário e os que ele usou para escrever. */
export async function numerosDoLead(leadId: string, pk: string | null): Promise<string[]> {
  const al = await readCfg<Record<string, string>>(ALIAS_KEY, {});
  return [...new Set([pk, ...Object.keys(al).filter((k) => al[k] === leadId)].filter(Boolean) as string[])];
}
const semAcento = (t: string) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Mensagem de quem veio do site/formulário. */
export const veioDoSite = (t: string) => /vim atrav[eé]s do site|gest[aã]o de publicidade|preenchi (o )?formul|vi o an[uú]ncio|quiz/i.test(String(t || ""));
/** Lead recente (6 h) com o mesmo primeiro nome do WhatsApp e sem conversa ainda: é ele escrevendo de outro número. */
export function casarPorNome(push: string | null, leads: { id: string; name: string | null }[]): string | null {
  const p = semAcento(push || "").split(/\s+/).filter((x) => x.length >= 3);
  if (!p.length) return null;
  const achados = leads.filter((l) => { const n = semAcento(l.name || "").split(/\s+/).filter((x) => x.length >= 3); return n.length && (n[0] === p[0] || n.some((x) => p.includes(x))); });
  return achados.length === 1 ? achados[0].id : null;
}

/**
 * 02/12 (José): a IA ofereceu "hoje às 10h ou hoje às 11h", ele respondeu "Pode ser" e ela perguntou de novo.
 * Aceite sem escolher = fica com o PRIMEIRO horário oferecido (o mais próximo). Devolve esse horário ou null.
 */
export function aceiteVago(falas: { nossa: boolean; texto: string }[]): string | null {
  const ult = falas.at(-1);
  if (!ult || ult.nossa) return null;
  const t = ult.texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.!👍🙏😊]+/gu, "").trim();
  if (!/^(pode ser|pode|sim|ok|okay|beleza|blz|fechado|combinado|show|perfeito|bora|vamos|claro|pode marcar|pode sim|sim pode ser|ta bom|tudo bem|pode ser sim|qualquer um|tanto faz|os dois servem|qualquer horario)$/.test(t)) return null;
  // Nossas mensagens desde a última fala anterior do lead (um bloco de balões).
  const bloco: string[] = [];
  for (let i = falas.length - 2; i >= 0 && falas[i].nossa; i--) bloco.unshift(falas[i].texto);
  const m = /((?:hoje|amanh[aã]|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo|dia \d{1,2})[^?\n]{0,25}?\d{1,2}h(?:\d{2})?)\s+ou\s+/i.exec(bloco.join("\n"));
  return m ? m[1].trim() : null;
}

/** O lead pediu para ser por telefone? Aí a IA marca ligação, não Meet. */
export function pediuTelefone(textos: string[]): boolean {
  return textos.some((t) => /\b(me\s+liga|pode\s+(me\s+)?ligar|liga\s+pra\s+mim|prefiro\s+(por\s+)?(liga[çc][ãa]o|telefone)|por\s+telefone|s[óo]\s+(por\s+)?liga[çc][ãa]o|n[ãa]o\s+(consigo|posso|gosto)\s+(de\s+)?(v[íi]deo|meet|videochamada))/i.test(t));
}
export async function naCadenciaMeet(leadId: string): Promise<boolean> {
  try {
    const { data } = await supabase.from("sdr_trilhas").select("trilha, enviados").eq("lead_id", leadId).maybeSingle();
    if (!data) return false;
    return (Array.isArray(data.enviados) ? data.enviados : []).some((x: any) => !x?.erro && !x?.pulado && x?.modo === "real" && PASSOS_MEET.has(String(x?.cod)));
  } catch { return false; }
}

/**
 * Botões de resposta rápida dos templates (P1, P2, P3, P5, P6, M1, R1). Clicar manda o texto do botão como mensagem.
 * "ligar": pediu ligação · "analise": pediu a análise · "depois": adiou · "horario": escolheu um período (a IA propõe horários).
 */
export type Botao = "ligar" | "analise" | "depois" | "horario";
export function botaoDoLead(texto: string): Botao | null {
  const t = norm(texto).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.!]+$/, "").trim();
  if (t.length > 40) return null;
  if (/^(pode (me )?ligar( agora)?|pode ser agora)$/.test(t)) return "ligar";
  if (/^(quero a analise( gratuita)?|quero saber)$/.test(t)) return "analise";
  if (/^(agora nao|ainda nao)$/.test(t)) return "depois";
  if (/^(mais tarde hoje|amanha cedo)$/.test(t)) return "horario";
  return null;
}

/** Responde um telefone (job "sdr-evo"). `msgId`: a mensagem que disparou; se o lead já mandou outra depois, quem responde é o aviso dela. */
export async function runSdrIaEvo(pkRaw: string, now = Date.now(), msgId?: string): Promise<{ ok: boolean; summary: string }> {
  const pk = phoneKey(pkRaw);
  if (!pk) return { ok: false, summary: "telefone inválido" };
  // Áudio do lead: transcreve sempre, antes de qualquer regra (mesmo com a IA parada ou o time na conversa, o texto
  // fica no painel). Sem chave da OpenAI, segue como "[áudio]".
  if (sdrInstance() && evoCfg()) await import("./sdrAudio").then((a) => a.transcreverPendentes(pk, sdrInstance()!)).catch(() => 0);
  const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
  if (!cfg.ativa) return { ok: true, summary: "IA desligada" };
  if (!dentroDoHorario(cfg, now)) return { ok: true, summary: "fora do horário da IA (responde na abertura)" };
  const instance = sdrInstance();
  if (!instance || !evoCfg()) return { ok: false, summary: "Evolution não configurado no worker" };
  const testes = new Set(cfg.telefonesTeste.map((t) => phoneKey(t)).filter(Boolean) as string[]);
  if (cfg.escopo === "teste" && !testes.has(pk)) return { ok: true, summary: "fora do escopo de teste" };
  const apiKey = sdrApiKey();
  if (!apiKey) return { ok: false, summary: "sem chave da IA" };

  // Lead novo que clicou "enviar mensagem no WhatsApp" na página de obrigado antes de o template chegar: espera o template
  // (a boas-vindas que fala da ligação vem primeiro) por até ~50 s; depois a IA responde já com o template na conversa.
  await esperarTemplate(pk, instance);
  const { data: rows } = await supabase.from("sdr_wa_messages").select("id, phone_key, phone, lead_id, from_me, source, body, at, push_name").eq("phone_key", pk).eq("instance", instance).order("at", { ascending: false }).limit(30);
  const msgs = (rows || []) as WaRow[];
  const d = decidir(msgs, now, cfg.escopo === "teste");
  if (!d.ok) { if (d.automatica) await marcarAte(pk, d.automatica.at); return { ok: true, summary: String(d.motivo) }; }
  const ultima = d.ultima!;
  if (msgId && ultima.id !== msgId) return { ok: true, summary: "o lead mandou outra mensagem depois (responde no aviso dela)" };
  if (now - ms(ultima.at) < SILENCIO_MS - 1_000) return { ok: true, summary: "o lead ainda está escrevendo (responde no aviso da última mensagem)" };
  const estado = await readCfg<Estado>(ESTADO_KEY, {});
  const st = estado[pk] || { ate: "", n: 0 };
  if (st.ate && ms(st.ate) >= ms(ultima.at)) return { ok: true, summary: "já respondida" };

  // Todos os cadastros do telefone: "Não contatar" em qualquer um bloqueia; a conversa usa o mais recente.
  const cadastros = await cadastrosDoTelefone(pk);
  const lead: any = cadastros?.[0] || null;
  if ((cadastros || []).some((c: any) => bloqueadoPorTag(c.tags, cfg))) { await marcarAte(pk, ultima.at); return { ok: true, summary: "tag que bloqueia" }; }
  if (!lead && cfg.escopo !== "teste") return { ok: true, summary: "telefone sem lead no CRM" };
  // "Sem interesse" e o limite de respostas valem somando a IA pelo DataCrazy (estado por lead) e pelo Evolution (por telefone).
  const dc = lead ? (await readCfg<Record<string, { n?: number; parou?: boolean }>>(ESTADO_DC_KEY, {}))[lead.id] : undefined;
  // Telefone de teste: sem limite de respostas nem "pediu para parar" (são testes, não lead de verdade).
  const teste = testes.has(pk);
  if (!teste && (st.parou || dc?.parou)) { await marcarAte(pk, ultima.at); return { ok: true, summary: "lead pediu para parar" }; }
  // Trava anti-robô, sem acumular: conta só as respostas recentes da IA para este número.
  // Lead engajado conversa à vontade; o que trava é ritmo de máquina (outra automação respondendo a nossa).
  const iaDesde = async (msAtras: number) => (await supabase.from("sdr_wa_messages").select("id", { count: "exact", head: true })
    .eq("phone_key", pk).eq("instance", instance).eq("source", "ia").gte("at", new Date(now - msAtras).toISOString())).count || 0;
  if (!teste) {
    const { data: rec } = await supabase.from("sdr_wa_messages").select("at, source, from_me").eq("phone_key", pk).eq("instance", instance).gte("at", new Date(now - RAJADA_MS).toISOString());
    if (respostasDeRobo(rec || []) >= MAX_RESPOSTAS_ROBO) { await marcarAte(pk, ultima.at); return { ok: true, summary: `parece outra automação respondendo (${MAX_RESPOSTAS_ROBO} respostas em menos de 4 s): pausada para este número` }; }
  }
  if (!teste && await iaDesde(RAJADA_MS) >= MAX_RAJADA) { await marcarAte(pk, ultima.at); return { ok: true, summary: `parece outra automação respondendo (${MAX_RAJADA} respostas da IA em 15 min): pausada para este número` }; }
  if (!teste && await iaDesde(DIA_MS) >= MAX_POR_DIA) { await marcarAte(pk, ultima.at); return { ok: true, summary: `limite de ${MAX_POR_DIA} respostas da IA em 24h para este número` }; }

  const autosAgora = automaticasDoLead([...msgs].sort((a, b) => ms(a.at) - ms(b.at)));
  const ultNossaAt = Math.max(0, ...msgs.filter((m) => m.from_me).map((m) => ms(m.at)));
  // Bloco que ele mandou agora (depois da nossa última mensagem): para responder marcando uma específica e ver as imagens.
  const bloco = msgs.filter((m) => !m.from_me && !autosAgora.has(m) && ms(m.at) > ultNossaAt).sort((a, b) => ms(a.at) - ms(b.at)).slice(-8);
  const corpo = msgs.filter((m) => !m.from_me && !autosAgora.has(m) && (!st.ate || ms(m.at) > ms(st.ate))).sort((a, b) => ms(a.at) - ms(b.at)).map((m) => m.body).join("\n").trim() || ultima.body;
  if (lead) {
    const textosIa = msgs.filter((m) => m.source.startsWith("ia")).map((m) => m.body);
    let dcr: Conferencia;
    try { dcr = await conferirDataCrazy(lead.id, textosIa, ultima.at, now, msgs.filter((m) => m.from_me && m.body === "[template]").map((m) => ms(m.at))); }
    catch { return { ok: false, summary: "não consegui conferir o DataCrazy; não respondi para não falar por cima do time" }; }
    if (dcr.situacao === "respondida") { await marcarAte(pk, ultima.at); return { ok: true, summary: "já respondida pelo DataCrazy" }; }
    if (dcr.situacao === "humano" && cfg.escopo !== "teste") return { ok: true, summary: "alguém do time respondeu pelo DataCrazy há menos de 3 h" };
    // Só conversa com quem já recebeu mensagem nossa antes (o template do 1º contato ou da cadência). Quem escreve do nada fica com o time.
    const nossaAntes = dcr.nossaAntes || msgs.some((m) => m.from_me && ms(m.at) < ms(ultima.at));
    // Lead que preencheu o formulário nos últimos 7 dias é nosso mesmo sem template (o template pode ter falhado, como a Cida em 01/12).
    const leadRecente = !!lead && Date.now() - Date.parse(String((lead as any).created_at || 0)) < 7 * 86_400_000;
    if (!nossaAntes && !leadRecente && cfg.escopo !== "teste") { await marcarAte(pk, ultima.at); return { ok: true, summary: "lead escreveu sem ter recebido template nosso antes: fica com o time" }; }
  }
  if (!(await travar(pk, ultima.at))) return { ok: true, summary: "outro worker já está respondendo" };
  // Relê o estado depois da trava (outro worker pode ter respondido entre a leitura e a trava).
  const st2 = (await readCfg<Estado>(ESTADO_KEY, {}))[pk];
  if (st2?.ate && ms(st2.ate) >= ms(ultima.at)) return { ok: true, summary: "já respondida" };

  const dia = new Date(now - 3 * 3600_000).toISOString().slice(0, 10);
  let uso = await readCfg<{ dia: string; tokens: number; usd: number }>(SDR_IA_USO_KEY, { dia, tokens: 0, usd: 0 });
  if (uso.dia !== dia) uso = { dia, tokens: 0, usd: 0 };
  if (uso.tokens >= cfg.tetoTokensDia) return { ok: true, summary: "teto diário de tokens atingido" };
  const wanted = process.env.SDR_IA_MODEL?.trim() || "claude-sonnet-5-5", model = wanted in PRICES ? wanted : "claude-sonnet-5-5";
  const emailLead = emailDoLead(msgs.filter((m) => !m.from_me).map((m) => m.body));
  // "digitando…" já, enquanto a IA pensa (sem esperar: não atrasa a resposta).
  void mostrarDigitando(instance, ultima.phone || ultima.phone_key, 20_000).catch(() => undefined);
  // E-mail que chegou depois de o Meet estar marcado: põe o lead como convidado no evento e confirma na hora, sem IA.
  const convite = lead ? await convidarSeMarcado(lead.id, emailDoLead([corpo])) : null;
  // Botões: "pode ligar" no horário de ligar e "agora não" têm resposta fixa; "quero a análise" e os períodos vão para a IA.
  // Pedido de ligação ou de análise no horário de ligar avisa quem liga na hora.
  const botao = botaoDoLead(ultima.body);
  // Qualificado (caminho publicidade) conversando com a IA vai para a análise por Google Meet: a IA já fez as perguntas da ligação.
  // Ligação por telefone só se ele pedir ("me liga", "prefiro por telefone") ou clicar "Pode ligar".
  const meet = !pediuTelefone(msgs.filter((m) => !m.from_me).map((m) => m.body)) && botao !== "ligar";
  const { horarioDeLigar } = await import("./sdrAlerta");
  const podeLigar = horarioDeLigar(now);
  if (lead && podeLigar && (botao === "ligar" || botao === "analise")) {
    const { avisarPedidoDoLead } = await import("./sdrAlerta");
    await avisarPedidoDoLead({ id: lead.id, name: lead.name, revenue: formRevenue(lead) || lead.revenue || null, phone: (lead as any).phone ?? ultima.phone ?? null }, botao, ultima.body, now).catch(() => undefined);
  }
  const fixos = respostasFixas(cfg);
  const fixa = botao === "ligar" && podeLigar ? `Combinado! ${fixos._quem} vai te ligar nos próximos minutos. Fica de olho no telefone.`
    : botao === "depois" ? `Tranquilo! O convite fica em aberto: quando fizer sentido, é só responder aqui que ${cfg.responsavel} te liga.` : null;
  const textoFixo = convite || fixa;
  // Lead cancelou o horário marcado: tira da agenda (não deixa lembrete nem "já tô na sala") e a IA remarca na hora, sem desistir.
  let avisoCancel = "";
  if (lead && !textoFixo && pediuCancelar(corpo)) {
    const { data: abertas } = await supabase.from("sdr_agenda").select("id, note").eq("lead_id", lead.id).eq("status", "agendada");
    if (abertas?.length) {
      for (const a of abertas as any[]) {
        const ev = /ev:([\w-]+)/.exec(String(a.note || ""))?.[1];
        if (ev && agendaGoogleAtiva()) await cancelarEvento(ev);
        await supabase.from("sdr_agenda").update({ status: "cancelada", updated_at: new Date(now).toISOString() }).eq("id", a.id);
      }
      avisoCancel = "\n- ELE ACABOU DE CANCELAR o horário que estava marcado (já tirei da agenda). NÃO desista dele: ele preencheu o formulário porque tem uma dor e o lead custou para chegar. Acolha numa frase curta (sem drama) e, na mesma resposta, já ofereça 2 novos horários, os mais próximos (de preferência hoje ou amanhã). Se ele disser que não sabe quando, pergunte se fica melhor ainda essa semana ou na próxima. Cancelar NÃO é falta de interesse: a intenção é \"outro\".";
    }
  }
  // A reunião/ligação que ELE já tem marcada: o horário dela não aparece na lista de livres (está ocupado por ele mesmo).
  // Aceitou sem escolher entre os 2 horários: marca o primeiro.
  const ordA = [...msgs].sort((a, b) => ms(a.at) - ms(b.at));
  const aceito = aceiteVago(ordA.filter((m) => m.body !== "[template]").map((m) => ({ nossa: m.from_me, texto: String(m.body || "") })));
  const avisoAceite = aceito ? `\n- O LEAD ACEITOU SEM ESCOLHER ("${String(ordA.at(-1)?.body || "").slice(0, 30)}"): NÃO pergunte de novo qual horário. Marque o PRIMEIRO horário que você ofereceu (${aceito}), preencha o horário no JSON e confirme numa frase curta.` : "";
  let avisoReserva = "";
  if (lead && !avisoCancel) {
    const { data: res } = await supabase.from("sdr_agenda").select("at, note").eq("lead_id", lead.id).eq("status", "agendada").gt("at", new Date(now - 30 * 60_000).toISOString()).order("at", { ascending: true }).limit(1);
    if (res?.[0]) {
      const nota = String(res[0].note || ""), ehM = /^Google Meet/i.test(nota), link = /https:\/\/meet\.google\.com\/[a-z0-9-]+/i.exec(nota)?.[0];
      avisoReserva = `\n- ELE JÁ TEM ${ehM ? "REUNIÃO por Google Meet" : "LIGAÇÃO"} MARCADA E CONFIRMADA para ${rotuloHorario(Date.parse(res[0].at))}${link ? ` (link válido: ${link})` : ""}. Esse horário está reservado para ele, por isso não aparece na lista de livres. Nunca diga que não ficou fechado nem que o link não vale. Não ofereça horários de novo: só se ELE pedir para mudar ou cancelar. Se perguntar, confirme dia e hora.`;
    }
  }
  // Várias mensagens seguidas: numeradas, para a IA poder responder marcando uma específica.
  const numeradas = bloco.length >= 2 ? `\n- MENSAGENS QUE ELE MANDOU AGORA (numeradas; se sua resposta for sobre uma específica que não é a última, diga o número em "responde_a"):\n${bloco.map((m, i) => `  [${i + 1}] ${m.body.slice(0, 200)}`).join("\n")}` : "";
  // Imagens que ele mandou agora: o modelo vê (até 3).
  const imagens: { b64: string; mime: string }[] = [];
  if (!textoFixo) for (const m of bloco.filter((x) => /^\[imagem\]/.test(x.body)).slice(-3)) { const b = await midiaBase64(instance, m.id).catch(() => null); if (b && /^image\//.test(b.mime)) imagens.push(b); }
  const t: TurnoIa = textoFixo
    ? { resposta: textoFixo, bloqueada: false, motivos: [convite ? "e-mail do convite (resposta por regra)" : `botão "${corpo.slice(0, 30)}" (resposta por regra)`], origem: "regra", intencao: botao === "ligar" ? "quer_ligacao" : "outro", faturamento: null, caminho: "descobrir", horario: null, tokens: 0, usd: 0, ligacao: null, ligacaoInvalida: false }
    : await turnoSimulado(historico(msgs), apiKey, model, PRICES[model], now, cfg, (await faturamentoDaConversa(pk, instance)) ?? faturamentoDoQuiz(lead ? formRevenue(lead) || lead.revenue : null), (lead ? await contextoDoLead(lead) : "") + await livresParaIa(meet, now, emailLead) + avisoCancel + avisoReserva + avisoAceite + numeradas + (st.gestao && gestaoCompletaAtiva(cfg.produtos) ? "\n- JÁ QUALIFICADO PARA A GESTÃO COMPLETA numa conversa anterior (tem perfil e quer o serviço): siga levando para a reunião." : ""), meet, imagens, !!st.gestao && gestaoCompletaAtiva(cfg.produtos));
  const ehMeet = meet && t.caminho === "publicidade";
  // Meet com a agenda do Google ligada: cria o evento ANTES de responder (o link e o convite vão na mesma mensagem).
  let google: Marcado | null = null;
  // Ligação também bloqueia o horário na agenda do Kaue (sem convite para o lead); Meet manda convite se houver e-mail.
  if (agendaGoogleAtiva() && lead && t.ligacao && !t.ligacaoInvalida && (ehMeet || t.caminho === "publicidade")) {
    // Remarcação: já existe evento deste lead na agenda? Mesmo tipo = move o MESMO evento (mantém link e convite);
    // tipo diferente (ligação virou Meet) = apaga o antigo e cria o novo. Nunca fica horário duplicado.
    const ant = await eventoAberto(lead.id);
    if (ant && ant.meet === ehMeet) google = await moverEvento(ant.ev, t.ligacao.at, ehMeet ? 60 : 30);
    if (!google || (!google.ok && (google as { erro: string }).erro !== "ocupado")) {
      if (ant && ant.meet !== ehMeet) await cancelarEvento(ant.ev);
      google = await marcarMeet({ inicio: t.ligacao.at, nome: lead.name || ultima.push_name || "Lead", email: ehMeet ? emailLead : null, telefone: ultima.phone || pk, notas: `${ehMeet ? "Google Meet" : "LIGAÇÃO por telefone"} · Fatura: ${formRevenue(lead) || lead.revenue || "não informado"}`, titulo: ehMeet ? undefined : `Ligação · ${lead.name || "Lead"} (Mercado Mind)`, duracao: ehMeet ? 60 : 30, semMeet: !ehMeet });
      // Mover falhou por outro motivo (script antigo, evento apagado à mão) e criou um novo: tira o antigo para não duplicar.
      if (google.ok && ant && ant.meet === ehMeet && ant.ev !== google.id) await cancelarEvento(ant.ev);
    }
  }
  const ocupado = !!google && !google.ok;
  const linkMeet = ehMeet ? (google?.ok ? google.link : cfg.meetLink || null) : null;
  // 06/12 (final 6791): o link vai UMA vez. Se já está na conversa, não repete a cada resposta.
  const linkJaFoi = !!linkMeet && msgs.some((m) => m.from_me && String(m.body || "").includes(linkMeet));
  // 06/12: o link não vai na hora de marcar; vai 10 min antes da reunião (lembrete da agenda). Fica desligado aqui.
  const comLink = false && ehMeet && !!linkMeet && !!t.ligacao && !t.ligacaoInvalida && !ocupado && !linkJaFoi;
  let resposta = t.ligacaoInvalida ? respostasFixas(cfg).horarioInvalido : t.resposta;
  if (ocupado) {
    const outros = await horariosLivres(now, fetch, ehMeet).then((l) => l.filter((x) => x !== t.ligacao?.at && cheio(x)).slice(0, 2).map(rotuloHorario)).catch(() => [] as string[]);
    resposta = outros.length === 2 ? `Esse horário acabou de ser ocupado na agenda. Pode ser ${outros[0]} ou ${outros[1]}?` : "Esse horário acabou de ser ocupado na agenda. Me diz outro dia e horário que eu confiro?";
  } else if (comLink) {
    resposta = `${t.resposta}\n\nLink da videochamada: ${linkMeet}`;
  }
  uso = { dia, tokens: uso.tokens + t.tokens, usd: Math.round((uso.usd + t.usd) * 1e6) / 1e6 };
  await writeCfg(SDR_IA_USO_KEY, uso);
  if (t.tokens) await import("./sdrCustos").then(async (c) => { await c.registrarUsoIa("resposta", t.tokens, t.usd, now); await c.avisarTetoTokens(uso.tokens, cfg.tetoTokensDia, now); }).catch(() => undefined);
  // Acumulado do mês (visão geral do painel): tokens, US$ e respostas.
  try {
    const { SDR_IA_USO_MES_KEY } = await import("./sdrPainel");
    const mes = dia.slice(0, 7), tudo = await readCfg<Record<string, { tokens: number; usd: number; respostas: number }>>(SDR_IA_USO_MES_KEY, {});
    const m = tudo[mes] || { tokens: 0, usd: 0, respostas: 0 };
    tudo[mes] = { tokens: m.tokens + t.tokens, usd: Math.round((m.usd + t.usd) * 1e6) / 1e6, respostas: m.respostas + 1 };
    for (const k of Object.keys(tudo).sort().slice(0, -12)) delete tudo[k];
    await writeCfg(SDR_IA_USO_MES_KEY, tudo);
  } catch { /* só estatística */ }
  // Conferência 1: chegou mensagem nova enquanto a IA escrevia? Joga esta resposta fora; o aviso da nova responde tudo junto.
  if (await chegouNova(pk, instance, ultima.at)) return { ok: true, summary: "chegou mensagem nova enquanto a IA escrevia: responde tudo junto no próximo aviso" };
  const conectada = await instanciaConectada(instance);
  // "digitando…" pelo tempo de quem escreve, e conferência 2 antes de enviar.
  // O "digitando…" já aparece desde o começo (enquanto a IA pensa); aqui só a revisão final antes de enviar.

  // Envio: só pelo Evolution. Desconectado ou recusado = não responde (a próxima mensagem do lead, ou a reconexão + rotina de 15 min, tenta de novo).
  // Como gente escreve no WhatsApp: até 3 mensagens curtas (separadas por linha em branco), com um "digitando…" curto entre elas.
  // 06/12 (Giselle): trava contra repetição. Corta a parte que é praticamente a mesma frase de uma das últimas 6 nossas.
  const nossas = [...msgs].filter((m) => m.from_me && m.source === "ia").sort((a, b) => ms(a.at) - ms(b.at)).slice(-6).map((m) => m.body);
  const partes0 = partesDaResposta(resposta), partes = semRepetir(partes0, nossas);
  if (partes0.length && !partes.length) partes.push(partes0.at(-1)!); // nunca deixa sem resposta: fica a última parte
  let out: { ok: boolean; id?: string; error?: string; incerto?: boolean } = { ok: false, error: "número do atendimento desconectado" };
  if (conectada) {
    for (let i = 0; i < partes.length; i++) {
      if (i > 0) { await mostrarDigitando(instance, ultima.phone || ultima.phone_key, Math.min(2500, 600 + partes[i].length * 15)); }
      const cit = i === 0 && t.respondeA && bloco[t.respondeA - 1] && bloco[t.respondeA - 1].id !== ultima.id ? { id: bloco[t.respondeA - 1].id, texto: bloco[t.respondeA - 1].body } : null;
      const o = await enviarTexto(instance, ultima.phone || ultima.phone_key, partes[i], undefined, undefined, 0, cit);
      if (o.ok) await gravarSaida({ id: o.id || `ia-${pk}-${now}-${i}`, instance, phone_key: pk, phone: ultima.phone ?? null, lead_id: lead?.id ?? null, from_me: true, source: "ia", body: partes[i], at: new Date(Date.now()).toISOString() });
      if (i === 0 || !o.ok) out = o.ok && i > 0 ? out : o;
      if (!o.ok) break;
    }
  }
  const erro = out.ok ? null : String(out.error || "falha no envio").slice(0, 160) + (out.incerto ? " (pode ter saído; não reenviei)" : "");

  let ligacaoTxt: string | null = null;
  if (out.ok && lead && t.ligacao && !t.ligacaoInvalida && !ocupado && await marcarLigacao(lead, t.ligacao, corpo, now, ehMeet, linkMeet, google?.ok ? google.id : null)) {
    ligacaoTxt = t.ligacao.label;
    // Avisa na hora quem liga (com código para responder depois). Telefone de teste também avisa: é o teste do fluxo.
    const { avisarLigacaoMarcada } = await import("./sdrAlerta");
    await avisarLigacaoMarcada({ id: lead.id, name: lead.name, revenue: formRevenue(lead) || lead.revenue || null, phone: (lead as any).phone ?? ultima.phone ?? null }, t.ligacao.at, now, ehMeet ? (google?.ok ? "meet-agenda" : comLink ? "meet-link" : "meet") : "ligacao", { link: linkMeet, email: emailLead }).catch(() => undefined);
  }
  if (out.ok && lead && (t.intencao === "quer_produto" || t.intencao === "quer_pesquisa")) {
    const { avisarPedidoDoLead } = await import("./sdrAlerta");
    const prod = (cfg.produtos || []).find((p) => p.id === t.produto) || (cfg.produtos || []).find((p) => p.entrega === "time");
    await avisarPedidoDoLead({ id: lead.id, name: lead.name, revenue: formRevenue(lead) || lead.revenue || null, phone: (lead as any).phone ?? ultima.phone ?? null }, "produto", corpo, now, prod?.nome || "um produto").catch(() => undefined);
  }
  // Não tenta de novo a mesma mensagem (gastaria token a cada rodada); a próxima mensagem do lead abre outra tentativa.
  const atual = await readCfg<Estado>(ESTADO_KEY, {});
  atual[pk] = { ate: ultima.at, n: st.n + (out.ok ? 1 : 0), parou: t.intencao === "sem_interesse" ? true : undefined, ...(t.gestao || st.gestao ? { gestao: true } : {}) };
  await writeCfg(ESTADO_KEY, atual);
  const log: IaLog = { at: new Date(now).toISOString(), leadId: lead?.id ?? `tel:${pk.slice(-4)}`, nome: lead?.name || ultima.push_name || "Teste", lead: corpo.slice(0, 300), ia: resposta, ...(t.original ? { iaOriginal: t.original } : {}), bloqueada: t.bloqueada, motivos: t.motivos, intencao: t.intencao, ligacao: ligacaoTxt, ...(erro ? { erro } : {}) };
  await writeCfg(SDR_IA_LOG_KEY, [...(await readCfg<IaLog[]>(SDR_IA_LOG_KEY, [])), log].slice(-100));
  return { ok: out.ok, summary: out.ok ? "respondida pelo Evolution" : `não enviada: ${erro}` };
}

/**
 * Mensagem de um telefone que ainda não está no espelho do CRM (lead que entrou hoje: o espelho atualiza às 06:30).
 * Relê os leads dos últimos 3 dias no DataCrazy (no máximo uma leitura a cada 3 min), grava no espelho e, se for lead, guarda a mensagem.
 */
export async function runEvoDesconhecido(msg: EvoMsg, now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  if (!msg?.phone_key || !msg.id) return { ok: false, summary: "mensagem inválida" };
  // Com a IA desligada, não gasta leitura do DataCrazy com contato desconhecido.
  const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
  if (!cfg.ativa) return { ok: true, summary: "IA desligada" };
  const acha = async () => ((await cadastrosDoTelefone(msg.phone_key))[0]?.id as string | undefined);
  let leadId = await acha();
  if (!leadId) {
    const key = process.env.DATACRAZY_API_KEY?.trim();
    const ult = await readCfg<{ at: number }>("sdr_evo_leads_recentes", { at: 0 });
    if (!key) return { ok: false, summary: "sem chave do DataCrazy" };
    // Leitura já feita há menos de 3 min: em vez de descartar, a fila tenta de novo depois (job com 3 tentativas, 70 s entre elas).
    if (now - ult.at < 3 * 60_000) throw new Error("leads recentes conferidos há pouco; nova tentativa em seguida");
    await writeCfg("sdr_evo_leads_recentes", { at: now });
    const rows: any[] = [];
    for (let skip = 0; skip <= 400; skip += 100) {
      const page = listOf(await dcGet("leads", { "complete[additionalFields]": "true", take: "100", skip: String(skip), "filter[createdAtGreaterOrEqual]": new Date(now - 2 * 86_400_000).toISOString() }, key, now + 60_000));
      for (const r of page) { const row = leadRow(r); if (row) rows.push(row); }
      if (page.length < 100) break;
    }
    if (rows.length) await supabase.from("crm_leads").upsert(rows, { onConflict: "id" });
    leadId = await acha();
    if (!leadId) {
      // Escreveu de um número diferente do formulário: liga ao lead recente de mesmo nome; sem certeza, avisa o Kaue.
      if (!veioDoSite(msg.body) && !(msg.push_name)) return { ok: true, summary: "telefone não é lead: mensagem descartada" };
      const { data: recentes } = await supabase.from("crm_leads").select("id, name, phone_masked").gte("created_at", new Date(now - 6 * 3600_000).toISOString()).order("created_at", { ascending: false }).limit(50);
      const casado = casarPorNome(msg.push_name, (recentes || []) as any[]);
      if (casado) {
        const al = await readCfg<Record<string, string>>(ALIAS_KEY, {});
        await writeCfg(ALIAS_KEY, { ...al, [msg.phone_key]: casado });
        leadId = casado;
        const l: any = (recentes || []).find((x: any) => x.id === casado);
        const { alertaNumero, alertaInstance } = await import("./sdrEvolution");
        const n = alertaNumero(), ai = alertaInstance();
        if (n && ai) await enviarTexto(ai, n, `📩 *${l?.name || msg.push_name}* escreveu de um número diferente do formulário (form: ${l?.phone_masked || "?"} · WhatsApp: +${msg.phone}). Liguei os dois e a IA está respondendo por este número.`).catch(() => undefined);
      } else if (veioDoSite(msg.body)) {
        // 06/12 (Elon): o texto do botão do site é lead, mesmo de outro número. Quem preencheu o formulário nos últimos 20 min
        // e ainda não falou no WhatsApp é ele; sem ninguém, cria o lead. A IA atende nos dois casos e o Kaue só é avisado.
        const { alertaNumero, alertaInstance } = await import("./sdrEvolution");
        const n = alertaNumero(), ai = alertaInstance();
        const t0 = Date.parse(msg.at) || now;
        const { data: novos } = await supabase.from("crm_leads").select("id, name, phone_key, phone_masked").gte("created_at", new Date(t0 - 20 * 60_000).toISOString()).lte("created_at", new Date(t0 + 60_000).toISOString());
        const semConversa: any[] = [];
        for (const l of (novos || []) as any[]) { const { count } = await supabase.from("sdr_wa_messages").select("id", { count: "exact", head: true }).eq("lead_id", l.id).eq("from_me", false); if (!count) semConversa.push(l); }
        const al = await readCfg<Record<string, string>>(ALIAS_KEY, {});
        if (semConversa.length === 1) {
          leadId = String(semConversa[0].id);
          await writeCfg(ALIAS_KEY, { ...al, [msg.phone_key]: leadId });
          if (n && ai) await enviarTexto(ai, n, `📩 *${semConversa[0].name || "Lead"}* preencheu o formulário com ${semConversa[0].phone_masked || "outro número"} e escreveu de +${msg.phone} (${msg.push_name || "sem nome"}). Liguei os dois e a IA está atendendo por este número.`).catch(() => undefined);
        } else {
          const { dcSend } = await import("./sdrCrmWrite");
          const novo: any = await dcSend("POST", "leads", { name: msg.push_name || `WhatsApp ${msg.phone.slice(-4)}`, phone: `+${msg.phone}` }, key).catch(() => null);
          if (!novo?.id) {
            if (n && ai) await enviarTexto(ai, n, `📩 *${msg.push_name || "Contato"}* (+${msg.phone}) veio pelo site e não consegui criar o lead. Responda pelo celular do atendimento.`).catch(() => undefined);
            return { ok: true, summary: "veio do site, não criou o lead: alerta ao Kaue" };
          }
          leadId = String(novo.id);
          await supabase.from("crm_leads").upsert({ id: leadId, name: novo.name || msg.push_name, created_at: novo.createdAt || new Date(now).toISOString(), source: "whatsapp-site", phone_key: msg.phone_key, phone_masked: `•••• ${msg.phone_key.slice(-4)}` }, { onConflict: "id" });
          if (n && ai) await enviarTexto(ai, n, `📩 *${msg.push_name || "Contato"}* (+${msg.phone}) veio pelo site${semConversa.length > 1 ? " (mais de um formulário recente, não deu para saber qual é)" : " sem formulário com este número"}. Criei o lead e a IA está atendendo.`).catch(() => undefined);
        }
      } else return { ok: true, summary: "telefone não é lead: mensagem descartada" };
    }
  }
  await supabase.from("sdr_wa_messages").upsert({ id: msg.id, instance: msg.instance, phone_key: msg.phone_key, phone: msg.phone, lead_id: leadId, from_me: false, source: "whatsapp", body: msg.body, at: msg.at, push_name: msg.push_name }, { onConflict: "id", ignoreDuplicates: true });
  await (await fila()).add("sdr-evo", { phoneKey: msg.phone_key, msgId: msg.id }, { jobId: `evo-${msg.id}`, delay: SILENCIO_MS, attempts: 1, removeOnComplete: 200, removeOnFail: 200 });
  return { ok: true, summary: "lead novo reconhecido; resposta na fila" };
}

/** Rede de segurança (rotina de 15 min, canal Evolution): quem falou por último nas últimas 23 h, está no escopo e ainda não teve resposta. */
export async function varrerPendentes(now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const instance = sdrInstance();
  if (!instance) return { ok: true, summary: "Evolution não configurado" };
  const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
  const testes = new Set(cfg.telefonesTeste.map((t) => phoneKey(t)).filter(Boolean) as string[]);
  const estado = await readCfg<Estado>(ESTADO_KEY, {});
  const { data } = await supabase.from("sdr_wa_messages").select("phone_key, from_me, at").eq("instance", instance).gte("at", new Date(now - JANELA_MS).toISOString()).order("at", { ascending: false }).limit(500);
  const ultimo = new Map<string, { fromMe: boolean; at: string }>();
  for (const r of (data || []) as { phone_key: string; from_me: boolean; at: string }[]) if (!ultimo.has(r.phone_key)) ultimo.set(r.phone_key, { fromMe: r.from_me, at: r.at });
  const pend = [...ultimo].filter(([pk, u]) => !u.fromMe && (cfg.escopo !== "teste" || testes.has(pk)) && !estado[pk]?.parou && !(estado[pk]?.ate && ms(estado[pk].ate) >= ms(u.at)))
    .sort((a, b) => ms(a[1].at) - ms(b[1].at)).map(([pk]) => pk).slice(0, 5);
  const res: string[] = [];
  for (const pk of pend) res.push((await runSdrIaEvo(pk, now)).summary);
  return { ok: true, summary: pend.length ? `${pend.length} pendente(s): ${res.join(" · ")}` : "nenhuma conversa esperando" };
}


/* ---------- Retomada: o lead parou de responder no meio da conversa ---------- */
const RETOMADA_KEY = "sdr_ia_retomadas";
/** Esperas padrão depois da ÚLTIMA mensagem nossa: 40 min e 3 h, no mesmo dia. No dia útil seguinte quem volta é a cadência. Ajustáveis na aba IA. */
export const ESPERAS_RETOMADA = [40 * 60_000, 3 * 3600_000];
/** Depois de mensagem de alguém do time, a IA só retoma passadas pelo menos 3 h (ela respeita a conversa do time). */
const ESPERA_MIN_APOS_TIME = 3 * 3600_000;
export const INSTRUCAO_RETOMADA = [
  "1ª RETOMADA (ele parou de responder há pouco): UMA mensagem curta retomando exatamente de onde parou, como quem volta no assunto (refaz a última pergunta de outro jeito, ou reforça os 2 horários). Se a última coisa foi um link de compra, pergunte se conseguiu acessar ou se ficou alguma dúvida. Sem \"vi que você não respondeu\", sem cobrança.",
  "2ª RETOMADA (ele sumiu há algumas horas): UMA mensagem curta e útil, ligada à dor dele (um dado do diagnóstico do formulário ou o que ele ganha com o próximo passo), terminando com uma pergunta simples de sim/não ou com 2 horários.",
  "3ª RETOMADA (desde ontem): UMA mensagem que agregue algo novo (a aula ao vivo da semana, um ponto do diagnóstico) e facilite o sim: 2 horários ou o link de novo, se for compra.",
  "ÚLTIMA RETOMADA: UMA mensagem leve, sem pressão, deixando a porta aberta (ex.: \"vou deixar reservado um horário pra você essa semana, se fizer sentido é só me falar\"). Não diga que é a última.",
];
/**
 * 02/12: o lead pediu tempo ("deixa eu ver", "te aviso", "tô em reunião", "amanhã te falo"). Esperar é respeitar:
 * "horas" = uma única retomada, só depois de 4 h; "dia" = uma única retomada no dia seguinte, a partir das 10h.
 */
export function pediuTempo(texto: string | null | undefined): "horas" | "dia" | null {
  const t = String(texto || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!t.trim()) return null;
  if (/\b(amanha|semana que vem|proxima semana|segunda|terca|quarta|quinta|sexta|outro dia|depois do feriado|fim do mes|mes que vem)\b/.test(t) && /(te (falo|aviso|chamo|retorno|respondo|mando)|vejo|vou ver|falo|retorno|chamo|respondo|converso|pode ser|melhor)/.test(t)) return "dia";
  if (/(deixa eu ver|vou ver|vou verificar|vou olhar|vou conferir|vou checar|te (aviso|falo|retorno|respondo|chamo|mando)|ja te (falo|retorno|respondo|aviso)|daqui a pouco|mais tarde|depois (eu )?(te )?(vejo|falo|respondo|retorno)|assim que (eu )?(puder|conseguir|ver|der)|to (em reuniao|dirigindo|ocupad|atendendo|no trabalho)|estou (em reuniao|dirigindo|ocupad|atendendo|aguardando|esperando)|aguardando (uma|um|a|o) |esperando (uma|um|a|o) |agora nao (posso|consigo|da)|vou pensar|preciso (ver|falar|conversar|alinhar) com)/.test(t)) return "horas";
  return null;
}
/** Instrução da retomada n (de total): a última sempre é a "porta aberta". */
export function instrucaoRetomada(n: number, total: number): string {
  if (n >= total - 1) return INSTRUCAO_RETOMADA[3];
  return INSTRUCAO_RETOMADA[Math.min(n, 2)];
}
const APOS_TIME = "A ÚLTIMA MENSAGEM FOI DE ALGUÉM DO TIME (não sua) e o lead ficou de voltar. Continue o acompanhamento no mesmo tom, retomando o que o time combinou (ex.: ele ia ver a agenda: pergunte se conseguiu ver e já ofereça 2 horários). Não repita o que o time já disse.";
/** Hora em Brasília está boa para chamar alguém (segunda a sábado, dentro da janela)? */
export function horaBoaDeRetomar(now: number, ini = "09:00", fim = "20:00"): boolean {
  const p = new Date(now - 3 * 3600_000), min = p.getUTCHours() * 60 + p.getUTCMinutes(), d = p.getUTCDay();
  const m = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  return d >= 1 && d <= 6 && min >= m(ini) && min < m(fim);
}
/**
 * Quem está esperando retomada: o lead já tinha respondido antes, a última mensagem é nossa (da IA; ou do time, se `aposTime`)
 * e passou o tempo da próxima retomada.
 */
const diaBr = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10);
export function candidatosRetomada(msgs: { phone_key: string; from_me: boolean; source: string; at: string; body?: string | null }[], estado: Record<string, { base: string; n: number }>, now: number, esperas: number[] = ESPERAS_RETOMADA, aposTime = false): { pk: string; n: number; base: string; doTime: boolean }[] {
  const por = new Map<string, typeof msgs>();
  for (const m of msgs) (por.get(m.phone_key) || por.set(m.phone_key, []).get(m.phone_key)!).push(m);
  const out: { pk: string; n: number; base: string; doTime: boolean }[] = [];
  for (const [pk, l] of por) {
    const ord0 = [...l].sort((a, b) => ms(a.at) - ms(b.at)).filter((m) => !(m.from_me && ehAvisoDoSistema(m.body)));
    // O automático do WhatsApp dele não é ele respondendo: não abre nem reinicia retomada (Ozeias, 04/12).
    const autos = automaticasDoLead(ord0), ord = ord0.filter((m) => !autos.has(m));
    const ult = ord.at(-1);
    if (!ult || !ult.from_me) continue;
    const doTime = ult.source !== "ia";
    if (doTime && (!aposTime || ult.body === "[template]" || ult.body == null)) continue;
    const ultLead = [...ord].reverse().find((m) => !m.from_me);
    if (!ultLead) continue;
    const st = estado[pk], n = st && st.base === ultLead.at ? st.n : 0;
    // Pediu tempo: uma retomada só, bem mais tarde (a próxima conversa fica com a cadência ou com ele).
    const tempo = pediuTempo(ultLead.body);
    if (tempo) {
      if (n >= 1) continue;
      if (tempo === "horas" && now - ms(ult.at) < 4 * 3600_000) continue;
      if (tempo === "dia") { const p = new Date(now - 3 * 3600_000); if (diaBr(now) === diaBr(ms(ultLead.at)) || p.getUTCHours() < 10) continue; }
      out.push({ pk, n: esperas.length - 1, base: ultLead.at, doTime });
      continue;
    }
    if (n >= esperas.length) continue;
    if (now - ms(ult.at) < Math.max(esperas[n], doTime ? ESPERA_MIN_APOS_TIME : 0)) continue;
    out.push({ pk, n, base: ultLead.at, doTime });
  }
  return out;
}

/** Rotina (a cada 15 min, junto da varredura): manda até 3 retomadas, geradas pela IA no contexto da conversa. */
export async function retomarSilenciosos(now = Date.now(), maxPorRodada = 5): Promise<string> {
  const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
  const rc = cfg.retomadas || { esperasMin: [40, 180], ini: "09:00", fim: "20:00", aposTime: true };
  if (!cfg.ativa || !dentroDoHorario(cfg, now) || !horaBoaDeRetomar(now, rc.ini, rc.fim)) return "retomada: fora do horário";
  const instance = sdrInstance(), apiKey = sdrApiKey();
  if (!instance || !evoCfg() || !apiKey) return "retomada: sem Evolution ou chave";
  if (!(await instanciaConectada(instance))) return "retomada: número desconectado";
  const { data: rows } = await supabase.from("sdr_wa_messages").select("phone_key, from_me, source, at, body").eq("instance", instance).gte("at", new Date(now - 4 * 86_400_000).toISOString()).order("at", { ascending: true }).limit(5000);
  const estado = await readCfg<Record<string, { base: string; n: number; at?: string }>>(RETOMADA_KEY, {});
  const testes = new Set(cfg.telefonesTeste.map((t) => phoneKey(t)).filter(Boolean) as string[]);
  const { alertaNumero } = await import("./sdrEvolution");
  const dono = cfg.numeroDono !== "lead" ? String(alertaNumero() || "").replace(/\D/g, "").slice(-8) : "";
  const esperas = rc.esperasMin.map((m) => m * 60_000);
  const cands = candidatosRetomada((rows || []) as any[], estado, now, esperas, rc.aposTime).filter((c) => (cfg.escopo !== "teste" || testes.has(c.pk)) && (!dono || c.pk.slice(-8) !== dono)).slice(0, maxPorRodada);
  const feitos: string[] = [];
  for (const c of cands) {
    const r = await retomarUm(c.pk, c.n, cfg, instance, apiKey, now, esperas.length, c.doTime).catch((e) => `erro ${String(e?.message || e).slice(0, 60)}`);
    // Grava a tentativa mesmo se pulou (não fica tentando a cada 15 min); a próxima mensagem do lead zera a contagem.
    estado[c.pk] = { base: c.base, n: c.n + 1, at: new Date(now).toISOString() };
    feitos.push(`${c.pk.slice(-4)}: ${r}`);
  }
  if (cands.length) await writeCfg(RETOMADA_KEY, estado);
  return cands.length ? `retomadas: ${feitos.join(" · ")}` : "retomada: ninguém esperando";
}

async function retomarUm(pk: string, n: number, cfg: IaCfg, instance: string, apiKey: string, now: number, total = ESPERAS_RETOMADA.length, doTime = false): Promise<string> {
  const cadastros = await cadastrosDoTelefone(pk);
  const lead: any = cadastros?.[0] || null;
  if (!lead) return "sem lead";
  if ((cadastros || []).some((x: any) => bloqueadoPorTag(x.tags, cfg))) return "tag que bloqueia";
  const st = (await readCfg<Estado>(ESTADO_KEY, {}))[pk];
  const dc = (await readCfg<Record<string, { parou?: boolean }>>(ESTADO_DC_KEY, {}))[lead.id];
  if (st?.parou || dc?.parou) return "pediu para parar";
  // Reunião ou ligação marcada no futuro: quem cuida são os lembretes.
  // Também quem já teve a reunião nos últimos 3 dias (a conversa seguinte é do Kaue, não da IA).
  const { data: ag } = await supabase.from("sdr_agenda").select("id").eq("lead_id", lead.id).eq("status", "agendada").gt("at", new Date(now - 3 * 86_400_000).toISOString()).limit(1);
  if (ag?.length) return "tem horário marcado (ou reunião recente)";
  await import("./sdrAudio").then((a) => a.transcreverPendentes(pk, instance)).catch(() => 0);
  const { data: rows } = await supabase.from("sdr_wa_messages").select("id, phone_key, phone, lead_id, from_me, source, body, at, push_name").eq("phone_key", pk).eq("instance", instance).order("at", { ascending: false }).limit(30);
  const msgs = (rows || []) as WaRow[];
  const ord = [...msgs].sort((a, b) => ms(a.at) - ms(b.at));
  if (humanoAssumiu(ord.map((m) => ({ at: m.at, nossa: m.from_me, humana: m.from_me && m.source === "whatsapp" && m.body !== "[template]" && !ehAvisoDoSistema(m.body) })), now)) return "time assumiu";
  const dia = new Date(now - 3 * 3600_000).toISOString().slice(0, 10);
  let uso = await readCfg<{ dia: string; tokens: number; usd: number }>(SDR_IA_USO_KEY, { dia, tokens: 0, usd: 0 });
  if (uso.dia !== dia) uso = { dia, tokens: 0, usd: 0 };
  if (uso.tokens >= cfg.tetoTokensDia) return "teto de tokens";
  const wanted = process.env.SDR_IA_MODEL?.trim() || "claude-sonnet-5-5", model = wanted in PRICES ? wanted : "claude-sonnet-5-5";
  const meet = !pediuTelefone(msgs.filter((m) => !m.from_me).map((m) => m.body));
  const ultNossa = ord.filter((m) => m.from_me).at(-1);
  const horas = ultNossa ? Math.round((now - ms(ultNossa.at)) / 3600_000) : 0;
  const contexto = (await contextoDoLead(lead)) + await livresParaIa(meet, now, emailDoLead(msgs.filter((m) => !m.from_me).map((m) => m.body)))
    + `\n- RETOMADA: não jogue preço nem produto que ainda não apareceu na conversa; retome o assunto dele (a última pergunta, o que ele contou). Preço só se já foi falado antes.`
    + `\n- ${doTime ? `${APOS_TIME} ` : ""}${pediuTempo(ord.filter((m) => !m.from_me).at(-1)?.body) ? "ELE TINHA PEDIDO UM TEMPO (ia ver, avisar depois). Agora é UMA mensagem curtíssima e leve perguntando se conseguiu ver, sem pressionar, e já facilitando o próximo passo (2 horários ou o link). Não mande outra depois disso." : instrucaoRetomada(n, total)} Faz ${horas} h que ele não responde. Mensagem curta, no máximo 2 balões, no mesmo tom da conversa.`;
  const hist = [...historico(msgs), { de: "lead" as const, texto: "(o lead não respondeu a sua última mensagem; faça a retomada conforme as instruções)" }];
  const t = await turnoSimulado(hist, apiKey, model, PRICES[model], now, cfg, (await faturamentoDaConversa(pk, instance)) ?? faturamentoDoQuiz(formRevenue(lead) || lead.revenue), contexto, meet);
  uso = { dia, tokens: uso.tokens + t.tokens, usd: Math.round((uso.usd + t.usd) * 1e6) / 1e6 };
  await writeCfg(SDR_IA_USO_KEY, uso);
  if (t.tokens) await import("./sdrCustos").then(async (c) => { await c.registrarUsoIa("retomada", t.tokens, t.usd, now); await c.avisarTetoTokens(uso.tokens, cfg.tetoTokensDia, now); }).catch(() => undefined);
  if (t.bloqueada || !t.resposta.trim()) return `barrada (${t.motivos.join(", ").slice(0, 60)})`;
  const tel = ord.find((m) => m.phone)?.phone || pk;
  const partes = partesDaResposta(t.resposta).slice(0, 2);
  for (let i = 0; i < partes.length; i++) {
    await mostrarDigitando(instance, tel, Math.min(2500, 600 + partes[i].length * 15));
    const o = await enviarTexto(instance, tel, partes[i], undefined, undefined, 0);
    if (!o.ok) return `não enviada: ${String(o.error || "").slice(0, 60)}`;
    await gravarSaida({ id: o.id || `ia-ret-${pk}-${now}-${i}`, instance, phone_key: pk, phone: tel, lead_id: lead.id, from_me: true, source: "ia", body: partes[i], at: new Date(Date.now()).toISOString() });
  }
  const log: IaLog = { at: new Date(now).toISOString(), leadId: lead.id, nome: lead.name || "Lead", lead: `(retomada ${n + 1}/3: sem resposta há ${horas} h)`, ia: t.resposta, bloqueada: false, motivos: [`retomada ${n + 1}`], intencao: t.intencao } as any;
  await writeCfg(SDR_IA_LOG_KEY, [...(await readCfg<IaLog[]>(SDR_IA_LOG_KEY, [])), log].slice(-100));
  return `retomada ${n + 1} enviada`;
}
