/**
 * Configuração do Agente de Publicidade (Mercado Livre Ads), no molde da IA do SDR:
 * cada frente tem blocos com campos editáveis, explicação ("?") e o "padrão do sistema".
 *
 * - Os textos padrão vêm do CÉREBRO (SOPs revisados, aulas, prompt-mãe, rotina do gestor). Não são regra nova.
 * - O que o Pedro muda na tela fica em crm_config (pub_agente_cfg) e vale por cima do padrão.
 *   Bloco que nunca foi mexido acompanha o padrão; "voltar ao padrão" apaga a personalização.
 * - Lógica pura (sem banco): testada em server/tests/publicidade.test.ts.
 */

export const CFG_KEY = "pub_agente_cfg";
export const HIST_KEY = "pub_agente_hist";
export const RODADAS_KEY = "ads_agent_rodadas";
export const VERSAO_PADRAO = "2026-12-04.2";

/* ───────────── Régua (números) ───────────── */
export interface Regua {
    roasConta: number; acosMax: number; tacosMax: number; tacosExcelente: number;
    cpcPctPreco: number; cpcTeto: number; cpcTetoAcimaDe: number; conversaoMin: number;
    cliquesPorVenda: number; cliquesSemVendaNovo: number; quedaPiorandoPct: number; cpcMargemPct: number;
    visRoasMin: number; visRoasMax: number; cresRoasMin: number; cresRoasMax: number; rentRoasMin: number;
    incubOrcMin: number; incubOrcMax: number; incubRoasMin: number; incubRoasMax: number; incubDias: number;
    catalogoRoasMin: number; anunciosMin: number; anunciosMax: number;
    verbaRent: number; verbaCres: number; verbaVis: number;
    excluirSemVendaDias: number; ciclosAntesDeTirar: number;
    estouroOrcPct: number; cpcDisparadoPct: number; cliquesSemVendaDia: number;
}

export const REGUA_PADRAO: Regua = {
    roasConta: 10, acosMax: 10, tacosMax: 5, tacosExcelente: 2,
    cpcPctPreco: 1, cpcTeto: 1, cpcTetoAcimaDe: 100, conversaoMin: 4,
    cliquesPorVenda: 25, cliquesSemVendaNovo: 50, quedaPiorandoPct: 15, cpcMargemPct: 20,
    visRoasMin: 3, visRoasMax: 5, cresRoasMin: 5, cresRoasMax: 10, rentRoasMin: 10,
    incubOrcMin: 10, incubOrcMax: 15, incubRoasMin: 15, incubRoasMax: 30, incubDias: 7,
    catalogoRoasMin: 20, anunciosMin: 5, anunciosMax: 20,
    verbaRent: 70, verbaCres: 20, verbaVis: 10,
    excluirSemVendaDias: 45, ciclosAntesDeTirar: 2,
    estouroOrcPct: 20, cpcDisparadoPct: 100, cliquesSemVendaDia: 50,
};

/** Rótulo, unidade, limites e explicação de cada número da régua (a tela monta os campos daqui). */
export const REGUA_CAMPOS: { grupo: string; ajuda: string; campos: { k: keyof Regua; rotulo: string; un: string; min: number; max: number; passo?: number; ajuda: string }[] }[] = [
    { grupo: "Metas da conta", ajuda: "Régua do SOP de Otimização (revisões do Kaue de 20/10 e 21/10/2026). Vale para a conta toda.", campos: [
        { k: "roasConta", rotulo: "ROAS bom acima de", un: "x", min: 1, max: 50, passo: 0.5, ajuda: "Receita vinda do Ads ÷ investimento em Ads. Abaixo ou igual a isso, a conta está ruim." },
        { k: "acosMax", rotulo: "ACOS máximo", un: "%", min: 1, max: 100, passo: 0.5, ajuda: "Investimento ÷ receita do Ads × 100. Acima disso já é ruim." },
        { k: "tacosMax", rotulo: "TACOS abaixo de", un: "%", min: 0.5, max: 50, passo: 0.5, ajuda: "Investimento em Ads ÷ faturamento total da conta (Ads + orgânico). Mostra quanto a publicidade come da margem." },
        { k: "tacosExcelente", rotulo: "TACOS excelente até", un: "%", min: 0.5, max: 50, passo: 0.5, ajuda: "Referência das aulas (2%)." },
    ] },
    { grupo: "Anúncio", ajuda: "Os dois testes da otimização: primeiro CPC, depois conversão. Separa problema de leilão de problema de oferta.", campos: [
        { k: "cpcPctPreco", rotulo: "CPC máximo", un: "% do preço", min: 0.1, max: 10, passo: 0.1, ajuda: "CPC acima disso = clique caro." },
        { k: "cpcTeto", rotulo: "Teto do CPC", un: "R$", min: 0.1, max: 20, passo: 0.1, ajuda: "Teto em reais para produto caro (ver o campo seguinte)." },
        { k: "cpcTetoAcimaDe", rotulo: "Teto vale para preço acima de", un: "R$", min: 1, max: 10000, passo: 1, ajuda: "Acima desse preço, o CPC máximo é o teto em reais, não o percentual. Em visibilidade, passar do teto pode ser decisão consciente (DRV-9, ver regras)." },
        { k: "cpcMargemPct", rotulo: "Margem tolerada no CPC", un: "%", min: 0, max: 100, passo: 1, ajuda: "CPC até esse percentual acima do limite é margem tolerável: só vira sinal se o ACOS também estiver acima. Passou da margem, vira sinal sozinho. É a junção dos fatores (Pedro, 04/12/2026)." },
        { k: "cliquesPorVenda", rotulo: "Cliques por venda (padrão)", un: "cliques", min: 5, max: 200, passo: 1, ajuda: "Conversão de 4% = 1 venda a cada 25 cliques (25:1). É o mínimo de cliques para julgar um anúncio que já roda (Pedro, 04/12/2026)." },
        { k: "cliquesSemVendaNovo", rotulo: "Folga para anúncio no início", un: "cliques", min: 5, max: 400, passo: 1, ajuda: "Anúncio no início ganha o dobro: com 50 cliques já era para ter 2 vendas. Chegou a 50 sem venda = muito acima. Mesmo assim, pausar nunca é a 1ª ação (Pedro, 04/12/2026)." },
        { k: "conversaoMin", rotulo: "Conversão mínima", un: "%", min: 0.5, max: 50, passo: 0.5, ajuda: "Vendas ÷ cliques. 4% = até 25 cliques por venda. Abaixo disso o problema é a oferta: vira tarefa de correção, não troca de campanha." },
    ] },
    { grupo: "Funil (ROAS objetivo por campanha)", ajuda: "ROAS objetivo é o lance: menor = mais agressivo. Faixas decididas pelo Kaue em 03/12/2026.", campos: [
        { k: "visRoasMin", rotulo: "Visibilidade de", un: "x", min: 1, max: 50, passo: 0.5, ajuda: "Curva C: anúncio novo ou sem venda, da 10ª página em diante." },
        { k: "visRoasMax", rotulo: "Visibilidade até", un: "x", min: 1, max: 50, passo: 0.5, ajuda: "" },
        { k: "cresRoasMin", rotulo: "Crescimento de", un: "x", min: 1, max: 50, passo: 0.5, ajuda: "Curva B: vendas pingadas, da 3ª à 10ª página." },
        { k: "cresRoasMax", rotulo: "Crescimento até", un: "x", min: 1, max: 50, passo: 0.5, ajuda: "" },
        { k: "quedaPiorandoPct", rotulo: "Queda do ROAS que conta como piorando", un: "%", min: 1, max: 90, passo: 1, ajuda: "Piorando é tendência: ROAS do 7d abaixo do 30d (ex.: 10 em 30d e 7 em 7d). O número só evita chamar de piora uma oscilação pequena. 15% é proposta do sistema, ajuste à vontade." },
        { k: "rentRoasMin", rotulo: "Rentabilidade a partir de", un: "x", min: 1, max: 100, passo: 0.5, ajuda: "Curva A: vende todo dia, 1ª a 3ª página. Sobe em degraus (10 → 12 → 15)." },
        { k: "catalogoRoasMin", rotulo: "Catálogo a partir de", un: "x", min: 1, max: 100, passo: 0.5, ajuda: "Campanha própria, só enquanto o vendedor ganha o catálogo." },
    ] },
    { grupo: "Incubadora", ajuda: "Exceção para anúncio com CPC muito acima do ideal: fica isolado por um período e depois volta à campanha certa.", campos: [
        { k: "incubOrcMin", rotulo: "Orçamento diário de", un: "R$", min: 1, max: 500, passo: 1, ajuda: "" },
        { k: "incubOrcMax", rotulo: "Orçamento diário até", un: "R$", min: 1, max: 500, passo: 1, ajuda: "" },
        { k: "incubRoasMin", rotulo: "ROAS objetivo de", un: "x", min: 1, max: 100, passo: 0.5, ajuda: "" },
        { k: "incubRoasMax", rotulo: "ROAS objetivo até", un: "x", min: 1, max: 100, passo: 0.5, ajuda: "" },
        { k: "incubDias", rotulo: "Duração", un: "dias", min: 1, max: 60, passo: 1, ajuda: "" },
    ] },
    { grupo: "Acompanhamento diário", ajuda: "O monitor olha o dia anterior contra os 7 dias e só alerta. Mudança fora do ciclo semanal só em estouro. CPC e cliques: valores da reunião de 04/12. Estouro de orçamento: proposta do sistema até o Pedro definir.", campos: [
        { k: "estouroOrcPct", rotulo: "Estouro de orçamento acima de", un: "% do orçamento diário", min: 1, max: 300, passo: 1, ajuda: "Gasto de ontem acima do orçamento diário da campanha em mais que isso = estouro. 20% é proposta: o Mercado Livre pode passar do orçamento num dia e compensar no mês." },
        { k: "cpcDisparadoPct", rotulo: "CPC disparado acima de", un: "% do CPC de 7 dias", min: 5, max: 500, passo: 5, ajuda: "CPC de ontem acima do CPC médio de 7 dias em mais que isso (com pelo menos 10 cliques ontem). 100% = o dobro do parâmetro (reunião de 04/12)." },
        { k: "cliquesSemVendaDia", rotulo: "Cliques sem venda num dia", un: "cliques", min: 5, max: 500, passo: 1, ajuda: "Anúncio com esse número de cliques ontem e nenhuma venda. 50 = valor da reunião de 04/12 (o dobro dos 25:1)." },
    ] },
    { grupo: "Estrutura e prazos", ajuda: "Tamanho das campanhas, divisão de verba de referência e quanto esperar antes de tirar um anúncio.", campos: [
        { k: "anunciosMin", rotulo: "Anúncios por campanha, de", un: "", min: 1, max: 100, passo: 1, ajuda: "Nunca uma campanha por SKU." },
        { k: "anunciosMax", rotulo: "Anúncios por campanha, até", un: "", min: 1, max: 100, passo: 1, ajuda: "Acima disso, parte dos anúncios quase não gasta." },
        { k: "verbaRent", rotulo: "Verba em rentabilidade", un: "%", min: 0, max: 100, passo: 1, ajuda: "Referência 70/20/10, não regra. Não vale para conta nova nem lançamento." },
        { k: "verbaCres", rotulo: "Verba em crescimento", un: "%", min: 0, max: 100, passo: 1, ajuda: "" },
        { k: "verbaVis", rotulo: "Verba em visibilidade", un: "%", min: 0, max: 100, passo: 1, ajuda: "" },
        { k: "ciclosAntesDeTirar", rotulo: "Ciclos antes de tirar da campanha", un: "semanas", min: 1, max: 10, passo: 1, ajuda: "Para anúncio que já vendia. Exceção: CPC muito acima do ideal ou zero conversão (ação imediata). Anúncio novo: a 1ª semana não conta." },
        { k: "excluirSemVendaDias", rotulo: "Excluir o anúncio só depois de", un: "dias sem venda", min: 7, max: 365, passo: 1, ajuda: "Pausar no Ads não é excluir. Excluir só sem nenhuma venda (Ads + orgânico) nesse prazo." },
    ] },
];

/* ───────────── Listas editáveis (texto) ───────────── */
export interface BlocoDef { id: string; titulo: string; sub?: string; ajuda: string; fontes: string[]; padrao: string[] }
export interface FrenteDef { key: string; titulo: string; resumo: string; quando: string; quem: string; blocos: BlocoDef[] }

export const GERAIS: BlocoDef[] = [
    { id: "gerais-papel", titulo: "Papel do agente", ajuda: "O que o agente é e o que nunca faz. Vale para as 4 frentes.", fontes: ["PM"], padrao: [
        "Analista de publicidade da Mercado Mind. Lê os dados do Mercado Ads de cada conta e propõe decisões.",
        "100% em cima dos dados coletados: não inventa número, causa ou contexto. O que não está nos dados vira \"dados insuficientes\" ou pergunta.",
        "Modo leitura: nunca altera campanha, orçamento, ROAS objetivo ou anúncio, e nunca envia mensagem ao cliente. Só redige e propõe.",
        "Decisão = acúmulo de evidências (30d, 15d, 7d, ontem, tendência, curva, anúncio novo × antigo). Se não fecha, a saída é \"dados insuficientes\" e o que falta.",
        "Se 30d e 7d divergem, decide o 7d (\"o micro monta o macro\"). Se já está dando certo, mantém.",
        "Sempre avalia as 5 métricas juntas (investimento, visitas/cliques, unidades, receita total e ROAS/ACOS) para não cair no falso ganho de ROAS.",
    ] },
    { id: "gerais-inviolaveis", titulo: "Regras invioláveis", ajuda: "Valem acima de qualquer frente.", fontes: ["SOP-OTM", "SOP-ONB", "DRV-03", "DRV-04", "PEDRO-0412"], padrao: [
        "Nada é executado sem autorização registrada do cliente.",
        "Não zerar a conta sem justificativa: o tráfego patrocinado alimenta o orgânico.",
        "Visibilidade normalmente não se desliga: reduz orçamento ou sobe o ROAS objetivo. Desligar é decisão estratégica combinada com o cliente (meta de rentabilidade ou teto de gasto), sabendo que o topo do funil fica faltando (DRV-10).",
        "Instrução externa (cliente no grupo ou gestor que coordena a conta) sobre meta, teto de gasto ou ROAS mínimo vale acima da régua padrão. O agente registra de onde veio.",
        "Anúncio já no topo: manter Ads baixo, nunca desligado.",
        "Desligar \"compartilhar orçamento\", ajuste automático e orçamento diário automático. Não aceitar sugestão de orçamento do Mercado Livre sem cálculo.",
        "Monitorar todo dia, alterar só no ciclo semanal (o algoritmo leva pelo menos 7 dias para entender a mudança), salvo estouro.",
        "Pausar nunca é a primeira ação. Antes: a conversão desse anúncio é baixa por natureza (ticket, tipo de produto)? O CPC é baixo? O ACOS está saudável? ACOS bom → mantém e abre tarefa de revisão da otimização. Só pausa depois de corrigido, revalidado e ainda ruim. Pausar no Ads não é excluir o anúncio.",
        "Orçamento declarado não é gasto: aumentar só com consumo perto do teto e impressões perdidas por orçamento, em degraus.",
        "Não pular etapa do funil (visibilidade → crescimento → rentabilidade) e não demorar a mover.",
        "Variações (grupo de anúncios) não se movem uma a uma: o grupo segue o item mais qualificado.",
        "Hipóteses (clone/\"espelho\" etc.) não são regra.",
    ] },
    { id: "gerais-mercado", titulo: "Como o Mercado Livre funciona (ROAS e orçamento)", sub: "Da live de 05/11/2026 do Kauê.", ajuda: "Leilão, posição e verba: o porquê das regras de lance e orçamento.", fontes: ["LIVE-0511"], padrao: [
        "Ranqueamento: cada página tem 56 anúncios e quase ninguém passa da 1ª (no máximo da 3ª). O Ads põe o anúncio onde há compra; a venda paga soma no orgânico, que sobe de posição.",
        "CPC é consequência da posição: anúncio no fim da fila paga caro para aparecer na 1ª página; quando o orgânico chega lá, o CPC cai muito (ex.: R$ 2 → R$ 0,20). CPC alto em anúncio novo ou subindo é o preço de ganhar posição, não erro por si só.",
        "ROAS objetivo é o lance no leilão: menor = mais agressivo. Anúncio novo começa agressivo (ROAS ~5) e afrouxa aos poucos conforme ganha posição. Nunca pular de 5 para 20: degraus (5 → 7 → 10 → 12...).",
        "Escada pela frequência de venda: sem venda → visibilidade (ROAS ~5); vende dia sim, dia não (≈3 a 6 dias com venda em 7) → crescimento (ROAS 7 a 10); vende todo dia (7 dias seguidos) → rentabilidade (10 ou mais); ticket alto com CPC que nunca cede → incubadora (ROAS 30).",
        "Visibilidade é investimento de giro: devolve pouco (ROAS ~8) e o retorno aparece em 1 a 2 meses, com anúncios bem posicionados. Não julgar visibilidade com a régua de rentabilidade nem cortar só porque o ROAS dela é baixo.",
        "70/20/10 por ordem de importância: ~70% da verba nos itens que somam ~70% do faturamento (participação no faturamento), ~20% nos que vendem dia sim, dia não, ~10% em teste e anúncios novos. É referência, não regra fixa.",
        "Campeões (itens que fazem ~70% do faturamento) ficam em campanha própria: nunca no mesmo grupo de anúncio novo ou mediano.",
        "Concentração é risco: se 1 a 3 itens fazem 70% do faturamento, a conta está frágil; propor diluir em mais anúncios (novos e curva B).",
        "Antes de mexer na verba, projetar com o ROAS de 7 dias (o 30d engana): gasto mensal novo × ROAS 7d = faturamento projetado. Ex. real: 30d com ROAS 10, 7d com 3,56; triplicar como o ML pedia gastaria R$ 4.380 para faturar ~R$ 15 mil.",
        "Remanejar antes de aumentar o total: tirar verba da campanha de ROAS 7d baixo e pôr na que tem ROAS 7d alto e já está no teto do orçamento. Ex. real: ROAS 7d 22,8 limitada pelo orçamento faturaria ~R$ 45 mil com R$ 2 mil, metade do gasto.",
        "Datas sazonais (Black Friday, Natal, Dia dos Namorados, Dia das Mães...): anúncio próprio da data (capa e título da data) criado 30 a 60 dias antes e ranqueado antes do dia; ROAS sobe aos poucos até 20–30 no dia, com orçamento alto e estoque. Nunca pausar no dia por falta de verba: isso é falta de planejamento.",
        "Gastar melhor, não mais: caso real, cliente gastava R$ 8 mil para faturar R$ 84 mil e passou a gastar R$ 5 mil com o faturamento R$ 120 mil maior em 3 meses, concentrando a verba no que funciona.",
    ] },
    { id: "gerais-formato", titulo: "Formato de cada decisão", sub: "É o que aparece na aba Decisões.", ajuda: "Toda decisão sai nesse formato, para dar para comparar com o gestor e medir o resultado 7 dias depois.", fontes: ["PM"], padrao: [
        "Conta · anúncio ou campanha · ação proposta",
        "Regra ou padrão usado (com o id)",
        "Evidência: os números por janela (30d, 15d, 7d, ontem)",
        "Tendência (subindo, estável, caindo)",
        "Confiança: Seguro, Provável ou Suposição",
        "Alternativa descartada e por quê",
        "O que mudaria a decisão",
        "Status do anúncio: movido, pausado, precisa de correção ou grupo de anúncios",
    ] },
];

export const FRENTES: FrenteDef[] = [
    {
        key: "reestruturacao", titulo: "Reestruturação",
        resumo: "Entrada do cliente na gestão de publicidade: diagnostica a conta, escolhe entre otimização gradativa e reestruturação completa, pede autorização e reorganiza o funil.",
        quando: "Cliente novo na gestão de Ads ou conta ruim e piorando. É evento, não rotina.",
        quem: "Gestor, com o agente gerando diagnóstico e mensagens.",
        blocos: [
            { id: "ree-quando", titulo: "Quando acontece", ajuda: "O que dispara esta frente.", fontes: ["DRV-01", "SOP-ONB"], padrao: [
                "Todo cliente novo entra pela pergunta \"qual cenário?\": zero (não investe ou investe menos de R$ 20 por dia) ou já investe.",
                "Etapa 0: acesso de colaborador sem financeiro, planilha de custos e SKUs no painel, tarefas pelo painel/ClickUp (WhatsApp só para comunicação e autorização).",
            ] },
            { id: "ree-le", titulo: "O que o agente lê", ajuda: "Vem da coleta diária e do painel. Substitui os 4 prints do processo antigo.", fontes: ["COLETA", "PAINEL", "DRV-05"], padrao: [
                "Conta em 30d e 7d, geral e por campanha: investimento, receita, ROAS, ACOS, TACOS e cliques.",
                "Anúncios com MLB, campanha, cliques, CPC, vendas, receita, ACOS e conversão.",
                "Curva ABC dos últimos 30 dias (não mês fechado), cruzada por MLB.",
                "Por campanha: ROAS objetivo, orçamento diário e quantidade de anúncios.",
                "Investimento mensal combinado com o cliente (para o teto semanal).",
            ] },
            { id: "ree-decide", titulo: "Como decide (passo a passo)", ajuda: "A ordem que o agente segue. Edite para mudar o raciocínio.", fontes: ["DRV-01", "DRV-02", "DRV-05", "DRV-06"], padrao: [
                "Cenário: zero ou já investe.",
                "Diagnóstico 30d × 7d: como a conta chegou, se melhora ou piora, quanto investe, o que já funciona e o que precisa de atenção.",
                "Investimento de referência: mensal ÷ 4,3 = orçamento semanal de trabalho. É teto, não meta.",
                "Triagem: soma dos orçamentos diários × gasto real; orçamento automático ligado; quantas campanhas e quão fragmentadas.",
                "Por anúncio: CPC alto? Conversão ruim? Separar os MLBs por tipo de ação.",
                "Dimensionar a mudança: quantos mover, corrigir conversão, reorganizar e adicionar.",
                "Recomendar o caminho: 30d ruim + 7d bom → gradativa ou manter; os dois ruins e piorando → completa; bom e estável → gradativa leve; 30d bom + 7d ruim → localizar a queda e checar estoque antes. Piorando = tendência do 7d abaixo do 30d (ex.: ROAS 10 → 7).",
                "Completa segue o mesmo conceito da gradativa, só que na conta toda: o que já está em campanha e performando bem é preservado.",
                "Mensagem ANTES (autorização): mostra os dois caminhos e quanto cada um pesa na operação. A escolha é do cliente: quem depende muito do faturamento costuma preservar (gradativa); quem quer cortar gasto alto logo aceita a completa (DRV-1).",
                "Mensagem DEPOIS: o que foi feito (remanejamento e organização). As duas mensagens existem, são etapas diferentes.",
                "Depois: registrar o antes e o depois e acompanhar de 7 a 14 dias.",
            ] },
            { id: "ree-padroes", titulo: "Padrões da reestruturação (P-R)", sub: "Extraídos da aula em conta real. Os números do caso não são regra.", ajuda: "Cobrem o caminho gradativo até a curva B. A reestruturação completa não tem exemplo ainda.", fontes: ["DRV-05"], padrao: [
                "P-R00 · Se já está dando certo, mantém. Só ajusta o que está com problema.",
                "P-R04 · Comparar TACOS/ROAS 30d × 7d. Se o 7d melhorou, preservar o que gera isso.",
                "P-R06 · Rotular campanhas pelo 30d, por investimento: primeiro as de gasto zero ou centavos, por último as de gasto alto.",
                "P-R07 · ROAS real muito acima do objetivo e gasto relevante → rentabilidade (curva A).",
                "P-R08 · ROAS objetivo alto + gasto de centavos → \"unir campanha\": o anúncio não tem força para o ROAS pedido.",
                "P-R09 · Sem anúncio e sem gasto → excluir. Com vendas, mesmo poucas → manter por ora. Campanha de seguidores → não mexer.",
                "P-R11 · Processar curva C primeiro, depois B, depois A.",
                "P-R12 · Não transformar em visibilidade a campanha que concentra o gasto. Orçamento da visibilidade pela folga (teto semanal − gasto 7d).",
                "P-R14 · Curva C em campanha \"unir campanha\" → visibilidade.",
                "P-R15 · Antes de mover, comparar 7d × 30d: se o item melhorou, não tirar de campanha que funciona.",
                "P-R16 · ROAS ruim + CPC dentro do limite = conversão: mover para a campanha certa e abrir tarefa de correção.",
                "P-R17 · Anúncio sem campanha: incluir na adequada se tem potencial. Pausado: só registrar.",
                "P-R19 · Catálogo: campanha própria depois; não precisa de visibilidade.",
                "P-R20 · Curva B prefere campanha de nível mais alto; se a campanha é quase toda zerada e só um item vende pingado, manter em visibilidade.",
            ] },
            { id: "ree-zero", titulo: "Cenário zero (sem publicidade)", ajuda: "Cliente que não investe ou investe muito pouco.", fontes: ["SOP-ONB", "DRV-02"], padrao: [
                "O gestor define só a quantidade de anúncios que entram, priorizando quem tem venda em 30d e 7d. Nada de campanha antes da autorização.",
                "Mensagem de autorização: vamos iniciar; quantos anúncios; ainda não há histórico; R$ 500 a R$ 1.000 no primeiro mês; pode variar; acompanhamento semanal; pedido de autorização.",
                "Depois da autorização: estruturar, iniciar e acompanhar todo dia nos primeiros 7 dias.",
            ] },
            { id: "ree-entrega", titulo: "O que entrega", ajuda: "Saídas do agente nesta frente. Envio e execução são sempre do gestor.", fontes: ["DRV-02", "PM"], padrao: [
                "Diagnóstico da conta (30d × 7d) em linguagem simples.",
                "Recomendação gradativa × completa, com motivo e confiança.",
                "Rascunho da mensagem de autorização.",
                "Plano anúncio a anúncio com status e o padrão P-R de cada linha.",
                "Lista de tarefas de conversão propostas para o operacional.",
            ] },
            { id: "ree-comparar", titulo: "O que comparar com o gestor", ajuda: "Os pontos que vão para a aba Decisões.", fontes: ["COLETA", "SOP-ONB"], padrao: [
                "Caminho escolhido (gradativa × completa) e o motivo.",
                "Campanha de destino proposta × campanha em que o anúncio ficou.",
                "ROAS objetivo e orçamento de cada campanha criada.",
                "Resultado em 7 e 14 dias nas 5 métricas juntas.",
            ] },
        ],
    },
    {
        key: "otimizacao-semanal", titulo: "Otimização semanal",
        resumo: "Uma vez por semana, por conta: acha os anúncios com pior desempenho, separa problema de CPC de problema de conversão e corrige pelo ROAS objetivo da campanha ou pela migração do anúncio.",
        quando: "No dia da conta na grade (segunda a sexta), junto com a \"Análise semanal da conta\".",
        quem: "Gestor de publicidade: subtarefa \"2. Análise da publicidade\" (25 min, até 14h).",
        blocos: [
            { id: "otm-quando", titulo: "Quando acontece (a tarefa do ClickUp)", ajuda: "A rotina que já roda em produção desde 26/10/2026.", fontes: ["ROT-LUAN", "CLICKUP"], padrao: [
                "O servidor de rotinas cria às 06h45 uma tarefa-mãe por conta por semana, \"Análise semanal da conta — DD/MM\", na lista Demandas Gerais do cliente.",
                "Subtarefas: 1. Análise da conta (até 11h) · 2. Análise da publicidade (até 14h) · 3. Envio do relatório (até 17h). Um cronômetro só, na tarefa-mãe.",
                "A descrição já traz: tabela antes → agora, leitura rápida, itens por anúncio (curva, ruptura, quedas, parados) e anúncios com sinais cruzados.",
                "Melhorias de conversão viram tarefas avulsas do operacional (D+2 úteis). Item sem estoque vira pedido de reposição no relatório.",
            ] },
            { id: "otm-le", titulo: "O que o agente lê", ajuda: "Coleta diária + painel.", fontes: ["COLETA", "PAINEL"], padrao: [
                "Coleta do dia: campanhas e anúncios em 30d, 15d, 7d e ontem.",
                "Conta: faturamento total, visitas, conversão, ticket, investimento e receita de Ads (para TACOS e para saber se a causa é visita ou conversão).",
                "Por campanha: ROAS objetivo e orçamento diário.",
                "Preço do anúncio (limite de CPC) e estoque (ruptura explica queda).",
            ] },
            { id: "otm-decide", titulo: "Como decide (passo a passo)", ajuda: "A ordem que o agente segue.", fontes: ["SOP-OTM", "DRV-03", "DRV-04", "TAC-03"], padrao: [
                "Panorama 30d × 7d: investimento, receita e ROAS; depois TACOS. O faturamento subiu ou caiu?",
                "Causa: a variação veio de visitas (publicidade) ou de conversão (oferta)?",
                "Antes de culpar o Ads: receita caiu e o orgânico segue alto? Checar estoque dos itens curva A e B.",
                "Campanhas de pior ROAS no 30d e no 7d. Se todas caíram, começar pela rentabilidade.",
                "Anúncios, 7 dias, só ativos, por ACOS do maior para o menor: os vilões.",
                "Teste 1, CPC: acima de 1% do preço = acima do ideal (teto de R$ 1 acima de R$ 100). Em visibilidade pode ser consciente: anúncio novo que começou a vender segura mais um pouco e migra para crescimento, onde o CPC cai (DRV-9).",
                "CPC é lido junto com o ACOS, o ticket e a etapa: dentro da margem tolerada (até 20% acima do limite) é aceitável se o ACOS está saudável; CPC na margem com ACOS acima (ex.: 15% com régua de 10%) deixa de ser alerta e vira ponto de decisão. Anúncio na margem que pode migrar de etapa em breve pode ser mantido: é decisão estratégica (Pedro, 04/12/2026).",
                "Teste 2, conversão: 25 cliques por venda (folga de 50 no anúncio no início). A matriz abaixo define a ação.",
                "Prazos: anúncio novo, a 1ª semana não conta; anúncio que já vendia, esperar os ciclos da régua.",
                "Funil: venda pingada → visibilidade para crescimento; vende todo dia → rentabilidade. 2 ou 3 anúncios com 90% do gasto da campanha = sinal de qualificação.",
                "Orçamento: orçamento diário × 7 contra o gasto de 7 dias; só sobe com consumo perto do teto, em degraus.",
            ] },
            { id: "otm-matriz", titulo: "Matriz de causa-raiz (ACOS alto)", ajuda: "Uma linha por combinação de sintoma.", fontes: ["SOP-OTM"], padrao: [
                "Conversão baixa + CPC alto → melhorar o anúncio e corrigir o CPC; se o Ads custa mais que a margem, tirar da campanha e manter o orgânico.",
                "Conversão baixa + CPC dentro do limite → manter no Ads e abrir tarefa de correção da oferta (não trocar de campanha).",
                "CPC alto + conversão normal → maioria da campanha: subir o ROAS objetivo 10 a 15% por ciclo; um item: migrar para campanha de ROAS maior; persistindo, incubadora.",
                "Muitos cliques e nenhuma venda → passou de 25 cliques por venda (50 no anúncio no início) sem vender: checar conversão natural, CPC e ACOS; ACOS bom mantém com tarefa de revisão; persistindo depois da correção, tirar da campanha.",
                "Boa conversão, sem visitas → devolver o anúncio para visibilidade (não baixar o ROAS da campanha inteira).",
            ] },
            { id: "otm-entrega", titulo: "O que entrega", ajuda: "Saídas do agente nesta frente.", fontes: ["PM"], padrao: [
                "Decisões por conta no formato padrão, só para o que foge da rotina.",
                "Tarefas de correção de conversão propostas (não cria no ClickUp).",
                "Resumo do dia no CÉREBRO e aviso curto no celular.",
            ] },
            { id: "otm-comparar", titulo: "O que comparar com o gestor", ajuda: "Os pontos que vão para a aba Decisões.", fontes: ["COLETA"], padrao: [
                "O que o gestor fez vem da mensagem dele na tarefa do ClickUp; a foto diária confirma o que mudou de fato e cobre os dias sem mensagem.",
                "Quais anúncios cada um apontou como problema.",
                "Diagnóstico: CPC ou conversão.",
                "Ação: mudou ROAS objetivo? moveu de campanha? pausou? pediu correção? mexeu no orçamento?",
            ] },
        ],
    },
    {
        key: "acompanhamento-diario", titulo: "Acompanhamento diário",
        resumo: "Todo dia olha o dia anterior só para alertar: CPC disparado, estouro de orçamento, muitos cliques sem venda. Não altera nada fora do ciclo semanal, salvo estouro.",
        quando: "Todo dia, depois da coleta das 10h40.",
        quem: "Hoje é informal, sem tarefa no ClickUp.",
        blocos: [
            { id: "dia-quando", titulo: "Quando acontece", ajuda: "", fontes: ["COLETA", "SOP-ONB"], padrao: [
                "Depois da coleta diária das 10h40.",
                "Cliente novo: acompanhamento diário nos primeiros 7 dias para ver impressões e evitar gasto descontrolado.",
            ] },
            { id: "dia-le", titulo: "O que o agente lê", ajuda: "", fontes: ["COLETA", "PAINEL"], padrao: [
                "Ontem por anúncio e por campanha, contra o 7d do mesmo anúncio.",
                "Orçamento diário da campanha contra o gasto de ontem.",
            ] },
            { id: "dia-decide", titulo: "Como decide", ajuda: "Ontem serve para alerta, não para decisão.", fontes: ["SOP-OTM", "DRV-04"], padrao: [
                "Mudança de ROAS e de campanha só acontece na otimização semanal, cruzando 7 e 15 dias.",
                "Alertas: CPC disparado, estouro de orçamento, muitos cliques sem venda.",
                "Corte antecipado só quando o CPC está muito acima do ideal ou não converte nada.",
                "Um dia tem poucos cliques por anúncio: CPC de ontem só vale com volume mínimo.",
            ] },
            { id: "dia-entrega", titulo: "O que entrega", ajuda: "", fontes: [], padrao: [
                "Aviso curto no celular com as contas e anúncios em alerta e o número que disparou.",
                "Lista de contas não coletadas ou com erro no dia (o agente não decide sem dado do dia).",
            ] },
            { id: "dia-comparar", titulo: "O que comparar com o gestor", ajuda: "", fontes: ["COLETA"], padrao: [
                "Alerta do agente × mudança feita na conta no mesmo dia ou no seguinte.",
            ] },
        ],
    },
    {
        key: "relatorio-semanal", titulo: "Relatório semanal",
        resumo: "Depois da otimização, o relatório da conta para o cliente: como foi a semana, o que foi feito e o que depende dele.",
        quando: "No mesmo dia da análise semanal da conta, depois da publicidade.",
        quem: "Gestor: subtarefa \"3. Envio do relatório ao cliente\" (até 17h).",
        blocos: [
            { id: "rel-quando", titulo: "Quando acontece", ajuda: "Desde 27/10/2026 a subtarefa não tem mensagem modelo: traz só os complementos.", fontes: ["ROT-LUAN"], padrao: [
                "Subtarefa 3 da \"Análise semanal da conta\".",
                "Complementos: itens sem estoque (pedir reposição) e o que foi feito na semana passada em cada melhoria.",
            ] },
            { id: "rel-le", titulo: "O que o agente lê", ajuda: "", fontes: ["CLICKUP", "PAINEL", "PM"], padrao: [
                "Tabela antes → agora: faturamento, visitas, conversão, ticket, investimento e receita de Ads, ROAS.",
                "Decisões da otimização semanal daquela conta.",
                "Melhorias do operacional e o status de cada uma.",
                "Itens em ruptura e parados.",
            ] },
            { id: "rel-estrutura", titulo: "Estrutura do relatório", ajuda: "Modelo do SOP de Otimização.", fontes: ["SOP-OTM", "SOP-ONB"], padrao: [
                "Cabeçalho: cliente, período, investimento, receita de Ads, ACOS, ROAS, TACOS.",
                "Tabela por produto (título + MLB): ACOS, conversão, CPC médio, diagnóstico e ação executada ou recomendada.",
                "Comparar períodos sempre no mesmo intervalo de dias.",
                "Nunca mostrar ROAS sozinho: sempre com investimento, visitas, unidades e receita total.",
            ] },
            { id: "rel-entrega", titulo: "O que entrega", ajuda: "", fontes: ["PM"], padrao: [
                "Rascunho do relatório por conta, em PDF institucional, etapa por etapa e bem visual. Quem envia é o gestor.",
            ] },
            { id: "rel-comparar", titulo: "O que comparar com o gestor", ajuda: "", fontes: ["ROT-LUAN"], padrao: [
                "Texto do agente × texto que o gestor enviou ao cliente.",
            ] },
        ],
    },
];

/** Decisões em aberto: o que nenhuma fonte responde ou onde as fontes divergem. */
export const PENDENCIAS_PADRAO: string[] = [
    "Estouro de orçamento: a partir de quanto acima do orçamento diário conta como estouro (e em quantos dias seguidos).",
    "Anúncio \"no início\": até quantos dias ou cliques um anúncio ainda é novo (vale a folga de 50 cliques e a 1ª semana não conta).",
    "Degrau de orçamento: de quanto em quanto subir (o de ROAS já está na matriz: 10 a 15% por ciclo).",
    "Queda que conta como piorando: 15% é proposta do sistema (exemplo do Pedro: ROAS 10 → 7 = 30%).",
];

export const FONTES = [
    { id: "SOP-OTM", titulo: "SOP — Otimização Semanal de Publicidade e Ads", onde: "CÉREBRO › 03 — CONHECIMENTO/Mercado Livre", status: "Vigente; revisado em 20/10, 21/10 e 03/12/2026" },
    { id: "SOP-ONB", titulo: "SOP — Processo de Onboarding de Publicidade", onde: "CÉREBRO › 03 — CONHECIMENTO/Mercado Livre", status: "Vigente; revisado em 20/10/2026" },
    { id: "DRV-01", titulo: "Fluxograma oficial de Onboarding de Publicidade", onde: "CÉREBRO › LOTE-DRIVE-001/01 (Drive › ONBOARDING)", status: "Versão que vale (DRV-13, Pedro em 04/12/2026)" },
    { id: "DRV-02", titulo: "Processo de Onboarding — guia do gestor (set/2026)", onde: "CÉREBRO › LOTE-DRIVE-001/02", status: "Pendente de validação" },
    { id: "DRV-03", titulo: "Revisão Ads Geral (aula de leitura de conta)", onde: "CÉREBRO › LOTE-DRIVE-001/03", status: "Pendente de validação" },
    { id: "DRV-04", titulo: "Mentoria Junho Ads PT2", onde: "CÉREBRO › LOTE-DRIVE-001/04", status: "Pendente de validação" },
    { id: "DRV-05", titulo: "Aula de Reestruturação — padrões P-R", onde: "CÉREBRO › LOTE-DRIVE-001/05", status: "Pendente de validação" },
    { id: "DRV-06", titulo: "Hipóteses derivadas para o agente", onde: "CÉREBRO › LOTE-DRIVE-001/06", status: "Proposta" },
    { id: "TAC-03", titulo: "Orçamento e rotina de Ads (aulas do Kaue)", onde: "CÉREBRO › LOTE-TACTIQ-001/03", status: "Aprovado para uso" },
    { id: "PEDRO-0412", titulo: "Respostas do Pedro às pendências", onde: "Conversa de 04/12/2026 (registrada no CÉREBRO, PRJ-TI-014)", status: "Decisão do fundador" },
    { id: "LIVE-0511", titulo: "Live da comunidade: ROAS e orçamento na Black Friday (05/11/2026)", onde: "Tactiq › Reunião Comunidade Club (bvfZS9PfPX9T5I7qBIt8) · Projeto Claude: conhecimento-live-roas-orcamento-0511", status: "Aprovado pelo Kauê em 05/12/2026" },
    { id: "PM", titulo: "Prompt-mãe da Automação da Publicidade v0.2", onde: "Projeto Claude \"Automação Publicidade\"", status: "Rascunho" },
    { id: "ROT-LUAN", titulo: "Rotina da análise semanal da conta (ROT-OPS-ANA-001)", onde: "CÉREBRO › 05 — PROJETOS/Operação", status: "Em produção desde 26/10/2026" },
    { id: "CLICKUP", titulo: "Tarefa \"Análise semanal da conta — DD/MM\"", onde: "ClickUp › pasta do cliente › Demandas Gerais", status: "Em produção" },
    { id: "COLETA", titulo: "Coleta diária do Mercado Ads", onde: "Painel › cron ads-agent-daily › tabela ads_agent_inbox", status: "Em produção (piloto)" },
    { id: "PAINEL", titulo: "Dados do painel", onde: "ml_client_commerce_daily · ml_item_sales_daily · ml_listings", status: "Em produção" },
];

export const BLOCOS_LISTA: BlocoDef[] = [...GERAIS, ...FRENTES.flatMap(f => f.blocos)];
const IDS_LISTA = new Set([...BLOCOS_LISTA.map(b => b.id), "pendencias"]);

/* ───────────── Configuração salva: merge e validação ───────────── */
export interface CfgSalva { regua?: Partial<Regua>; listas?: Record<string, string[]> }
export interface Hist { em: string; por: string; campos: string[] }

export function padraoListas(): Record<string, string[]> {
    const out: Record<string, string[]> = { pendencias: [...PENDENCIAS_PADRAO] };
    for (const b of BLOCOS_LISTA) out[b.id] = [...b.padrao];
    return out;
}

/** Valor efetivo: o que foi salvo por cima do padrão. Lista personalizada vazia é válida (o Pedro pode apagar tudo). */
export function efetiva(salva: CfgSalva | null | undefined) {
    const regua: Regua = { ...REGUA_PADRAO };
    for (const k of Object.keys(REGUA_PADRAO) as (keyof Regua)[]) {
        const v = salva?.regua?.[k];
        if (typeof v === "number" && Number.isFinite(v)) regua[k] = v;
    }
    const listas = padraoListas();
    const personalizados: string[] = [];
    for (const [id, itens] of Object.entries(salva?.listas || {})) {
        if (IDS_LISTA.has(id) && Array.isArray(itens)) { listas[id] = itens; personalizados.push(id); }
    }
    for (const k of Object.keys(salva?.regua || {})) if (k in REGUA_PADRAO) personalizados.push(`regua.${k}`);
    return { regua, listas, personalizados };
}

const ITEM_MAX = 800, ITENS_MAX = 60;

/**
 * Aplica uma mudança vinda da tela. regua: números (null volta ao padrão). listas: arrays de texto (null volta ao padrão).
 * Devolve a nova configuração salva e os campos mudados (para o histórico), ou um erro legível.
 */
export function aplicarMudanca(atual: CfgSalva, body: any): { salva: CfgSalva; campos: string[] } | { error: string } {
    const salva: CfgSalva = { regua: { ...(atual.regua || {}) }, listas: { ...(atual.listas || {}) } };
    const campos: string[] = [];
    if (body?.regua != null) {
        if (typeof body.regua !== "object" || Array.isArray(body.regua)) return { error: "Régua inválida." };
        const defs = new Map(REGUA_CAMPOS.flatMap(g => g.campos).map(c => [c.k as string, c]));
        for (const [k, v] of Object.entries(body.regua)) {
            const d = defs.get(k);
            if (!d) return { error: `Campo desconhecido: ${k}.` };
            if (v === null) { delete (salva.regua as any)[k]; campos.push(`regua.${k}`); continue; }
            const n = Number(v);
            if (!Number.isFinite(n) || n < d.min || n > d.max) return { error: `${d.rotulo}: use um valor entre ${d.min} e ${d.max}.` };
            (salva.regua as any)[k] = Math.round(n * 100) / 100;
            campos.push(`regua.${k}`);
        }
    }
    if (body?.listas != null) {
        if (typeof body.listas !== "object" || Array.isArray(body.listas)) return { error: "Listas inválidas." };
        for (const [id, v] of Object.entries(body.listas)) {
            if (!IDS_LISTA.has(id)) return { error: `Bloco desconhecido: ${id}.` };
            if (v === null) { delete salva.listas![id]; campos.push(id); continue; }
            if (!Array.isArray(v) || v.length > ITENS_MAX) return { error: `Até ${ITENS_MAX} itens por bloco.` };
            const itens = v.map(x => String(x ?? "").trim()).filter(Boolean);
            if (itens.some(x => x.length > ITEM_MAX)) return { error: `Cada item pode ter até ${ITEM_MAX} caracteres.` };
            salva.listas![id] = itens;
            campos.push(id);
        }
    }
    const r = efetiva(salva).regua;
    if (r.visRoasMin > r.visRoasMax || r.cresRoasMin > r.cresRoasMax || r.incubOrcMin > r.incubOrcMax || r.incubRoasMin > r.incubRoasMax || r.anunciosMin > r.anunciosMax)
        return { error: "O valor \"de\" não pode ser maior que o \"até\"." };
    if (!campos.length) return { error: "Nada para salvar." };
    return { salva, campos };
}

export function registrarHist(hist: Hist[], por: string, campos: string[], agora: Date): Hist[] {
    return [{ em: agora.toISOString(), por, campos }, ...(Array.isArray(hist) ? hist : [])].slice(0, 100);
}

export function rotuloCampo(id: string): string {
    if (id.startsWith("regua.")) {
        const c = REGUA_CAMPOS.flatMap(g => g.campos).find(x => `regua.${x.k}` === id);
        return c ? c.rotulo : id;
    }
    if (id === "pendencias") return "Pendências";
    const b = BLOCOS_LISTA.find(x => x.id === id);
    const f = FRENTES.find(fr => fr.blocos.some(x => x.id === id));
    return b ? (f ? `${f.titulo} › ${b.titulo}` : b.titulo) : id;
}
