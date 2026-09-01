# Migração das tarefas do ClickUp para o banco

## Diagnóstico atual

A tela de tarefas ainda usa o ClickUp como fonte síncrona. Ao abrir ou alternar entre as abas de tarefas, o frontend chama o backend e o backend consulta a API do ClickUp antes de responder.

Fluxos identificados:

- `GET /api/clickup/folders`: consulta `GET /space/{space_id}/folder` no ClickUp.
- `POST /api/clickup/tasks`: consulta cada lista com `GET /list/{list_id}/task`, incluindo paginação.
- `POST /api/clickup/tasks-summary`: resolve as listas do cliente e consulta novamente suas tarefas para calcular os totais.
- `POST /api/clickup/report-tasks`: consulta tarefas concluídas no período e pode consultar individualmente a tarefa pai.
- A troca entre `regular` e `market_research` muda a chave da consulta do frontend e pode iniciar uma nova leitura no ClickUp.

O cache do frontend reduz algumas repetições durante a mesma navegação, mas o banco ainda não é a fonte de leitura. Portanto, um cache vazio, uma invalidação, outro navegador ou outra instância do backend volta a consumir o ClickUp.

## Contrato de tarefa atualmente entregue ao frontend

O backend já reduz o response externo para os campos efetivamente utilizados:

```ts
interface StoredClickUpTask {
  clickup_task_id: string;
  owner_id: string;
  clickup_list_id: string | null;
  clickup_parent_id: string | null;
  name: string;
  status: string | null;
  status_type: string | null;
  status_color: string | null;
  due_at: string | null;
  created_at_clickup: string;
  completed_at_clickup: string | null;
  assignees: unknown[];
  custom_fields: unknown[];
  tags: unknown[];
  raw_updated_at: string | null;
  synced_at: string;
}
```

O response atual também contém `list.id`, `list.name`, `custom_id`, responsáveis, tags e campos personalizados. Esses dados precisam ser preservados porque são usados para distinguir demandas de anúncio, pesquisas de mercado, quantidades e relatórios.

## Migração iniciada

### Etapa 1 — espelho e leitura DB-first

Foram criadas as tabelas backend-only `clickup_tasks` e `clickup_task_sync_state`. A chave da tarefa é o ID do ClickUp; o vínculo de leitura é o ID da lista, com índices por lista, status e datas.

Na primeira leitura de cada lista, o backend busca o histórico completo no ClickUp, grava por `upsert` e marca a sincronização inicial. A resposta já é lida do banco. Leituras seguintes de tarefas, resumo e relatório usam o banco sem consultar novamente as tarefas no ClickUp.

Um lock Redis impede que duas requisições simultâneas façam a mesma carga inicial. Listas realmente vazias também recebem estado de sincronização, evitando consultas repetidas.

### Etapa 2 — atualização orientada a eventos

Os webhooks existentes em `/api/webhooks/clickup-callback` e `/api/clickup/webhook` agora reconciliam a tarefa completa no banco. Eventos de exclusão marcam a tarefa como removida. Quando `CLICKUP_WEBHOOK_SECRET` estiver configurado, a assinatura `x-signature` é validada antes do processamento.

Um job periódico de reconciliação continuará necessário para cobrir webhooks perdidos, alterações antigas e tarefas removidas.

### Etapa 3 — reconciliação periódica (próxima)

Adicionar um job periódico para comparar listas completas e cobrir webhooks perdidos. O ClickUp permanece como sistema de escrita; o banco é a projeção de leitura.

## Proteções necessárias

- Não expor a chave do ClickUp nem `service_role` ao frontend.
- Habilitar RLS e revogar acesso direto de `anon` e `authenticated` se a tabela for exclusivamente backend-only.
- Deduplicar por `clickup_task_id` e serializar sincronizações concorrentes do mesmo `owner_id`.
- Registrar `synced_at`, origem da atualização e erro da última tentativa.
- Marcar tarefas ausentes como arquivadas somente após uma reconciliação completa; uma página vazia isolada não prova exclusão.
- Manter paginação no banco e evitar carregar todas as tarefas para calcular resumos; os resumos devem ser agregações SQL.

## Critério para iniciar a troca de leitura

A leitura pode migrar quando, para contas de teste, a contagem por lista/status e os campos usados nos relatórios forem equivalentes entre ClickUp e banco em duas reconciliações completas consecutivas.
