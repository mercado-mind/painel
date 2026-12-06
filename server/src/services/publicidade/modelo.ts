/**
 * Chamada ao modelo da Publicidade (Anthropic, chave da API). Compartilhada por decisor, estratégico, relatório e Aprendiz.
 * Chave: ANTHROPIC_API_KEY_PUB (própria do setor) ou ANTHROPIC_API_KEY. Modelo: PUB_CLAUDE_MODEL (padrão claude-opus-5-5).
 */
export const PRECOS: Record<string, [number, number]> = { "claude-opus-5-5": [4, 20], "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5] };
export const pubModelo = () => { const m = process.env.PUB_CLAUDE_MODEL?.trim() || ""; return m in PRECOS ? m : "claude-opus-5-5"; };
export const pubChave = () => process.env.ANTHROPIC_API_KEY_PUB?.trim() || process.env.ANTHROPIC_API_KEY?.trim() || "";

export function custoUsd(usage: Record<string, number>, modelo: string) {
    const preco = PRECOS[modelo] || PRECOS["claude-opus-5-5"];
    return Math.round(((Number(usage.input_tokens || 0) + Number(usage.cache_creation_input_tokens || 0) * 1.25 + Number(usage.cache_read_input_tokens || 0) * 0.1) * preco[0] + Number(usage.output_tokens || 0) * preco[1]) / 1e6 * 1e4) / 1e4;
}

/**
 * Chama o modelo em streaming (sem o limite de tempo das chamadas comuns), com saída grande o bastante para uma
 * conta inteira. Devolve também stop_reason: "max_tokens" = resposta cortada (o chamador tenta aproveitar o que veio).
 */
export async function chamarModelo(sistema: string, pedido: string, chave: string, modelo: string, maxTokens = 24000) {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey: chave, timeout: 600_000, maxRetries: 1 });
    const req: any = { model: modelo, max_tokens: maxTokens, system: [{ type: "text", text: sistema, cache_control: { type: "ephemeral" } }], messages: [{ role: "user", content: pedido }] };
    const r: any = await client.messages.stream(req).finalMessage();
    const texto = (r.content || []).map((b: any) => (b.type === "text" ? b.text : "")).join("");
    // Diagnóstico de custo: que tipos de bloco vieram e quanto texto (para ver se há raciocínio cobrado como saída fora do JSON).
    const blocos = (r.content || []).map((b: any) => `${b.type}:${String(b.text ?? b.thinking ?? "").length}`);
    return { texto, usage: (r.usage || {}) as Record<string, number>, stop: String(r.stop_reason || ""), blocos };
}
