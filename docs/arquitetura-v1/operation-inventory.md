# Inventário inicial de operações Mercado Livre

Este inventário é o ponto de partida do Operation Catalog. Os custos são hipóteses do briefing e deverão ser comparados com chamadas reais em shadow mode.

| Operação | Classe inicial | Prioridade | Custo inicial | Execução atual/observação |
| --- | --- | --- | ---: | --- |
| `LISTINGS_READ` | LOCAL | P2 | 0 | Leitura DB-first; deve permanecer local. |
| `LISTINGS_SYNC` | BACKGROUND_HEAVY | P3 | variável, ~690 antes de Health para 650 itens | O fluxo pesado ainda pode bloquear a request. |
| `ITEM_DETAILS` | DIRECT | P2 | ~1 | Leitura interativa. |
| `ITEM_EDIT` | DIRECT | P1 | ~1+ | Escrita interativa. |
| `PRICE_READ` | DIRECT | P2 | ~1 | Consulta individual. |
| `PRICE_CALCULATE` | DIRECT | P2 | ~3 por item | Em massa muda para background. |
| `PRICE_UPDATE` | DIRECT | P1 | ~4 | Precisa confirmar a escrita antes do sucesso. |
| `PRICING_BULK` | BACKGROUND_HEAVY | P3 | variável | Depende da origem, SKU e matches. |
| `PRICING_IMPORT` | BACKGROUND_HEAVY | P3 | variável | Já possui padrão de job durável e BullMQ. |
| `PRICING_RECALCULATE_ALL` | BACKGROUND_HEAVY | P3 | ~3 por item | Já utiliza fila/batches. |
| `METRICS_READ` | LOCAL | P2 | 0 | Alvo: leitura de snapshot. |
| `METRICS_REFRESH` | BACKGROUND_FAST | P2 | variável por endpoint | Billing pode impor duração de minutos. |
| `SKU_SEARCH` | DIRECT | P2 | ~2–3 para resultado pequeno | Muitos matches devem mudar para background. |
| `PROMOTION_TRANSFER` | dinâmica | P2/P3 | páginas + POST por item | Pequena pode ser direta; grande é background. |
| `SIZE_GRID_SEARCH` | dinâmica | P2 | até ~68 no fallback descrito | Fallback deve ser background. |
| `SHIPPING_MODE` | DIRECT | P2 | ~1 | Atualmente há acesso direto ao ML. |
| `HEALTH_REFRESH` | BACKGROUND_HEAVY | P4 | ~2 por item elegível | Performance + Experience. |
| `ROBOT_GENERAL_SCAN` | BACKGROUND_HEAVY | P4 | variável/alto | Fan-out e acessos diretos. |
| `ROBOT_PERFORMANCE_SCAN` | BACKGROUND_HEAVY | P4 | ~2 por item | Não pode bloquear P1. |
| `TOKEN_REFRESH` | DIRECT | P1 | ~1 | Política especial de OAuth, sem fila longa. |

## Acessos diretos confirmados para migração futura

Os caminhos abaixo ainda contêm chamadas diretas a `api.mercadolibre.com` e não serão migrados todos de uma vez:

- `server/src/services/mlMetricsService.ts`
- `server/src/services/mlRobotService.ts`
- `server/src/services/mlSkuService.ts`
- `server/src/controllers/mlAccountController.ts`
- fallbacks de Health em `server/src/controllers/mlListingController.ts`
- upload e technical specs em `server/src/services/mlListingService.ts`
- OAuth/token em controllers e serviços de autenticação

OAuth poderá permanecer como especialização autorizada, mas deverá receber observabilidade e política explícitas.

## Política inicial por endpoint

| Bucket | Política inicial |
| --- | --- |
| Global | alvo aproximado de 3 req/s; teto aproximado de 4 req/s |
| Billing | 4 req/min; concorrência 1 |
| Prices | aproximadamente 2 req/s; concorrência 2 |
| Orders | concorrência 2 |
| Moderations | concorrência 1; P4; conservador/quarentena |
| Performance | background; baixa concorrência |
| Experience | background; baixa concorrência |

Todos os valores deverão ser configuráveis e calibrados pelo observador.

