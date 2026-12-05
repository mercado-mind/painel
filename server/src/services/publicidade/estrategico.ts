/**
 * Estratégico (pub-estrategico v1), lógica pura. Monta a FICHA DO CLIENTE: o que o cliente quer, o que não quer,
 * quais produtos importam e o que está acontecendo fora do Ads. Fontes: grupo de WhatsApp (30 dias), ClickUp
 * (tarefas e comentários de 30 dias), metas do mês e os números da conta. Roda 1x por semana por conta, antes da
 * análise semanal; o decisor recebe a ficha junto dos fatos.
 * A postura (crescer/conter/recuperar) continua em código (estrategia() em agente.ts): a ficha não decide verba,
 * explica o contexto. Testado em server/tests/publicidadeEstrategico.test.ts.
 */

export interface Ficha {
    resumo: string;
    objetivo: string;
    pedidos_do_cliente: { id: string; pedido: string; data: string }[];
    nao_mexer: string[];
    produtos_foco: string[];
    fora_do_ads: string[];
    riscos: string[];
    perguntas_em_aberto: string[];
    /** A conversa no grupo organizada: para onde está indo, os pontos principais e os anúncios citados. */
    conversa?: {
        direcao: string;
        pontos: { id: string; data: string; quem: "cliente" | "agencia"; assunto: string; detalhe: string; anuncios: string[] }[];
        anuncios_citados: { anuncio: string; o_que: string; id: string }[];
    };
}

export interface InsumosFicha {
    conta: string;
    metas: { faturamento: number | null; investimento: number | null; roas: number | null; tacos: number | null } | null;
    numeros: { gasto30: number; roas30: number | null; roas7: number | null; pctMeta: number | null; postura: string; projecaoMes?: number | null; pctProjecao?: number | null };
    mensagens: { id: string; autor: string; texto: string; data: string; doGestor: boolean }[];
    tarefas: { nome: string; status: string; data: string; comentarios: string[] }[];
    ficha_anterior: Ficha | null;
    /** Descrição da última "Análise semanal da conta" do gestor (gerada pelo painel): ruptura, quedas por item, parados, sinais cruzados, melhorias. */
    analise_semanal?: string | null;
    /** Quando presente, mensagens e tarefas são só as novas desde esta data: a ficha anterior resume o período antes dela. */
    so_novidades_desde?: string;
}

export function montarSistemaEstrategico(): string {
    return `Você é o Estratégico do setor de Publicidade (Mercado Livre Ads) da Mercado Mind. Você não decide lance nem verba.
Seu trabalho: ler o que o cliente falou no grupo de WhatsApp, o que a equipe registrou no ClickUp e as metas do mês, e montar a FICHA DO CLIENTE que o decisor vai ler antes de mexer na conta.

Regras:
- Só escreva o que está nas fontes. Nada de suposição sobre o negócio do cliente.
- pedidos_do_cliente: pedidos explícitos do cliente (meta, teto de gasto, produto a priorizar, "não mexer", lançamento). Cite o id da mensagem (WA-...). Mensagem do gestor não é pedido do cliente.
- nao_mexer: produtos ou campanhas que o cliente pediu para não alterar (com o motivo, se houver).
- produtos_foco: produtos que o cliente ou a equipe disseram que são prioridade.
- fora_do_ads: o que afeta o Ads mas não é campanha: estoque, preço, Full, foto, lançamento, sazonalidade (das tarefas e mensagens).
- riscos: o que pode dar errado nas próximas semanas (estoque acabando, meta estourando, cliente insatisfeito).
- perguntas_em_aberto: o que falta saber do cliente para decidir melhor.
- analise_semanal é a tarefa que o gestor recebe toda semana com os números da conta: ruptura, quedas por item com a causa provável, parados, anúncios com sinais cruzados (preço acima do competitivo, promoção, divergência de preço, experiência de compra) e as melhorias enviadas. Use para fora_do_ads e riscos, citando item e número.
- conversa: organize o grupo para o dono da agência ver de relance. direcao = para onde a conversa está indo em 1 ou 2 frases (ex.: "cliente cobrando reposição e querendo vender mais o kit X"). pontos = os principais assuntos, do mais recente para o mais antigo, cada um com o id da mensagem (WA-...), data DD/MM, quem falou (cliente ou agencia), assunto curto (estoque, preço, meta, anúncio, campanha, relatório, financeiro, outro), detalhe em 1 frase e os anúncios citados. anuncios_citados = cada anúncio ou produto mencionado no grupo e o que foi dito dele, com o id. Mantenha os pontos da ficha anterior que ainda importam.
- Se a ficha anterior ainda vale, mantenha os itens e só atualize o que mudou. Com so_novidades_desde, as mensagens e tarefas são só as novas desde essa data: a ficha anterior é a memória do período antes dela; não apague pedido ou "não mexer" antigo só porque não reaparece.
- Português simples. Listas curtas (no máximo 6 itens cada). resumo: 2 frases.

Saída: SÓ um JSON {"ficha": {"resumo": "...", "objetivo": "...", "pedidos_do_cliente": [{"id": "WA-...", "pedido": "...", "data": "DD/MM"}], "nao_mexer": [], "produtos_foco": [], "fora_do_ads": [], "riscos": [], "perguntas_em_aberto": [], "conversa": {"direcao": "...", "pontos": [{"id": "WA-...", "data": "DD/MM", "quem": "cliente|agencia", "assunto": "...", "detalhe": "...", "anuncios": ["..."]}], "anuncios_citados": [{"anuncio": "...", "o_que": "...", "id": "WA-..."}]}}}`;
}

export function montarPedidoEstrategico(i: InsumosFicha): string {
    return `<conta>${i.conta}</conta>\n<metas_do_mes>${JSON.stringify(i.metas)}</metas_do_mes>\n<numeros>${JSON.stringify(i.numeros)}</numeros>\n<ficha_anterior>${JSON.stringify(i.ficha_anterior)}</ficha_anterior>${i.so_novidades_desde ? `\n<so_novidades_desde>${i.so_novidades_desde}</so_novidades_desde>` : ""}\n<whatsapp_30d>${JSON.stringify(i.mensagens)}</whatsapp_30d>\n<clickup_30d>${JSON.stringify(i.tarefas)}</clickup_30d>${i.analise_semanal ? `\n<analise_semanal>\n${i.analise_semanal}\n</analise_semanal>` : ""}`;
}

export function extrairFicha(texto: string): Ficha | null {
    const t = String(texto || "").replace(/```(json)?/g, "");
    const a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    try { const o = JSON.parse(t.slice(a, b + 1)); return o?.ficha && typeof o.ficha === "object" ? o.ficha : null; } catch { return null; }
}

const lista = (v: unknown, n = 6) => (Array.isArray(v) ? v.map(x => String(x ?? "").trim()).filter(Boolean).slice(0, n) : []);

/** Normaliza a ficha e tira pedido que cita mensagem inexistente ou do gestor (o cliente não disse aquilo). */
export function validarFicha(f: Ficha, mensagens: InsumosFicha["mensagens"], anterior?: Ficha | null): { ficha: Ficha; removidos: string[] } {
    // Pedido vale se a mensagem está nesta leitura ou se já estava na ficha anterior (ficha incremental guarda a memória).
    const doCliente = new Set([...mensagens.filter(m => !m.doGestor).map(m => m.id), ...((anterior?.pedidos_do_cliente || []).map(p => String(p.id)))]);
    const ids = new Set([...mensagens.map(m => m.id), ...((anterior?.conversa?.pontos || []).map(p => String(p.id))), ...((anterior?.conversa?.anuncios_citados || []).map(p => String(p.id)))]);
    const removidos: string[] = [];
    const pedidos = (Array.isArray(f?.pedidos_do_cliente) ? f.pedidos_do_cliente : []).filter(p => {
        const ok = p && doCliente.has(String(p.id));
        if (!ok) removidos.push(`pedido sem mensagem do cliente: ${p?.id || "?"}`);
        return ok;
    }).slice(0, 8).map(p => ({ id: String(p.id), pedido: String(p.pedido || "").slice(0, 300), data: String(p.data || "") }));
    return {
        ficha: {
            resumo: String(f?.resumo || "").slice(0, 400), objetivo: String(f?.objetivo || "").slice(0, 300), pedidos_do_cliente: pedidos,
            nao_mexer: lista(f?.nao_mexer), produtos_foco: lista(f?.produtos_foco), fora_do_ads: lista(f?.fora_do_ads),
            riscos: lista(f?.riscos), perguntas_em_aberto: lista(f?.perguntas_em_aberto),
            ...(f?.conversa ? { conversa: {
                direcao: String(f.conversa.direcao || "").slice(0, 400),
                pontos: (Array.isArray(f.conversa.pontos) ? f.conversa.pontos : []).filter(p => p && ids.has(String(p.id))).slice(0, 12).map(p => ({
                    id: String(p.id), data: String(p.data || ""), quem: p.quem === "agencia" ? "agencia" as const : "cliente" as const,
                    assunto: String(p.assunto || "").slice(0, 80), detalhe: String(p.detalhe || "").slice(0, 300), anuncios: lista(p.anuncios, 4) })),
                anuncios_citados: (Array.isArray(f.conversa.anuncios_citados) ? f.conversa.anuncios_citados : []).filter(a => a && ids.has(String(a.id))).slice(0, 10).map(a => ({
                    anuncio: String(a.anuncio || "").slice(0, 120), o_que: String(a.o_que || "").slice(0, 200), id: String(a.id) })),
            } } : {}),
        },
        removidos,
    };
}

/** Ficha ainda vale? (até 7 dias). */
export function fichaValida(em: string | null | undefined, agora: Date): boolean {
    if (!em) return false;
    return agora.getTime() - new Date(em).getTime() < 7 * 86400_000;
}
