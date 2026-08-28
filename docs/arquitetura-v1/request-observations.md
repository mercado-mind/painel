# Persistência do observador

## Objetivo

Persistir cada request observada sem depender da tela de observabilidade permanecer aberta ou consultar novamente toda a janela da API.

## Fonte

O ponto central `logStructuredEvent` continua gerando os eventos atuais. Eventos com `observability = true` e tipos `api_request` ou `backend_request` passam a ser persistidos também em `request_observations`.

## Idempotência

Cada evento recebe um `source_event_id` UUID. A coluna possui restrição `UNIQUE`, e a escrita ignora conflitos nesse identificador. Reprocessar o mesmo evento não gera duplicidade e não altera o histórico existente.

## Segurança

- RLS habilitado.
- Nenhuma policy para `anon` ou `authenticated`.
- `service_role` possui apenas `SELECT` e `INSERT`; o histórico é append-only.
- `raw_context` recebe somente o contexto já sanitizado pelo logger.
- Tokens, cookies, senhas e chaves não devem ser persistidos.

## Uso analítico

A tabela possui índices para:

- período;
- `request_id`;
- `operation_id` e `operation_type`;
- endpoint do Mercado Livre;
- status code;
- owner.

Ela será a fonte do relatório `estimado × realizado` por operação.

## Relatório agregado

Endpoint interno:

```text
GET /api/logs/operations
```

Parâmetros opcionais:

- `since` e `until` — intervalo máximo de 31 dias;
- `operation_type`;
- `owner_id`;
- `limit` — máximo de 1.000 operações.

O endpoint exige autenticação e papel `admin` ou `funcionario`. A tabela nunca é consultada diretamente pelo navegador.

O retorno inclui:

- resumo geral;
- resumo por tipo de operação;
- execuções individuais;
- requests estimadas e reais;
- diferença e percentual de precisão;
- requests por endpoint;
- quantidade de 429 e falhas do provider;
- duração estimada e real;
- operações incompletas, úteis para detectar interrupções.
