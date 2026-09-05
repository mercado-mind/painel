# Migração das tarefas do ClickUp para o banco

## Arquitetura atual

O ClickUp continua sendo o sistema de escrita e o banco é a projeção de leitura do painel.

- `clickup_tasks` armazena tarefas e subtarefas, deduplicadas por ID do ClickUp.
- `clickup_task_sync_state` registra a carga inicial de cada lista.
- Se uma pasta cadastrada em `ml_tokens` não existir no cache, o catálogo de pastas é atualizado antes de resolver suas listas.
- As consultas, resumos e relatórios do painel leem o banco.
- As páginas são formadas somente por tarefas-pai; as subtarefas dos pais retornados são anexadas à resposta.
- Os ciclos de contrato exibidos no painel são mensais, limitados pelas datas inicial e final do contrato.

## Atualização por webhook

Os endpoints `/api/webhooks/clickup-callback` e `/api/clickup/webhook` validam a assinatura e apenas colocam o evento em uma fila persistente. O processamento pesado ocorre no worker `background` do Railway.

Essa separação é obrigatória porque o ClickUp considera lenta uma resposta de webhook acima de sete segundos. O worker consulta a tarefa completa, atualiza o banco e publica o evento realtime. Exclusões são marcadas sem apagar o histórico.

As entregas são registradas em `clickup_webhook_events`, incluindo duração, estado e erro. O processamento é idempotente: uma nova entrega do mesmo evento pode repetir o `upsert` sem duplicar a tarefa.

## Reconciliação periódica

O comando `npm run clickup:reconcile`, executado na pasta `server`, compara todas as listas ativas com a projeção no banco.

- O modo padrão é `dry_run` e não altera tarefas.
- `CLICKUP_RECONCILE_APPLY=true` grava apenas tarefas ausentes ou divergentes.
- Uma falha ao ler uma lista não produz atualização parcial dessa lista.
- Tarefas ausentes no ClickUp são relatadas, mas não são marcadas como removidas automaticamente.
- Cada execução e seu relatório ficam em `clickup_reconciliation_runs`.

O workflow `clickup-reconcile.yml` executa a reconciliação diariamente e também permite execução manual. Em eventos agendados ele usa o modo de aplicação, funcionando como rede de segurança para webhooks perdidos.

Antes de comparar tarefas, o reconciliador atualiza o catálogo de pastas. Isso inclui automaticamente clientes cadastrados depois da primeira carga do read model.

## Diagnóstico de setembro de 2026

A varredura mostrou que os webhooks do painel estavam suspensos no ClickUp após mais de cem falhas consecutivas. Isso explica por que tarefas existentes no ClickUp não chegavam automaticamente ao banco. Para Aerton, por exemplo, o ClickUp possuía 11 tarefas-pai na lista de anúncios e o banco possuía apenas 7.

A correção combina três mecanismos:

1. resposta rápida do webhook e processamento em fila;
2. observabilidade persistente para identificar qualquer nova falha;
3. reconciliação diária para recuperar eventos perdidos e popular tarefas ausentes.

## Proteções

- Chave ClickUp e `service_role` permanecem somente no backend e nos secrets do CI.
- As tabelas de observabilidade têm RLS e acesso exclusivo de `service_role`.
- A paginação é feita por tarefas-pai, evitando que subtarefas ocupem vagas da página.
- Contadores desconsideram subtarefas, mas continuam contabilizando demandas independentemente de estarem abertas ou concluídas.
- Datas `YYYY-MM-DD` são interpretadas no horário local para não recuarem um dia por conversão UTC.
- A reativação de um webhook exige que `CLICKUP_WEBHOOK_SECRET` corresponda ao secret do próprio webhook.

## Checklist de implantação

1. Aplicar a migration `20260904160025_add_clickup_sync_observability.sql`.
2. Publicar API, frontend e worker `background`.
3. Configurar o secret correto do webhook no ambiente.
4. Reativar um único webhook canônico e confirmar respostas HTTP 200.
5. Executar primeiro a reconciliação em `dry_run` e revisar o relatório.
6. Executar em modo `apply` e validar as contagens por cliente/lista.
7. Confirmar que novos eventos ficam como `processed` em `clickup_webhook_events`.
