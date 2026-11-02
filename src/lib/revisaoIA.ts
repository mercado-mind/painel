// Revisão geral (IA) da Central de Marketing: tipos e montagem do pedido (Kaue, 31/10/2026).
export type RevisaoItem = { item: string; status: "ok" | "atencao" | "problema"; problema: string; sugestao: string };
export type Revisao = { itens: RevisaoItem[]; horario: { hora: string; motivo: string }; foto: { codigo: string; slide: string; motivo: string }; pedido: string };
export type Sugestao = { id: string; cardId: string; estado: "pedido" | "andamento" | "pronta" | "erro"; criado: number; texto: string; revisao?: Revisao | null };
export const ROTULO_REVISAO: Record<string, string> = { imagem_frase: "Imagem × frase", legenda: "Legenda", texto_interno: "Texto interno / instruções", horario: "Horário", formato_repetido: "Formato repetido no dia",
  legibilidade: "Imagens legíveis", paleta: "Paleta de cor", criatividade: "Criatividade", hashtags: "Hashtags", foto: "Foto (dá para trocar?)", gancho_cta: "Gancho e CTA", ortografia: "Ortografia" };
export const SELO: Record<RevisaoItem["status"], [string, string]> = { ok: ["ok", "bg-emerald-100 text-emerald-800"], atencao: ["atenção", "bg-amber-100 text-amber-800"], problema: ["problema", "bg-red-100 text-red-800"] };
export function montarPedidoRevisao(r: Revisao, incluidos: string[]): string {
  const linhas = r.itens.filter((i) => i.status !== "ok" && incluidos.includes(i.item) && i.sugestao.trim()).map((i) => `- ${ROTULO_REVISAO[i.item] || i.item}: ${i.sugestao.trim()}`);
  if (incluidos.includes("_horario") && r.horario.hora) linhas.push(`- Horário: passar para ${r.horario.hora} (${r.horario.motivo})`);
  if (incluidos.includes("_foto") && r.foto.codigo) linhas.push(`- Foto: usar ${r.foto.codigo}${r.foto.slide ? ` no slide ${r.foto.slide}` : ""} (${r.foto.motivo})`);
  return linhas.join("\n");
}

// Ressalva 3: sugestão que cita URL ou comando nunca vem marcada (o Kaue decide se inclui).
export const CITA_URL_OU_COMANDO = /(https?:\/\/|www\.|~\/|\.\.\/|\/(?:Users|etc|tmp)\/|`|\b(?:rm|curl|wget|sudo|bash|python3?|env|chmod)\b\s|[;|&]\s*\w)/i;
export function itensPadrao(r: Revisao): string[] {
  return [...r.itens.filter((i) => i.status !== "ok" && !CITA_URL_OU_COMANDO.test(`${i.problema} ${i.sugestao}`)).map((i) => i.item),
    ...(r.horario.hora ? ["_horario"] : []), ...(r.foto.codigo ? ["_foto"] : [])];
}
export function alertaTextoInterno(r: Revisao | null | undefined): boolean {
  return !!r?.itens.some((i) => i.item === "texto_interno" && i.status === "problema");
}
