# Marketing · Leads

Acesso: `/marketing/leads`, exclusivo para ADMIN ativo, sob os mesmos guards da página Marketing e das rotas `/api/marketing/*`.

## Consulta e atribuição

- `GET /api/marketing/leads?days=7|15|30` ou `?since=YYYY-MM-DD&until=YYYY-MM-DD`: indicadores e hierarquia sem nomes de contatos.
- `GET /api/marketing/leads?...&list=true&page=0&search=...&campaignId=<id>&adId=<id>`: tabela de contatos com pelo menos uma UTM preenchida, 25 por página, mais recentes primeiro. Filtros de campanha e anúncio usam correspondência exata e são combinados antes da paginação. Leads sem UTM são excluídos; UTMs sem correspondência na Meta continuam visíveis com os IDs registrados.
- A linha mostra nome, campanha, anúncio, faturamento declarado, venda atual em marketplace e chegada em `America/Sao_Paulo` (Brasília). Clicar na linha ou no botão do nome abre todas as informações minimizadas em um popup acessível.
- As pizzas de faturamento e marketplace contam todos os leads do período/filtros/busca, não só a página aberta. Respostas ausentes/ambíguas entram como "Não informado"; intenção de vender não é classificada como venda atual. Faixas de faturamento usam as respostas declaradas, sem inventar valores. O retorno inclui `charts` e opções de filtro independentes da página atual.
- `GET /api/marketing/leads?...&adId=<id>&page=0`: consulta específica de um anúncio, mantida para compatibilidade.
- Credenciais existentes, somente no servidor: `DATACRAZY_API_KEY`, `INST_API_KEY_KAUE` e, opcionalmente, `META_AD_ACCOUNT_ID`.
- O endpoint existente `/api/marketing/overview` continua atendendo Meta Ads e Instagram independentemente do CRM.
- Atribuição exata, sem inferência: `utm_campaign` → campanha; `utm_term` → conjunto; `utm_content` → anúncio. IDs permanecem strings. Cada lead é deduplicado por `id` em cada nível.
- CPL da linha = investimento daquele nível / leads CRM daquele nível. CPL geral = investimento das contas / leads atribuídos a campanhas. Moedas diferentes não são somadas no indicador geral.
- Com filtro de campanha ou anúncio, investimento e CPL usam aquele nível da Meta. Ao aplicar busca textual, o CPL fica indisponível porque o investimento não pode ser atribuído apenas aos nomes/respostas da busca.
- O filtro de ativos do Meta Ads afeta apenas a tabela de Ads. A lista de leads inclui UTMs de campanhas e anúncios pausados ou históricos.

## Paginação, cache e dados parciais

O Datacrazy recebe `complete[additionalFields]=true`, `take=100`, `skip` e os filtros documentados `filter[createdAtGreaterOrEqual]` e `filter[createdAtLessOrEqual]`. Os limites do dia são inclusivos em UTC, e o período também é conferido localmente. Cada próxima página avança pelo número real de registros recebidos; uma página curta não é considerada prova de conclusão.

Há limite de 20 páginas por consulta, timeout total de 25 segundos e espaçamento de pelo menos 1,1 segundo entre consultas CRM por processo. Respostas vazias, total informado, registros inválidos, repetição de páginas, erros, limite de páginas e registros fora do período participam da avaliação de completude. Na Meta, a consulta limita-se a 20 contas e 20 páginas por coleção, também com timeout de 25 segundos.

O cache em memória do CRM dura 60 segundos; o da Meta, cinco minutos. Há até oito períodos por serviço e deduplicação de consultas simultâneas. Um cliente Graph compartilhado entre Ads, Instagram e atribuição reutiliza até 256 respostas por cinco minutos, normaliza a ordem dos campos, espaça chamadas e aplica pausa mínima de cinco minutos por credencial ao receber erro de limite (como código 17). Os controles são por processo; não removem um bloqueio vigente no provedor.

O Instagram não busca Ads e a seção Meta Ads não busca Instagram. Datas personalizadas são editadas como rascunho e consultadas apenas após clicar em Aplicar período. Foco da janela não dispara consultas automáticas. A navegação permanece somente na barra lateral; não há abas superiores nem botão de diagnóstico.

Nenhum payload bruto do CRM é armazenado. As respostas de leads usam `Cache-Control: private, no-store`; consultas de contatos não entram no cache genérico de API do navegador e são removidas do React Query quando a visualização deixa de usá-las. Não há persistência de contatos em localStorage ou sessionStorage.

Qualquer sinal de consulta incompleta gera aviso e CPL nulo em todos os níveis. Zero leads também gera CPL nulo. Telefones, e-mails, documentos e observações não são devolvidos. A lista comercial inclui nome, entrada, origem, tags, UTMs e até 20 respostas dos campos personalizados do lead, excluindo campos identificados como documentos, contatos, endereços ou credenciais.

## Consulta financeira da Meta

`GET /api/marketing/account-funds` usa os mesmos guards ADMIN e a credencial Ads existente. A interface consulta apenas ao clicar em **Consultar saldo Meta**, tanto em Leads como em Meta Ads/Visão geral, e reutiliza o cache de cinco minutos. Não há consulta financeira por mudança de página ou filtro.

A API é consultada por conta de anúncios, usando `id,name,currency,is_prepay_account,balance,amount_spent,spend_cap`. Valores da conta são convertidos de unidades monetárias menores; não são somados entre moedas. O retorno minimizado separa valor a pagar (somente pós-pago confirmado) e limite restante (`spend_cap - amount_spent`, quando os dois valores são conhecidos). Limite zero não significa saldo zero.

**Limitação:** `balance` é um saldo de cobrança; não comprova dinheiro pré-pago disponível. Nesta integração, `availableFunds` permanece nulo porque os campos consultados não permitem confirmar esse caixa. A interface informa isso explicitamente; não transforma dívida, cupom ou limite de gastos em saldo de dinheiro da BM. Consultas parciais, contas sem acesso e limite da Meta geram avisos sem expor os detalhes do pagamento ou a credencial.

Referências da Meta: [campos oficiais de AdAccount](https://github.com/facebook/facebook-business-sdk-codegen/blob/main/api_specs/specs/AdAccount.json), [consulta oficial no Postman](https://www.postman.com/meta/facebook-marketing-api/request/1uec83e/retrieving-adaccount-details-l4).

## Validação

```powershell
cd server
npm.cmd run test:marketing
npm.cmd run build
cd ..
npm.cmd run build
```

Os testes cobrem campos reais de `additionalFields`, IDs extensos, campos ausentes, período, deduplicação, paginação, CPL, moedas, cache, erros e dados parciais. O teste HTTP executa os middlewares reais com autenticação e provedores simulados, confirma 401/403, acesso ADMIN, consulta de detalhes e regressão de `/overview`.

As validações de navegador usam componentes reais e respostas simuladas. A entrega da tabela também verifica filtros combinados, gráficos, popup, Brasília e consulta financeira manual. Os testes de serviço verificam agregação de gráficos além da página atual e impedem tratar saldo de cobrança como dinheiro disponível.

Na revisão do layout, os logs da homologação confirmaram o erro Meta 17 (`User request limit reached`) em consultas repetidas de `/overview`. A proteção de consultas acima foi adicionada para tratar esse problema; o desbloqueio efetivo depende da janela de limite da Meta.

As credenciais de Meta e Datacrazy não estavam disponíveis no ambiente local. O comportamento ao vivo dos filtros e da paginação precisa ser confirmado no ambiente de homologação com essas credenciais. Não houve consulta real aos contatos durante o desenvolvimento. A checagem ampla de tipos do frontend contém erros anteriores em outros módulos; a comparação com a base não indicou novos erros nesta entrega.

Referências: [buscar leads](https://docs.datacrazy.io/api-reference/leads/buscar-leads), [filtros](https://docs.datacrazy.io/essencials/use-filters), [limites](https://docs.datacrazy.io/essencials/rate-limit). O esquema `additionalFields` implementado segue a amostra real fornecida no pedido, que difere do exemplo simplificado da documentação.
