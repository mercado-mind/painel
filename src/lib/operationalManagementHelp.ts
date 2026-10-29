/** Textos de ajuda (?) da Gestão operacional, em linguagem simples. */

export interface HelpSection { title: string; items: string[] }

export const DASHBOARD_HELP: HelpSection[] = [
  {
    title: "Cards do topo",
    items: [
      "Cabem mais N clientes: quantos clientes novos a operação ainda aguenta sem contratar ninguém, no ritmo dos últimos 30 dias. É o menor número da coluna \"Cabem\" da tabela por função, porque a operação só cresce até a primeira função lotar.",
      "Gargalo: a função que lota primeiro (e quem está nela). É onde um cliente novo pesa antes.",
      "Ocupação do time: horas comprometidas ÷ horas disponíveis de todo o time no período escolhido.",
      "Fora da conta: itens que não entram na carga até alguém completar. Clique no card para ver a lista. Motivos: sem responsável; sem prazo (sem data de vencimento); tipo sem tempo (o tipo de entrega não tem tempo médio cadastrado — inclusive um tipo novo criado no ClickUp, como \"Ajustes no anúncio\", até alguém cadastrar o tempo em Configurações).",
    ],
  },
  {
    title: "Período",
    items: [
      "Esta semana (padrão): de domingo a sábado da semana atual (igual ao ClickUp), somando também os itens atrasados.",
      "Próxima semana: de domingo a sábado da semana seguinte. Atrasados não entram.",
      "Últimos 7 dias: hoje e os 6 dias anteriores, pelos itens com vencimento nesse intervalo (olhar para trás). Atrasados não entram.",
      "Personalizado: as datas que você escolher. Atrasados não entram.",
      "Horas disponíveis no período = horas na semana ÷ 5 × dias úteis (segunda a sexta) do período × % para entrega. Uma semana cheia dá as horas semanais.",
      "O período muda os cards do topo e a carga por pessoa. A tabela \"Quantos clientes cabem, por função\" é sempre mensal.",
    ],
  },
  {
    title: "Como a carga de cada pessoa é calculada",
    items: [
      "Entram as tarefas das pastas dos clientes ativos e das listas internas ligadas em Configurações (ex.: Publicidade – Agenda Semanal).",
      "Na carga do período, a tarefa recorrente conta pelo vencimento atual, como as demais.",
      "1) O painel descobre o tipo da tarefa: primeiro o campo \"Tipo de entrega\" do ClickUp; se estiver vazio, pelas regras do time (lista Demanda Anúncio = Criação de anúncio; subtarefa com \"imagem\" no nome = Gerar imagem; tag pesquisa de mercado; [Conversão]; [ROBÔ] = Correção do robô; [PUBLICIDADE]); se nada servir, Outro.",
      "2) Usa o tempo médio cadastrado para o tipo em Configurações.",
      "3) Com mais de um responsável, o tempo é dividido igualmente entre eles.",
      "Subtarefas contam no lugar do pai: num anúncio, contam \"Gerar imagem\" e \"Criação de anúncio\", e o pai sai da conta (para não contar duas vezes).",
      "Tarefas [ROBÔ] entram como Correção do robô; as subtarefas do robô (MLB) não entram.",
      "Trabalho fixo (o que não vira tarefa) entra por cliente ativo e é dividido entre as pessoas da função.",
      "Exemplo: 40 h na semana × 75% para entrega = 30 h de entrega. 12 anúncios × 40 min = 8 h. Se a pessoa tem 24 h comprometidas de 30 h, está em 80%.",
      "Cores: até 80% = ok (verde); de 80% a 100% = atenção (amarelo); acima de 100% = sobrecarregado (vermelho). Clique no card da pessoa para ver tipo × tarefas × tempo padrão = horas.",
    ],
  },
  {
    title: "Tabela \"Quantos clientes cabem, por função\" (mensal)",
    items: [
      "Disponível: horas de entrega das pessoas da função × semanas do mês (semanas = dias úteis do mês ÷ 5; novembro/2026 = 21 ÷ 5 = 4,2).",
      "Comprometido: horas das ocorrências dos últimos 30 dias (tarefas criadas no período, inclusive concluídas, e cada repetição de tarefa recorrente), pelo tempo do tipo e pela função que faz o tipo, mais o trabalho fixo do mês.",
      "Folga: disponível − comprometido.",
      "Por cliente novo: comprometido ÷ número de clientes ativos (quanto um cliente médio pesa).",
      "Cabem: folga ÷ por cliente novo, arredondado para baixo.",
    ],
  },
  {
    title: "Volume no mês (Configurações)",
    items: [
      "Quantas ocorrências de cada tipo houve nos últimos 30 dias: tarefas criadas no período e, nas recorrentes, cada vez que repetiram (subtarefas com tipo contam no lugar do pai). Ajuda a ver quais tempos mais pesam na conta.",
      "Recorrente: o painel reconhece pela repetição registrada no ClickUp (a tarefa é concluída e reaberta sozinha). Esse histórico existe desde 09/09/2026.",
      "Em aberto: itens abertos hoje de cada tipo (mesma regra da carga).",
    ],
  },
  {
    title: "Blocos de baixo",
    items: [
      "Quem está fazendo o quê: por pessoa, quantos itens estão em aberto, executando, em stand by, em revisão, atrasados e concluídos hoje. O liga/desliga \"Incluir tarefas do robô\" tira as tarefas [ROBÔ] e suas subtarefas dessa tabela.",
      "Conclusões ao longo do período: tarefas concluídas por dia no mês atual.",
      "Fila de tarefas: a mesma do Controle operacional (filtros da rotina do dia, busca, subtarefas e painel lateral com comentários).",
      "Clientes sem entrega: clientes ativos sem nenhuma tarefa concluída há 3 dias ou mais.",
    ],
  },
];

export const SETTINGS_HELP: HelpSection[] = [
  {
    title: "Campos",
    items: [
      "Tempo médio: quantos minutos, em média, leva uma entrega daquele tipo. Tipo sem tempo fica fora da conta.",
      "Função que faz: em qual função as horas daquele tipo entram na tabela mensal.",
      "Entra na conta: liga se a pessoa faz entregas e deve contar na capacidade (ex.: liderança e comercial podem ficar fora).",
      "Horas na semana: horas de trabalho da pessoa na semana.",
      "% para entrega: quanto dessas horas vai para entregas; o resto é reunião, mensagem, suporte e imprevisto. Horas de entrega = horas × %.",
      "Trabalho fixo: atividades sem tarefa no ClickUp, em minutos por cliente ativo por semana, para uma função.",
      "Funções: a lista usada nos tipos, nos colaboradores e no trabalho fixo.",
      "Listas internas que entram na conta: listas fora das pastas de clientes ativos (ex.: Publicidade – Agenda Semanal) cujas tarefas também contam na capacidade.",
    ],
  },
];

export const EXTRA_LISTS_HELP: HelpSection[] = [
  {
    title: "Para que serve",
    items: [
      "A capacidade conta as tarefas das pastas dos clientes ativos. Algumas entregas de cliente ficam em listas internas (ex.: as de Publicidade do Luan ficam em \"Publicidade – Agenda Semanal\"). Ligue a lista para essas tarefas entrarem na conta.",
      "Lista ligada entra em tudo da capacidade: carga por pessoa no período, Fora da conta, Volume no mês, Em aberto, comprometido do mês por função e \"Cabem mais N\". Valem as mesmas regras: tipo pelo campo ou pelas regras do time, subtarefas no lugar do pai, robô, recorrentes e divisão entre responsáveis.",
      "Só muda a Gestão operacional. O Controle operacional e os cards de entregas continuam só com as pastas dos clientes.",
    ],
  },
  {
    title: "Cliente das tarefas",
    items: [
      "O painel tenta achar o cliente pelo nome da tarefa (\"[PUBLICIDADE] Amo Make\" → Amo Make), sem diferenciar maiúsculas e acentos; também vale o nome entre parênteses (\"Racco (Sirlei)\" → Sirlei) e o começo do nome (\"Due Master Store\" → Due Master).",
      "Se não achar, o cliente fica \"Lista interna\". Isso não muda a conta por função: \"Por cliente novo\" continua sendo o comprometido ÷ número de clientes ativos.",
    ],
  },
  {
    title: "Colunas",
    items: [
      "Criadas em 30 dias e Abertas hoje: tarefas (pais) da lista, para ajudar a decidir.",
      "Na conta: o que a lista soma hoje no Volume no mês e no Em aberto (depois de salvar).",
      "Toda mudança fica no Histórico de alterações.",
    ],
  },
];
