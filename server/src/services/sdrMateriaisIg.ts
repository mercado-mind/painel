/**
 * Materiais do Instagram (02/12): a lista de palavras e PDFs mora na automação do Instagram (materiais.json, branch
 * automacao-instagram). O painel lê de lá para montar a primeira mensagem da trilha e para a IA poder reenviar.
 */
export const BASE_MATERIAIS = "https://ig-automacao-kaue.vercel.app";
export type MaterialIg = { chave: string; nome: string; link: string };

/** Biblioteca base (vale se a automação não responder). */
export const BIBLIOTECA: Record<string, { nome: string; arquivo: string; sobre: string }> = {
  FULL: { nome: "o checklist de envio para o Full", arquivo: "checklist-full.pdf", sobre: "quanto e quando mandar para o Full, estoque e prazo" },
  ADS: { nome: "o checklist semanal de Ads", arquivo: "checklist-ads.pdf", sobre: "rotina semanal de publicidade, ACOS e campanhas" },
  FLEX: { nome: "o checklist do Flex", arquivo: "flex.pdf", sobre: "quando vale ativar o Flex e como cumprir" },
  VILAO: { nome: "o diagnóstico do anúncio vilão", arquivo: "vilao.pdf", sobre: "o anúncio que puxa a conta para baixo, conversão" },
  IMAGENS: { nome: "o roteiro das 6 imagens", arquivo: "imagens.pdf", sobre: "fotos do anúncio que convertem" },
  TACOS: { nome: "o guia do TACOS", arquivo: "tacos.pdf", sobre: "quanto do faturamento vai para anúncio" },
  ABC: { nome: "o passo a passo da curva ABC", arquivo: "abc.pdf", sobre: "quais produtos sustentam a conta e onde pôr verba" },
  MARGEM: { nome: "o modelo de margem real", arquivo: "margem.pdf", sobre: "custo, taxa, frete, imposto e lucro de verdade" },
};
export const linkDoArquivo = (arquivo: string) => `${BASE_MATERIAIS}/m/${arquivo}`;

let cache: { at: number; dados: Record<string, { nome: string; pdf: string }> } | null = null;
async function lerCadastro(fetcher: typeof fetch = fetch): Promise<Record<string, { nome: string; pdf: string }>> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.dados;
  try {
    const r = await fetcher(`${BASE_MATERIAIS}/materiais.json`, { signal: AbortSignal.timeout(6000) });
    if (r.ok) { const dados = await r.json(); cache = { at: Date.now(), dados }; return dados; }
  } catch { /* usa a biblioteca base */ }
  return {};
}

/** "instagram-kaue-material-vilao" → "vilao"; diagnóstico e outros formulários não contam como material. */
export function materialDaOrigem(source: string | null | undefined): string | null {
  const m = /^instagram-kaue-material-([a-z0-9-]+)$/i.exec(String(source || "").trim());
  if (!m || /^(diagnostico|geral)$/i.test(m[1])) return null;
  return m[1].toUpperCase();
}

/** Nome e link do material pedido (palavra do post → PDF). */
export async function materialIg(chave: string | null | undefined, fetcher: typeof fetch = fetch): Promise<MaterialIg | null> {
  const k = String(chave || "").toUpperCase();
  if (!k) return null;
  const cad = await lerCadastro(fetcher);
  const c = cad[k];
  if (c?.nome && /^https:\/\//.test(String(c.pdf || ""))) return { chave: k, nome: c.nome, link: c.pdf };
  const b = BIBLIOTECA[k];
  return b ? { chave: k, nome: b.nome, link: linkDoArquivo(b.arquivo) } : null;
}

/** Texto para a IA: a biblioteca inteira, para ela mandar o material que combina com a dúvida. */
export function bibliotecaParaIa(): string {
  return Object.values(BIBLIOTECA).map((b) => `  • ${b.nome} (${b.sobre}): ${linkDoArquivo(b.arquivo)}`).join("\n");
}
/** Links de material que a IA pode mandar (o filtro de saída deixa passar). */
export const LINK_MATERIAL = /https:\/\/ig-automacao-kaue\.vercel\.app\/m\/[a-z0-9-]+\.pdf(?![\w/])/g;
