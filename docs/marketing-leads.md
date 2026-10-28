# Marketing · Leads

Acesso: `/marketing/leads`, exclusivo para ADMIN ativo, sob os mesmos guards da página Marketing e das rotas `/api/marketing/*`.

## Consulta e atribuição

- `GET /api/marketing/leads?days=7|15|30` ou `?since=YYYY-MM-DD&until=YYYY-MM-DD`: indicadores e hierarquia sem nomes de contatos.
- `GET /api/marketing/leads?...&adId=<id>&page=0`: contatos daquele anúncio, 25 por página. A interface carrega esses dados apenas ao abrir o anúncio.
- Credenciais existentes, somente no servidor: `DATACRAZY_API_KEY`, `INST_API_KEY_KAUE` e, opcionalmente, `META_AD_ACCOUNT_ID`.
- O endpoint existente `/api/marketing/overview` continua atendendo Meta Ads e Instagram independentemente do CRM.
- Atribuição exata, sem inferência: `utm_campaign` → campanha; `utm_term` → conjunto; `utm_content` → anúncio. IDs permanecem strings. Cada lead é deduplicado por `id` em cada nível.
- CPL da linha = investimento daquele nível / leads CRM daquele nível. CPL geral = investimento das contas / leads atribuídos a campanhas. Moedas diferentes não são somadas no indicador geral.
- O filtro de ativos afeta apenas a tabela. Totais e atribuições continuam incluindo itens pausados e históricos.

## Paginação, cache e dados parciais

O Datacrazy recebe `complete[additionalFields]=true`, `take=100`, `skip` e os filtros documentados `filter[createdAtGreaterOrEqual]` e `filter[createdAtLessOrEqual]`. Os limites do dia são inclusivos em UTC, e o período também é conferido localmente. Cada próxima página avança pelo número real de registros recebidos; uma página curta não é considerada prova de conclusão.

Há limite de 20 páginas por consulta, timeout total de 25 segundos e espaçamento de pelo menos 1,1 segundo entre consultas CRM por processo. Respostas vazias, total informado, registros inválidos, repetição de páginas, erros, limite de páginas e registros fora do período participam da avaliação de completude. Na Meta, a consulta limita-se a 20 contas e 20 páginas por coleção, também com timeout de 25 segundos.

O cache em memória do servidor dura 60 segundos, comporta até oito períodos por serviço e deduplica consultas simultâneas. Nenhum payload bruto do CRM é armazenado. As respostas de leads usam `Cache-Control: private, no-store`; consultas de contatos não entram no cache genérico de API do navegador e são removidas do React Query quando a visualização deixa de usá-las. Não há persistência de contatos em localStorage ou sessionStorage.

Qualquer sinal de consulta incompleta gera aviso e CPL nulo em todos os níveis. Zero leads também gera CPL nulo. Telefones, e-mails, documentos e observações não são devolvidos. A lista comercial inclui somente nome, entrada, origem, tags, UTMs e uma seleção dos campos comerciais solicitados.

## Validação

```powershell
cd server
npm.cmd run test:marketing
npm.cmd run build
cd ..
npm.cmd run build
```

Os testes cobrem campos reais de `additionalFields`, IDs extensos, campos ausentes, período, deduplicação, paginação, CPL, moedas, cache, erros e dados parciais. O teste HTTP executa os middlewares reais com autenticação e provedores simulados, confirma 401/403, acesso ADMIN, consulta de detalhes e regressão de `/overview`.

Também foi executada uma validação temporária em navegador com os componentes e as rotas reais e provedores simulados: hierarquia, contatos, paginação, filtro de ativos, consulta parcial, navegação e larguras de 375, 414, 768, 1024 e 1440 pixels.

As credenciais de Meta e Datacrazy não estavam disponíveis no ambiente local. O comportamento ao vivo dos filtros e da paginação precisa ser confirmado no ambiente de homologação com essas credenciais. Não houve consulta real aos contatos durante o desenvolvimento. A checagem ampla de tipos do frontend contém erros anteriores em outros módulos; a comparação com a base não indicou novos erros nesta entrega.

Referências: [buscar leads](https://docs.datacrazy.io/api-reference/leads/buscar-leads), [filtros](https://docs.datacrazy.io/essencials/use-filters), [limites](https://docs.datacrazy.io/essencials/rate-limit). O esquema `additionalFields` implementado segue a amostra real fornecida no pedido, que difere do exemplo simplificado da documentação.
