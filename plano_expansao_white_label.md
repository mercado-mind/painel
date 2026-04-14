# Plano de Expansão: Modelo White Label de Licenças

## 1. Visão Geral
O objetivo deste plano é transformar a plataforma Mercado Mind em um ecossistema escalável de **White Label**. Alunos do curso de formação de gestores passarão a ter o papel de "Gestores White Label", com autonomia para cadastrar e gerenciar seus próprios clientes mediante a compra de licenças individuais.

## 2. Novos Perfis de Usuário
Para suportar esta expansão, a hierarquia de usuários será atualizada:

- **Proprietário/Admin (Mercado Mind):** Acesso total ao sistema.
- **Funcionário (Mercado Mind):** Gestão global de clientes e ferramentas de suporte.
- **ALUNO WHITE LABEL (Novo):** 
    - Acesso automático via integração com a plataforma de curso.
    - Dashboard Admin próprio para gerenciar seus sub-clientes.
    - Permissões operacionais equivalentes a um "Funcionário" (ex: duplicação de anúncios) restritas aos seus clientes.
- **CLIENTE WHITE LABEL (Novo):** 
    - Cliente final cadastrado por um Aluno.
    - Vinculado permanentemente ao ID do Aluno (Manager).

## 3. Modelo de Licenciamento (Pay-per-Client)

O crescimento do sistema será baseado em **licenças de uso**:
- Cada licença permite o cadastro de **1 cliente** (conta Mercado Livre ativa).
- O Aluno compra licenças sob demanda ("compre conforme cresce").
- O sistema bloqueia novos cadastros de clientes caso o saldo de licenças do Aluno seja zero.

## 4. Integração e Automação

### A. Entrada de Alunos
- Integração via **Webhook** com a plataforma de curso.
- No momento da compra do curso, o usuário é automaticamente criado no sistema com a role `aluno_white_label`.

### B. Compra de Licenças
- Interface dentro do painel do Aluno para compra rápida de novas licenças.
- Sincronização automática do saldo após confirmação do pagamento.

## 5. Estrutura Técnica (Banco de Dados)

### A. Tabela: `white_label_licenses`
Gerencia o saldo de cada Aluno.
- `owner_id`: ID do Aluno.
- `total_slots`: Licenças adquiridas.
- `used_slots`: Clientes atualmente cadastrados.

### B. Tabela: `user_roles` (Atualização)
- Atribuição do `linked_owner_id` para todos os `cliente_white_label`, apontando para o Aluno gestor.

### C. Segurança RLS (Row Level Security)
- Filtros no banco de dados garantirão que um Aluno nunca veja dados de clientes que não pertencem ao seu `linked_owner_id`.

## 6. Funcionalidades de Gestão (White Label Dashboard)

O Aluno terá acesso às seguintes ferramentas para seus clientes:
- **Painel de Controle:** Visão resumida de todas as contas ML sob sua gestão.
- **Operação em Lote:** Duplicação de anúncios entre contas de seus próprios clientes.
- **Precificação e Logística:** Alteração de margens e regras tributárias de forma centralizada.
- **Relatórios:** Dashboards de faturamento e saúde das contas dos clientes.

## 7. Próximas Fases de Implementação

1. **Fase 1 (Infra):** Criação das tabelas de licenças e atualização da lógica de papéis (roles).
2. **Fase 2 (Integração):** Setup do Webhook para criação automática de usuários.
3. **Fase 3 (Interface Admin):** Desenvolvimento do painel exclusivo para o Aluno White Label.
4. **Fase 4 (Checkout):** Implementação da compra de licenças dentro da plataforma.

---
*Documento criado em 20/03/2026 - Mercado Mind*
