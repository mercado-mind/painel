# Sprint — Estabilização de Rate Limit e Performance

**Projeto:** Painel Mercado Mind  
**Branch de trabalho:** `homologacao-2`  
**Base inicial:** `main`  
**Banco:** Supabase `PAINEL MIND - DEV`  
**Deploy:** Vercel `painel` (Preview para `homologacao-2`)  
**Data:** 27/08/2026

> REGRA DE RELEASE: nenhuma alteração desta sprint deve ser enviada/mergeada para `main` sem autorização explícita do responsável contendo a frase **“Suba para main”**. Até essa autorização, todo desenvolvimento e validação permanece em `homologacao-2`/Preview.

---

## 1. Objetivo

Estabilizar a integração do painel com a API do Mercado Livre, reduzindo erros `429`, evitando picos/retry storms e diminuindo o tempo percebido de carregamento do painel sem degradar operações críticas do usuário.

A sprint não tem como objetivo simplesmente aumentar quota. O objetivo é tornar o consumo da API previsível, observável e escalável.

---

## 2. Estado atual validado

### 2.1 Rate limiter local por processo

O `server/src/services/mlApiClient.ts` usa um `Bottleneck` criado em memória com:

- `maxConcurrent: 3`
- `minTime: 333ms`

Isso limita uma instância/processo, não o Client ID globalmente. Em ambiente distribuído/serverless, múltiplas instâncias podem consumir simultaneamente a mesma quota do Mercado Livre.

### 2.2 Retry de 429 é local

O cliente Axios possui até 3 retries para rede, 5xx e 429 com exponential backoff. Atualmente não existe coordenação global de cooldown entre instâncias quando um 429 acontece e não há jitter explícito.

Risco: várias chamadas podem receber 429 próximas umas das outras e voltar a tentar em janelas semelhantes, criando novo pico.

### 2.3 Sincronização possui fan-out alto

`MLListingService.syncListings()`:

1. consulta separadamente os status `active`, `paused`, `closed`, `under_review`, `inactive` e `payment_required`;
2. pagina cada status em lotes de 100;
3. detalha os anúncios em lotes de 20 via `/items?ids=...`;
4. para cada lote chama `MLPriceService.getMultipleItemPrices()`;
5. `getMultipleItemPrices()` cria uma chamada individual `/items/{itemId}/prices` para cada item e aguarda todas com `Promise.all`.

Consequência: uma conta com centenas de anúncios gera centenas de requests somente para preço promocional, além de busca, detalhes, saúde e outras integrações.

### 2.4 Saúde/performance adiciona novo fan-out

`syncHealth()` processa anúncios ativos não catálogo e, para cada item, consulta:

- `/item/{id}/performance`
- `/reputation/items/{id}/purchase_experience/integrators`

Existe batch local de 5 e delay de 600ms entre batches, mas o consumo continua concorrendo pelo mesmo Client ID global.

### 2.5 Já existe uma base positiva

O projeto já possui peças que devem ser reaproveitadas:

- cliente central `MLApiClient`;
- Redis;
- BullMQ;
- observabilidade Axios;
- persistência de anúncios em `ml_listings`;
- leitura de anúncios a partir do banco (`getListingsFromDb`);
- processamento de saúde com tentativa de enfileiramento em BullMQ.

Portanto, a proposta é evolução da arquitetura, não reescrita do painel.

---

## 3. Problemas que vamos tratar separadamente

### Problema A — Rate limit / 429

Causa arquitetural provável: várias origens/processos compartilham o mesmo Client ID do Mercado Livre, mas o limitador atual é local.

### Problema B — Lentidão percebida

Mesmo um rate limiter perfeito pode deixar o usuário esperando se uma operação interativa depender de centenas de requests externas. Precisamos reduzir chamadas e separar o caminho crítico da interface dos trabalhos de enriquecimento/sincronização.

---

## 4. Arquitetura atual simplificada

```text
Vercel/API A ── Bottleneck local ─┐
Worker B ────── Bottleneck local ─┼──> mesmo Client ID ──> Mercado Livre
Processo C ──── Bottleneck local ─┘

Sync conta
  ├─ busca IDs por status
  ├─ /items?ids=... em lotes
  ├─ /items/{id}/prices por item
  └─ saúde
       ├─ /item/{id}/performance
       └─ /purchase_experience/... por item
```

Problema: cada processo acredita estar respeitando seu limite, mas o Mercado Livre enxerga o consumo agregado.

---

## 5. Arquitetura alvo desta sprint

```text
                         MERCADO LIVRE
                               ↑
                     ML API GATEWAY lógico
                               ↑
                Redis: controle global por app
                    ↑          ↑          ↑
                 P1/P2       P3 sync    P4 robot
                    \          |          /
                     \       BullMQ      /
                      \        |        /
                       Backend/API
                           ↓
                        Supabase
                           ↑
                         Painel
```

Princípios:

1. uma porta lógica central para chamadas ML;
2. orçamento global compartilhado no Redis;
3. operações interativas têm prioridade sobre background;
4. 429 pausa/coordenada o tráfego do app, não somente uma request;
5. tela lê dados persistidos sempre que a informação não precisar ser estritamente em tempo real;
6. enriquecimentos caros são executados em background;
7. cada chamada é mensurável por app, seller, endpoint, origem e latência.

---

## 6. Plano de execução

### Fase 0 — Baseline e segurança

Antes de alterar comportamento:

- confirmar Preview automático da branch `homologacao-2` na Vercel;
- confirmar variáveis Preview apontando para os recursos corretos e evitar qualquer alteração involuntária de produção;
- mapear todas as chamadas ao Mercado Livre que não passam pelo `MLApiClient`;
- levantar volume de 429 e rotas lentas nos logs disponíveis;
- levantar métricas existentes de observabilidade;
- identificar frequência e gatilhos de `syncListings` e `syncHealth`;
- definir uma conta de teste controlada.

**Saída:** baseline reproduzível para comparar antes/depois.

### Fase 1 — Observabilidade do consumo ML

Adicionar contexto estruturado às chamadas:

- `app_id/client_id` lógico;
- `owner_id`;
- `ml_user_id/seller`;
- família de endpoint;
- método HTTP;
- prioridade;
- origem (`interactive`, `sync`, `health`, `robot`, `cron` etc.);
- status HTTP;
- duração;
- tempo esperando limiter/fila;
- retry count;
- ocorrência de 429;
- cache hit/miss quando aplicável.

**Critério de aceite:** conseguir responder “quem chamou o quê, quantas vezes, quanto demorou e quantos 429 gerou?”.

### Fase 2 — Rate limiter global Redis

Substituir o controle exclusivamente em memória por coordenação compartilhada.

Requisitos:

- chave global por aplicação/Client ID;
- limites configuráveis por ambiente;
- compatível com múltiplas instâncias;
- fail-safe definido para indisponibilidade do Redis;
- métricas de espera e throughput;
- sem quebrar a interface atual do `MLApiClient` durante a primeira migração.

**Critério de aceite:** duas ou mais instâncias respeitam o mesmo orçamento agregado.

### Fase 3 — Tratamento global de 429

Implementar comportamento coordenado:

```text
429
 ↓
ler Retry-After quando disponível
 ↓
registrar cooldown global no Redis
 ↓
novas chamadas respeitam cooldown
 ↓
backoff + jitter
 ↓
retomada gradual
```

Evitar retry sincronizado em massa.

**Critério de aceite:** um pico de 429 não gera imediatamente outro pico de retries.

### Fase 4 — Prioridades

Classificação inicial:

**P1 — escrita interativa**
- editar anúncio;
- alterar preço;
- publicar/duplicar anúncio;
- ações explicitamente iniciadas pelo usuário.

**P2 — leitura interativa**
- consultas necessárias para a tela atual;
- detalhes solicitados pelo usuário.

**P3 — sincronização**
- `syncListings`;
- atualização periódica de dados.

**P4 — enriquecimento/background**
- saúde;
- performance;
- purchase experience;
- robôs/auditorias que não precisam bloquear usuário.

**Critério de aceite:** carga de background não impede P1/P2 de avançar dentro do orçamento disponível.

### Fase 5 — Redução de fan-out

Primeiro alvo: preços promocionais.

Investigar e implementar, conforme segurança funcional:

- evitar `/items/{id}/prices` quando o dado não for necessário;
- TTL/cache de preço promocional;
- atualização incremental;
- não consultar novamente itens que não mudaram dentro da janela definida;
- verificar alternativas/batches suportados pela API antes de trocar contrato;
- impedir `Promise.all` massivo de criar pressão desnecessária no gateway.

Segundo alvo: saúde/performance.

- TTL maior;
- execução somente para itens elegíveis;
- incrementalidade;
- jobs distribuídos e deduplicados;
- não recalcular saúde a cada carregamento de tela.

**Critério de aceite:** redução mensurável de requests ML por sincronização sem perda dos dados exigidos pelo produto.

### Fase 6 — Caminho rápido para o frontend

Garantir que telas principais priorizem:

```text
Frontend -> Backend -> Supabase/cache -> resposta
                         ↓
                   atualização assíncrona
                         ↓
                    Mercado Livre
```

Não usar como padrão:

```text
Frontend -> Backend -> muitas requests Mercado Livre -> resposta
```

Quando a informação precisar ser live, isso será explícito e isolado.

**Critério de aceite:** abrir/recarregar uma tela não dispara sincronização pesada desnecessariamente.

### Fase 7 — Validação em homologação-2

Executar cenários:

1. conta pequena;
2. conta com centenas de anúncios;
3. duas contas sincronizando juntas;
4. sincronização enquanto usuário edita/preço/publica;
5. simulação/controlada de 429;
6. Redis indisponível;
7. retry e cooldown;
8. health jobs em background;
9. refresh/reabertura das principais telas.

Comparar antes/depois:

- requests ML por sync;
- 429;
- retries;
- p50/p95/p99 de chamadas externas;
- tempo de sync;
- tempo percebido das telas;
- queue wait;
- falhas de operações interativas.

---

## 7. O que NÃO entra automaticamente nesta sprint

### Multi-app / vários Client IDs

Não será usado como primeira correção. Só será desenhado/implementado após medir o consumo com o gateway estabilizado e reduzir chamadas desnecessárias.

Se ainda necessário, a fase posterior usará sharding permanente seller -> app, preservando coerência entre token e aplicação.

### Merge em main

Explicitamente fora do fluxo automático. A sprint termina em homologação/Preview. Produção depende da autorização textual **“Suba para main”**.

---

## 8. Riscos e cuidados

### Redis virar ponto de falha

Precisamos definir comportamento de fail-safe. Não podemos simplesmente liberar tráfego ilimitado se Redis cair.

### Limiter global piorar latência

Se apenas adicionarmos fila sem reduzir fan-out, os 429 podem cair mas o painel pode continuar lento. Por isso Fase 5 e Fase 6 fazem parte da mesma sprint.

### Background em serverless

O código atual possui fallback que chama `syncHealth()` em background no próprio processo quando a fila está indisponível. Em serverless isso é frágil. Devemos preferir job durável.

### Cache incorreto

Preço, frete, comissão e informações operacionais possuem requisitos diferentes de atualidade. TTL será definido por domínio; não haverá um TTL genérico para tudo.

### Concorrência entre desenvolvedores

A branch `homologacao-2` foi criada a partir da `main` para isolar esta sprint da branch `homologacao` usada pelo outro desenvolvimento. Antes de qualquer promoção futura, será necessário revisar divergências e conflitos.

---

## 9. Critério de pronto da sprint

A sprint será considerada tecnicamente pronta em `homologacao-2` quando:

- [ ] chamadas ML relevantes estiverem centralizadas/identificadas;
- [ ] rate limit global estiver coordenado entre instâncias;
- [ ] 429 gerar cooldown coordenado e retry com jitter;
- [ ] prioridades P1-P4 estiverem aplicadas aos principais fluxos;
- [ ] sincronização tiver redução mensurável de fan-out;
- [ ] saúde/performance não bloquear fluxo principal;
- [ ] telas principais não dependerem de sync pesada para renderizar dados já persistidos;
- [ ] observabilidade mostrar consumo, 429, retries, latência e origem;
- [ ] testes em Preview `homologacao-2` passarem;
- [ ] não houver alteração em `main`.

---

## 10. Sequência de commits planejada

1. `docs: baseline e plano da sprint de estabilidade`
2. `feat(observability): enrich ML API telemetry`
3. `feat(rate-limit): add distributed Redis limiter`
4. `fix(rate-limit): coordinate 429 cooldown and jitter`
5. `feat(rate-limit): add request priorities`
6. `perf(sync): reduce pricing fan-out`
7. `perf(health): deduplicate and defer enrichment jobs`
8. `perf(ui): keep heavy sync outside critical render path`
9. `test: add rate-limit and concurrency scenarios`
10. `docs: record before-after results`

A ordem pode ser ajustada após o baseline, mas qualquer mudança de escopo deve ser registrada neste documento.

---

## 11. Próxima ação

Começar pela **Fase 0 — Baseline e segurança**, sem alterar comportamento funcional. O primeiro relatório técnico deve listar:

- todas as origens de chamadas ao Mercado Livre;
- quais passam e quais não passam pelo `MLApiClient`;
- gatilhos de sincronização;
- chamadas por fluxo;
- rotas/telas críticas;
- evidências de 429 e lentidão;
- dependências Redis/BullMQ atuais;
- riscos de Preview compartilhar recursos de produção.

Somente depois desse baseline iniciaremos a alteração do rate limiter.