# Planejamento estratégico: Painel Mercado Mind SaaS (Massa)

Este documento detalha o processo de transformação do atual painel de gestão exclusiva em um modelo de negócio escalável (SaaS), permitindo a venda em massa através de automatização de pagamentos e controle de acessos por níveis de serviço.

## 1. Visão Geral do Fluxo de Usuário

O objetivo é que o usuário consiga contratar e acessar a plataforma sem intervenção manual da nossa equipe.

```mermaid
graph TD
    A[Landing Page / Site] -->|Escolhe Plano| B[Checkout Asaas]
    B -->|Pagamento Confirmado| C[Webhook API Mercado Mind]
    C -->|Criação Automática| D[Conta no Supabase]
    D -->|Envio de Senha| E[E-mail do Usuário]
    E -->|Primeiro Acesso| F[Painel Personalizado]
    F -->|Conexão ML| G[Dashboard Ativo]
```

## 2. Diferenciação de Níveis (Acesso)

Para escalar em massa, dividiremos os usuários em dois grandes grupos:

| Funcionalidade | Modelo Gestão (Atual) | Modelo SaaS (Massa) |
| :--- | :---: | :---: |
| **Visão Geral** | Liberado | Liberado |
| **Meus Anúncios** | Liberado | Liberado |
| **Métricas** | Liberado | Liberado |
| **Plano de Ação** | Liberado | **Bloqueado** |
| **Tarefas (ClickUp)** | Liberado | **Bloqueado** |
| **Suporte** | Consultoria Individual | Central de Ajuda / Docs |

## 3. Implementação Técnica

### 3.1. Banco de Dados
Adição de um campo identificador de plano na tabela de perfis de usuários.
- **Tabelas afetadas**: `user_roles`
- **Novo Atributo**: `tier` (enum: 'full', 'saas')

### 3.2. Integração Asaas (Pagamento)
Criação de um endpoint de Webhook na nossa API para processar eventos do Asaas.
- **Evento**: `PAYMENT_CONFIRMED`
- **Ação**: 
    1. Validar e-mail do cliente.
    2. Criar cadastro no sistema de autenticação (Supabase).
    3. Notificar via e-mail com instruções de login.

### 3.3. Interface Adaptativa (Frontend)
O painel detectará o `tier` do usuário no login e ajustará a experiência:
- **Navegação**: Somente ícones permitidos aparecem no Sidebar.
- **Segurança**: Middlewares impedem o carregamento de dados de módulos não contratados.

## 4. Etapas de Execução

1.  **Prep**: Ajustar estrutura do banco de dados para suportar múltiplos planos.
2.  **Auth**: Implementar lógica de criação de usuário via API (sem necessidade de convite manual).
3.  **Payment**: Desenvolver o link entre Asaas e nossa API.
4.  **UI**: Refinar o Sidebar e as rotas para esconder o "Plano de Ação" e "Tarefas" para assinantes.

## 5. Próximos Passos
- Definir os valores dos planos no Asaas.
- Configurar o link de redirecionamento pós-compra.
- Iniciar o desenvolvimento do Webhook de provisionamento.
