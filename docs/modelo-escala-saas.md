# Planejamento Estratégico: Painel Mercado Mind SaaS

Este documento detalha o processo de transformação do atual painel de gestão exclusiva em um modelo de negócio escalável (SaaS), permitindo a venda em massa através de automatização de pagamentos e controle de acessos por níveis de serviço.

## 1. Visão Geral do Fluxo de Usuário

O objetivo é que o usuário consiga contratar e acessar a plataforma sem intervenção manual da nossa equipe.

```mermaid
graph TD
    A[Landing Page / Site] -->|Cadastro Gratuito| B[Conta Free Criada]
    A -->|Escolhe Plano Pago| C[Checkout Asaas]
    C -->|Pagamento Confirmado| D[Webhook API Mercado Mind]
    D -->|Upgrade Automático| E[Conta Pro Ativada]
    B -->|Primeiro Acesso| F[Painel com Limitações]
    E -->|Acesso Completo| G[Painel Pro]
    F -->|Vê valor, quer mais| C
```

## 2. Tiers (Níveis de Acesso)

O sistema possui **3 níveis** de acesso, sendo **2 disponíveis para venda**:

| Tier | Descrição | Como obtém |
|:---|:---|:---|
| **Free** | Acesso limitado, gratuito | Cadastro próprio |
| **Pro** | Acesso completo ao painel SaaS | Compra via Asaas |
| **Full** | Acesso total + gestão personalizada | Clientes da consultoria (não vendido) |

## 3. Matriz de Funcionalidades por Tier

### 3.1. Aba: Visão Geral (Overview)

| Funcionalidade | Free | Pro | Full |
|:---|:---:|:---:|:---:|
| Cards de resumo (faturamento, anúncios, etc.) | ✅ | ✅ | ✅ |
| Alertas de Estoque Baixo | ✅ | ✅ | ✅ |
| Alertas do Robô | 🔒 Borrado + botão upgrade | ✅ | ✅ |
| Alertas de Qualidade | 🔒 Borrado + botão upgrade | ✅ | ✅ |
| Acesso Rápido (navegação) | ✅ | ✅ | ✅ |

> **Estratégia:** O usuário Free **vê** que existem alertas (cards borrados + contagem), mas não consegue ler o conteúdo. Isso gera curiosidade e urgência para fazer upgrade.

### 3.2. Aba: Meus Anúncios (Pricing)

| Funcionalidade | Free | Pro | Full |
|:---|:---:|:---:|:---:|
| Listar todos os anúncios | ✅ | ✅ | ✅ |
| Ver score do anúncio (número) | ✅ | ✅ | ✅ |
| Ver detalhes do score (melhorias) | 🔒 Bloqueado | ✅ | ✅ |
| Precificar item (custo/margem) | ✅ | ✅ | ✅ |
| Filtros e busca | ✅ | ✅ | ✅ |

> **Estratégia:** O usuário Free vê "Score: 45%" mas ao clicar, aparece um modal de upgrade em vez dos detalhes. A precificação é liberada para gerar investimento de tempo e "lock-in".

### 3.3. Aba: Métricas

| Funcionalidade | Free | Pro | Full |
|:---|:---:|:---:|:---:|
| Métricas gerais | ✅ | ✅ | ✅ |
| Gráficos e análises | ✅ | ✅ | ✅ |

### 3.4. Abas Exclusivas (Gestão)

| Funcionalidade | Free | Pro | Full |
|:---|:---:|:---:|:---:|
| Plano de Ação | ❌ Oculto | ❌ Oculto | ✅ |
| Tarefas (ClickUp) | ❌ Oculto | ❌ Oculto | ✅ |
| Suporte Individual | ❌ | Central de Ajuda | Consultoria Direta |

> **Nota:** "Oculto" significa que o item nem aparece no menu lateral. Diferente de "Borrado", onde o usuário sabe que existe mas não tem acesso.

## 4. Estrutura do Banco de Dados

### 4.1. Enum `subscription_tier`
```sql
CREATE TYPE public.subscription_tier AS ENUM ('free', 'pro', 'full');
```

### 4.2. Enum `subscription_status`
```sql
CREATE TYPE public.subscription_status AS ENUM ('active', 'past_due', 'canceled', 'trialing');
```

### 4.3. Tabela `subscriptions`
| Coluna | Tipo | Descrição |
|:---|:---|:---|
| `id` | UUID | Chave primária |
| `user_id` | UUID (FK auth.users) | Referência ao usuário |
| `tier` | subscription_tier | Nível de acesso (`free`, `pro`, `full`) |
| `status` | subscription_status | Status da assinatura |
| `asaas_customer_id` | TEXT | ID do cliente no Asaas |
| `asaas_subscription_id` | TEXT | ID da assinatura recorrente |
| `current_period_end` | TIMESTAMPTZ | Data de fim do período atual |
| `created_at` | TIMESTAMPTZ | Data de criação |
| `updated_at` | TIMESTAMPTZ | Última atualização |

### 4.4. Função Helper
```sql
-- Retorna o tier ativo do usuário (usado no Frontend e na API)
get_user_tier(user_id) → 'free' | 'pro' | 'full'
```

## 5. Lógica de Comportamento no Frontend

```mermaid
graph TD
    A[Usuário faz login] --> B{get_user_tier}
    B -->|free| C[Sidebar: Overview, Anúncios, Métricas]
    B -->|pro| D[Sidebar: Overview, Anúncios, Métricas]
    B -->|full| E[Sidebar: Tudo + Plano de Ação + Tarefas]
    C --> F[Overview: Alertas borrados]
    C --> G[Anúncios: Score sem detalhes]
    D --> H[Overview: Alertas completos]
    D --> I[Anúncios: Score com detalhes]
    E --> J[Acesso total]
```

## 6. Integração Asaas (Pagamento)

Criação de um endpoint de Webhook na API para processar eventos do Asaas.

- **Evento**: `PAYMENT_CONFIRMED`
- **Ação**:
    1. Validar e-mail do cliente.
    2. Criar/atualizar cadastro no Supabase.
    3. Atualizar tier para `pro` na tabela `subscriptions`.
    4. Notificar via e-mail com instruções de login.

- **Evento**: `PAYMENT_OVERDUE`
- **Ação**:
    1. Atualizar status para `past_due`.
    2. Após X dias, rebaixar para `free`.

## 7. Etapas de Execução

1. **Banco**: Executar script SQL para criar tabela `subscriptions` e migrar usuários atuais.
2. **Frontend**: Implementar lógica de tier no Sidebar e nas telas (blur, bloqueio, upgrade).
3. **Auth**: Criar fluxo de cadastro público (Free) sem necessidade de convite.
4. **Payment**: Webhook do Asaas para upgrade automático Free → Pro.
5. **Polish**: Tela de upgrade, modal de "Faça upgrade", mensagens de valor.

## 8. Próximos Passos

- [ ] Executar script SQL no Supabase
- [ ] Implementar lógica de tier no frontend (Sidebar + Overview + Pricing)
- [ ] Criar tela/modal de upgrade
- [ ] Definir valores dos planos no Asaas
- [ ] Configurar Webhook de pagamento
- [ ] Criar fluxo de cadastro público
