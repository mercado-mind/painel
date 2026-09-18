# ML Client Commerce Daily — migração para Railway

Estado: código local preparado; não ligar scheduler automaticamente antes de aplicar a migration na produção, confirmar o probe e validar os jobs reais.

## Serviços no mesmo ambiente Railway

Criar dois serviços do mesmo repositório/branch, com diretório raiz `/`:

| Serviço | Config as Code Path | Start command | Réplicas |
| --- | --- | --- | --- |
| `commerce-scheduler` | `/railway.commerce-scheduler.json` | `npm run commerce:scheduler:prod` | 1 |
| `commerce-worker` | `/railway.commerce-worker.json` | `npm run commerce:worker:prod` | 1 inicialmente |

Não apontar esses serviços para `railway.json`, que inicia o worker de background. Não habilitar Railway Cron nesses serviços: o Scheduler do BullMQ registra 10:27 no fuso `America/Sao_Paulo` e deve permanecer ativo. O primeiro agendamento começa no próximo horário, não imediatamente.

Ambos precisam das variáveis `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_TLS` e das credenciais Mercado Livre usadas pelo coletor (`ML_CLIENT_ID`, `ML_CLIENT_SECRET`, `ML_TOKEN_ENCRYPTION_KEY`); usar referências às variáveis compartilhadas do ambiente, nunca copiar valores para o Git. `COMMERCE_WORKER_CONCURRENCY=3` é o limite inicial. Isolar a fila por `QUEUE_NAMESPACE` ou pela referência do projeto Supabase.

## Sequência segura

1. Aplicar `20260917232825_track_commerce_daily_jobs.sql` no projeto de destino e verificar RLS, grants e acesso via `service_role`.
2. Subir apenas `commerce-worker`, sem scheduler; testar dispatch manual de data/cliente controlados.
3. Confirmar métricas calculadas e `ml_commerce_daily_jobs` com `completed` ou `failed`, inclusive falha de token.
4. Subir `commerce-scheduler` e confirmar próximo agendamento no Redis. Evitar execução paralela com GitHub Actions: desativar o cron antigo antes da primeira execução programada no Railway.
5. Verificar diariamente quantidade elegível, pendentes, concluídos e falhos; reprocessamento de falhos requer ação manual explícita.

O script `commerce:daily` legado permanece disponível para contingência. O worker atual ainda consulta a elegibilidade por dono e reaproveita exatamente o cálculo comercial/ADS existente.
