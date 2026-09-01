# Worker de Health no Railway

Este documento prepara a primeira carga persistente de baixo risco no Railway. Ele nÃ£o autoriza deploy e nÃ£o inclui segredos.

## Escopo inicial

- consumir exclusivamente `health-refresh-queue`;
- executar `HEALTH_REFRESH` com prioridade P4 pelo Gateway compartilhado;
- persistir apenas `ml_item_health_cache` e observabilidade;
- nÃ£o consumir filas de robÃ´, auditoria, pricing ou Metrics;
- nÃ£o expor endpoint ou domÃ­nio pÃºblico;
- iniciar com uma Ãºnica rÃ©plica.

## ConfiguraÃ§Ã£o do serviÃ§o

| Campo | Valor |
| --- | --- |
| Branch inicial | `homologacao-2` |
| Root directory | `server` |
| Build command | `npm ci && npm run build` |
| Start command | `npm run health:worker:prod` |
| Replicas | `1` |
| Restart policy | `ALWAYS` |
| Public networking | desabilitado |
| Deployment draining | `120` segundos |
| `WORKER_SHUTDOWN_TIMEOUT_MS` | `110000` |

O draining precisa ser configurado explicitamente. Sem ele, o Railway pode enviar `SIGTERM` e `SIGKILL` sem janela de espera.

## VariÃ¡veis obrigatÃ³rias em homologaÃ§Ã£o

Usar os mesmos recursos de desenvolvimento jÃ¡ validados localmente:

- `SUPABASE_URL`;
- `SUPABASE_SERVICE_ROLE_KEY`;
- `ML_CLIENT_ID`;
- `ML_CLIENT_SECRET`;
- `ML_TOKEN_ENCRYPTION_KEY`;
- `REDIS_HOST`;
- `REDIS_PORT`;
- `REDIS_USERNAME` quando aplicÃ¡vel;
- `REDIS_PASSWORD`;
- `REDIS_TLS=true`;
- `WORKER_SHUTDOWN_TIMEOUT_MS=110000`.

Nunca utilizar chave `anon` no worker e nunca expor `SUPABASE_SERVICE_ROLE_KEY` ao frontend.

## ValidaÃ§Ã£o antes de habilitar trÃ¡fego

1. Confirmar no log `Modo: health` e `Fila dedicada de HEALTH ativa`.
2. Confirmar que nenhuma fila de robÃ´, pricing ou Metrics foi registrada.
3. Enfileirar uma conta controlada com cache vencido.
4. Validar `estimado = realizado`, ausÃªncia de 429 e snapshots completos.
5. Fazer redeploy durante um job e confirmar encerramento por `SIGTERM`.
6. Confirmar conclusÃ£o normal ou recuperaÃ§Ã£o do job como stalled/retry.
7. Parar o worker local somente depois da validaÃ§Ã£o do Railway, evitando consumo concorrente acidental durante o teste.

## Rollback

Desativar ou escalar o serviÃ§o para zero rÃ©plicas. Os jobs permanecem durÃ¡veis no Redis e podem voltar a ser consumidos pelo comando local `npm run health:worker` sem alteraÃ§Ã£o de schema ou de produtor.
