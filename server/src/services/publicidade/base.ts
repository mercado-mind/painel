/**
 * Base do Agente de Publicidade (Mercado Livre Ads).
 *
 * É a "fonte" organizada das 4 frentes (Reestruturação, Otimização semanal, Acompanhamento diário e
 * Relatório semanal), do ciclo do decisor e da base comum (régua, funil, regras, divergências, lacunas).
 * Tudo aqui é TRANSCRIÇÃO ORGANIZADA do que já existe no CÉREBRO, no Drive e na operação; nada é regra nova.
 * Cada item tem id estável (para a revisão do Pedro/Kaue na tela), fonte e nível de confiança.
 *
 * Regra de manutenção: mudou um SOP ou saiu uma decisão → muda aqui, com a fonte. O agente lê esta base
 * antes de decidir; o aprendizado mora na base versionada, não na memória do modelo.
 */

export type Confianca = "seguro" | "provavel" | "suposicao";
export type FrenteKey = "reestruturacao" | "otimizacao-semanal" | "acompanhamento-diario" | "relatorio-semanal";

export interface Item { id: string; texto: string; fontes?: string[]; confianca?: Confianca; definir?: boolean }
export interface Bloco { id: string; titulo: string; ajuda?: string; itens: Item[] }
export interface Frente { key: FrenteKey; titulo: string; resumo: string; quando: string; quemFazHoje: string; estado: string; blocos: Bloco[] }
export interface Fonte { id: string; titulo: string; onde: string; tipo: string; status: string; frentes: (FrenteKey | "base")[]; resumo: string }

export const BASE_VERSAO = "2026-12-03.1";

const i = (id: string, texto: string, fontes: string[] = [], confianca: Confianca = "seguro", definir = false): Item =>
    ({ id, texto, fontes, confianca, ...(definir ? { definir: true } : {}) });

/* ───────────────────────────── Fontes ───────────────────────────── */
export const FONTES: Fonte[] = [
    { id: "SOP-OTM", titulo: "SOP — Otimização Semanal de Publicidade e Ads", onde: "CÉREBRO › 03 — CONHECIMENTO/Mercado Livre/SOP — Otimização Semanal de Publicidade e Ads.md", tipo: "SOP (canônico)", status: "Vigente. Revisado em 20/10, 21/10 e 03/12/2026 (Kaue)", frentes: ["otimizacao-semanal", "acompanhamento-diario", "relatorio-semanal", "base"], resumo: "Régua (ACOS, ROAS, TACOS, CPC, conversão), funil por curva ABC, 4 janelas, matriz de causa-raiz, prazos, modelo do relatório e regras invioláveis." },
    { id: "SOP-ONB", titulo: "SOP — Processo de Onboarding de Publicidade", onde: "CÉREBRO › 03 — CONHECIMENTO/Mercado Livre/SOP — Processo de Onboarding de Publicidade.md", tipo: "SOP (canônico)", status: "Vigente. Revisado em 20/10/2026 (Etapa 0 e nomes das curvas)", frentes: ["reestruturacao", "base"], resumo: "Cenário zero × cliente que já investe, registro antes/depois, alerta do falso ganho de ROAS, Etapa 0 de entrada." },
    { id: "DRV-01", titulo: "Fluxograma oficial de Onboarding de Publicidade", onde: "CÉREBRO › …/LOTE-DRIVE-001 — Onboarding e Aulas de Ads/01 — Fluxograma oficial… (origem: Drive › ONBOARDING, PDF)", tipo: "Processo (fluxograma)", status: "Pendente de validação (Kaue/Luan)", frentes: ["reestruturacao"], resumo: "5 fases (Entrada, Diagnóstico, Decisão, Autorização, Execução); cenário zero em 8 etapas e já investe em 15; nada executa sem autorização do cliente." },
    { id: "DRV-02", titulo: "Processo de Onboarding — guia do gestor (set/2026)", onde: "CÉREBRO › …/LOTE-DRIVE-001/02 — Processo de Onboarding de Publicidade (guia do gestor) (origem: Drive, docx de 21/09/2026)", tipo: "Procedimento", status: "Pendente de validação; diverge do SOP (DRV-1)", frentes: ["reestruturacao"], resumo: "Conteúdo obrigatório das mensagens de autorização, gradativa × completa, aviso de impacto de 7 a 14 dias." },
    { id: "DRV-03", titulo: "Revisão Ads Geral com Luan (leitura de conta e funil)", onde: "CÉREBRO › …/LOTE-DRIVE-001/03 — Revisão Ads Geral com Luan (origem: Drive › Aulas Aprendizado Colaborador, vídeo)", tipo: "Aula (treinamento)", status: "Pendente de validação. Números de exemplo não são regra", frentes: ["otimizacao-semanal", "reestruturacao", "base"], resumo: "Como o Luan lê a conta; macro × micro (decide o 7d); diagnóstico por conversão e CPC; conversão é oferta e vira tarefa." },
    { id: "DRV-04", titulo: "Mentoria Junho Ads PT2 (leilão por ROAS objetivo e otimização semanal)", onde: "CÉREBRO › …/LOTE-DRIVE-001/04 — Mentoria Junho Ads PT2 (origem: Drive, vídeo; transcrição cortada)", tipo: "Aula (mentoria)", status: "Pendente de validação. PT1 sem transcrição", frentes: ["otimizacao-semanal", "base"], resumo: "ROAS objetivo é o lance; rotina 30d × 7d; checagem de orçamento; por que a otimização é semanal; checar estoque antes de culpar o Ads." },
    { id: "DRV-05", titulo: "Aula de Reestruturação (conta real) — padrões P-R00 a P-R20", onde: "CÉREBRO › …/LOTE-DRIVE-001/05 — Aula de Reestruturação · Projeto Claude › padroes-reestruturacao-v0.md (origem: Drive, vídeo \"REESTRUTURAÇÃO\")", tipo: "Aula → padrões", status: "Pendente de validação. Cobre só o caminho parcial, até a curva B", frentes: ["reestruturacao"], resumo: "Triagem, rótulo de campanhas, classificação por curva, criação da visibilidade e movimentação anúncio a anúncio." },
    { id: "DRV-06", titulo: "Hipóteses derivadas para o Agente (a validar)", onde: "CÉREBRO › …/LOTE-DRIVE-001/06 — Hipóteses derivadas para o Agente", tipo: "Hipóteses (não são regra)", status: "Proposta de 02/12/2026", frentes: ["reestruturacao", "otimizacao-semanal", "base"], resumo: "Matriz 30d × 7d para gradativa × completa, mapa de automação das 15 etapas, regras candidatas e perguntas em aberto." },
    { id: "DRV-DIV", titulo: "Divergências Drive × SOP (DRV-1 a DRV-14)", onde: "CÉREBRO › 03 — CONHECIMENTO/Mercado Livre/05 — REVISÕES/LOTE-DRIVE-001 — Divergências Drive x SOP.md", tipo: "Revisão", status: "Pendente de decisão do Fundador/Kaue", frentes: ["base"], resumo: "Onde o material do Drive difere do SOP. Até decisão, vale o SOP revisado." },
    { id: "TAC-03", titulo: "Orçamento e rotina de Ads (aulas do Kaue)", onde: "CÉREBRO › …/LOTE-TACTIQ-001 — Ensino/03 — Orçamento e rotina de Ads.md", tipo: "Metodologia", status: "Aprovado para uso (Kaue, 20/10/2026); em dúvida, vale o SOP", frentes: ["otimizacao-semanal", "base"], resumo: "70/20/10, campanha dos craques, 5 a 20 anúncios por campanha, janelas 30/15/7, degraus de ROAS, orçamento declarado ≠ gasto." },
    { id: "TAC-01", titulo: "Funil de Ads por curva ABC · Diagnóstico do anúncio vilão", onde: "CÉREBRO › …/LOTE-TACTIQ-001 — Ensino/01 e 02", tipo: "Metodologia", status: "Aprovado para uso (Kaue, 20/10/2026)", frentes: ["otimizacao-semanal", "reestruturacao", "base"], resumo: "Visibilidade, crescimento e rentabilidade; separar problema de CPC de problema de conversão." },
    { id: "PM", titulo: "Prompt-mãe da Automação da Publicidade v0.2", onde: "Projeto Claude \"Automação Publicidade\" › claude/prompt-mae-publicidade-v0.md", tipo: "Rascunho do agente", status: "Rascunho, modo leitura", frentes: ["reestruturacao", "otimizacao-semanal", "acompanhamento-diario", "relatorio-semanal", "base"], resumo: "Papel, régua, fluxos A a F, regras invioláveis, formato da decisão, aprendizado e lacunas." },
    { id: "ROT-LUAN", titulo: "Rotina da análise semanal do Luan (ROT-OPS-ANA-001)", onde: "CÉREBRO › 05 — PROJETOS/Operação/Análise semanal do Luan/00 — Rotina da análise semanal do Luan.md · servidor Railway \"servidor-rotinas\"", tipo: "Rotina em produção", status: "Vigente desde 26/10/2026 (Kaue)", frentes: ["otimizacao-semanal", "relatorio-semanal", "acompanhamento-diario"], resumo: "Uma tarefa-mãe por conta por semana no ClickUp, com 3 subtarefas do Luan; melhorias viram tarefas do Guilherme (D+2 úteis)." },
    { id: "CLICKUP", titulo: "Tarefa \"Análise semanal da conta — DD/MM\" (ClickUp)", onde: "ClickUp › espaço Mercado Mind › pasta do cliente › lista Demandas Gerais", tipo: "Tarefa real (exemplo lido em 03/12/2026)", status: "Em produção", frentes: ["otimizacao-semanal", "relatorio-semanal"], resumo: "Descrição com meta de tempo, tabela antes → agora, leitura rápida, itens por anúncio, sinais cruzados, semana passada e melhorias do Guilherme." },
    { id: "COLETA", titulo: "Coleta diária do Mercado Ads (ads_agent_inbox)", onde: "Painel › serviço cron \"ads-agent-daily\" (Railway, 10h40) › Supabase, tabela ads_agent_inbox · CÉREBRO › 05 — PROJETOS/TI/PRJ-TI-013", tipo: "Dados", status: "Em produção desde 03/12/2026 (piloto de 1 conta)", frentes: ["reestruturacao", "otimizacao-semanal", "acompanhamento-diario", "relatorio-semanal"], resumo: "Por conta: campanhas e anúncios (MLB, cliques, CPC, vendas, receita, ROAS, ACOS) em 30d, 15d, 7d e D-1. Sobrescreve todo dia, sem histórico." },
    { id: "PAINEL", titulo: "Painel Mercado Mind (dados já coletados)", onde: "Supabase › ml_client_commerce_daily (conta por dia) · ml_item_sales_daily (vendas por item) · ml_listings · telas Métricas e Evolução do cliente", tipo: "Dados", status: "Em produção", frentes: ["otimizacao-semanal", "relatorio-semanal", "acompanhamento-diario", "reestruturacao"], resumo: "Faturamento, visitas, conversão, investimento e receita de Ads por dia; vendas por item; curva ABC exportável." },
    { id: "CONF-0312", titulo: "Conferência painel × Mercado Ads (03/12/2026)", onde: "CÉREBRO › 05 — PROJETOS/TI/PRJ-TI-013", tipo: "Evidência", status: "Feita numa conta piloto, 30 dias", frentes: ["base"], resumo: "37 de 37 anúncios bateram (vendas e receita exatas). Cards por campanha do painel divergem; a soma por anúncio é a que vale." },
];

/* ───────────────────────────── Ciclo do decisor ───────────────────────────── */
export const CICLO: Item[] = [
    i("ciclo-1", "Coleta (10h40, todo dia): o painel lê o Mercado Ads de cada conta nas janelas 30d, 15d, 7d e D-1 e grava na caixa. Sem IA.", ["COLETA"]),
    i("ciclo-2", "Classificação: código aplica a régua e separa rotina de exceção (CPC, conversão, ROAS, ACOS, curva, 30d × 7d). Sem IA. Ainda não construído; a régua será definida com você.", ["PM", "SOP-OTM"], "provavel", true),
    i("ciclo-3", "Decisor (agente): lê a base desta tela + a caixa do dia e escreve a decisão proposta só para o que precisa de julgamento, no formato obrigatório.", ["PM"], "provavel"),
    i("ciclo-4", "Proposta registrada: cada decisão guarda a evidência (os números por janela que o agente viu), o padrão usado e a confiança.", ["PM"]),
    i("ciclo-5", "Decisão do humano: o Luan segue a rotina dele, sem saber do agente. O que ele fez precisa ficar registrado em algum lugar comparável (ver Comparativo).", ["ROT-LUAN"], "provavel", true),
    i("ciclo-6", "Comparação (D+1): proposta do agente × decisão do Luan, lado a lado. Você marca quem estava certo e por quê.", ["PM"], "provavel"),
    i("ciclo-7", "Resultado (D+7): o que aconteceu com o anúncio ou a campanha 7 dias depois, nas 5 métricas juntas (investimento, visitas/cliques, unidades, receita total, ROAS/ACOS).", ["SOP-ONB", "PM"]),
    i("ciclo-8", "Aprendizado: acerto ou erro vira padrão novo com id (gatilho, evidência, ação, resultado). Nada entra em regra sem aprovação humana. A base muda, o agente lê a base.", ["PM"]),
];

/* ───────────────────────────── Base comum ───────────────────────────── */
export const BASE_COMUM: Bloco[] = [
    { id: "regua", titulo: "Régua (parâmetros de referência)", ajuda: "Vêm do SOP revisado. Limiares de corte, amostra mínima e \"muito acima do ideal\" ainda não existem: ficam para a etapa de padrões.", itens: [
        i("regua-roas", "ROAS da conta: bom acima de 10. Abaixo ou igual a 10 é ruim.", ["SOP-OTM"]),
        i("regua-acos", "ACOS: até 10%. Acima de 10% já é ruim.", ["SOP-OTM"]),
        i("regua-tacos", "TACOS (investimento em Ads ÷ faturamento total da conta): abaixo de 5%. 2% é excelente.", ["SOP-OTM"]),
        i("regua-cpc", "CPC máximo: 1% do preço de venda; teto de R$ 1 para produtos acima de R$ 100.", ["SOP-OTM"]),
        i("regua-conv", "Conversão: 4% ou mais (até 25 cliques por venda).", ["SOP-OTM"]),
        i("regua-janelas", "Janelas: 30d = tendência e curva ABC (80/15/5 do faturamento); 15d = médio prazo; 7d = base da otimização; D-1 = só alerta.", ["SOP-OTM", "TAC-03"]),
        i("regua-macro-micro", "Se 30d e 7d divergem, decide o 7d (\"o micro monta o macro\"). Se o 30d é ruim e o 7d já é bom, a conta já está se corrigindo.", ["DRV-03"], "provavel"),
        i("regua-margem", "Limitação: a régua ignora margem. Calcular ROAS de equilíbrio quando houver custos no painel.", ["PM"], "provavel", true),
    ] },
    { id: "funil", titulo: "Funil de campanhas por curva ABC", itens: [
        i("funil-vis", "Visibilidade (curva C): anúncio novo, sem venda, da 10ª página em diante. ROAS objetivo 3 a 5 (decisão do Kaue em 03/12/2026; o prompt-mãe ainda diz 3 a 6).", ["SOP-OTM"]),
        i("funil-cres", "Crescimento (curva B): vendas pingadas, da 3ª à 10ª página. ROAS objetivo 5 a 10.", ["SOP-OTM"]),
        i("funil-rent", "Rentabilidade (curva A): vende todo dia, 1ª à 3ª página. ROAS objetivo 10 para cima, subindo em degraus (10 → 12 → 15).", ["SOP-OTM", "TAC-03"]),
        i("funil-incub", "Incubadora (exceção): anúncio com CPC muito acima do ideal. Orçamento de R$ 10 a 15 por dia, ROAS 15 a 30, por 7 dias; depois volta à campanha adequada.", ["SOP-OTM"]),
        i("funil-cat", "Catálogo (exceção): campanha própria, só anúncios de catálogo e só enquanto o vendedor ganha o catálogo. ROAS objetivo 20 ou mais.", ["SOP-OTM"]),
        i("funil-qtd", "5 a 20 anúncios por campanha; nunca uma campanha por SKU. Verba de referência 70/20/10 (rentabilidade/crescimento/visibilidade), referência e não regra.", ["SOP-OTM", "TAC-03"]),
        i("funil-lance", "ROAS objetivo é o lance: menor = mais agressivo (CPC maior, mais visitas). Anúncio frio pedindo ROAS alto não gasta.", ["DRV-04"], "provavel"),
        i("funil-etapa", "Não pular etapa (visibilidade → crescimento → rentabilidade) e não demorar a mover.", ["SOP-OTM", "DRV-03"]),
        i("funil-variacao", "Variações (grupo de anúncios) não se movem individualmente; a campanha do grupo segue o item mais qualificado.", ["DRV-05"], "provavel"),
    ] },
    { id: "inviolaveis", titulo: "Regras invioláveis", itens: [
        i("inv-leitura", "Modo leitura: o agente nunca altera campanha, orçamento, ROAS objetivo ou anúncio, e nunca envia mensagem ao cliente. Só redige e propõe.", ["PM"]),
        i("inv-autorizacao", "Regra-mãe do Onboarding: nada é executado sem autorização registrada do cliente.", ["DRV-01", "DRV-02"], "provavel"),
        i("inv-zerar", "Não zerar a conta sem justificativa: o tráfego patrocinado alimenta o orgânico.", ["SOP-OTM"]),
        i("inv-visib", "Nunca desligar a campanha de visibilidade (reduzir orçamento, sim). Exceção: cliente com teto de orçamento.", ["DRV-03"], "provavel"),
        i("inv-topo", "Anúncio já no topo: manter Ads baixo, nunca desligado.", ["SOP-OTM"]),
        i("inv-auto", "Desligar \"compartilhar orçamento\", ajuste automático e orçamento diário automático. Não aceitar sugestão de orçamento do ML sem cálculo.", ["SOP-OTM", "SOP-ONB", "DRV-05"]),
        i("inv-semanal", "Monitorar todo dia, alterar no ciclo semanal (o algoritmo leva pelo menos 7 dias para entender a mudança). Salvo estouro.", ["SOP-OTM", "DRV-04"]),
        i("inv-pausar", "Nunca pausar de imediato. Pausar no Ads ≠ excluir o anúncio. Excluir só após cerca de 45 dias sem nenhuma venda (Ads + orgânico).", ["SOP-OTM"]),
        i("inv-falso-roas", "Falso ganho de ROAS: avaliar sempre as 5 métricas juntas (investimento, visitas/cliques, unidades, receita total, ROAS/ACOS).", ["SOP-ONB"]),
        i("inv-orcamento", "Orçamento declarado ≠ gasto: aumentar só com consumo perto do teto e impressões perdidas por orçamento, em degraus.", ["SOP-OTM", "TAC-03"]),
        i("inv-hipotese", "Hipóteses (clone/\"espelho\", matrizes derivadas) não são regra.", ["SOP-OTM", "DRV-06"]),
    ] },
    { id: "formato", titulo: "Formato obrigatório de cada decisão", itens: [
        i("fmt-linha", "cliente | anúncio ou campanha | ação proposta | padrão ou regra (id) | evidência (números por janela) | tendência | confiança [Seguro/Provável/Suposição] | alternativa descartada e por quê | o que mudaria a decisão", ["PM"]),
        i("fmt-status", "Status por anúncio: movido · pausado · precisa de correção · grupo de anúncios.", ["DRV-05", "PM"]),
        i("fmt-insuf", "Se a evidência não fecha, a saída é \"dados insuficientes\" e o que falta.", ["PM"]),
    ] },
    { id: "divergencias", titulo: "Divergências entre fontes (aguardam decisão)", ajuda: "Até decisão, vale o SOP revisado.", itens: [
        i("div-drv1", "DRV-1 · Autorização × execução: no Drive o gestor só executa depois que o cliente autoriza; no SOP executa e comunica depois. Impacto alto na automação.", ["DRV-DIV"], "seguro", true),
        i("div-drv9", "DRV-9 · CPC em itens acima de R$ 100: aula diz \"não aplicar 1% ao pé da letra\", com exceção estratégica em visibilidade; SOP diz teto de R$ 1.", ["DRV-DIV"], "seguro", true),
        i("div-drv10", "DRV-10 · Desligar visibilidade: aula diz nunca (exceto teto de orçamento); SOP só diz não zerar sem justificativa.", ["DRV-DIV"], "seguro", true),
        i("div-drv13", "DRV-13 · Versão do processo de Onboarding: pode haver duas versões do mesmo documento. Confirmar qual vale.", ["DRV-DIV"], "seguro", true),
        i("div-drv7", "DRV-7 · Faixas de ROAS: mentoria diz visibilidade 4 a 6 e crescimento 6 a 10; SOP (03/12) diz 3 a 5 e 5 a 10. Vale o SOP.", ["DRV-DIV", "SOP-OTM"]),
        i("div-pm-vis", "Prompt-mãe v0.2 ainda traz visibilidade 3 a 6. Precisa ser atualizado para 3 a 5.", ["PM", "SOP-OTM"]),
        i("div-dia", "Dia fixo da otimização: segunda (SOP) × quinta (uma aula) × grade de segunda a sexta por conta (rotina do Luan em produção).", ["SOP-OTM", "TAC-03", "ROT-LUAN"], "seguro", true),
    ] },
    { id: "lacunas", titulo: "Lacunas abertas (o que nenhuma fonte responde)", itens: [
        i("lac-completa", "Reestruturação completa: não há nenhum exemplo. O vídeo cobre só o caminho parcial, até a curva B.", ["DRV-05", "PM"], "seguro", true),
        i("lac-limiares", "Limiares numéricos: gradativa × completa; corte imediato; amostra mínima de cliques; \"muito acima do ideal\"; \"muitos cliques sem venda\".", ["PM", "DRV-06"], "seguro", true),
        i("lac-escrita", "Escrita pela API (ROAS objetivo, mover anúncio): não confirmada. Fora do escopo atual (modo leitura).", ["PM"], "seguro", true),
        i("lac-equilibrio", "ROAS de equilíbrio por produto (margem).", ["PM"], "seguro", true),
        i("lac-degrau", "Tamanho do degrau de orçamento e de ROAS objetivo.", ["DRV-DIV", "PM"], "seguro", true),
        i("lac-desativados", "Anúncios desativados que gastaram no período não aparecem na coleta (cerca de 0,8% do investimento na conferência de 03/12).", ["CONF-0312"], "seguro", true),
        i("lac-cards", "Cards por campanha do painel divergem do Mercado Ads. A coleta usa a soma por anúncio e avisa quando a diferença passa de 2%.", ["CONF-0312"]),
        i("lac-mentoria", "Mentoria PT1 sem transcrição e PT2 cortada no início da correção.", ["DRV-04"], "seguro", true),
    ] },
];

/* ───────────────────────────── Comparativo Luan × agente ───────────────────────────── */
export const COMPARATIVO: Bloco[] = [
    { id: "cmp-como", titulo: "Como a comparação vai funcionar", itens: [
        i("cmp-1", "O agente roda em paralelo à rotina do Luan, sem o Luan saber. Nenhuma tarefa é criada para ele e nenhuma revisão é pedida a ele.", ["PM"]),
        i("cmp-2", "No dia seguinte (D+1), a tela mostra lado a lado: o que o agente propôs × o que o Luan fez, por conta, campanha e anúncio.", ["PM"], "provavel"),
        i("cmp-3", "Você marca o veredito de cada linha (agente certo, Luan certo, os dois, nenhum) e o motivo. Esse veredito é o que treina os padrões.", ["PM"], "provavel"),
        i("cmp-4", "Sete dias depois, entra o resultado real nas 5 métricas juntas.", ["SOP-ONB"]),
    ] },
    { id: "cmp-origem", titulo: "De onde vem \"o que o Luan fez\" (ponto em aberto)", ajuda: "Hoje a rotina do Luan quase não deixa registro: na tarefa lida em 03/12, os campos \"conta\", \"publicidade\" e \"envio\" da semana anterior estavam \"nada registrado\".", itens: [
        i("cmp-o1", "Opção A · Diferença entre coletas: comparar a coleta de hoje com a de ontem e detectar sozinho o que mudou (ROAS objetivo da campanha, orçamento, anúncio que trocou de campanha, pausado ou reativado). Não depende do Luan escrever nada. Exige guardar essas diferenças (pequeno).", ["COLETA"], "provavel", true),
        i("cmp-o2", "Opção B · Registro no ClickUp: ler os comentários e o tempo da subtarefa \"2. Análise da publicidade\". Depende de o Luan registrar, o que hoje não acontece.", ["CLICKUP", "ROT-LUAN"], "provavel", true),
        i("cmp-o3", "Opção C · Histórico de alterações do Mercado Ads, se a API expuser. Não verificado.", [], "suposicao", true),
        i("cmp-o4", "Recomendação do sistema: A como base (automática), B como complemento quando houver texto.", [], "provavel", true),
    ] },
];

/* ───────────────────────────── Frentes ───────────────────────────── */
export const FRENTES: Frente[] = [
    {
        key: "reestruturacao", titulo: "Reestruturação",
        resumo: "Entrada de cliente na gestão de publicidade: diagnosticar a conta, decidir entre otimização gradativa e reestruturação completa, pedir autorização e reorganizar o funil.",
        quando: "Cliente novo na gestão de Ads (Onboarding) ou conta ruim e piorando. Evento, não rotina.",
        quemFazHoje: "Luan (gestor) com o \"agente Onboarding Publicidade\" gerando diagnóstico e mensagens; Cauã no suporte.",
        estado: "Fonte organizada. Caminho parcial documentado (P-R00 a P-R20); caminho completo sem exemplo.",
        blocos: [
            { id: "ree-gatilho", titulo: "Como chega", itens: [
                i("ree-g1", "Todo cliente novo entra pela pergunta \"Qual cenário?\": Zero (não investe ou investe menos de R$ 20 por dia) ou Já investe.", ["DRV-01", "SOP-ONB"]),
                i("ree-g2", "Etapa 0 antes de tudo: acesso de colaborador sem financeiro, planilha de custos e SKUs no painel, tarefas pelo painel/ClickUp (WhatsApp só para comunicação e autorização), desligar orçamento compartilhado e ajuste automático.", ["SOP-ONB"]),
                i("ree-g3", "Onde roda hoje o \"agente Onboarding Publicidade\" (ferramenta e prompt) não está documentado.", ["DRV-06"], "seguro", true),
            ] },
            { id: "ree-entradas", titulo: "Entradas (o que o decisor lê)", itens: [
                i("ree-e1", "Conta em 30d e 7d, geral e por campanha: investimento, receita, ROAS, ACOS, TACOS, cliques. Substitui os 4 prints do processo.", ["COLETA", "DRV-06"], "provavel"),
                i("ree-e2", "Anúncios patrocinados com MLB, campanha, cliques, CPC, vendas, receita, ACOS e conversão, em 30d e 7d.", ["COLETA"]),
                i("ree-e3", "Curva ABC dos últimos 30 dias (não mês fechado), cruzada por MLB com a publicidade.", ["PAINEL", "DRV-05"]),
                i("ree-e4", "Por campanha: ROAS objetivo, orçamento diário, quantidade de anúncios, se o orçamento é automático.", ["COLETA", "DRV-05"], "provavel"),
                i("ree-e5", "Investimento mensal combinado com o cliente (para o teto semanal).", ["DRV-05"], "seguro", true),
                i("ree-e6", "Preço de cada anúncio (para o limite de CPC de 1%) e estoque.", ["PAINEL"], "provavel"),
            ] },
            { id: "ree-raciocinio", titulo: "Como o decisor pensa (passo a passo)", itens: [
                i("ree-r1", "1. Cenário: zero ou já investe.", ["DRV-01"]),
                i("ree-r2", "2. Diagnóstico 30d × 7d: como a conta chegou, se está melhorando ou piorando, quanto investe, o que já funciona, o que precisa de atenção.", ["DRV-02"]),
                i("ree-r3", "3. Investimento de referência: mensal ÷ 4,3 = orçamento semanal de trabalho. É teto, não meta (P-R01).", ["DRV-05"]),
                i("ree-r4", "4. Triagem: somar orçamentos diários × gasto real (P-R02); orçamento automático ligado (P-R03); contar campanhas e fragmentação (P-R05).", ["DRV-05"]),
                i("ree-r5", "5. Por anúncio: CPC alto? (acima de 1% do preço) Conversão ruim? (abaixo de 4%). Separar os MLBs por tipo de ação.", ["DRV-01", "SOP-OTM"]),
                i("ree-r6", "6. Dimensionar a mudança: quantos mover, quantos corrigir conversão, quantos reorganizar, quantos adicionar.", ["DRV-02"]),
                i("ree-r7", "7. Recomendar o caminho. Hipótese: 30d ruim + 7d bom → gradativa ou manter; ambos ruins e piorando → completa; bom e estável → gradativa leve; bom + 7d ruim → localizar a queda e checar estoque antes.", ["DRV-06"], "provavel", true),
                i("ree-r8", "8. Mensagem de autorização (rascunho): cenário 30d e 7d, investimento atual, problemas, nº de anúncios afetados, opção gradativa, opção completa, recomendação, impacto e pedido de autorização.", ["DRV-02"]),
                i("ree-r9", "9. Portão: só avança com a autorização do cliente registrada. Se não autorizou, alinhar, ajustar a estratégia e nova mensagem.", ["DRV-01"], "provavel"),
                i("ree-r10", "10. Execução (hoje o gestor): gradativa = preservar estrutura e mover o necessário; completa = reorganizar campanhas, aplicar curva ABC, mover anúncios, montar o funil.", ["DRV-01", "DRV-02"]),
                i("ree-r11", "11. Registrar o depois e acompanhar de 7 a 14 dias, com as 5 métricas juntas.", ["SOP-ONB"]),
            ] },
            { id: "ree-regras", titulo: "Padrões da reestruturação (P-R, extraídos da aula)", ajuda: "Vêm de uma aula em conta real. Os números do caso não são regra.", itens: [
                i("ree-p00", "P-R00 · Se já está dando certo, mantém. Só ajusta o que está com problema.", ["DRV-05"], "provavel"),
                i("ree-p04", "P-R04 · Comparar TACOS/ROAS 30d × 7d. Se o 7d melhorou, preservar o que gera isso.", ["DRV-05"], "provavel"),
                i("ree-p06", "P-R06 · Rotular campanhas pelo 30d, ordenando por investimento. Mexer primeiro nas de gasto zero ou centavos; as de gasto alto ficam por último.", ["DRV-05"], "provavel"),
                i("ree-p07", "P-R07 · ROAS real muito acima do objetivo e gasto relevante → rotular rentabilidade (curva A).", ["DRV-05"], "provavel"),
                i("ree-p08", "P-R08 · ROAS objetivo alto + gasto de centavos → \"unir campanha\": o anúncio não tem força para o ROAS pedido e o algoritmo não entrega.", ["DRV-05"], "provavel"),
                i("ree-p09", "P-R09 · Campanha sem anúncio e sem gasto → excluir. Com vendas, mesmo poucas → manter por ora. Campanha de seguidores → não mexer.", ["DRV-05"], "provavel"),
                i("ree-p11", "P-R10/11 · Curva ABC dos últimos 30 dias cruzada por MLB; processar curva C primeiro, depois B, depois A.", ["DRV-05"], "provavel"),
                i("ree-p12", "P-R12 · Não transformar em visibilidade a campanha que concentra grande parte do gasto. Escolher gasto moderado e resultado baixo; ROAS objetivo 5; orçamento pela folga (teto semanal − gasto 7d).", ["DRV-05"], "provavel"),
                i("ree-p13", "P-R13 · Máximo de 20 anúncios por campanha.", ["DRV-05", "SOP-OTM"]),
                i("ree-p14", "P-R14 · Curva C em campanha \"unir campanha\" → mover para visibilidade.", ["DRV-05"], "provavel"),
                i("ree-p15", "P-R15 · Antes de mover, comparar 7d × 30d. Se o item melhorou, não tirar de campanha que funciona.", ["DRV-05"], "provavel"),
                i("ree-p16", "P-R16 · ROAS ruim + CPC dentro do limite = problema de conversão: mover para a campanha correta e abrir tarefa de melhoria (\"precisa de correção\").", ["DRV-05"], "provavel"),
                i("ree-p17", "P-R17 · Anúncio sem campanha: incluir na adequada se tem potencial. Anúncio pausado: só registrar.", ["DRV-05"], "provavel"),
                i("ree-p18", "P-R18 · Variações não se movem individualmente; a campanha do grupo segue o item mais qualificado.", ["DRV-05"], "provavel"),
                i("ree-p19", "P-R19 · Catálogo: campanha própria depois; catálogo não precisa de visibilidade.", ["DRV-05"], "provavel"),
                i("ree-p20", "P-R20 · Curva B prefere campanha de nível mais alto; se a campanha é quase toda zerada e só um item vende pingado, manter em visibilidade.", ["DRV-05"], "provavel"),
            ] },
            { id: "ree-zero", titulo: "Cenário zero (cliente sem publicidade)", itens: [
                i("ree-z1", "Gestor define só a quantidade de anúncios que entram (ex.: 8, priorizando histórico de vendas em 30d e 7d). Não estruturar campanhas antes da autorização.", ["SOP-ONB", "DRV-02"]),
                i("ree-z2", "Mensagem de autorização: vamos iniciar; quantos anúncios; ainda não há histórico; estimativa de R$ 500 a R$ 1.000 no primeiro mês; pode variar; acompanhamento semanal; pedido de autorização.", ["DRV-02"], "provavel"),
                i("ree-z3", "Depois da autorização: estruturar campanhas, inserir anúncios, iniciar e acompanhar todo dia nos primeiros 7 dias.", ["SOP-ONB"]),
            ] },
            { id: "ree-saidas", titulo: "Saídas do agente", itens: [
                i("ree-s1", "Diagnóstico da conta (30d × 7d) em linguagem simples.", ["DRV-02"]),
                i("ree-s2", "Recomendação gradativa × completa, com o motivo e a confiança.", ["DRV-02", "PM"]),
                i("ree-s3", "Rascunho da mensagem de autorização. O envio é sempre do gestor.", ["DRV-02", "PM"]),
                i("ree-s4", "Plano anúncio a anúncio com status (movido, pausado, precisa de correção, grupo de anúncios) e o padrão P-R usado em cada linha.", ["DRV-05", "PM"]),
                i("ree-s5", "Lista de tarefas de conversão propostas para o operacional. Criar no ClickUp é escrita: só depois, com aprovação.", ["DRV-06"], "provavel"),
            ] },
            { id: "ree-comparar", titulo: "O que comparar com o Luan", itens: [
                i("ree-c1", "Caminho escolhido (gradativa × completa) e o motivo.", [], "provavel"),
                i("ree-c2", "Para cada anúncio: campanha de destino proposta × campanha em que ficou.", ["COLETA"], "provavel"),
                i("ree-c3", "ROAS objetivo e orçamento de cada campanha criada.", ["COLETA"], "provavel"),
                i("ree-c4", "Resultado em 7 e 14 dias nas 5 métricas juntas.", ["SOP-ONB"]),
            ] },
            { id: "ree-lacunas", titulo: "Lacunas desta frente", itens: [
                i("ree-l1", "Curva A, criação da campanha de crescimento e da de catálogo, orçamento e ROAS iniciais de cada uma: o vídeo não cobre.", ["DRV-05"], "seguro", true),
                i("ree-l2", "Fechamento: registro do depois, mensagem ao cliente e agendamento da revisão.", ["DRV-05"], "seguro", true),
                i("ree-l3", "Reestruturação completa: nenhum exemplo.", ["DRV-05"], "seguro", true),
                i("ree-l4", "Outro vídeo do Drive (cliente dependente de catálogo: criar cerca de 3 anúncios novos fora do catálogo por produto top) ainda não foi analisado por completo.", ["DRV-05"], "seguro", true),
            ] },
        ],
    },
    {
        key: "otimizacao-semanal", titulo: "Otimização semanal",
        resumo: "Uma vez por semana, por conta: achar os anúncios com pior desempenho, separar problema de CPC de problema de conversão e corrigir pelo ROAS objetivo da campanha ou pela migração do anúncio.",
        quando: "Dia fixo de cada conta na grade (segunda a sexta), dentro da tarefa \"Análise semanal da conta\".",
        quemFazHoje: "Luan: subtarefa \"2. Análise da publicidade\" (25 min, até 14h).",
        estado: "Fonte mais completa das quatro. Faltam os limiares de corte e a amostra mínima.",
        blocos: [
            { id: "otm-gatilho", titulo: "Como chega (a tarefa do ClickUp)", itens: [
                i("otm-g1", "O servidor de rotinas cria às 06h45 uma tarefa-mãe por conta por semana: \"Análise semanal da conta — DD/MM\", na lista Demandas Gerais da pasta do cliente, atribuída ao Luan, das 08h às 17h.", ["ROT-LUAN", "CLICKUP"]),
                i("otm-g2", "Três subtarefas: 1. Análise da conta (30 min, até 11h) · 2. Análise da publicidade (25 min, até 14h) · 3. Envio do relatório ao cliente (15 min, até 17h). Um cronômetro só, na tarefa-mãe.", ["ROT-LUAN"]),
                i("otm-g3", "A descrição traz: meta de tempo; tabela antes → agora (faturamento, visitas, conversão, ticket, investimento e receita de Ads, ROAS); leitura rápida com causa provável; itens por anúncio (curva, ruptura, quedas, parados); anúncios com sinais cruzados; semana passada; tarefas dos últimos 14 dias.", ["CLICKUP"]),
                i("otm-g4", "Etiqueta de situação: queda grave, queda média, estável, crescendo, faturamento baixo, sem dados.", ["ROT-LUAN"]),
                i("otm-g5", "Melhorias de conversão viram tarefas avulsas do Guilherme (D+2 úteis). Item sem estoque não vira melhoria: entra no relatório como pedido de reposição.", ["ROT-LUAN"]),
                i("otm-g6", "Grade: 26 contas de segunda a sexta. Feriado não roda; o dia útil seguinte faz as duas listas.", ["ROT-LUAN"]),
            ] },
            { id: "otm-entradas", titulo: "Entradas (o que o decisor lê)", itens: [
                i("otm-e1", "Coleta do dia: campanhas e anúncios em 30d, 15d, 7d e D-1 (MLB, campanha, cliques, impressões, CPC, vendas, receita, ROAS, ACOS, conversão).", ["COLETA"]),
                i("otm-e2", "Conta: faturamento total, visitas, conversão, ticket, investimento e receita de Ads por dia (para TACOS e para saber se a causa é visita ou conversão).", ["PAINEL"]),
                i("otm-e3", "Por campanha: ROAS objetivo e orçamento diário (para o teste orçamento × 7 contra o gasto de 7 dias).", ["COLETA"], "provavel"),
                i("otm-e4", "Preço do anúncio (limite de CPC) e estoque (ruptura explica queda).", ["PAINEL"], "provavel"),
                i("otm-e5", "Idade do anúncio na campanha (a 1ª semana não conta) e quantos ciclos já passou com problema. Hoje não é guardado.", ["SOP-OTM"], "seguro", true),
            ] },
            { id: "otm-raciocinio", titulo: "Como o decisor pensa (passo a passo)", itens: [
                i("otm-r1", "1. Panorama 30d × 7d: investimento, receita e ROAS (referência 10); depois TACOS (referência 5%). O faturamento subiu ou caiu?", ["DRV-04", "SOP-OTM"]),
                i("otm-r2", "2. Causa: a variação veio de visitas (publicidade) ou de conversão (oferta)?", ["CLICKUP", "DRV-03"], "provavel"),
                i("otm-r3", "3. Antes de culpar o Ads: receita caiu e o orgânico segue alto? Checar estoque dos itens curva A e B.", ["DRV-04"], "provavel"),
                i("otm-r4", "4. Campanhas: anotar as de pior ROAS no 30d e repetir no 7d. Se todas caíram, começar pela rentabilidade.", ["DRV-04"], "provavel"),
                i("otm-r5", "5. Anúncios patrocinados, 7 dias, só ativos, ordenados por ACOS do maior para o menor: os \"vilões\".", ["SOP-OTM", "DRV-04"]),
                i("otm-r6", "6. Teste 1, CPC: acima de 1% do preço (teto R$ 1 se preço acima de R$ 100)?", ["SOP-OTM"]),
                i("otm-r7", "7. Teste 2, conversão: abaixo de 4% (mais de 25 cliques por venda)?", ["SOP-OTM"]),
                i("otm-r8", "8. Matriz de causa-raiz (bloco abaixo) define a ação.", ["SOP-OTM"]),
                i("otm-r9", "9. Prazos: anúncio novo, a 1ª semana não conta; anúncio que já vendia, 2 ciclos antes de tirar, exceto CPC muito acima do ideal ou zero conversão.", ["SOP-OTM"]),
                i("otm-r10", "10. Funil: surgiu venda pingada → visibilidade para crescimento; vende todo dia → rentabilidade. 2 ou 3 anúncios com 90% do gasto da campanha = sinal de qualificação.", ["SOP-OTM", "DRV-03"], "provavel"),
                i("otm-r11", "11. Orçamento: orçamento diário × 7 contra o gasto de 7 dias. Só sobe com consumo perto do teto, em degraus, ignorando a sugestão do ML.", ["DRV-04", "TAC-03"]),
                i("otm-r12", "12. Escrever cada decisão no formato obrigatório, com a evidência por janela.", ["PM"]),
            ] },
            { id: "otm-matriz", titulo: "Matriz de causa-raiz de ACOS alto", itens: [
                i("otm-m1", "Conversão baixa + CPC alto → melhorar o anúncio (fotos, preço, promoção, título) e corrigir o CPC; se o Ads custa mais que a margem, tirar da campanha e manter o orgânico.", ["SOP-OTM"]),
                i("otm-m2", "Conversão baixa + CPC dentro do limite → manter no Ads e abrir tarefa de correção da oferta. Conversão é oferta: não se resolve mudando de campanha.", ["SOP-OTM", "DRV-03"]),
                i("otm-m3", "CPC alto + conversão normal → se é a maioria da campanha, subir o ROAS objetivo da campanha 10 a 15% por ciclo; se é um item, migrar o item para campanha de ROAS maior; persistindo, incubadora.", ["SOP-OTM"]),
                i("otm-m4", "Muitos cliques e nenhuma venda → seguir os prazos; se o CPC está muito acima do ideal ou não converte nada, ação imediata (tirar da campanha).", ["SOP-OTM"], "seguro", true),
                i("otm-m5", "Boa conversão, sem visitas → devolver o anúncio para visibilidade (não baixar o ROAS da campanha inteira).", ["SOP-OTM"]),
            ] },
            { id: "otm-saidas", titulo: "Saídas do agente", itens: [
                i("otm-s1", "Lista de decisões por conta, no formato obrigatório, só para o que foge da rotina.", ["PM"]),
                i("otm-s2", "Tarefas de correção de conversão propostas (para o operacional). Não cria no ClickUp.", ["DRV-06"], "provavel"),
                i("otm-s3", "Nota diária no CÉREBRO com as decisões e a evidência; aviso curto no celular.", [], "provavel"),
            ] },
            { id: "otm-comparar", titulo: "O que comparar com o Luan", itens: [
                i("otm-c1", "Quais anúncios cada um apontou como problema.", [], "provavel"),
                i("otm-c2", "Diagnóstico de cada um: CPC ou conversão.", [], "provavel"),
                i("otm-c3", "Ação: mudou ROAS objetivo? moveu de campanha? pausou? pediu correção? mexeu no orçamento?", ["COLETA"], "provavel"),
                i("otm-c4", "Tempo: o Luan tem meta de 25 min por conta nesta subtarefa.", ["ROT-LUAN"]),
            ] },
            { id: "otm-lacunas", titulo: "Lacunas desta frente", itens: [
                i("otm-l1", "\"CPC muito acima do ideal\" e \"muitos cliques sem venda\": sem número.", ["PM"], "seguro", true),
                i("otm-l2", "Amostra mínima: com poucos cliques em 7 dias, a conversão não diz nada. Sem número.", ["TAC-03"], "seguro", true),
                i("otm-l3", "Idade do anúncio na campanha e contagem de ciclos: precisa de memória entre semanas.", ["SOP-OTM"], "seguro", true),
                i("otm-l4", "Revisão mensal do funil (reclassificar a curva ABC): quem dispara e quando.", ["SOP-OTM"], "seguro", true),
            ] },
        ],
    },
    {
        key: "acompanhamento-diario", titulo: "Acompanhamento diário",
        resumo: "Todo dia, olhar o D-1 só para alertar: CPC disparado, estouro de orçamento, muitos cliques sem venda. Não se altera nada fora do ciclo semanal, salvo estouro.",
        quando: "Todo dia, depois da coleta das 10h40.",
        quemFazHoje: "Luan, de forma informal. A revisão das 08h do SQ-006 olha a conta, não a publicidade por anúncio.",
        estado: "Frente com menos fonte. Os gatilhos de alerta ainda não têm número.",
        blocos: [
            { id: "dia-gatilho", titulo: "Como chega", itens: [
                i("dia-g1", "Não existe tarefa no ClickUp para isso. O gatilho é a coleta diária.", ["COLETA", "ROT-LUAN"]),
                i("dia-g2", "A revisão operacional das 08h (SQ-006) não cria tarefa de publicidade nem de conversão.", ["ROT-LUAN"]),
                i("dia-g3", "Cliente novo: acompanhamento diário nos primeiros 7 dias para ver impressões e evitar gasto descontrolado.", ["SOP-ONB"]),
            ] },
            { id: "dia-entradas", titulo: "Entradas (o que o decisor lê)", itens: [
                i("dia-e1", "D-1 por anúncio e por campanha, contra o 7d do mesmo anúncio.", ["COLETA"]),
                i("dia-e2", "Orçamento diário da campanha contra o gasto do D-1.", ["COLETA"], "provavel"),
                i("dia-e3", "Investimento e receita de Ads da conta por dia.", ["PAINEL"]),
            ] },
            { id: "dia-raciocinio", titulo: "Como o decisor pensa", itens: [
                i("dia-r1", "O D-1 serve para alerta, não para decisão. Mudança de ROAS e movimentação de anúncio acontecem na otimização semanal, cruzando 7 e 15 dias.", ["SOP-OTM"]),
                i("dia-r2", "Alertas previstos: CPC disparado; estouro de orçamento; muitos cliques sem venda.", ["SOP-OTM", "PM"]),
                i("dia-r3", "Corte antecipado é permitido quando o CPC está muito acima do ideal ou não converte nada.", ["SOP-OTM", "PM"], "seguro", true),
                i("dia-r4", "Um dia tem poucos cliques por anúncio: CPC de D-1 só vale com volume mínimo. Tendência se vê melhor comparando 7d × 30d.", [], "provavel", true),
                i("dia-r5", "Otimizar a cada 4 ou 5 dias, ou todo dia, prejudica: o algoritmo precisa de pelo menos 7 dias.", ["DRV-04"], "provavel"),
            ] },
            { id: "dia-saidas", titulo: "Saídas do agente", itens: [
                i("dia-s1", "Aviso curto no celular com as contas e anúncios em alerta e o número que disparou.", [], "provavel"),
                i("dia-s2", "Lista de contas não coletadas ou coletadas com erro no dia (o agente não decide sem dado do dia).", ["COLETA"]),
            ] },
            { id: "dia-comparar", titulo: "O que comparar com o Luan", itens: [
                i("dia-c1", "Alerta do agente × mudança detectada na conta no mesmo dia ou no seguinte.", ["COLETA"], "provavel", true),
            ] },
            { id: "dia-lacunas", titulo: "Lacunas desta frente", itens: [
                i("dia-l1", "Número de cada gatilho: quanto é \"CPC disparado\", \"estouro\", \"muitos cliques sem venda\" e o volume mínimo de cliques.", ["PM"], "seguro", true),
                i("dia-l2", "Quem recebe o alerta e o que faz com ele.", [], "seguro", true),
                i("dia-l3", "Impressões perdidas por orçamento: a coleta ainda não traz esse campo.", ["PM"], "seguro", true),
            ] },
        ],
    },
    {
        key: "relatorio-semanal", titulo: "Relatório semanal",
        resumo: "Depois da otimização, o relatório da conta para o cliente: como foi a semana, o que foi feito e o que depende dele.",
        quando: "No mesmo dia da análise semanal da conta, depois da publicidade.",
        quemFazHoje: "Luan: subtarefa \"3. Envio do relatório ao cliente\" (15 min, até 17h). O Guilherme saiu do relatório em 25/10/2026.",
        estado: "Estrutura do SOP existe. O texto que o Luan envia hoje não está documentado.",
        blocos: [
            { id: "rel-gatilho", titulo: "Como chega", itens: [
                i("rel-g1", "Subtarefa 3 da \"Análise semanal da conta\". Desde 27/10/2026 não tem mensagem modelo: traz só os complementos para incluir.", ["ROT-LUAN"]),
                i("rel-g2", "Complementos: itens sem estoque (pedir reposição ao cliente) e o que foi feito na semana passada em cada melhoria (situação, registro e tempo).", ["ROT-LUAN"]),
            ] },
            { id: "rel-entradas", titulo: "Entradas", itens: [
                i("rel-e1", "Tabela antes → agora da conta: faturamento, visitas, conversão, ticket médio, investimento em Ads, receita de Ads, ROAS.", ["CLICKUP", "PAINEL"]),
                i("rel-e2", "Decisões da otimização semanal daquela conta.", ["PM"]),
                i("rel-e3", "Melhorias do Guilherme e o status de cada uma.", ["ROT-LUAN"]),
                i("rel-e4", "Itens em ruptura e parados.", ["CLICKUP"]),
            ] },
            { id: "rel-raciocinio", titulo: "Estrutura do relatório (SOP)", itens: [
                i("rel-r1", "Cabeçalho: cliente, período, investimento total, receita de Ads, ACOS, ROAS, TACOS.", ["SOP-OTM"]),
                i("rel-r2", "Tabela por produto (título + MLB): ACOS, conversão, CPC médio, diagnóstico, ação executada ou recomendada.", ["SOP-OTM"]),
                i("rel-r3", "Comparar períodos sempre no mesmo intervalo de dias.", ["SOP-OTM", "TAC-03"]),
                i("rel-r4", "Nunca apresentar ROAS sozinho: sempre com investimento, visitas, unidades e receita total (falso ganho de ROAS).", ["SOP-ONB"]),
                i("rel-r5", "Afirmação sobre Mercado Livre só com base no SOP; se o CÉREBRO não cobre, marcar \"Confirmar\".", [], "seguro"),
            ] },
            { id: "rel-saidas", titulo: "Saídas do agente", itens: [
                i("rel-s1", "Rascunho do relatório por conta. O agente nunca envia: quem envia é o gestor.", ["PM"]),
            ] },
            { id: "rel-comparar", titulo: "O que comparar com o Luan", itens: [
                i("rel-c1", "Texto do agente × texto que o Luan enviou ao cliente. Hoje o texto enviado não fica guardado em lugar que o sistema leia.", ["ROT-LUAN"], "seguro", true),
            ] },
            { id: "rel-lacunas", titulo: "Lacunas desta frente", itens: [
                i("rel-l1", "Modelo atual do relatório que o Luan envia (tom, tamanho, o que entra).", ["ROT-LUAN"], "seguro", true),
                i("rel-l2", "Canal e formato de envio (WhatsApp do grupo? painel?).", [], "seguro", true),
                i("rel-l3", "Se o relatório cobre a conta toda ou só a publicidade.", ["ROT-LUAN"], "seguro", true),
            ] },
        ],
    },
];

/** Todos os ids revisáveis (para validar o que chega na rota de revisão). */
export function todosOsIds(): Set<string> {
    const ids = new Set<string>();
    for (const it of CICLO) ids.add(it.id);
    for (const b of [...BASE_COMUM, ...COMPARATIVO]) for (const it of b.itens) ids.add(it.id);
    for (const f of FRENTES) for (const b of f.blocos) for (const it of b.itens) ids.add(it.id);
    for (const f of FONTES) ids.add(`fonte:${f.id}`);
    return ids;
}
