/**
 * Dados de EXEMPLO da Operação SDR. Aparecem com o selo "Exemplo" nos blocos que ainda não têm fonte
 * (templates da Meta, custos, leitura de conversas, aprendizado semanal) e na fila quando o banco não tem leads na fila.
 */
export type ExLead = {
  id: string; n: string; c: string; g: string; fat: string; ad: string; de: string; para: string; toque: string;
  st: string; hora: string; tags: string[]; q: string; cen: string; cor: string; corSt: string; alerta?: boolean;
  sinais?: [string, string, string][];
};

export const EX_FILA: ExLead[] = [
  { id: "ex01", n: "Marina Couto", c: "Campinas · revendedora", g: "Grupo A", fat: "R$ 30–50 mil", ad: "JOGAR DINHEIRO FORA", de: "Reunião", para: "Fechado", toque: "—", st: "venda", hora: "", tags: ["+Ganho", "+Gestão de Performance"], q: "Decisora, já investe em Ads", cen: "Fechou Gestão de Performance na reunião das 11h com o Kaue. Origem: anúncio JOGAR DINHEIRO FORA, respondeu ao D2 (vídeo do Kaue).", cor: "", corSt: "",
    sinais: [["Link do Meet enviado", "movido para Reunião agendada (10/11 11:00)", "Fechado então, Marina! Segue o link: meet.google.com/…"], ["Pediu contrato", 'tag "Fechamento" e aviso ao Kaue', "Pode me mandar o contrato que eu já assino hoje"]] },
  { id: "ex02", n: "Thiago Ramires", c: "Sorocaba · fabricante", g: "Grupo A", fat: "R$ 50–100 mil", ad: "AD01 - AD06", de: "NOVO LEAD", para: "D1", toque: "T1 enviado 08:16", st: "horario", hora: "10:00", tags: ["+Horário: manhã"], q: "Decisor · nunca contratou", cen: 'Preencheu o quiz às 08:14. Escolheu "Pode ser agora" e combinou 10h. Gasta com Ads mas não sabe o TACOS.', cor: "", corSt: "" },
  { id: "ex03", n: "Patrícia Lemos", c: "São Paulo · revendedora", g: "100k+", fat: "R$ 100 mil+", ad: "MELIXP", de: "NOVO LEAD", para: "100k+ · msg 2", toque: "mm_contato_100k_v1", st: "aligar", hora: "", tags: ["+Presencial 100k+"], q: "Faturamento alto · abordagem do Kaue", cen: 'Tocou em "Pode explicar". Recebeu a 2ª mensagem com visita, escritório ou Meet. Ainda não escolheu.', cor: "", corSt: "" },
  { id: "ex04", n: "Eduardo Faria", c: "Ribeirão Preto · afiliado", g: "Grupo A", fat: "R$ 10–30 mil", ad: "JOGAR DINHEIRO FORA", de: "D1", para: "D2", toque: "D2 · vídeo do Kaue", st: "naoatendeu", hora: "", tags: ["+Tentativa 2"], q: "Sem resposta", cen: "Duas ligações sem atender (04/11 e hoje 09:10). Recebeu o D2 às 09:45.", cor: "", corSt: "" },
  { id: "ex05", n: "Camila Torres", c: "Curitiba · revendedora", g: "Grupo A", fat: "R$ 30–50 mil", ad: "AD01 - AD06", de: "D2", para: "Reunião agendada", toque: "—", st: "reuniao", hora: "Sex 10:30", tags: ["+Reunião agendada", "−Sem resposta"], q: "Decisora · delegaria a operação", cen: "Atendeu às 09:20. Vende kits de cozinha, sente que a margem some no Ads. Reunião com o Kaue sexta 10:30 por Meet.", cor: "Ela pediu para o Kaue olhar a conta antes da reunião.", corSt: "aplicada",
    sinais: [["Link do Meet enviado", "movido para Reunião agendada (sex 10:30)", "Combinado, Camila! Te mando o link aqui: meet.google.com/…"]] },
  { id: "ex06", n: "Rogério Pinto", c: "Goiânia · fabricante", g: "Grupo A", fat: "R$ 50–100 mil", ad: "BANNER-02", de: "D2", para: "D3", toque: "D3 · case", st: "atendeu", hora: "", tags: ["+Objeção: sócio"], q: "Não é o único decisor", cen: "Atendeu, gostou do diagnóstico, quer falar com o sócio antes de marcar.", cor: "", corSt: "pergunta",
    sinais: [["Objeção: falar com o sócio", 'tag "Objeção: sócio" + pergunta ao Henrique', "Gostei, mas preciso ver com meu sócio antes"]] },
  { id: "ex07", n: "Juliana Prado", c: "Belo Horizonte · revendedora", g: "Grupo A", fat: "R$ 10–30 mil", ad: "JOGAR DINHEIRO FORA", de: "NOVO LEAD", para: "D1", toque: "T1 enviado 11:02", st: "horario", hora: "14:30", tags: ["+Horário: tarde"], q: "—", cen: 'Escolheu "Mais tarde hoje". Recebeu 14:00, 14:30 e 15:00 e ficou com 14:30.', cor: "", corSt: "" },
  { id: "ex08", n: "Felipe Araújo", c: "Santos · revendedor", g: "Grupo A", fat: "R$ 30–50 mil", ad: "AD01 - AD06", de: "D3", para: "D5", toque: "D5 · véspera da aula", st: "naoatendeu", hora: "", tags: [], q: "Sem resposta", cen: "4 tentativas sem atender. Abriu o case do D3 (leitura confirmada) mas não respondeu.", cor: "", corSt: "" },
  { id: "ex09", n: "Renata Moraes", c: "Joinville · fabricante", g: "Grupo A", fat: "R$ 50–100 mil", ad: "MELIXP", de: "D1", para: "D2", toque: "D2 · vídeo do Kaue", st: "aligar", hora: "", tags: ["+Tentativa 1"], q: "—", cen: 'Respondeu "agora não posso" ontem às 18:12, sem retorno nosso. Ligar primeiro hoje.', cor: "", corSt: "" },
  { id: "ex10", n: "Gustavo Lima", c: "Campinas · afiliado", g: "Grupo A", fat: "R$ 10–30 mil", ad: "JOGAR DINHEIRO FORA", de: "NOVO LEAD", para: "D1", toque: "T1 enviado 13:40", st: "aligar", hora: "", tags: [], q: "—", cen: "Lead novo das 13:38. Sem ligação há 12 min.", cor: "", corSt: "", alerta: true },
  { id: "ex11", n: "Sônia Ribeiro", c: "Londrina · revendedora", g: "Grupo A", fat: "R$ 30–50 mil", ad: "BANNER-02", de: "D5", para: "D7", toque: "D7 · encerramento", st: "naoatendeu", hora: "", tags: [], q: "Sem resposta", cen: "Último toque da cadência. Se não responder, sai da lista e vai para Remarketing.", cor: "", corSt: "" },
  { id: "ex12", n: "Lúcia Barros", c: "Recife · revendedora", g: "Grupo A", fat: "R$ 10–30 mil", ad: "AD01 - AD06", de: "D1", para: "D1", toque: "—", st: "aligar", hora: "", tags: ["+Número suspeito"], q: "Telefone +55 55…", cen: "Conversa não se liga ao lead: telefone com DDI duplicado.", cor: "", corSt: "pergunta" },
  { id: "ex13", n: "André Nogueira", c: "Florianópolis · fabricante", g: "Grupo A", fat: "R$ 30–50 mil", ad: "MELIXP", de: "D2", para: "D3", toque: "D3 · case", st: "naoatendeu", hora: "", tags: [], q: "—", cen: 'Tocou em "Já vi, gostei" no D2 mas não atendeu a ligação.', cor: "", corSt: "" },
  { id: "ex14", n: "Bruna Castilho", c: "Uberlândia · revendedora", g: "Grupo A", fat: "R$ 10–30 mil", ad: "JOGAR DINHEIRO FORA", de: "NOVO LEAD", para: "D1", toque: "T1 enviado 08:31", st: "atendeu", hora: "", tags: ["+Qualificada"], q: "Decisora", cen: "Atendeu às 08:40. Quer entender publicidade. Pediu para falar segunda.", cor: "Segunda às 9h, ela confirmou por áudio.", corSt: "fila",
    sinais: [["Áudio do lead sem retorno", 'tarefa "Responder" para o Henrique', "(áudio de 0:48, 08:52)"]] },
  { id: "ex15", n: "Marcelo Duarte", c: "São José dos Campos · revendedor", g: "Grupo A", fat: "R$ 30–50 mil", ad: "AD01 - AD06", de: "D1", para: "D2", toque: "D2 · vídeo do Kaue", st: "horario", hora: "16:00", tags: ["+Horário: tarde"], q: "—", cen: "Combinou 16h no D1. Recebe o T-30 às 15:30.", cor: "", corSt: "" },
  { id: "ex16", n: "Vanessa Rocha", c: "Porto Alegre · afiliada", g: "Grupo A", fat: "R$ 10–30 mil", ad: "BANNER-02", de: "D3", para: "Perdido", toque: "—", st: "perdido", hora: "", tags: ["+Perdido: sem caixa"], q: "Sem orçamento agora", cen: "Atendeu e disse que não tem caixa até janeiro. Motivo: sem caixa.", cor: "Indicar a comunidade, ela pareceu interessada.", corSt: "aplicada",
    sinais: [["Sem caixa até janeiro", 'Perdido · motivo "Sem caixa" + lembrete em 05/01', "Agora não tenho como investir, só depois das festas"]] },
  { id: "ex17", n: "Diego Martins", c: "Campinas · revendedor", g: "Grupo A", fat: "R$ 30–50 mil", ad: "JOGAR DINHEIRO FORA", de: "D2", para: "D3", toque: "D3 · case", st: "aligar", hora: "", tags: [], q: "—", cen: "Respondeu o D2 com áudio às 12:10. Ligar de volta.", cor: "", corSt: "" },
  { id: "ex18", n: "Aline Freitas", c: "Maringá · fabricante", g: "Grupo A", fat: "R$ 50–100 mil", ad: "MELIXP", de: "D1", para: "D2", toque: "D2 · vídeo do Kaue", st: "naoatendeu", hora: "", tags: [], q: "—", cen: "Caixa postal duas vezes.", cor: "", corSt: "" },
  { id: "ex19", n: "Henrique Salles", c: "Bauru · revendedor", g: "Grupo A", fat: "R$ 10–30 mil", ad: "AD01 - AD06", de: "D5", para: "D5", toque: "D5 · dia da aula", st: "aligar", hora: "", tags: [], q: "—", cen: "Pediu o acesso da aula ontem. Hoje recebe o link às 13h.", cor: "", corSt: "" },
  { id: "ex20", n: "Paula Mendes", c: "Campinas · revendedora", g: "Grupo A", fat: "R$ 30–50 mil", ad: "JOGAR DINHEIRO FORA", de: "D3", para: "D5", toque: "D5 · véspera da aula", st: "aligar", hora: "", tags: [], q: "—", cen: "Sem resposta desde o D1.", cor: "", corSt: "" },
];

export const EX_FUNIL: Record<string, number[]> = { hoje: [20, 20, 9, 8, 2, 1], "7d": [33, 33, 18, 19, 7, 2], mes: [41, 41, 22, 24, 9, 3] };
export const FUNIL_NOMES = ["Preencheu o quiz", "Mensagem enviada", "Escolheu horário", "Ligação atendida", "Reunião agendada", "Venda"];

/** [id, nome, status Meta, ativo, envios, resposta] */
export const EX_TEMPLATES: [string, string, string, boolean, number, string][] = [
  ["mm_contato_expediente_v1", "1º contato · expediente", "Aprovado", true, 74, "58%"],
  ["mm_contato_fora_expediente_v1", "1º contato · fora do horário", "Aprovado", true, 31, "45%"],
  ["mm_quiz_abandonado_v1", "Quiz abandonado", "Aprovado", true, 18, "22%"],
  ["mm_contato_100k_v1", "1º contato · 100k+", "Aprovado", true, 3, "67%"],
  ["mm_cadencia_d1_v1", "D1 · tentei ligar", "Aprovado", true, 22, "27%"],
  ["mm_cadencia_d2_v1", "D2 · vídeo do Kaue", "Aprovado", true, 14, "36%"],
  ["mm_cadencia_d3_v1", "D3 · case de cliente", "Aprovado", true, 9, "22%"],
  ["mm_cadencia_d5_vespera_v1", "D5 · véspera da aula", "Em análise", false, 0, "—"],
  ["mm_cadencia_d5_dia_v1", "D5 · dia da aula", "Em análise", false, 0, "—"],
  ["mm_cadencia_d7_v1", "D7 · encerramento", "Aprovado", false, 5, "0%"],
];
export const PRECO_TEMPLATE = 0.35;

export type ExRotina = { id: string; h: string; n: string; d: string; st: "ok" | "warn" | "off" | "bad"; info: string; on: boolean; draft?: boolean };
export const EX_ROTINAS: ExRotina[] = [
  { id: "r0736", h: "07:36", n: "Briefing + fila dos 20", d: "Aplica as respostas do Henrique, monta perguntas e a fila do dia", st: "ok", info: "hoje 07:38 · 20 leads · 6 cards mudados", on: true },
  { id: "r0945", h: "09:45", n: "Atualização de cards da manhã", d: "Etapas, tags, cenário [AUTO], métricas", st: "ok", info: "hoje 09:47 · 14 cards mudados", on: true },
  { id: "r1605", h: "16:05", n: "Fechamento parcial", d: "Cards, perguntas para amanhã, fila do fim do dia", st: "off", info: "próxima hoje às 16:05", on: true },
  { id: "quiz", h: "tempo real", n: "Fluxo quiz → 1º contato", d: "Gatilho NOVO LEAD → template em 1 min → 2ª mensagem com horários", st: "ok", info: "41 disparos no mês · 0 falhas", on: true },
  { id: "avisos", h: "tempo real", n: "Avisos T-30 e T-5", d: "Texto livre antes da ligação combinada", st: "warn", info: "2 avisos atrasados ontem", on: true },
  { id: "f100k", h: "tempo real", n: "Funil 100k+", d: "3 mensagens em sequência, Kaue entra na ligação", st: "ok", info: "3 leads no mês", on: true },
];
export const EX_TOQUES = [["T1 expediente", "74", "58%", "R$ 0,60"], ["T2 fora do horário", "31", "45%", "R$ 0,78"], ["D1", "22", "27%", "R$ 1,30"], ["D2 vídeo", "14", "36%", "R$ 0,97"], ["D3 case", "9", "22%", "R$ 1,59"], ["D7", "5", "0%", "—"]];
export const EX_CUSTO_ROTINA = [["07:36 Briefing + fila", "22", "R$ 1,10", "R$ 24,20"], ["09:45 Cards manhã", "4", "R$ 0,55", "R$ 2,20"], ["16:05 Fechamento", "4", "R$ 0,60", "R$ 2,40"], ["Botão Atualizar", "9", "R$ 0,40", "R$ 3,60"], ["Servidor tempo real", "—", "—", "R$ 6,00"]];

/** [id, quando a conversa mostra, o que vai para o CRM, ocorrências na semana, ligado] */
export const EX_SINAIS: [string, string, string, number, boolean][] = [
  ["meet", "Link do Meet ou \"te espero às…\" enviado por nós", "Move para Reunião agendada e cria atividade \"Reunião\" com data", 6, true],
  ["horario", "Lead confirma horário (\"pode ser 14h\")", "Grava horário e agenda os avisos T-30 e T-5", 11, true],
  ["preco", "\"Quanto custa?\" / pediu valor por mensagem", "Tag \"Pediu preço\" · Henrique leva para a ligação, sem preço por escrito", 9, true],
  ["decisor", "\"Vou ver com meu sócio / esposa\"", "Tag \"Objeção: decisor\" · sugere reunião com os dois", 5, true],
  ["caixa", "\"Agora não tenho dinheiro / depois das festas\"", "Perdido · motivo \"Sem caixa\" + lembrete de reativação", 4, true],
  ["audio", "Lead mandou áudio e ninguém respondeu em 2 h", "Tarefa \"Responder\" para o Henrique", 8, true],
  ["agencia", "\"Já tenho agência / já faço sozinho\"", "Tag \"Objeção: já tem\" · manda case do D3 antes da hora", 3, false],
  ["optout", "Pediu para não receber mais", "Para a cadência e marca \"Não contatar\"", 1, true],
];
export const EX_OBJECOES: [string, number, string][] = [["Ver com o sócio", 11, "4 viraram reunião"], ["Quanto custa?", 9, "2 viraram reunião"], ["Sem caixa agora", 7, "0"], ["Já tenho agência", 3, "1 virou reunião"], ["Já fiz curso", 2, "0"]];
export const EX_TRAVAS: [string, number, string][] = [["Demora para responder", 9, "39%"], ["Sem 2 opções de horário", 6, "26%"], ["Preço por mensagem", 4, "17%"], ["Lead fora do perfil", 4, "17%"]];
export const EX_FALHAS = [
  { n: "Samuel A.", d: "03/11 · 58 mensagens", t: "Preço por mensagem", q: 'Lead: "quanto fica?" · Nós: "o plano começa em R$ …"', why: 'O preço foi dado por escrito antes de entender a operação. Depois "agenda lotada" afastou.', fix: 'Levar o preço para a ligação: "Depende do tamanho da operação, te explico em 5 min por ligação, pode ser agora?"' },
  { n: "Renata M.", d: "04/11 · 18:12", t: "Demora para responder", q: 'Lead: "agora não posso, me chama depois" (18:12) · resposta nossa só no dia seguinte', why: "Respondeu fora do expediente e ficou 15 h sem retorno.", fix: "A fila do fim do dia puxa quem escreveu depois das 16h. Proposta da semana 45." },
  { n: "Felipe A.", d: "02/11 a 05/11", t: "Sem 2 opções de horário", q: 'Nós: "qual horário fica bom pra você?" · sem resposta', why: "Pergunta aberta de horário. Nas conversas que agendaram, o Henrique deu 2 opções.", fix: 'Sempre 2 horários concretos ("hoje 10h ou 14h?").' },
  { n: "Carlos P.", d: "01/11", t: "Lead fora do perfil", q: 'Lead: "ainda não vendo, quero começar"', why: "Grupo Sem dado que entrou na fila por erro de classificação.", fix: 'Regra da fila: "ainda não faturo" não entra. Oferecer a comunidade.' },
  { n: "Omar S.", d: "30/10 a 03/11", t: "Lead fora do perfil", q: "Agendou com 2 opções, lembrete funcionou, perdeu por logística (Goiás)", why: "Abordagem certa, perda por motivo externo.", fix: "Nenhum ajuste de abordagem. Oferecer Meet quando for longe." },
];
export const EX_PROPOSTAS = [
  { id: "p45-fila", t: "Fila do fim do dia às 16:05", d: 'Quem escreveu depois das 16h entra no topo da fila do dia seguinte e ganha tarefa "Responder hoje".', ev: ["43 respostas 17–19h · 6 retornos", "Renata, Diego"], tipo: "Regra da fila", st: "pendente" },
  { id: "p45-horario", t: 'Trocar "qual horário fica bom?" por 2 opções', d: "Na 2ª mensagem, sempre 2 horários concretos dentro do período escolhido.", ev: ["Agendou: 7 de 9 com 2 opções", "Sem opções: 1 de 8"], tipo: "Copy", st: "pendente" },
  { id: "p45-d7", t: "Pausar o D7", d: "5 envios, 0 respostas, R$ 1,75 sem retorno. Substituir por ligação final sem template.", ev: ["0% resposta", "custo sem reunião"], tipo: "Template", st: "pendente" },
  { id: "p45-agencia", t: 'Nova regra de sinal: "já tenho agência"', d: "Apareceu 3 vezes. Proposta: mandar o case do D3 na hora e marcar a objeção.", ev: ["3 conversas"], tipo: "Sinal", st: "pendente" },
  { id: "p44-pular", t: "Não ler conversas sem mensagem nova", d: "A rodada pulava só leads concluídos. Agora pula qualquer conversa sem mensagem desde a última rodada.", ev: ["−9 mil tokens por rodada"], tipo: "Eficiência", st: "aplicada" },
];
export const EX_TOKENS: [string, number][] = [["S40", 48], ["S41", 44], ["S42", 37], ["S43", 31], ["S44", 24], ["S45", 19]];
export const EX_PLAYBOOK: [string, string][] = [
  ["v1.4 · 30/10", "Pula conversa sem mensagem nova desde a última rodada"],
  ["v1.3 · 23/10", 'Mensagem "Olá, vim através do site…" não conta como resposta'],
  ["v1.3 · 23/10", 'Conta só o número Coex; o "Comercial" antigo é outra instância'],
  ["v1.2 · 16/10", "Telefone +55 55… é cadastro errado: perguntar ao Henrique"],
  ["v1.1 · 09/10", "Link do Meet enviado = reunião agendada"],
];
