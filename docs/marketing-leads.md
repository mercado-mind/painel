# Marketing persistido · desenvolvimento

Banco autorizado: **PAINEL MIND - DEV**, projeto `xixiqxoxrhgmwarczrfb`. A integração de armazenamento recusa URLs de outros projetos, inclusive produção. Credenciais de banco e provedores não são gravadas nos arquivos ou tabelas desta entrega.

## Tabelas

Migração: `supabase/migrations/20261028135815_marketing_persistent_storage.sql`, aplicada no projeto de desenvolvimento com a mesma versão.

| Tabela | Conteúdo |
| --- | --- |
| `marketing_leads` | Leads normalizados, deduplicados por ID, com UTMs, respostas comerciais, perfil de faturamento/marketplace e data de sincronização. Apenas leads com UTM são persistidos. |
| `marketing_snapshots` | Resultados Meta por período/visão, metadados de cobertura CRM e consultas financeiras. Sem credenciais ou payload bruto de contato. |
| `marketing_sync_runs` | Estado, início/fim e lease de cada sincronização; impede importações simultâneas/repetidas do mesmo recurso. |

As três tabelas têm RLS e acesso somente por `service_role`. `anon` e `authenticated` não têm permissões. As rotas continuam exigindo ADMIN ativo; as funções SQL são `SECURITY INVOKER`, com `search_path` fixo e execução revogada para clientes. Há índices por período, campanha, anúncio, faturamento e situação de marketplace.

## Leitura e cache incremental (28/10)

- Não há mais "Sincronizar APIs". Cada GET (`/leads`, `/overview`, `/account-funds`) verifica em `marketing_coverage` quais dias do período já estão no banco, busca na API **só os dias que faltam**, grava e responde do banco.
- Política de atualização: **hoje** é rebuscado se a leitura tiver mais de 15 min; **Meta, últimos 7 dias** são rebuscados uma vez por dia (a Meta ajusta resultados); **CRM e Instagram, ontem** uma vez por dia; dias mais antigos são definitivos. Saldo da conta Meta: no máximo a cada 60 min.
- **POST** `/api/marketing/refresh {tab, período}`: botão "Atualizar" de cada aba (overview, ads, instagram, leads, funds). Rebusca o período inteiro, no máximo **1 vez por minuto por aba** (controlado no servidor; a resposta traz `refreshAvailableIn`).
- Tabelas: `marketing_coverage`, `marketing_meta_entities`, `marketing_meta_daily` (métricas diárias, `time_increment=1`), `marketing_instagram_posts` e `marketing_leads`. Migração `20261028200000_marketing_incremental_cache.sql`.
- Limite de taxa central (`apiRateLimiter.ts`): fila por provedor (Meta Ads, Instagram, DataCrazy 60/min), leitura dos cabeçalhos `X-Business-Use-Case-Usage`/`X-App-Usage`/`X-Ad-Account-Usage` com desaceleração e pausa, nova tentativa com espera exponencial em 429/4/17/32/613/80000+, chamadas iguais unificadas (single-flight) e trava no banco (`marketing_claim_fill`) para não buscar o mesmo período duas vezes. Execuções registradas em `integration_runs`.
- Faturamento normalizado em faixas: Não fatura · Até 10k · 10–30k · 30–50k · 50–100k · 100k+ · Não informado.

## Filtros e visualização

- Somente leads com pelo menos uma UTM preenchida. Atribuição exata: `utm_campaign` → campanha; `utm_term` → conjunto; `utm_content` → anúncio. IDs permanecem strings.
- Filtros por campanha, anúncio e situação atual em marketplace (`Sim`, `Não`, `Não informado` ou todos).
- Faturamento por **checkboxes**: várias faixas combinam com OR; marketplace, busca e demais filtros combinam com AND. Sem faixa selecionada significa todas as faixas. As opções vêm das respostas reais armazenadas.
- Um único card de **Quantidade de leads** exibe o total da seleção considerando todas as páginas.
- Tabela com nome, campanha, anúncio, faturamento, marketplace e chegada em `America/Sao_Paulo` (Brasília). Clicar na linha abre os detalhes minimizados em popup.
- Gráficos de pizza consideram todos os resultados filtrados, não apenas a página aberta. Respostas ausentes/ambíguas são `Não informado`; intenção de vender não é classificada como venda atual.
- Telefones, e-mails, documentos, endereços e credenciais não entram nos dados comerciais exibidos. Contatos não são persistidos no navegador; consultas usam `Cache-Control: private, no-store` e `gcTime:0` no React Query.

## Fundos disponíveis

O valor calculado por `spend_cap - amount_spent` é limite de gastos restante e **não** dinheiro pré-pago. Ele deixou de ser exibido na área de fundos disponíveis, assim como valores de cobrança.

Os campos oficiais consultados (`balance`, `amount_spent`, `spend_cap`, `is_prepay_account`, moeda e identificação) não comprovam o caixa pré-pago mostrado no Gerenciador. Por isso `availableFunds` permanece nulo quando não há confirmação, e a tela informa **Não disponibilizado pela Meta**. Não se copia o valor da imagem nem se apresenta um cálculo de limite como saldo. A consulta salva é independente dos filtros de leads e depende de **Sincronizar saldo Meta** para atualizar o provedor.

Referência: [campos oficiais de AdAccount](https://github.com/facebook/facebook-business-sdk-codegen/blob/main/api_specs/specs/AdAccount.json).

## Validação

```powershell
cd server
npm.cmd run test:marketing
npm.cmd run build
cd ..
npm.cmd run build
```

Testes cobrem normalização, filtros combinados, agregação além da página, Brasília, segurança ADMIN, leituras sem chamadas a provedores, bloqueio de sincronizações duplicadas, proteção de produção, paginação da Data API e preservação de dados parciais.

No banco real de desenvolvimento foram verificados tabelas, permissões, funções e uma gravação transacional com rollback, sem deixar contatos fictícios. Também foi verificada a leitura real pelo cliente do backend. O advisor de segurança não apontou problemas novos nas tabelas de Marketing.

As credenciais Meta/Datacrazy não estavam disponíveis localmente; a importação de contatos reais depende do primeiro clique em sincronizar na homologação. A checagem ampla de tipos do frontend possui erros anteriores em outros módulos; eles não fazem parte desta alteração.
