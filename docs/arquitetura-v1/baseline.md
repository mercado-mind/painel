# Baseline da arquitetura Mercado Livre

Data inicial: 2026-08-28  
Branch de trabalho: `homologacao-2`

## Objetivo

Registrar o estado anterior à reestruturação para que cada fase possa ser comparada com evidências. Esta fase não altera rotas, filas, limites, execução ou regras de negócio.

## Evidências conhecidas

O briefing registra, para um período de sete dias:

| Status | Quantidade aproximada |
| --- | ---: |
| Total | 281.333 |
| 200 | 218.022 |
| 400 | 47.336 |
| 404 | 8.417 |
| 429 | 6.929 |

Esses números são referência histórica do briefing. Antes de servirem como comparação de implantação, devem ser reproduzidos a partir da fonte de observabilidade, com período, ambiente e consulta registrados.

## Estado técnico confirmado no repositório

- O backend principal está em `server/src` e é compilado com TypeScript.
- `MLApiClient` usa Bottleneck em memória; o orçamento não é distribuído entre processos.
- Redis e BullMQ já fazem parte do backend.
- Existem workers para auditoria, performance, pricing e importação de pricing.
- A observabilidade usa `AsyncLocalStorage` e correlaciona chamadas externas por `request_id`.
- Há acessos ao Mercado Livre tanto pelo `MLApiClient` quanto por Axios/Fetch direto.
- Há processamento pesado e fallback de background associado ao processo da API.

## Métricas obrigatórias antes de mudar comportamento

Coletar por ambiente, intervalo e versão implantada:

- volume total de chamadas ao Mercado Livre;
- respostas por status, especialmente 400, 404, 429 e 5xx;
- latência do provedor e duração total da operação;
- timeouts e quantidade de tentativas;
- chamadas por `source_route`, owner e endpoint normalizado;
- concorrência e pico de chamadas por segundo;
- profundidade, espera e duração das filas;
- custo real por operação após a introdução de `operation_id`.

## Critério de conclusão da Fase 0

1. A consulta que gera o baseline está documentada e reproduzível.
2. O período e o ambiente estão identificados.
3. O inventário de operações e acessos diretos foi revisado.
4. Nenhuma mudança funcional foi introduzida.

## Shadow mode inicial

As primeiras operações instrumentadas são `PRICE_UPDATE`, `LISTINGS_SYNC` e `METRICS_REFRESH`. Para cada execução, o observador registra:

- `operation_id` e `operation_type`;
- classe e prioridade previstas;
- requests estimadas, inclusive por endpoint;
- requests reais, contando cada tentativa HTTP ao Mercado Livre;
- duração estimada e real;
- confiança da estimativa;
- status final.

O shadow mode apenas mede. Ele não muda executor, fila, rate limit, resposta HTTP ou comportamento funcional.
