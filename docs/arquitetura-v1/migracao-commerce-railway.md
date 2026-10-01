# ML Client Commerce Daily — migração para Railway

Estado: migration aplicada em DEV e produção; `commerce-worker` ativo no Railway production e canário real concluído. `commerce-scheduler` ainda não foi criado; o cron do GitHub Actions permanece ativo.

## Serviços no mesmo ambiente Railway

Estado atual e destino dos serviços:

| Serviço | Config as Code Path | Start command | Réplicas |
| --- | --- | --- | --- |
| `commerce-scheduler` | `/railway.commerce-scheduler.json` | `npm run commerce:scheduler:prod` | 1 |
| `commerce-worker` | deploy manual de contexto mínimo com Dockerfile explícito | `npm run commerce:worker:prod` | 1, ativo |

Não apontar esses serviços para `railway.json`, que inicia o worker de background. Não habilitar Railway Cron nesses serviços: o Scheduler do BullMQ registra 10:27 no fuso `America/Sao_Paulo` e deve permanecer ativo. O primeiro agendamento começa no próximo horário, não imediatamente.

Ambos precisam das variáveis `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_TLS` e das credenciais Mercado Livre usadas pelo coletor (`ML_CLIENT_ID`, `ML_CLIENT_SECRET`, `ML_TOKEN_ENCRYPTION_KEY`); usar referências a variáveis existentes, nunca copiar valores para o Git. O worker ativo usa referências ao serviço `painel`, `COMMERCE_WORKER_CONCURRENCY=1` e fila isolada pela referência do projeto Supabase. Concorrência 3 fica para uma etapa posterior, após testes de carga e falhas.

## Sequência segura

1. Aplicar `20260917232825_track_commerce_daily_jobs.sql` no projeto de destino e verificar RLS, grants e acesso via `service_role`.
2. Subir apenas `commerce-worker`, sem scheduler; testar dispatch manual de data/cliente controlados.
3. Confirmar métricas calculadas e `ml_commerce_daily_jobs` com `completed` ou `failed`, inclusive falha de token.
4. Subir `commerce-scheduler` e confirmar próximo agendamento no Redis. Evitar execução paralela com GitHub Actions: desativar o cron antigo antes da primeira execução programada no Railway.
5. Verificar diariamente quantidade elegível, pendentes, concluídos e falhos; reprocessamento de falhos requer ação manual explícita.

O script `commerce:daily` legado permanece disponível para contingência. O worker atual ainda consulta a elegibilidade por dono e reaproveita exatamente o cálculo comercial/ADS existente.

## Validação controlada em desenvolvimento (18/09/2026)

O piloto foi executado apenas para João (`owner_id=ec34070c-045d-4de8-b71d-d8b14b5607dd`, ML `1894336444`) e data `2026-09-17` no projeto DEV `xixiqxoxrhgmwarczrfb`. A coleta direta e, depois, o fluxo completo Redis → BullMQ → worker → Supabase passaram. O job terminou como `completed`, com 1 tentativa, `pending_scopes=[]` e `last_error=null`. A linha comercial contém faturamento R$ 523,42, 59 visitas e 3 pedidos; a reconciliação ADS processou os 6 dias existentes na janela de 14 dias. Build e os 6 testes focados passaram.

Isso validou o fluxo em DEV. Antes de ligar o agendador ainda faltam a verificação de concorrência e falhas/retries reais, e a desativação coordenada do cron antigo antes do primeiro agendamento novo. O GitHub Action continua ativo até o cutover.

## Migration de produção (18/09/2026)

A tabela `public.ml_commerce_daily_jobs` foi criada em produção pela migration `track_commerce_daily_jobs` (versão remota `20260918160930`). Verificação direta: zero linhas, RLS ativo, permissões de leitura/escrita para `service_role` e sem `SELECT` para `anon` ou `authenticated`. O aviso do Security Advisor `rls_enabled_no_policy` é esperado para esta tabela interna, cuja leitura e escrita ficam restritas ao backend com `service_role`.

O arquivo local da migration tem versão `20260917232825`, diferente da versão registrada remotamente pela ferramenta; o DEV também possui versão remota distinta (`20260917233036`). Antes de executar `supabase db push` neste repositório, reconciliar o histórico de migrations para evitar reaplicação. A migration em si não ativou serviços.

## Piloto real de produção (18/09/2026)

O comando `npm run commerce:prod:pilot` enfileira e acompanha um único cliente/data; somente o `commerce-worker` do Railway consome o job. Exige `COMMERCE_PROD_PILOT_ENABLED=true`, `COMMERCE_PROD_PILOT_OWNER_ID`, `COMMERCE_PROD_PILOT_ML_USER_ID` e `COMMERCE_PROD_PILOT_DATE`; só aceita o projeto Supabase de produção, cliente ativo de Gestão com robô habilitado, data passada e fila sem jobs pendentes. O job tem somente uma tentativa para limitar o alcance do canário. O scheduler não participa desse comando.

Candidato validado antes do disparo: João em produção, `owner_id=5de06e3f-a5f4-486e-9490-def50fdc03bf`, ML `1894336444`, data `2026-09-16`. Essa data não tinha métrica nem job registrados; 14 e 15/09 tinham métricas. O `owner_id` de produção é diferente do DEV e não pode ser trocado entre ambientes.

O serviço `commerce-worker` foi criado no projeto Railway `elegant-connection`/`production`, com referências às variáveis do `painel`. O deploy do commit local `5a0d31e` foi feito por upload de um contexto mínimo sem arquivos `.env` nem alterações locais não relacionadas. Duas tentativas com o arquivo legado de Config as Code falharam antes de iniciar; um Dockerfile explícito, sem esse arquivo, gerou o deploy bem-sucedido `39acaa91-0a29-4db4-9abc-ef357c494f64`. Nenhum scheduler foi criado.

O comando de piloto enfileirou somente João/16-09 e aguardou o worker Railway. O job `commerce-daily-2026-09-16-5de06e3f-a5f4-486e-9490-def50fdc03bf` terminou `completed` em uma tentativa, sem escopos pendentes ou erro. A consulta independente ao banco confirmou faturamento R$ 589,80, 58 visitas, 2 pedidos, conversão 3,448276%, receita ADS R$ 0,00, investimento R$ 39,68, ROAS 0 e TACOS 6,73%. Os logs do Railway confirmaram `commerceCompleted=1`, `adsCompleted=1`, 14/14 dias existentes de publicidade reconciliados e `failures=[]`. A fila terminou sem jobs pendentes e com zero agendamentos registrados.

O serviço atual foi enviado por upload local e **não está conectado a uma branch GitHub para atualização automática**. Antes do cutover, publicar os commits revisados, estabelecer fonte de deploy estável, testar falhas/retries e concorrência e só então criar o scheduler. O arquivo de Config as Code existente está [depreciado pelo Railway](https://docs.railway.com/config-as-code/reference); o deploy manual utilizou um Dockerfile explícito.
