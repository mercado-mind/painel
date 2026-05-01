import { Users, Briefcase, UserCircle, Settings, AlertTriangle } from "lucide-react";

export type FaqItem = {
  question: string;
  answer: string | React.ReactNode;
};

export type FaqCategory = {
  id: string;
  title: string;
  description: string;
  iconName: string;
  items: FaqItem[];
};

export const faqData: FaqCategory[] = [
  {
    id: "painel-e-robo",
    title: "Painel e Robô Auditor",
    description: "Funcionalidades globais da plataforma, regras do algoritmo do Mercado Livre e diagnósticos da inteligência artificial.",
    iconName: "Settings",
    items: [
      {
        question: "O que o Robô analisa nos meus anúncios?",
        answer: "O nosso robô faz uma varredura cruzando dados internos e do Mercado Livre. Ele foca em:\n\n1. Catálogo e Competição: Avisa se o item é elegível para a BuyBox ou se seu 'price to win' está perdendo para a concorrência.\n2. Inconsistências: Avalia se a Categoria cadastrada diverge da recomendada pelo algoritmo do ML e se o preço real no ML diverge (+$3,00) do planejado no sistema.\n3. Logística Ativa: Avisa se seu Estoque FULL tem saúde menor que 30%, gerando risco de custo.\n4. Experiência e Moderações: Identifica anúncios pausados, em revisão ou com má reputação/devoluções.\n5. Qualidade de Cadastro: Altera se falta código Universal (GTIN), ficha técnica ou imagens com fundo não-branco."
      },
      {
        question: "Por que recebi o alerta 'Categoria Divergente'?",
        answer: "Assim que um produto surge, nosso robô repassa o título pela Inteligência Artificial preditiva do Mercado Livre. Se a categoria real for deferente do 'match ideal' sugerido pelo motor do ML, você recebe esse alerta. Muitas vezes a categoria errada mata suas visualizações, e corrigir isso traz resultado imediato."
      },
      {
        question: "Como funciona o alerta de 'Preço Divergente'?",
        answer: "O painel Mercado Mind possui sua própria precificação baseada nos seus custos. O robô vai até a página real do seu anúncio no Mercado Livre (via API) e compara. Se existir uma variação expressiva (maior que R$ 3,00), o sistema te avisa que algo está errado – evitando que você venda com prejuízo por um erro sistêmico ou alteração manual indevida."
      },
      {
        question: "Como lidar com anúncios marcados com 'poor_quality_thumbnail'?",
        answer: "O Mercado Livre penaliza imagens primárias muito poluídas ou sem fundo perfeitamente branco. Nosso robô puxa essa marcação oculta (moderação), sinalizando exatamente quais anúncios você deve trocar a foto principal imediatamente."
      }
    ]
  },
  {
    id: "clientes-assessoria",
    title: "Clientes Assessorados",
    description: "Você terceiriza a operação da sua conta? Entenda como conectar o seu Mercado Livre e interagir com o sistema do seu gestor.",
    iconName: "UserCircle",
    items: [
      {
        question: "Como conecto minha conta do Mercado Livre e como atualizo o token?",
        answer: "Você pode conectar sua conta através de um botão seguro de Autorização ('Autorizar ML') no painel. Assim que der as permissões, nossa API buscará seus tokens oficiais. Nossos sistemas renovam esse token automaticamente a cada 6 horas. Se por algum motivo ele expirar ou for derrubado pelo ML, o painel avisará com um grande aviso vermelho solicitando a reconexão urgente."
      },
      {
        question: "Como funciona o módulo 'Meus Anúncios' e Precificação?",
        answer: "Ao acessar 'Meus Anúncios', você verá a listagem de todos os seus itens do Mercado Livre. Clicando no distintivo de lucro (margem), você destrava o simulador oculto: ele destrincha o valor exato gasto em imposto, custo do fornecedor, taxas ocultas do clássico/premium e custo de frete do ML. Assim você descobre se aquele produto realmente dá lucro."
      },
      {
        question: "Com qual frequência os dados do painel são atualizados?",
        answer: "Os relatórios de vendas brutas e gerais podem ser puxados em tempo real (via botão de sincronizar). O robô auditor global passa pela sua conta pelo menos 1 a 2 vezes por dia para atualizações de performance densas (Buy Box e Saúde)."
      },
      {
        question: "Conectei minha conta do Mercado Livre, mas o botão de sincronizar não apareceu. O que fazer?",
        answer: "Às vezes, o navegador pode manter uma versão antiga da página no cache. Se você já autorizou o Mercado Livre e a mensagem de conexão concluída apareceu, mas o painel ainda pede para conectar, basta limpar o cache do seu navegador ou pressionar Ctrl + F5 para forçar a atualização dos dados."
      }
    ]
  },
  {
    id: "erros-ml",
    title: "Erros ao Criar Anúncios",
    description: "Guia completo para resolver rejeições, validações e erros de API que ocorrem durante a publicação de novos produtos.",
    iconName: "AlertTriangle",
    items: [
      {
        question: "Erro 101: body.invalid_field_types",
        answer: "O campo enviado possui um tipo de dado que o Mercado Livre não aceita (ex: enviou um número onde era esperada uma URL).\n\n**Solução:** Verifique o campo mencionado e ajuste o formato do valor."
      },
      {
        question: "Erro 109/129: Preço abaixo do mínimo ou acima do máximo",
        answer: "O Mercado Livre impõe limites de preço por categoria.\n\n**Solução:** Ajuste o preço para respeitar o 'minimum_price' da categoria."
      },
      {
        question: "Erro 126: Categoria Inválida (Not a leaf category)",
        answer: "Você tentou publicar em uma categoria que possui subcategorias.\n\n**Solução:** Selecione a subcategoria mais específica possível (o 'último galho' da árvore)."
      },
      {
        question: "Erro 147/3419: Atributos obrigatórios ausentes",
        answer: "Um ou mais campos da ficha técnica marcados como 'required' não foram preenchidos.\n\n**Solução:** Preencha todos os atributos obrigatórios no formulário."
      },
      {
        question: "Erro 154/394: Comprimento de texto excedido",
        answer: "O valor de um atributo superou o limite de 255 caracteres.\n\n**Solução:** Reduza o texto do atributo mencionado para que fique dentro do limite."
      },
      {
        question: "Erro 173: Imagens obrigatórias para anúncios Premium",
        answer: "Anúncios do tipo 'gold_special' (Premium) exigem pelo menos uma foto.\n\n**Solução:** Adicione imagens ao produto."
      },
      {
        question: "Erro 201: Quantidade máxima de fotos excedida",
        answer: "Você enviou mais fotos do que a categoria permite.\n\n**Solução:** Reduza o número de imagens para respeitar o limite da categoria."
      },
      {
        question: "Erro 204: ID de imagem não encontrado",
        answer: "Uma imagem referenciada não existe nos servidores do Mercado Livre.\n\n**Solução:** Tente fazer o upload da foto novamente."
      },
      {
        question: "Erro 369/372: Problemas nas variações e combinações",
        answer: "Atributos de combinação (ex: Cor/Tamanho) estão faltando ou são inválidos.\n\n**Solução:** Certifique-se que cada variação tem sua combinação única de atributos preenchida."
      },
      {
        question: "Erro 3250: Seller not authorized (Marca protegida)",
        answer: "Você não tem autorização para vender esta marca específica.\n\n**Solução:** Solicite autorização de marca no painel do Mercado Livre anexando suas notas fiscais."
      },
      {
        question: "Erro 7710/7711/7714: GTIN/EAN com formato ou valor inválido",
        answer: "O código universal possui caracteres ilegais ou não segue o padrão EAN/GTIN.\n\n**Solução:** Valide o código. Ele deve ser puramente numérico e ter um dígito verificador válido."
      },
      {
        question: "Erro 7712/3711/3712: GTIN corresponde a outra categoria/marca/domínio",
        answer: "O código EAN informado já pertence a um produto de outra categoria ou marca cadastrada no Mercado Livre.\n\n**Solução:** Use o código correto do produto ou verifique se você selecionou a categoria correta."
      },
      {
        question: "Erro 7810/3419: GTIN obrigatório para a categoria",
        answer: "O Mercado Livre exige obrigatoriamente o código universal nesta categoria.\n\n**Solução:** Informe o EAN/GTIN válido."
      },
      {
        question: "Erro 3701: GTIN já utilizado em outro anúncio",
        answer: "O código informado já está sendo usado em outro anúncio seu ou de outro vendedor.\n\n**Solução:** Cada produto deve ter seu próprio código exclusivo."
      },
      {
        question: "Erro 3702: Formato de registro sanitário incorreto",
        answer: "O número do registro na Anvisa ou órgão similar está com formato inválido.\n\n**Solução:** Verifique o formato correto (ex: pontuação e quantidade de dígitos) exigido pelo atributo."
      },
      {
        question: "Erro 3703: Tamanho mínimo de foto (500px)",
        answer: "As fotos devem ter pelo menos 500px em um dos lados.\n\n**Solução:** Use fotos de alta resolução."
      },
      {
        question: "Erro 3704: Atributo de catálogo obrigatório ausente",
        answer: "Falta preencher um atributo que o Mercado Livre usa para vincular ao catálogo oficial.\n\n**Solução:** Preencha todos os campos da ficha técnica, especialmente os de marca e modelo."
      },
      {
        question: "Erro 3705: Título muito curto",
        answer: "O título precisa de mais detalhes para diferenciar o produto.\n\n**Solução:** Enriqueça o título com as características principais."
      },
      {
        question: "Erro 3707: Limite de caracteres na descrição",
        answer: "A descrição ultrapassou o limite máximo permitido.\n\n**Solução:** Reduza o tamanho do texto da descrição."
      },
      {
        question: "Erro 3708: Formato numérico inválido",
        answer: "Um campo numérico recebeu letras ou símbolos inválidos.\n\n**Solução:** Insira apenas números no campo mencionado."
      },
      {
        question: "Erro 3709: Inconsistência entre Sale Format e Units Per Pack",
        answer: "Regra: Se vende por 'Unidade', Units per pack deve ser 1. Se vende por 'Pack', deve ser > 1.\n\n**Solução:** Ajuste os campos para que sejam logicamente compatíveis."
      },
      {
        question: "Erro 3710: Voltagem inválida (Restrição regional)",
        answer: "O produto possui voltagem não permitida em certas regiões (ex: Argentina).\n\n**Solução:** Revise o atributo de voltagem."
      },
      {
        question: "Erro 4210: Conflito de gênero (Título vs Atributo)",
        answer: "O gênero no título (ex: 'Camisa Masculina') não bate com o atributo GENDER selecionado.\n\n**Solução:** Deixe o título e o atributo em harmonia."
      },
      {
        question: "Erro 3416/3418: Código ANATEL inválido ou ausente",
        answer: "Produtos regulados exigem o número de homologação da Anatel.\n\n**Solução:** Insira o número de registro oficial da Anatel."
      },
      {
        question: "Erro 3510: Valor de atributo não permitido (Not allow_value)",
        answer: "Você tentou enviar um valor que não está na lista oficial de opções do Mercado Livre.\n\n**Solução:** Selecione uma das opções disponíveis no menu de seleção (dropdown)."
      }
    ]
  },
  {
    id: "agencias-e-gestores",
    title: "Agências e Gestores Multicontas",
    description: "White Labels e consultores que distribuem licenças, criam fluxos de trabalho e administram as contas dos clientes.",
    iconName: "Users",
    items: [
      {
        question: "Como alterno a visualização entre e acesso dados dos meus clientes?",
        answer: "No Menu Lateral Superior há um Dropdown com as contas vinculadas a você. Ao trocar a 'Conta Ativa', o painel recarrega todo o Dashboard, Alertas, Anúncios e Métricas focando 100% no cliente selecionado."
      },
      {
        question: "Como funciona a distribuição de Licenças de uso?",
        answer: "Em 'Configurações de White Label > Licenças', você convida o email do cliente/aluno. Ao aceitar, ele ocupa uma licença do seu pacote. Se você desconectá-lo, a licença é estornada."
      }
    ]
  }
];
