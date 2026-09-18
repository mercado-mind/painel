# ML Client Commerce Daily — migração para Railway

Estado: migration aplicada em DEV e produção; código local preparado. Não ligar o scheduler antes de validar um job real controlado no Railway e coordenar o desligamento do cron do GitHub Actions.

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

## Validação controlada em desenvolvimento (18/09/2026)

O piloto foi executado apenas para João (`owner_id=ec34070c-045d-4de8-b71d-d8b14b5607dd`, ML `1894336444`) e data `2026-09-17` no projeto DEV `xixiqxoxrhgmwarczrfb`. A coleta direta e, depois, o fluxo completo Redis → BullMQ → worker → Supabase passaram. O job terminou como `completed`, com 1 tentativa, `pending_scopes=[]` e `last_error=null`. A linha comercial contém faturamento R$ 523,42, 59 visitas e 3 pedidos; a reconciliação ADS processou os 6 dias existentes na janela de 14 dias. Build e os 6 testes focados passaram.

Isso valida o fluxo para um cliente/data, mas não é autorização para ligar o agendador. Ainda faltam o piloto controlado no ambiente Railway de produção, a verificação de concorrência e falhas/retries reais, e a desativação coordenada do cron antigo antes do primeiro agendamento novo. O GitHub Action continua ativo até o cutover.

## Migration de produção (18/09/2026)

A tabela `public.ml_commerce_daily_jobs` foi criada em produção pela migration `track_commerce_daily_jobs` (versão remota `20260918160930`). Verificação direta: zero linhas, RLS ativo, permissões de leitura/escrita para `service_role` e sem `SELECT` para `anon` ou `authenticated`. O aviso do Security Advisor `rls_enabled_no_policy` é esperado para esta tabela interna, cuja leitura e escrita ficam restritas ao backend com `service_role`.

O arquivo local da migration tem versão `20260917232825`, diferente da versão registrada remotamente pela ferramenta; o DEV também possui versão remota distinta (`20260917233036`). Antes de executar `supabase db push` neste repositório, reconciliar o histórico de migrations para evitar reaplicação. Nenhum serviço Railway foi ativado por esta alteração; o próximo teste deve ser um único job controlado com worker, sem scheduler.

## Próximo piloto de produção — preparado, não executado

O comando `npm run commerce:prod:pilot` executa um worker temporário para um único cliente/data e encerra ao final. Exige `COMMERCE_PROD_PILOT_ENABLED=true`, `COMMERCE_PROD_PILOT_OWNER_ID`, `COMMERCE_PROD_PILOT_ML_USER_ID` e `COMMERCE_PROD_PILOT_DATE`; só aceita o projeto Supabase de produção, cliente ativo de Gestão com robô habilitado, data passada e fila sem jobs pendentes. O job tem somente uma tentativa para limitar o alcance do canário. O scheduler não participa desse comando.

Candidato validado por consulta somente leitura: João em produção, `owner_id=5de06e3f-a5f4-486e-9490-def50fdc03bf`, ML `1894336444`, data `2026-09-16`. Essa data ainda não possui métrica nem job registrados em produção; 14 e 15/09 possuem métricas. O piloto também reconcilia publicidade dos dias existentes na janela de 14 dias, conforme o coletor atual. O `owner_id` de produção é diferente do DEV e não pode ser trocado entre ambientes.

Ainda não foi possível criar/iniciar o serviço Railway neste ambiente: não há CLI Railway nem conexão/autenticação Railway disponível. Não houve coleta nem enfileiramento em produção. Antes de executar, publicar o código testado em uma branch usada pelo serviço, configurar apenas `commerce-worker` ou executar o comando como job único no Railway com as variáveis compartilhadas de produção, confirmar que o scheduler permanece desligado e verificar o resultado no banco.
