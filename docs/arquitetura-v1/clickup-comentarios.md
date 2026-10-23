# Comentários das tarefas do ClickUp no painel

## Tabelas (backend-only, RLS sem policies)
- `clickup_task_comments`: um registro por comentário (`comment_id` PK), texto simples, autor, datas, `resolved`, `deleted_at`.
- `clickup_task_comment_sync`: controle por tarefa (`last_fetched_at`, `comment_count`, `last_comment_at`).
- Migração: `supabase/migrations/20261023002531_add_clickup_task_comments.sql`.

## Leitura (`GET /api/clickup/task-comments/:taskId`, só funcionários)
1. Tarefa nunca conferida (`last_fetched_at` vazio): busca na API do ClickUp (paginado), grava e registra o controle.
2. Já conferida: lê só do banco, inclusive quando tem 0 comentários.
3. `POST /api/clickup/task-comments/:taskId/refresh`: força 1 busca (máx. 1 por tarefa a cada 60 s) e marca `deleted_at` nos comentários que sumiram (o ClickUp não avisa exclusões).

## Webhook
- Eventos `taskCommentPosted` e `taskCommentUpdated`: se `history_items` traz o comentário completo, grava direto; senão busca os comentários da tarefa na API.
- `clickup_webhook_events.metadata.comment_payload` registra só o formato (`complete` / `partial` / `none`), nunca o texto.

## Limite de API
Toda chamada de comentários passa por `ClickUpCommentRateLimiter` (Redis): no máximo 20/min, recua com 429 ou com `X-RateLimit-Remaining` abaixo de 40, até `X-RateLimit-Reset`. A tela mostra "Comentários carregando, tente em instantes".

## Inscrição automática do webhook nos eventos de comentário
`services/clickupWebhookCommentSetup.ts` roda no boot dos workers que processam a fila do webhook (`commerceDailyWorker` e `worker.ts` em modo `background`/`all`):
- Encontra o webhook do painel pelo endpoint `/api/clickup/webhook` (ou `CLICKUP_WEBHOOK_ID`). Exige exatamente 1; nunca cria outro.
- Se faltarem `taskCommentPosted`/`taskCommentUpdated`, acrescenta-os mantendo todos os eventos atuais. Se já existem, não faz nada.
- `CLICKUP_ENABLE_COMMENT_EVENTS`:
  - ausente: aplica só quando `SUPABASE_URL` é o projeto de produção (`dhgvskszxuhtbjldbkel`); em homologação/dev só registra "faltam os eventos X".
  - `true`: aplica em qualquer ambiente. `false`: desliga.
- Lock no Redis (sem execução dupla), até 3 tentativas com recuo, passa pelo limitador; nunca derruba o boot; loga só id do webhook e eventos antes/depois.
- Diagnóstico manual (somente leitura): `npx tsx src/clickupWebhookCommentEvents.ts`.
