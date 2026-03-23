# Definição de Telas por Perfil (White Label)

Este documento detalha as interfaces e funcionalidades disponíveis para os novos níveis de acesso do sistema.

## 1. Perfil: `aluno_white_label` (O Gestor)
Este usuário atua como um administrador para sua própria base de clientes. Ele possui permissões operacionais avançadas, mas restritas aos seus clientes vinculados.

### Telas e Funcionalidades:
- **Dashboard de Gestão:** 
    - Visão consolidada das métricas de todos os seus clientes (Vendas totais, saúde das contas).
- **Gestão de Licenças:** 
    - Visualização de slots totais vs. usados.
    - Botão de compra direta de novas licenças.
- **Gerenciar Clientes:** 
    - Lista de clientes cadastrados.
    - Formulário para adicionar novos clientes (consome 1 licença).
    - Edição de dados básicos e status de ativação.
- **Painel de Tarefas (Checklist Interno):**
    - **Diferencial:** Não envia para o ClickUp. As tarefas ficam dentro da plataforma.
    - Interface estilo checklist ou board (To Do, Doing, Done).
    - Visualização das solicitações enviadas pelos seus `cliente_white_label`.
- **Operação de Contas (Poder de Funcionário):**
    - **Duplicar Anúncios:** Permite clonar anúncios entre as contas dos seus clientes.
    - **Precificação em Massa:** Ajuste de preços e taxas para os produtos dos clientes.
    - **Logística e Custos:** Gestão de custos fixos e variáveis por cliente.

---

## 2. Perfil: `cliente_white_label` (O Usuário Final)
Este é o cliente que contratou o Aluno. Ele tem uma visão focada na operação da sua conta Mercado Livre.

### Telas e Funcionalidades:
- **Painel de Indicares (Home):**
    - Acompanhamento de vendas, lucro e anúncios em tempo real.
- **Minhas Contas Mercado Livre:** 
    - Conexão e status das contas autorizadas.
- **Solicitar Tarefa (Suporte):**
    - **Fluxo:** Ao enviar uma tarefa, ela cai automaticamente no **Checklist** do seu respectivo `aluno_white_label` dentro da plataforma.
- **Meus Anúncios:**
    - Visualização dos itens ativos e pausados.
    - *Opcional:* Permissão para editar preços (conforme definido pelo seu gestor).
- **Planos e Configurações:**
    - Visualização do plano contratado com o Aluno.

---

## Resumo de Localização e Dados (LocalStorage/State)

| Role | Tela Principal | Fonte de Dados Principal | Fluxo de Tarefa |
| :--- | :--- | :--- | :--- |
| `aluno_white_label` | `/admin/white-label` | `where parent_id = self` | Board Interno (Plataforma) |
| `cliente_white_label` | `/dashboard/client` | `where owner_id = self` | Envio para Gestor (Plataforma) |

---
*Atualizado em 20/03/2026 - Mercado Mind*
