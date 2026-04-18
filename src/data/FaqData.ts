import { Users, Briefcase, UserCircle, Settings } from "lucide-react";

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
    id: "gestao-propria",
    title: "Gestão de Operação Própria",
    description: "Para assinantes independentes que operam, validam métricas e executam planos de ação na própria conta.",
    iconName: "Briefcase",
    items: [
      {
        question: "Qual a diferença entre o 'Plano de Ação' e as 'Tarefas'?",
        answer: "As Tarefas são ações propostas pela inteligência artificial após a varredura na sua conta (ex: 'Arrumar foto do Anúncio X'). O Módulo de 'Plano de Ação' permite que você agrupe múltiplas estratégias e registre a execução passo a passo do que a sua empresa está alterando nos anúncios ativamente, gerando um histórico poderoso de ações -> resultados."
      },
      {
        question: "Consigo monitorar o crescimento das vendas pós-otimização?",
        answer: "Sim. Em 'Métricas', você pode selecionar períodos específicos para acompanhar o crescimento das Visitas VS Conversão. Isso valida se o seu Plano de Ação, como melhorar vídeos ou enviar pro FULL, deu ROI."
      },
      {
        question: "Como altero meu plano ou assino expansões?",
        answer: "No menu de Configurações ou ao se deparar com telas bloqueadas por um 'Cadeado' laranja, você pode clicar e realizar o Upgrade rápido de Tier. Todas as mudanças serão refletidas instantaneamente."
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
        answer: "No Menu Lateral Superior há um Dropdown com as contas vinculadas a você. Ao trocar a 'Conta Ativa', o painel recarrega (sem sair da navegação principal) todo o Dashboard, Alertas, Anúncios e Métricas focando 100% no cliente selecionado."
      },
      {
        question: "Como funciona a distribuição de Licenças de uso?",
        answer: "Como Parceiro White Label / Gestor de Rede, você recebe ou adquire um pacote de licenças. Em 'Configurações de White Label > Licenças', você convida o email do cliente/aluno. Ao aceitar, ele ocupa uma licença do seu pacote. Se você desconectá-lo, a licença é estornada para reuso imediato."
      },
      {
        question: "Posso criar formulários e fluxos internos pro meu time?",
        answer: "Absolutamente! O módulo Gestor permite que você defina 'Templates' fechados de tarefas (como onboarding de nova conta) ou crie Formulários customizados. Sua equipe ou seus clientes submeterão respostas padronizadas que chegam na sua Central."
      }
    ]
  }
];
