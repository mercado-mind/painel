O aplicativo Mercado Mind - Planejamento Mensal é um sistema React Single Page Application (SPA) focado na gestão estratégica de contas de Mercado Livre. Ele não utiliza um banco de dados externo (backend), armazenando todas as informações no armazenamento local do navegador (localStorage), o que o torna extremamente rápido e autônomo.

Abaixo está o destrinchamento completo de cada aba e funcionalidade para que você possa replicá-lo:

1. Estrutura Geral (Layout)
O sistema possui um Menu Lateral (Sidebar) fixo com navegação e um Cabeçalho (Header) com busca global.

Tecnologia: React Router para navegação sem recarregar a página.
Estilo: Design system próprio usando CSS Modules/Styled Components (vidro/glassmorphism, cores neon suaves, modo claro/escuro).
2. Aba: Dashboard (/dashboard)
É a visão geral do negócio.

Cards de Estatísticas:
Exibe contadores em tempo real: Clientes Ativos, Planos em Execução, Planos Finalizados, Aguardando Aprovação.
Lógica: Filtra o array de clients e plans baseado no status.
Atividades Recentes:
Lista as últimas 5 interações (ex: "Cliente X teve o plano de Janeiro aprovado").
Pendências:
Alertas automáticos (ex: "Cadastre novos planejamentos para o mês atual").
3. Aba: Clientes (/clients)
Onde ocorre a gestão da carteira de clientes (CRUD).

Tabela de Clientes:
Colunas: Cliente, Empresa, Marketplace (Fixo: Mercado Livre), Plano, Status, Data Início.
Badges Visuais: Cores diferentes para planos ("Gestão Completa" vs "Publicidade") e status ("Ativo" vs "Em risco").
Funcionalidades:
Adicionar/Editar Cliente: Modal (pop-up) com campos para nome, empresa, tipo de plano e observações.
Botão "Olho" (Ver Planos): Redireciona para a página de Planos Mensais daquele cliente específico (/clients/:id).
4. Fluxo: Planos Mensais (/clients/:id)
Esta é uma "sub-tela" acessada apenas através da lista de clientes.

Objetivo: Listar o histórico de planejamentos de um cliente específico.
Botão "Criar Plano":
Gera um novo objeto de plano para o mês atual com status "Em construção".
Cards de Planos:
Cada card representa um mês (Ex: Janeiro/2026).
Mostra status e resumo do objetivo principal.
Ações no Card:
Abrir: Vai para o editor do plano (PlanForm).
PDF: Gera um relatório PDF completo do plano usando a biblioteca jspdf.
Excluir: Remove o plano.
5. O Coração do Sistema: Editor de Plano (/plans/:id)
A tela mais complexa, onde o planejamento é construído. Funciona como um Wizard (Passo a Passo).

Menu de Etapas (Esquerda):
Navega entre as seções do formulário (ex: Objetivo, Investimento, Conversão).
As seções são dinâmicas: aparecem ou somem dependendo do tipo de plano do cliente (Publicidade ou Gestão Completa).
Formulário Dinâmico (Direita):
Renderiza campos baseados na configuração (definida na aba Formulários).
Tipos de campos: Texto, Select, Checkbox (múltipla escolha), Número (R$) e Textarea.
Resumo Executivo: A última etapa compila automaticamente as principais decisões (Objetivo, Meta, ROAS Alvo) em um painel de leitura rápida.
Ações:
Salvar Rascunho: Salva no localStorage sem mudar status.
Aprovar Plano: Muda status para "Aprovado" e finaliza.
6. Aba: Formulários / Admin (/admin)
Aqui está a "inteligência" do sistema. Permite criar e editar a estrutura do formulário de planejamento sem mexer no código.

Gerenciador de Seções:
Você pode criar novas etapas (Ex: Criar uma etapa "Sazonalidade").
Editor de Campos:
Dentro de cada seção, é possível adicionar campos.
Controle de Visibilidade: Você define se um campo aparece para clientes de "Publicidade", "Gestão Completa" ou ambos.
Persistência: Qualquer alteração aqui reflete imediatamente no formulário de todos os clientes.
Campos Padrão do Sistema (para replicar):

Objetivo do Mês: Estratégia principal (dropdown).
Investimento e ROAS: Cálculos de budget atual vs. novo.
Meta de Faturamento: Meta conservadora/realista/agressiva.
Produtos Foco: Até 3 produtos principais para atacar.
Estratégia de Ataque: Ações táticas (kits, preço, etc).
Conversão: Onde melhorar (fotos, títulos).
Visitas e Tráfego: Estratégia de tráfego pago.
Publicidade: Distribuição de verba.
Critério de Sucesso: O que define a vitória no mês.
Combinados Operacionais: Prazos e entregas do cliente (apenas Gestão Completa).
7. Aba: Configurações (/settings)
Gestão de dados do sistema.

Backup e Reset:
Exportar Backup: Gera um arquivo .json com todos os clientes, planos e configurações personalizadas.
Apagar Dados: Limpa o localStorage, resetando o app para o zero.
Info: Versão do sistema.
Contexto Técnico para Replicação
Para replicar este sistema, você precisará de:

Frontend: Um framework de componentes (React, Vue ou Angular).
Estado Global: Um Context API ou Store (Redux/Zustand) para manter a lista de clientes e planos acessível em todo o app.
Persistência: Se for web, um Banco de Dados (PostgreSQL/Firebase); se for local como este, localStorage.
Gerador de PDF: Uma lib como jspdf ou react-pdf para a funcionalidade de exportação.