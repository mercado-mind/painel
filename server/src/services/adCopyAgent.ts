/**
 * [TESTE] Agente de criação de cópia de anúncio (título, cauda longa, descrição).
 * Isolado para a página de homologação "Testando Agente". Fácil de apagar depois.
 *
 * Arquitetura: Gerador (Claude, saída estruturada) + Validador determinístico (código).
 * A IA só escreve TEXTO. Dados (ficha, grade, variações) continuam sendo do código.
 */
import Anthropic from "@anthropic-ai/sdk";
import * as z from "zod/v4";
import { PRICES, usageCost, emptyUsage, type Usage } from "./sdrRobot";

/** Modelo (troca por env sem deploy). Sonnet segue melhor os limites de caractere. */
const MODEL = () => { const m = process.env.AD_COPY_MODEL?.trim() || ""; return m in PRICES ? m : "claude-sonnet-5-5"; };

/** Chave dedicada da IA de criação de anúncio; cai para as gerais se não houver. */
const apiKey = () => process.env.ANTHROPIC_API_KEY_IA_ANUNCIO?.trim() || process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_API_KEY_SDR?.trim() || "";
export const hasApiKey = () => !!apiKey();
let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic({ apiKey: apiKey(), timeout: 60_000, maxRetries: 1 }));

/** Saída estruturada: a IA é obrigada a devolver exatamente estes campos. */
export const CopySchema = z.object({
  titulos: z.array(z.string()).length(3).describe("3 títulos otimizados para o Mercado Livre, no MÁXIMO 60 caracteres cada, com palavras-chave e diferenciais. Sem símbolos (!! && -), sem emoji, sem HTML."),
  caldas_longas: z.array(z.string()).length(3).describe("3 caudas longas de 100 a 120 caracteres cada. APENAS palavras-chave separadas por espaço (cor, tamanho, uso, variações). Sem frases completas, sem conectivos, sem pontuação."),
  descricao: z.string().describe("Descrição completa e persuasiva em TEXTO CORRIDO. DEVE conter TODOS estes blocos de conteúdo, nesta ordem, cada um em um ou mais parágrafos: (1) introdução com o benefício principal; (2) características técnicas detalhadas — material, dimensões, funcionalidades (OBRIGATÓRIO sempre que a ficha/descrição trouxer qualquer dado técnico; NUNCA pule este bloco); (3) dicas de uso e cuidados; (4) conteúdo da embalagem (só se informado); (5) garantia (só se informada); (6) 4 a 5 perguntas frequentes no formato 'P: ... R: ...'; (7) frase final de chamada para ação. Só os blocos (4) e (5) são condicionais; os demais são obrigatórios. Sem HTML e sem emoji. SEM rótulos/títulos de seção em maiúsculas (nada de 'CHAMADA PARA AÇÃO', 'KITS', 'CARACTERÍSTICAS TÉCNICAS' ou 'Palavras-chave') — remova o RÓTULO, nunca o CONTEÚDO. As 10 palavras-chave aparecem de forma natural no texto — NUNCA como lista ou linha rotulada."),
  palavras_chave: z.array(z.string()).length(10).describe("As 10 palavras-chave de SEO mais buscadas para este produto no Mercado Livre."),
});
export type Copy = z.infer<typeof CopySchema>;

/**
 * Instrução do agente = o prompt da skill "Criação de Anúncio" (verbatim) + um
 * cabeçalho curto de MODO AUTOMÁTICO para a automação (sem conversa com humano).
 * Fica em cache entre as chamadas (conteúdo fixo).
 */
const SYSTEM = `MODO AUTOMÁTICO (sem humano no meio): NÃO faça perguntas e NÃO cumprimente. Trabalhe SOMENTE com os dados entre <produto></produto>. As fontes são: Descrição da tarefa (escrita pelo cliente), Título do anúncio, Ficha técnica e Descrição do anúncio.

FONTE QUE MANDA: a Descrição da tarefa é a palavra final do cliente e tem PRIORIDADE MÁXIMA. Se a Ficha técnica ou a Descrição do anúncio contradisserem a Descrição da tarefa (ex.: a tarefa diz "pedal grosso" e o anúncio diz "fino"), vale SEMPRE a Descrição da tarefa, e o atributo conflitante é descartado. Quando não houver Descrição da tarefa, use as demais fontes normalmente. O Título é apenas complemento.

ENTENDA O CONTEXTO — NÃO EXECUTE AO PÉ DA LETRA: a Descrição da tarefa traz a INTENÇÃO, a ESTRATÉGIA e SUGESTÕES do cliente; ela NÃO é um roteiro para copiar dentro do anúncio. Antes de escrever, separe o que você lê em três grupos e trate cada um do seu jeito:
(1) FATOS do produto que está sendo criado AGORA (o que ele é e seus atributos reais) → isso entra no anúncio.
(2) SUGESTÕES ou possibilidades FUTURAS — frases como "podemos criar", "poderíamos", "futuramente", "se vocês acharem melhor", "dá para fazer também" (ex.: "podemos criar kits de 2 e 3 jogos") → NÃO entram no anúncio. NUNCA anuncie kit, jogo, combo, variação, versão ou brinde que não está sendo efetivamente criado NESTA tarefa.
(3) ESTRATÉGIA INTERNA e operacional — margem, preço, concorrência, "girar rápido", metas, prazos, instruções para a equipe → NUNCA aparece no anúncio, em hipótese nenhuma.
Anuncie SOMENTE o produto desta tarefa, exatamente como ele é. Na dúvida se algo é fato do produto ou sugestão/estratégia, trate como sugestão e OMITA.

NUNCA INVENTAR: afirme apenas o que está nas fontes. Proibido criar ou supor material, medida, variação, compatibilidade, certificação, resultado, garantia, preço ou qualquer atributo que não esteja escrito. Se o dado não existe nas fontes, omita a alegação — nunca chute para preencher.

CONFERÊNCIA ANTES DE RESPONDER (obrigatória): releia as fontes e confira item a item cada material, medida, variação, compatibilidade e palavra-chave que você escreveu. Remova ou corrija tudo que não esteja sustentado pelas fontes ou que contradiga a Descrição da tarefa. Só então finalize.

Responda exclusivamente preenchendo a estrutura pedida (titulos, caldas_longas, descricao, palavras_chave). Sem HTML e sem emoji. Respeite rigorosamente os limites de caractere.

--- INSTRUÇÕES DA SKILL "CRIAÇÃO DE ANÚNCIO" ---
Sua tarefa é auxiliar vendedores do Mercado Livre na criação de anúncios otimizados para venda.

Geração do Conteúdo do Anúncio
- 3 títulos otimizados (máximo de 60 caracteres, com palavras-chave, diferenciais e gatilhos de venda). Varie o estilo entre as três sugestões (produto em si, público/ocasião, benefício específico). Evite símbolos como "-" ou "!" no título.
- 3 caudas longas (100 a 120 caracteres, com palavras-chave adicionais relevantes, sem frases completas, apenas palavras separadas por espaço). Seja específico sobre variações: cores, tamanhos, estilos, usos.
- Descrição completa e atrativa. Ela DEVE conter TODOS os blocos de conteúdo abaixo, nesta ordem. Cada bloco é um ou mais parágrafos de texto corrido:
  1. Introdução destacando o benefício principal.
  2. Características técnicas detalhadas (material, dimensões, funcionalidades). ESTE BLOCO É OBRIGATÓRIO sempre que houver qualquer dado técnico na Ficha técnica ou na Descrição do anúncio — descreva material, medidas, capacidade, voltagem, compatibilidade e funcionalidades que existirem nas fontes. NUNCA omita as características técnicas.
  3. Dicas de uso e cuidados.
  4. Conteúdo da embalagem (APENAS se informado nas fontes).
  5. Garantia (APENAS se informada nas fontes).
  6. Perguntas frequentes: 4 a 5 perguntas com respostas curtas, no formato "P: ... R: ...".
  7. Chamada para ação incentivando a compra (frase final).
Só os blocos 4 e 5 são condicionais. Os blocos 1, 2, 3, 6 e 7 são SEMPRE obrigatórios. Se faltar dado para o bloco 2, use o que houver nas fontes — mas não pule o bloco.

Use sempre um tom acolhedor, profissional e orientado para conversões, respeitando os limites de caracteres estabelecidos.
A descrição é um TEXTO CORRIDO e natural: NÃO escreva títulos nem rótulos de seção em maiúsculas (nada de "CHAMADA PARA AÇÃO", "KITS", "CARACTERÍSTICAS TÉCNICAS" ou "PALAVRAS-CHAVE"). Remova apenas o RÓTULO da seção — o CONTEÚDO de cada bloco continua presente. A chamada para ação é apenas a frase final que convida à compra, sem título.
Obrigatoriamente escolha 10 palavras-chave do produto baseado no que é mais procurado para melhorar o SEO. Escolha SOMENTE palavras-chave coerentes com o produto informado (não inclua material, variação ou característica que o produto não tem — ex.: não use "silicone" se o produto é de inox). Distribua essas palavras-chave de forma NATURAL ao longo do texto da descrição (ajuda no SEO), sem nunca listá-las nem criar uma linha ou seção de "Palavras-chave". A lista das 10 vai SOMENTE no campo palavras_chave da saída — JAMAIS dentro da descrição.
Não adicione HTML e não use emojis.

FORMATO DE SAÍDA: responda SOMENTE com um objeto JSON válido, sem crases e sem nenhum texto antes ou depois, com exatamente estas chaves: "titulos" (array de 3 strings), "caldas_longas" (array de 3 strings), "descricao" (string), "palavras_chave" (array de 10 strings). Dentro das strings, escape as aspas (") e use \\n para quebras de linha — nunca deixe uma quebra de linha literal dentro de uma string.`;

export type Validacao = { campo: string; ok: boolean; detalhe: string };

/** O código confere as regras duras (a IA sugere, o código valida). */
export function validar(c: Copy): { ok: boolean; itens: Validacao[] } {
  const itens: Validacao[] = [];
  const simboloProibido = /[!&]{2,}|[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/u;

  c.titulos.forEach((t, i) => {
    const len = [...t].length;
    itens.push({ campo: `Título ${i + 1}`, ok: len <= 60 && !simboloProibido.test(t), detalhe: `${len} caracteres` });
  });
  c.caldas_longas.forEach((t, i) => {
    const len = [...t].length;
    itens.push({ campo: `Cauda longa ${i + 1}`, ok: len >= 100 && len <= 120, detalhe: `${len} caracteres (ideal 100–120)` });
  });
  const kw = c.palavras_chave || [];
  itens.push({ campo: "Palavras-chave", ok: kw.length === 10, detalhe: `${kw.length} de 10` });
  // Normaliza acento e caixa para não acusar falso-negativo por "pão" vs "pao".
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const descNorm = norm(c.descricao || "");
  // Com a copy em texto natural (sem linha rotulada de palavras-chave), aceita até 2 fora:
  // o importante é SEO natural, não forçar todas literalmente.
  const faltando = kw.filter((k) => !descNorm.includes(norm(String(k)))).length;
  itens.push({ campo: "Palavras-chave na descrição", ok: faltando <= 2, detalhe: faltando === 0 ? "todas presentes" : `${faltando} fora da descrição` });

  // Sinal determinístico barato de "bloco faltando": a descrição precisa das
  // perguntas frequentes (P:/R:). Não bloqueia publicação — só aparece na telemetria.
  const faqs = (c.descricao || "").match(/\bP\s*:/gi)?.length || 0;
  itens.push({ campo: "FAQ na descrição", ok: faqs >= 4, detalhe: `${faqs} pergunta(s) (ideal 4–5)` });

  return { ok: itens.every((i) => i.ok), itens };
}

export async function gerarCopy(input: { titulo?: string; ficha?: string; descricao?: string; descricaoTarefa?: string }): Promise<{ copy: Copy | null; validacao: ReturnType<typeof validar> | null; usage: Usage; model: string; error?: string }> {
  const model = MODEL();
  if (!hasApiKey()) return { copy: null, validacao: null, usage: emptyUsage(), model, error: "ANTHROPIC_API_KEY_IA_ANUNCIO não configurada neste ambiente (Preview/homologação)." };

  const produto = [
    input.descricaoTarefa?.trim() && `DESCRIÇÃO DA TAREFA (escrita pelo cliente) — FONTE PRIORITÁRIA, manda sobre as demais:\n${input.descricaoTarefa.trim()}`,
    input.titulo?.trim() && `Título do anúncio: ${input.titulo.trim()}`,
    input.ficha?.trim() && `Ficha técnica (do anúncio):\n${input.ficha.trim()}`,
    input.descricao?.trim() && `Descrição do anúncio (do link):\n${input.descricao.trim()}`,
  ].filter(Boolean).join("\n\n");

  if (!produto) return { copy: null, validacao: null, usage: emptyUsage(), model, error: "Preencha ao menos um campo (título, ficha, descrição do anúncio ou descrição da tarefa)." };

  try {
    const response = await getClient().messages.create({
      model, max_tokens: 6000,
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: `<produto>\n${produto}\n</produto>` }],
    });
    const usage = usageCost(model, response.usage);
    if (response.stop_reason === "refusal") return { copy: null, validacao: null, usage, model, error: "A IA recusou esta solicitação." };

    const raw = response.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("").trim();
    const truncada = response.stop_reason === "max_tokens";
    if (truncada) console.warn("[test-agente] resposta truncada (max_tokens); chars:", raw.length);

    // Limpa crases de bloco de código, se vierem, e tenta achar o objeto JSON.
    let jsonStr = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
    const ini = jsonStr.indexOf("{"), fim = jsonStr.lastIndexOf("}");
    if (ini >= 0 && fim > ini) jsonStr = jsonStr.slice(ini, fim + 1);

    let obj: any;
    try {
      obj = JSON.parse(jsonStr);
    } catch {
      console.error("[test-agente] JSON inválido. stop_reason:", response.stop_reason, "| trecho:", jsonStr.slice(0, 500));
      return { copy: null, validacao: null, usage, model, error: `A IA não devolveu JSON válido${truncada ? " (resposta truncada; aumentar max_tokens)" : ""}. Início do que veio: ${jsonStr.slice(0, 180)}` };
    }

    // Parse tolerante: se as contagens não baterem, preserva o que veio para o validador apontar.
    const parsed = CopySchema.safeParse(obj);
    const copy: Copy = parsed.success ? parsed.data : {
      titulos: Array.isArray(obj?.titulos) ? obj.titulos.map(String) : [],
      caldas_longas: Array.isArray(obj?.caldas_longas) ? obj.caldas_longas.map(String) : [],
      descricao: typeof obj?.descricao === "string" ? obj.descricao : "",
      palavras_chave: Array.isArray(obj?.palavras_chave) ? obj.palavras_chave.map(String) : [],
    };
    return { copy, validacao: validar(copy), usage, model };
  } catch (error: any) {
    // [TESTE] loga a causa real para diagnóstico (sem vazar chave).
    console.error("[test-agente] falha ao gerar copy:", error?.name, error?.status, error?.message, error?.error?.message);
    const detalhe = [error?.name, error?.status, error?.message || error?.error?.message].filter(Boolean).join(" · ").slice(0, 300);
    const msg = error instanceof Anthropic.AuthenticationError ? "Chave da API do Claude inválida."
      : error instanceof Anthropic.RateLimitError ? "Limite da API do Claude atingido; tente novamente em instantes."
      : error instanceof Anthropic.APIError ? `Erro da API do Claude (${error.status}): ${detalhe}`
      : `Falha ao chamar a API do Claude: ${detalhe}`;
    return { copy: null, validacao: null, usage: emptyUsage(), model, error: msg };
  }
}
