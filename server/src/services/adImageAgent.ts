/**
 * [TESTE] Agente de imagem de anúncio (homologação).
 *
 * Fluxo em duas etapas, orquestrado pelo front (evita timeout e limite de
 * resposta do serverless):
 *   1) gerarPrompts  -> lê a foto de capa + ficha/título/descrição e devolve
 *                       os 6 prompts da "Estrutura de Fotos".
 *   2) gerarImagem   -> para UM prompt, usa a foto de capa como referência
 *                       (OpenAI images.edit) e devolve a imagem em base64.
 *
 * Tudo roda com UMA chave OpenAI. Só falta o Pedro cadastrar a chave no
 * ambiente (OPENAI_API_KEY_IA_ANUNCIO). Modelo/tamanho/qualidade são
 * configuráveis por env para ajuste sem redeploy.
 *
 * Isolado — pode apagar este arquivo depois junto com as rotas /imagens.
 */
import OpenAI, { toFile } from "openai";

/* ------------------------------------------------------------------ */
/* Configuração (tudo por env, com defaults seguros)                   */
/* ------------------------------------------------------------------ */

/** Resolve a chave OpenAI. Dedicada primeiro; cai nas já existentes do painel. */
const resolveKey = (): string =>
  process.env.OPENAI_API_KEY_IA_ANUNCIO?.trim() ||
  process.env.OPENAI_KEY_IMAGE?.trim() ||
  process.env.OPENAI_KEY_TEXT?.trim() ||
  process.env.OPENAI_API_KEY?.trim() ||
  "";

export const hasOpenAI = (): boolean => !!resolveKey();

const client = (): OpenAI => new OpenAI({ apiKey: resolveKey() });

/** Modelo de visão que lê a foto e escreve os 6 prompts. */
const PROMPT_MODEL = process.env.AD_PROMPT_MODEL?.trim() || "gpt-4o";
/** Modelo de geração de imagem. Atual: gpt-image-2.6-sunburst (qualidade) / -flare (velocidade). */
const IMAGE_MODEL = process.env.AD_IMAGE_MODEL?.trim() || "gpt-image-2.6-sunburst";
/** A API de imagem aceita 1024x1024 como quadrado (a Estrutura pede 1000x1000; 1024 é o quadrado disponível). */
const IMAGE_SIZE = process.env.AD_IMAGE_SIZE?.trim() || "1024x1024";
/** low | medium | high (gpt-image). */
const IMAGE_QUALITY = process.env.AD_IMAGE_QUALITY?.trim() || "high";

/* ------------------------------------------------------------------ */
/* Preços (USD por 1M tokens) e custo por run                          */
/* ------------------------------------------------------------------ */
// gpt-image-2.6: text input $5, image input $8, image output $30 (por 1M tokens).
const P_IMG_TEXT_IN = 5 / 1e6, P_IMG_IMG_IN = 8 / 1e6, P_IMG_OUT = 30 / 1e6;
// Fallback por imagem (saída) quando a API não devolver usage — 1024x1024.
const IMG_FALLBACK: Record<string, number> = { low: 0.0247, medium: 0.0435, high: 0.0527 };
// gpt-4o (geração dos prompts): input $2.50, output $10 (por 1M tokens).
const P_TXT_IN = 2.5 / 1e6, P_TXT_OUT = 10 / 1e6;

/** Custo de UMA imagem (gpt-image). Usa o usage real quando vier; senão, tabela. */
function custoImagem(usage: any): number {
  const outTok = usage?.output_tokens;
  if (typeof outTok === "number") {
    const det = usage?.input_tokens_details || {};
    const textIn = Number(det?.text_tokens ?? 0);
    const imgIn = Number(det?.image_tokens ?? Math.max(0, (usage?.input_tokens ?? 0) - textIn));
    return textIn * P_IMG_TEXT_IN + imgIn * P_IMG_IMG_IN + outTok * P_IMG_OUT;
  }
  return IMG_FALLBACK[IMAGE_QUALITY] ?? IMG_FALLBACK.high;
}

/** Custo da chamada de texto (gpt-4o) que gera os 6 prompts. */
function custoTexto(usage: any): number {
  const inTok = Number(usage?.prompt_tokens ?? 0);
  const outTok = Number(usage?.completion_tokens ?? 0);
  return inTok * P_TXT_IN + outTok * P_TXT_OUT;
}

/* ------------------------------------------------------------------ */
/* Tipos                                                               */
/* ------------------------------------------------------------------ */

export type TipoPeca = "capa" | "beneficios" | "objecoes" | "coringa" | "ambientada" | "conexao";

export interface PromptPeca {
  tipo: TipoPeca;
  titulo: string; // rótulo legível em PT (ex.: "Foto de Capa")
  prompt: string; // prompt completo, pronto para o gerador de imagem
}

const ORDEM: { tipo: TipoPeca; titulo: string }[] = [
  { tipo: "capa", titulo: "Foto de Capa" },
  { tipo: "beneficios", titulo: "Foto de Benefícios" },
  { tipo: "objecoes", titulo: "Quebra de Objeções" },
  { tipo: "coringa", titulo: "Banner Coringa" },
  { tipo: "ambientada", titulo: "Foto Ambientada" },
  { tipo: "conexao", titulo: "Banner de Conexão" },
];

/* ------------------------------------------------------------------ */
/* Direção de arte "Estrutura de Fotos" (v0.9.0 corrigida)             */
/* Texto DENTRO da imagem sempre em PT-BR; instruções em inglês.       */
/* ------------------------------------------------------------------ */

const ESTRUTURA_SYSTEM = `Você é diretor de arte virtual de campanhas de e-commerce. A partir do nome, título, ficha técnica, descrição e da foto de capa anexada, você produz EXATAMENTE 6 prompts de imagem para anúncio de produto, autossuficientes e focados em conversão. Use SOMENTE fatos confirmados pelos dados e pela foto. Nunca invente ingrediente, certificação, garantia, resultado, preço, promoção, material, medida ou atributo que não esteja nas fontes.

FONTE QUE MANDA: quando houver uma "Descrição da tarefa" (escrita pelo cliente), ela é a PALAVRA FINAL e tem prioridade máxima. Se ela contradisser a ficha, a descrição do anúncio ou até a aparência da foto (ex.: a tarefa diz "é o modelo grosso" e o anúncio diz "fino"), vale SEMPRE a descrição da tarefa. Nenhum texto escrito DENTRO da imagem (headline, benefício, objeção, selo) pode afirmar algo que não esteja nas fontes — texto errado numa arte é tão grave quanto num título.

IDIOMA (regra crítica): as INSTRUÇÕES de cada prompt são escritas em INGLÊS. MAS todo texto que vai APARECER DENTRO DA IMAGEM — headlines, subtítulos, bullets, blocos de benefício, blocos de objeção, selos e chamadas — é escrito SEMPRE em PORTUGUÊS BRASILEIRO correto, com acentos, de forma literal e entre aspas. NUNCA gere texto visível em inglês. As inscrições originais do rótulo permanecem no idioma original do produto.

INÍCIO OBRIGATÓRIO: o corpo de cada um dos 6 prompts começa exatamente com este parágrafo em inglês:
"Use the uploaded image as reference for product shape, color, label and style. Create a professional, high-quality e-commerce product image with a clean, realistic and conversion-focused visual design. Preserve the original product appearance, branding and every mandatory piece of information printed on the product. Do not alter, remove, replace or invent any text, numbers, symbols or details on the original packaging."
Nunca mencione Mercado Livre ou qualquer marketplace, e não insira logotipos de terceiros.

REGRAS COMUNS (valem para os 6):
- Exatamente UMA imagem quadrada, uma cena contínua, um arquivo por prompt. Nunca mosaico, colagem, grade de fotos, tela dividida, contact sheet, antes/depois ou múltiplos painéis. Blocos de TEXTO sobre uma única cena são permitidos.
- Produto é o foco. Hierarquia: produto -> título/mensagem -> benefícios/detalhes -> ícones, setas e decoração. Fotografia comercial realista, textura fiel, nitidez e sombras naturais.
- Tipografia moderna sem serifa, legível em telas pequenas, hierárquica, sem texto sobre o rótulo nem sobre área poluída.
- Paleta derivada da embalagem/identidade do produto. Mantenha paleta, luz, tipografia, sombras e aparência do produto COERENTES nas 6 peças, variando só a composição.
- Cenário ligado ao uso real do produto. Acessórios de cena não podem parecer incluídos na venda. Mostrar apenas a quantidade efetivamente vendida.
- Cada prompt é autossuficiente: composição, cenário/fundo concreto, iluminação, enquadramento, espaço para texto, copy exata e restrições próprias. Nunca escreva "same as above".

AS 6 PEÇAS (ordem fixa):
1. FOTO DE CAPA (tipo "capa"): fundo BRANCO PURO #FFFFFF, produto centralizado e inteiro, luz neutra uniforme, sombras suaves, alta nitidez, ângulo de três quartos levemente elevado quando apropriado. SEM textos promocionais e sem adereços. A capa permanece branca mesmo em campanha Black.
2. FOTO DE BENEFÍCIOS (tipo "beneficios"): produto inteiro centralizado sobre fundo neutro compatível. Até 4 blocos (cantos) com setas curvas elegantes apontando sem cobrir o produto. Cada bloco: título em negrito + descrição curta, copy exata em português. Use só os benefícios confirmados.
3. QUEBRA DE OBJEÇÕES (tipo "objecoes"): produto em ambiente real de uso, fundo suavemente desfocado quando couber. 3 a 4 blocos literais "Preocupação do cliente — Solução factual", em coluna ou grade 2x2 de TEXTO (nunca grade de fotos), em caixas discretas. Sem promessa não comprovada.
4. BANNER CORINGA (tipo "coringa"): destaque um diferencial confirmado. Produto de um lado, cenário realista do outro, na MESMA cena. Headline grande persuasiva + parágrafo curto com uso real e valor prático. Copy literal em português.
5. FOTO AMBIENTADA (tipo "ambientada"): produto integrado naturalmente a um ambiente apropriado, proporção realista, luz suave natural, desfoque sutil, produto nítido. SEM chamadas publicitárias, ícones ou selos (storytelling visual). Mantenha as inscrições originais do rótulo.
6. BANNER DE CONEXÃO (tipo "conexao"): pessoa do público em uso real, expressão natural, mãos corretas. Produto visível e proeminente, rótulo preservado. Headline + apoio literais em português conectando público, necessidade, característica verificada e valor prático.

Nas peças 2, 3, 4 e 6, inclua dentro do prompt esta linha:
"MANDATORY VISIBLE TEXT: Render all Portuguese copy quoted below exactly as written, with correct accents and clear typographic hierarchy. Do not omit the specified headlines or supporting copy."
A ausência de texto na capa e na ambientada NÃO significa apagar o rótulo do produto.

SAÍDA: responda SOMENTE com um objeto JSON cru (sem markdown, sem comentários), no formato:
{"prompts":[{"tipo":"capa","prompt":"..."},{"tipo":"beneficios","prompt":"..."},{"tipo":"objecoes","prompt":"..."},{"tipo":"coringa","prompt":"..."},{"tipo":"ambientada","prompt":"..."},{"tipo":"conexao","prompt":"..."}]}
Exatamente 6 itens, nesta ordem de tipos. Preencha com os dados reais do produto — nunca placeholders.`;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** Garante um data URI para a API de visão. */
const toDataUri = (b64: string): string =>
  b64.startsWith("data:") ? b64 : `data:image/png;base64,${b64}`;

/** Remove o prefixo data: e devolve só o base64 cru. */
const stripDataUri = (b64: string): string =>
  b64.startsWith("data:") ? b64.slice(b64.indexOf(",") + 1) : b64;

/** Parse tolerante de JSON vindo do modelo (extrai o primeiro objeto, tira cercas). */
function parseJsonObjeto(texto: string): any {
  let t = (texto || "").trim();
  t = t.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const ini = t.indexOf("{");
  const fim = t.lastIndexOf("}");
  if (ini >= 0 && fim > ini) t = t.slice(ini, fim + 1);
  return JSON.parse(t);
}

/* ------------------------------------------------------------------ */
/* 1) Gerar os 6 prompts                                               */
/* ------------------------------------------------------------------ */

export interface GerarPromptsInput {
  titulo?: string;
  ficha?: string;
  descricao?: string;
  descricaoTarefa?: string; // escrita pelo cliente — fonte prioritária
  imagemBase64: string; // foto de capa (data URI ou base64)
}

export interface GerarPromptsResult {
  prompts: PromptPeca[];
  model: string;
  usage?: { input: number; output: number } | null;
  custoUsd?: number;
  error?: string;
}

export async function gerarPrompts(input: GerarPromptsInput): Promise<GerarPromptsResult> {
  if (!hasOpenAI()) {
    return { prompts: [], model: PROMPT_MODEL, error: "OPENAI_API_KEY_IA_ANUNCIO não configurada no ambiente." };
  }
  if (!input.imagemBase64) {
    return { prompts: [], model: PROMPT_MODEL, error: "Foto de capa é obrigatória para gerar os prompts." };
  }

  const dados = [
    input.descricaoTarefa ? `DESCRIÇÃO DA TAREFA (cliente) — FONTE PRIORITÁRIA, manda sobre as demais e sobre a foto:\n${input.descricaoTarefa}` : "",
    input.titulo ? `Título / nome: ${input.titulo}` : "",
    input.ficha ? `Ficha técnica: ${input.ficha}` : "",
    input.descricao ? `Descrição do anúncio: ${input.descricao}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const resp = await client().chat.completions.create({
      model: PROMPT_MODEL,
      messages: [
        { role: "system", content: ESTRUTURA_SYSTEM },
        {
          role: "user",
          content: [
            {
              type: "text",
              text:
                `Dados do produto:\n${dados || "(sem texto; use apenas a foto)"}\n\n` +
                `Olhe a foto de capa anexada e extraia forma, cor, rótulo e textos impressos. ` +
                `Gere os 6 prompts da Estrutura de Fotos no JSON especificado.`,
            },
            { type: "image_url", image_url: { url: toDataUri(input.imagemBase64) } },
          ],
        },
      ],
      response_format: { type: "json_object" },
      max_tokens: 4000,
      temperature: 0.7,
    });

    const content = resp.choices?.[0]?.message?.content || "";
    const parsed = parseJsonObjeto(content);
    const brutos: any[] = Array.isArray(parsed?.prompts) ? parsed.prompts : [];

    // Normaliza para a ordem fixa, casando por tipo (com fallback por posição).
    const prompts: PromptPeca[] = ORDEM.map((o, i) => {
      const achado =
        brutos.find((p) => String(p?.tipo || "").toLowerCase() === o.tipo) || brutos[i] || {};
      return { tipo: o.tipo, titulo: o.titulo, prompt: String(achado?.prompt || "").trim() };
    });

    const faltando = prompts.filter((p) => !p.prompt).map((p) => p.titulo);
    if (faltando.length) {
      return {
        prompts,
        model: PROMPT_MODEL,
        usage: resp.usage ? { input: resp.usage.prompt_tokens, output: resp.usage.completion_tokens } : null,
        custoUsd: custoTexto(resp.usage),
        error: `O agente não devolveu prompt para: ${faltando.join(", ")}.`,
      };
    }

    return {
      prompts,
      model: PROMPT_MODEL,
      usage: resp.usage ? { input: resp.usage.prompt_tokens, output: resp.usage.completion_tokens } : null,
      custoUsd: custoTexto(resp.usage),
    };
  } catch (e: any) {
    return { prompts: [], model: PROMPT_MODEL, error: traduzErro(e) };
  }
}

/* ------------------------------------------------------------------ */
/* 2) Gerar UMA imagem a partir de um prompt + foto de referência       */
/* ------------------------------------------------------------------ */

export interface GerarImagemInput {
  prompt: string;
  imagemBase64: string; // foto de capa original (sempre a mesma referência)
}

export interface GerarImagemResult {
  b64?: string; // imagem gerada (base64, sem prefixo data:)
  model: string;
  custoUsd?: number;
  error?: string;
}

export async function gerarImagem(input: GerarImagemInput): Promise<GerarImagemResult> {
  if (!hasOpenAI()) {
    return { model: IMAGE_MODEL, error: "OPENAI_API_KEY_IA_ANUNCIO não configurada no ambiente." };
  }
  if (!input.prompt?.trim()) {
    return { model: IMAGE_MODEL, error: "Prompt vazio." };
  }
  if (!input.imagemBase64) {
    return { model: IMAGE_MODEL, error: "Foto de capa (referência) é obrigatória." };
  }

  try {
    const buffer = Buffer.from(stripDataUri(input.imagemBase64), "base64");
    const image = await toFile(buffer, "produto.png", { type: "image/png" });

    const resp = await client().images.edit({
      model: IMAGE_MODEL,
      image,
      prompt: input.prompt,
      size: IMAGE_SIZE as any,
      quality: IMAGE_QUALITY as any,
      n: 1,
    } as any);

    const b64 = resp?.data?.[0]?.b64_json;
    if (!b64) return { model: IMAGE_MODEL, error: "A API não devolveu imagem (b64_json vazio)." };
    return { b64, model: IMAGE_MODEL, custoUsd: custoImagem((resp as any)?.usage) };
  } catch (e: any) {
    return { model: IMAGE_MODEL, error: traduzErro(e) };
  }
}

/* ------------------------------------------------------------------ */
/* Erros legíveis (sem vazar segredos)                                 */
/* ------------------------------------------------------------------ */

function traduzErro(e: any): string {
  const status = e?.status || e?.response?.status;
  const msg = e?.error?.message || e?.message || "Erro inesperado na OpenAI.";
  if (status === 401) return "Chave OpenAI inválida ou sem acesso (401). Confira OPENAI_API_KEY_IA_ANUNCIO.";
  if (status === 403) return "Acesso negado pela OpenAI (403). A conta pode não ter acesso ao modelo de imagem.";
  if (status === 404) return `Modelo não encontrado (404): "${IMAGE_MODEL}". Ajuste AD_IMAGE_MODEL.`;
  if (status === 429) return "Limite/billing da OpenAI atingido (429). Verifique créditos/limites da conta.";
  return `OpenAI: ${msg}`;
}

/** Config atual (para a rota /imagens/status exibir o que está valendo). */
export const imagemConfig = () => ({
  hasOpenAI: hasOpenAI(),
  promptModel: PROMPT_MODEL,
  imageModel: IMAGE_MODEL,
  size: IMAGE_SIZE,
  quality: IMAGE_QUALITY,
});
