# Gateway V1 — preflight de produção

Este documento organiza a preparação da produção. Ele não autoriza nem executa alterações externas.

## Ordem das migrations

Aplicar pelo mecanismo oficial de migrations, nesta ordem:

1. `20260828190000_create_request_observations.sql`
2. `20260829005030_create_ml_metrics_refresh_jobs.sql`
3. `20260829172738_create_ml_metrics_billing_batches.sql`
4. `20260829175044_create_ml_metrics_daily_snapshots.sql`
5. `20260831160125_create_ml_listing_sync_jobs.sql`
6. `20260831170647_create_clickup_task_cache.sql`
7. `20260831210709_create_clickup_folder_cache.sql`

`ml_metrics_billing_batches` deve permanecer depois de `ml_metrics_refresh_jobs`, pois possui uma chave estrangeira para essa tabela.

## Validação antes de aplicar

- Confirmar que o alvo é o projeto Supabase de produção.
- Fazer backup ou confirmar um ponto de restauração recente.
- Comparar o histórico remoto com os arquivos locais.
- Confirmar que nenhuma das sete tabelas existe parcialmente com estrutura divergente.
- Revisar o SQL e executar primeiro dentro de uma transação, quando suportado pelo fluxo escolhido.
- Não expor essas tabelas a `anon` ou `authenticated`; o acesso esperado é apenas pelo backend com `service_role`.

## Validação depois de aplicar

- Confirmar a existência das sete tabelas e seus índices.
- Confirmar RLS habilitado em todas elas.
- Confirmar ausência de políticas públicas e privilégios de `anon`/`authenticated`.
- Confirmar acesso do backend por `service_role`.
- Rodar os testes de operações e integração do Gateway.
- Executar um smoke test controlado: uma sincronização, uma precificação local, Metrics e Tarefas.
- Consultar observações por `operation_id` e verificar `estimado × realizado`.

## Configuração de produção pendente

- Vercel: cadastrar `CLICKUP_WEBHOOK_SECRET` em Production.
- Railway: cadastrar Supabase de produção, Redis e credenciais do Mercado Livre.
- Railway: alterar a branch de origem para `main` somente no momento da liberação.
- Railway: manter apenas os workers de Health e sincronização; robô e auditorias continuam no GitHub Actions.
- ClickUp: cadastrar o endpoint de webhook de produção somente após o backend estar publicado.

## Runtime e dependências

- Runtime padronizado em Node.js 22 no Railway e no GitHub Actions.
- Backend declara `>=22 <23` para impedir uma publicação acidental em runtime incompatível.
- Dependências com correções disponíveis devem ser auditadas com `npm audit --omit=dev` antes da liberação.
- A migração de Express 4 para Express 5 não faz parte deste pacote e deve passar por uma etapa própria de compatibilidade.

## Segurança existente fora do Gateway

Há tabelas legadas de produção sem RLS. A correção exige uma migration separada, com políticas definidas por fluxo de acesso. Não habilitar RLS em massa sem essa revisão, pois isso pode interromper funcionalidades existentes.

## Rollback

- Código: voltar ao último deployment estável.
- Worker: parar o serviço no Railway para impedir novos consumos.
- Banco: preservar as tabelas e os dados coletados durante um rollback de código; não executar `DROP TABLE` automaticamente.
- Webhook: desativar o webhook de produção caso o consumidor seja retirado do ar.
