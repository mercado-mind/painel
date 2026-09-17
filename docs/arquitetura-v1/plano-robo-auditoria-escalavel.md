# Plano de ação — robô de auditoria escalável

## Estado da implementação

- [x] Remover o card de alertas do robô da visão geral do cliente.
- [x] Parar consultas e gravações novas em `ml_robot_alerts`.
- [x] Criar testes de caracterização do dispatcher, inventário auditado e deduplicação atual.
- [x] Preparar e aplicar no desenvolvimento as colunas aditivas de execução e checkpoint.
- [x] Criar no desenvolvimento a outbox backend-only do ClickUp, com RLS e sem acesso de cliente.
- [x] Criar os serviços de persistência para execuções, checkpoints e outbox.
- [x] Implementar claims atômicos com `FOR UPDATE SKIP LOCKED` para auditoria e outbox.
- [x] Isolar o fluxo novo atrás de `ML_SCALABLE_AUDIT_ENABLED` desligada por padrão.
- [ ] Implementar o worker de auditoria por rodadas atrás de feature flag (piloto manual de Health pronto; diagnóstico completo ainda pendente).
- [ ] Implementar o worker ClickUp com rate limit global.
- [ ] Separar o worker de sincronização.
- [ ] Configurar e validar os serviços no Railway de homologação.
- [ ] Fazer rollout gradual em produção.

## 1. Objetivo

Transformar a auditoria de contas do Mercado Livre em um processamento persistente, retomável e escalável no Railway, sem bloquear a API do painel e sem depender de runners longos do GitHub Actions.

O desenho também separa a sincronização de anúncios e a comunicação com o ClickUp em serviços próprios.

## 2. Resultado esperado

```text
Railway / production
├── painel-api
├── worker-listings-sync
├── worker-ml-audit
├── worker-clickup
└── redis

Supabase
├── fonte permanente dos anúncios
├── execuções e checkpoints da auditoria
├── resultados da auditoria
└── outbox de comandos para o ClickUp
```

Responsabilidades:

- `painel-api`: atende o painel, recebe webhooks e somente enfileira trabalhos.
- `worker-listings-sync`: sincroniza anúncios do Mercado Livre com o banco.
- `worker-ml-audit`: audita anúncios em blocos, com no máximo um bloco ativo por cliente.
- `worker-clickup`: entrega comandos ao ClickUp com limite global, retry e idempotência.
- `redis`: mantém as filas e os locks transitórios do BullMQ.
- `supabase`: mantém estado permanente, checkpoints e resultados.

Todos ficam no mesmo ambiente `production`. Não será criado `production 2`.

## 3. Diagnóstico do fluxo atual

O fluxo atual possui quatro limitações principais:

1. O GitHub Action sobe dois workers temporários e aguarda toda a auditoria terminar.
2. `checkGeneralMetadata` enfileira de uma vez todos os lotes de performance do cliente.
3. Os lotes usam a mesma trava `process-client-{ownerId}`; jobs do mesmo cliente competem, falham e voltam por retry.
4. A auditoria chama o ClickUp no caminho principal. Respostas `429` seguram o processamento do Mercado Livre.

O cliente de 2.166 anúncios produziria aproximadamente 44 lotes de 50 no modelo atual. A solução nova não terá regra especial por tamanho de cliente.

## 4. Modelo de filas

### 4.1 Fila de execuções de auditoria

Fila: `ml-audit-runs-v1`

Um job representa uma execução semanal ou manual. Ele identifica as contas elegíveis e cria registros permanentes no Supabase.

### 4.2 Fila de clientes

Fila: `ml-audit-clients-v1`

Um job representa a próxima rodada de um cliente, e não a conta inteira. Cada rodada processa no máximo:

- 200 anúncios; ou
- 10 minutos;

o que ocorrer primeiro.

Ao final da rodada:

1. grava o checkpoint;
2. marca os anúncios concluídos;
3. se ainda houver anúncios, recoloca o cliente no final da fila;
4. libera a vaga para outro cliente.

O `jobId` deve conter `run_id`, `owner_id` e o número da rodada. Um lock distribuído impede duas rodadas simultâneas do mesmo cliente.

### 4.3 Fila de sincronização

Fila existente: `listing-sync-v2-queue`

Será consumida exclusivamente por `worker-listings-sync`. A API continuará criando os mesmos jobs, mas deixará de consumir essa fila no worker geral.

A sincronização completa deve continuar paginada e capaz de trabalhar com mais de 1.000 anúncios. Ao finalizar, ela registra `last_synced_at`, quantidade descoberta e quantidade persistida.

### 4.4 Fila de saída do ClickUp

Fila: `clickup-outbox-v1`

A auditoria não chamará mais o ClickUp diretamente. Ela gravará o diagnóstico no banco e produzirá um comando idempotente, por exemplo:

```text
ensure_task(owner_id, item_id, issue_type, issue_version)
```

O worker do ClickUp terá inicialmente concorrência `1`, limite global de chamadas e suporte a `Retry-After`.

## 5. Persistência e migrations

Reutilizar as tabelas atuais sempre que a responsabilidade for compatível. Não serão criadas `ml_audit_runs` nem `ml_audit_client_runs`.

### `ml_robot_daily_runs`

Reutilizar para controlar a execução global semanal, diária leve ou manual. Adicionar apenas os campos necessários:

- `run_id` ou uma chave equivalente que aceite mais de uma execução por data;
- `run_type`: `weekly`, `new_items`, `manual`;
- `scheduled_for`;
- contadores de clientes e anúncios;
- `error_summary`;
- `metadata` em `jsonb` para estatísticas não usadas em filtros.

Os campos atuais de status, início, heartbeat, conclusão e erro permanecem sendo usados.

### `ml_sync_jobs`

Continuar usando para progresso, retomada e erros da sincronização de anúncios. Não misturar auditoria nessa tabela.

### `ml_listings`

Usar cada anúncio como checkpoint da auditoria, adicionando somente o que ainda não existir:

- `health_last_checked_at`;
- `health_check_status`;
- `health_check_version`;
- `health_check_error`;
- `health_check_attempts`;
- `next_health_check_at`;
- `last_audit_run_id`.

O progresso de um cliente será calculado pelos anúncios ligados ao `last_audit_run_id`, evitando uma tabela exclusiva de progresso por cliente. `last_synced_at` continua representando sincronização; `health_last_checked_at` representa auditoria.

### `ml_robot_tasks`

Continuar usando exclusivamente para deduplicação e acompanhamento das tarefas que o robô envia ao ClickUp. Ela não será usada como checkpoint de anúncios sem problema.

### `ml_robot_alerts`

O robô deixa de inserir e atualizar esta tabela. Ela fica temporariamente como legado para não exigir remoção destrutiva durante a implantação. Depois de confirmar que nenhum consumidor depende dela, poderá ser arquivada ou removida em uma migration separada.

### `clickup_command_outbox`

- `id`
- chave idempotente única
- `owner_id`
- `item_id`
- `command_type`
- `payload`
- `status`
- `attempts`
- `next_attempt_at`
- `last_error`
- timestamps

O Redis não será a única cópia de nenhum resultado importante.

Portanto, a única tabela nova prevista é `clickup_command_outbox`, pois comandos pendentes, tentativas, idempotência e dead-letter não pertencem semanticamente às tabelas existentes.

## 6. Seleção dos anúncios

### Auditoria semanal completa

- Executar todo domingo.
- Selecionar clientes ativos com robô ativo.
- Auditar anúncios ativos.
- Ordenar por `health_last_checked_at ASC NULLS FIRST`.

### Rotina diária leve

- Auditar anúncios ativos com `health_last_checked_at IS NULL`.
- Retomar itens com falha e `next_health_check_at <= now()`.
- Reavaliar pendências abertas que exigem acompanhamento.
- Não repetir a varredura completa.

### Outras situações

- Pausados e inativos: rotina quinzenal ou mensal separada.
- Fechados e excluídos: não entram na auditoria normal.
- Uma nova conta entra automaticamente porque a seleção vem do banco, sem configuração ou alteração de código.

## 7. Concorrência e justiça da fila

Configuração inicial:

```env
ML_AUDIT_CLIENT_CONCURRENCY=3
ML_AUDIT_ROUND_SIZE=200
ML_AUDIT_ROUND_MAX_SECONDS=600
ML_AUDIT_ITEM_CONCURRENCY=3
CLICKUP_WORKER_CONCURRENCY=1
```

Regras:

- Até três clientes podem estar em processamento.
- Somente uma rodada por cliente pode estar ativa.
- Um cliente grande volta ao final da fila após cada rodada.
- Jobs são retomáveis após deploy, reinício ou falha.
- Alterar capacidade não exige mudar código.

Para 2.166 anúncios, o cliente terá aproximadamente 11 rodadas de 200, intercaladas com os demais clientes.

## 8. Controle dos `429` do ClickUp

Implementar no cliente HTTP do ClickUp:

1. limitador global compartilhado pelo worker;
2. leitura do header `Retry-After`;
3. backoff exponencial com jitter;
4. pausa global da fila enquanto o limite estiver ativo;
5. cache de folders, lists, membros e custom fields;
6. comparação antes da escrita;
7. agrupamento de comandos repetidos;
8. chave idempotente para impedir tarefas duplicadas;
9. dead-letter lógico no Supabase após o limite de tentativas.

Webhooks recebidos do ClickUp continuam em fila própria. A outbox nova controla escritas produzidas pelo robô.

## 9. Agendamento

### Etapa de transição

O GitHub Action semanal chama apenas um endpoint interno autenticado ou executa somente o dispatcher. Ele termina após criar a execução e os jobs de clientes.

### Estado final

O Railway executa os workers persistentemente. O agendamento semanal pode ficar no Railway ou em Supabase Cron. O GitHub Action deixa de executar workers longos.

Agendamentos propostos:

- domingo, 03:17 BRT: auditoria completa;
- diariamente, 03:47 BRT: novos anúncios, falhas e pendências;
- sincronização: permanece independente e acionável pelo painel;
- ClickUp: consumo contínuo da outbox.

## 10. Serviços no Railway

Criar os serviços no mesmo projeto e ambiente de produção, inicialmente a partir do mesmo repositório:

| Serviço | Comando | Réplicas iniciais |
|---|---|---:|
| `painel-api` | comando atual da API | 1 |
| `worker-listings-sync` | `npm run worker:listings:prod` | 1 |
| `worker-ml-audit` | `npm run worker:audit:prod` | 1 |
| `worker-clickup` | `npm run worker:clickup:prod` | 1 |

Os serviços compartilham as referências de variáveis, mas possuem CPU, memória, logs, health check e deploy independentes.

## 11. Observabilidade obrigatória

Registrar por execução e por cliente:

- tempo total e tempo por rodada;
- anúncios encontrados, processados, ignorados e com erro;
- posição/checkpoint atual;
- requisições Mercado Livre por endpoint;
- respostas `429` por integração;
- tamanho e idade das filas;
- comandos ClickUp aguardando, entregues e mortos;
- heartbeat dos workers;
- motivo de encerramento e retomada.

Alertas mínimos:

- nenhum heartbeat do worker por 5 minutos;
- execução semanal não iniciada;
- execução semanal ainda ativa após a janela definida;
- outbox ClickUp acumulada por mais de 30 minutos;
- crescimento de falhas ou `429`.

## 12. Ordem de implementação

### Fase 0 — testes de caracterização

- Cobrir o dispatcher, locks, criação de lotes e deduplicação atuais.
- Fixar por teste quais diagnósticos e tarefas o robô produz hoje.
- Não alterar comportamento de negócio nesta fase.

### Fase 1 — banco e modelo de execução

- Criar migrations aditivas para `ml_robot_daily_runs`, `ml_listings` e a ClickUp outbox.
- Criar repositórios/serviços para checkpoints e heartbeats.
- Criar consultas de seleção paginadas e determinísticas.

### Fase 2 — novo worker de auditoria

- Criar entrypoint exclusivo `auditWorker.ts`.
- Implementar rodada limitada e reentrada no fim da fila.
- Implementar lock renovável por cliente.
- Marcar individualmente sucesso e falha dos anúncios.
- Manter a lógica de diagnóstico existente, evitando reescrevê-la.

#### Piloto local da fase 2

O `auditWorker.ts` consome a fila isolada `ml-audit-clients-v1` por rodadas de até
200 itens ou 10 minutos. O disparo `auditPilot.ts` é exclusivamente manual:
requer `ML_SCALABLE_AUDIT_ENABLED=true` e `ML_SCALABLE_AUDIT_PILOT_OWNER_ID`
com o UUID de um cliente de desenvolvimento. Não habilitar a flag no serviço
principal, nem apontar esse piloto para produção.

Nesta validação, o worker atualiza somente o cache de Health e os checkpoints.
Ele **não** executa ainda todos os diagnósticos do robô antigo e **não** cria
tarefas ClickUp. O piloto não substitui a auditoria atual. Antes do corte,
comparar os diagnósticos completos e integrar a outbox.

Piloto DEV de 16/09/2026, João (`ec34070c-045d-4de8-b71d-d8b14b5607dd`),
execução `68b9648d-8902-4209-b560-4ab23960affb`: 24 anúncios elegíveis,
19 Health concluídos, 5 inelegíveis porque o endpoint de performance do ML
respondeu `Entity not calculated: Only status active is supported`, e 6 anúncios
de catálogo fora da contagem. Nenhum checkpoint ficou em `processing`, nenhuma
falha definitiva e nenhum comando ClickUp foi criado. Os cinco anúncios continuam
marcados como ativos no banco; a sincronização de anúncios deve corrigir essa
divergência em etapa separada. O worker temporário foi encerrado após o teste.

Testes adicionais locais: simulação de `429` confirma uma única chamada antes da
pausa e o respeito ao `Retry-After` (limitado a 15 minutos); cliente simulado com
201 anúncios processa 200 e volta para a fila; interrupção após um checkpoint
concluído recupera o item em `processing` sem repetir o anúncio já concluído.
O lock renovável foi testado no Redis com chave temporária exclusiva: aquisição
paralela bloqueada, token incorreto incapaz de liberar e nova aquisição após
liberação válida. A consulta final no DEV manteve a execução do João em
`completed`, com zero itens `processing` e zero comandos na outbox.

Teste somente leitura em produção, Prado Náutica
(`8e8d6e0d-fb3d-4fab-82c8-e618cc917af6`): 2.166 anúncios paginados
em 500/500/500/500/166 sem IDs duplicados; 1.458 ativos não catálogo
elegíveis ao Health (7 rodadas de 200 + 1 de 58), 403 ativos de catálogo,
278 pausados não catálogo, 22 pausados de catálogo e 5 fechados não catálogo.
Nenhum worker, migration ou escrita foi executado em produção. A estrutura
de checkpoints e de runs do novo worker ainda não está disponível lá.

Correção local após esse teste: `excludeCatalog` só atualiza anúncios de
catálogo cujo `last_audit_run_id` é nulo ou difere da execução atual. Assim,
uma reentrada na fila não regrava os mesmos 403 anúncios em cada rodada.
No DEV, a consulta equivalente encontrou 0 anúncios a atualizar na repetição
do run do João e 6 em um run novo; a sintaxe PostgREST foi validada por SELECT.

Avanço da fase 2 em 16/09/2026: qualidade e experiência passaram a ser
classificadas pelo worker novo com as mesmas cinco variáveis e os mesmos
limiares configurados por conta no robô legado. O modo sombra usa cache Redis
isolado por `run_id`, não cria tarefas e não escreve no ClickUp. O cache normal
continua exigindo performance e experiência completas; se apenas a experiência
estiver indisponível, o modo sombra ainda consegue comparar qualidade sem
marcar o snapshot parcial como fresco.

Validação integrada no DEV com João, run
`968a5dec-783b-4ff8-82e0-bb4bf9e1298b`: 24 ativos não catálogo avaliados,
19 concluídos, 5 marcados inelegíveis pela resposta atual do Mercado Livre,
zero falhas, zero respostas parciais, zero ocorrências de qualidade e duas de
experiência. A execução terminou `completed`, em uma rodada, com
`clickupEnabled=false`. O build e os 96 testes operacionais passaram; o worker
temporário foi encerrado ao final.

Segundo avanço da fase 2 em 16/09/2026: moderações, competição, categoria
divergente, FULL e divergência de preço foram separados em uma etapa única por
conta e execução. Ela preserva os recortes do legado, inclui a tag ativa
`poor_quality_thumbnail`, propaga `429` para o reagendamento e grava apenas o
resultado sombra no metadado do run. Não há comandos na outbox nem ClickUp.

Piloto integrado no DEV com João, run
`7d117c87-6ba6-473f-b783-da03ee5e5760`: execução `completed`, 24 anúncios de
Health avaliados, 19 concluídos, 5 inelegíveis, zero falhas, 0 qualidade,
2 experiência, 0 moderações, 0 competição, 10 categorias divergentes,
3 itens FULL com Health abaixo de 30% e 27 divergências de preço. O build e
98 testes passaram; o worker temporário foi encerrado. Esses números ainda são
somente para comparação e não geraram tarefas.

Anúncios que já são de catálogo são excluídos do Health com checkpoint
`skipped`, sem repetir a escrita a cada rodada. A análise de elegibilidade para
migração ao catálogo continua sendo um diagnóstico separado. O próximo passo é
comparar os resultados sombra com o
legado e definir a emissão idempotente para a outbox antes de ativar o ClickUp.

Terceiro avanço da fase 2 em 16/09/2026: os diagnósticos sombra agora são
projetados nos mesmos tipos de tarefa usados pelo legado e transformados em uma
prévia de comandos com chave idempotente por conta, anúncio, tipo e versão.
A prévia fica em `metadata.outboxPreview` com `enabled=false`; nenhuma linha é
inserida na outbox. O run DEV `a2ed369a-ddb9-49f3-8a43-6faaa7548037` terminou
`completed` e projetou 42 comandos: 27 de preço, 10 de categoria, 3 de FULL e
2 de experiência. A consulta posterior confirmou zero comandos criados na
outbox desde o início do run. A comparação registrada é de equivalência das
regras extraídas do legado, sem executar o legado com seus efeitos no ClickUp.
Build e 100 testes passaram.

Quarto avanço da fase 2 em 16/09/2026: a gravação da prévia na outbox foi
habilitada apenas quando `ML_AUDIT_OUTBOX_WRITE_ENABLED=true` e o projeto
Supabase é exatamente o DEV `xixiqxoxrhgmwarczrfb`. Produção permanece
bloqueada mesmo com a flag ligada. Os comandos usam o tipo isolado
`PREVIEW_AUDIT_TASK`, payload `previewOnly=true` e
`clickupDeliveryEnabled=false`; nenhum consumidor ClickUp foi ativado.

O run DEV `3173b647-6745-445b-9aee-df6f79647a85` concluiu e gravou 42 comandos
`pending`. A emissão foi alterada de 42 inserts seguidos de 42 selects para um
único upsert em lote. O mesmo lote foi reenviado: a contagem permaneceu em 42,
confirmando a idempotência no banco. Build e 101 testes passaram, e o worker
temporário foi encerrado.

Quinto avanço da fase 2 em 17/09/2026: criado o consumidor de outbox em modo
estritamente simulado. A função SQL `claim_clickup_preview_outbox_commands`
faz claim atômico com `FOR UPDATE SKIP LOCKED` e filtra exclusivamente
`PREVIEW_AUDIT_TASK`; execução foi revogada de `public`, `anon` e
`authenticated` e concedida somente a `service_role`. O processo só inicia com
`ML_CLICKUP_OUTBOX_SIMULATION_ENABLED=true` e no projeto DEV.

Os 42 comandos foram consumidos em lotes 20/20/2, sem falhas e sem importar ou
chamar o serviço do ClickUp. Foi criado o estado específico `simulated`, para
não confundir teste com entrega real. A verificação final encontrou 42 registros
`simulated` e confirmou `clickupRequestSent=false` em todos. Build e 104 testes
passaram; o worker temporário foi encerrado. As migrations foram aplicadas
somente no banco de desenvolvimento. Os advisors não apontaram problema novo
na função; os avisos retornados pertencem ao esquema legado e ficam fora deste
passo.

Sexto avanço da fase 2 em 17/09/2026: o consumidor real da outbox foi preparado,
mas não ativado. Ele exige simultaneamente
`ML_CLICKUP_OUTBOX_PILOT_DELIVERY_ENABLED=true`, projeto Supabase DEV e um UUID
em `ML_CLICKUP_OUTBOX_PILOT_OWNER_ID`. Sem essas três condições, encerra antes
de carregar Redis ou qualquer módulo de entrega.

O claim SQL real filtra `UPSERT_AUDIT_TASK`, restringe ao `owner_id` piloto,
retira apenas um comando por vez com `FOR UPDATE SKIP LOCKED` e só pode ser
executado por `service_role`. O entregador valida novamente tipo, proprietário
e contrato do payload; resolve a lista Demandas Gerais pelo cache de pastas,
usa `clickup_tasks` para deduplicar pai/subtarefa, respeita a soneca de sete dias
de `ml_robot_tasks` e aplica retry com limite de cinco tentativas.

O worker foi iniciado no DEV com João apenas quando havia zero comandos reais;
permaneceu ocioso e foi encerrado. A consulta final confirmou zero
`UPSERT_AUDIT_TASK`, `anon` e `authenticated` sem permissão na função e
`service_role` com permissão. Build e 107 testes passaram. Os advisors foram
executados após a DDL e não apontaram alerta novo causado por este claim; os
avisos existentes são do esquema legado. Nenhuma request ou tarefa ClickUp foi
criada neste passo.

Canário real em DEV em 17/09/2026: após pré-checagem da conta João
(`ec34070c-045d-4de8-b71d-d8b14b5607dd`), foi emitido exatamente um comando
`UPSERT_AUDIT_TASK` para `MLB3800701133`, tipo
`PURCHASE_EXPERIENCE_ISSUE`. O consumidor criou no ClickUp o pai
`86akkea5h` (`[ROBÔ] Problemas de Experiência de Compra`) e a subtarefa
`86akkea6v` (`MLB: MLB3800701133`) na lista `901314734176`, ambos em
`demanda stand by`. O vínculo foi persistido em `ml_robot_tasks` e em
`clickup_tasks`.

O comando `d54d9aab-c0ac-4864-831c-f4851174054b` terminou `delivered`, sem
retry ou erro. A consulta direta ao ClickUp confirmou que a subtarefa aponta
para o pai correto. O mesmo comando foi emitido novamente com a mesma chave:
retornou o mesmo ID, permaneceu `delivered` e a contagem ficou em um, provando
a idempotência da emissão. O worker foi encerrado e as flags não foram
persistidas; nenhum outro cliente, anúncio ou diagnóstico foi liberado.
O fluxo legado de metadados ainda limita a descoberta a 1.000 IDs por filtro;
essa limitação não deve ser copiada para o novo fluxo.

Teste operacional de deduplicação em DEV em 17/09/2026: foi emitida uma
segunda versão do comando para o mesmo cliente, anúncio e diagnóstico
(`5a9ff25c-8e49-408b-b75f-6e783e7f52e0`, versão
`canary-2026-09-17-v2-dedup`). O consumidor processou o comando como
`delivered`, com zero retries e sem erro, e não registrou chamada de criação
ao ClickUp. A verificação final manteve exatamente um pai aberto
(`86akkea5h`) e uma subtarefa aberta (`86akkea6v`) para esse grupo. Portanto,
a deduplicação operacional reutilizou a tarefa existente mesmo quando a
outbox recebeu uma nova chave de idempotência. O worker foi encerrado e as
flags do piloto não foram persistidas.

Lote controlado em DEV em 17/09/2026: foram processados, exclusivamente para
João, três diagnósticos distintos: `PRICE_DIVERGENCE` no
`MLB5829778998`, `INCORRECT_CATEGORY` no `MLB5281186838` e
`FULL_INVENTORY_LOW_HEALTH` no `MLB5023705370`. Os três comandos terminaram
`delivered`, com zero retries e zero erros. Preço divergente criou um pai e
um filho novos; categoria divergente e estoque FULL reutilizaram estruturas
abertas existentes.

Os mesmos três diagnósticos foram emitidos novamente com novas chaves de
idempotência. Todos terminaram `delivered`, sem nenhuma chamada de criação
ao ClickUp. As contagens permaneceram em um filho no pai de preço, um filho
no pai de categoria e quatro filhos no pai de estoque FULL. Os quatro filhos
FULL já existiam antes deste lote e constituem passivo legado; o consumidor
novo não criou outra duplicata. Antes de ampliar o piloto, esse passivo deve
ser inventariado e a escolha entre os duplicados precisa ser determinística.
O worker foi encerrado e as flags temporárias não foram persistidas.

Seleção canônica implementada em 17/09/2026: quando há mais de uma tarefa
aberta com o mesmo pai e MLB, o consumidor escolhe sempre a mais antiga por
`date_created`, usando o ID como desempate estável. O vínculo em
`ml_robot_tasks` é criado ou reparado para apontar à tarefa canônica. As
demais duplicatas não são alteradas, encerradas ou excluídas. Build e 110
testes passaram.

A prova real no grupo FULL do João encontrou quatro subtarefas abertas do
`MLB5023705370`, escolheu corretamente a mais antiga (`86ak852bc`), reparou o
rastreamento e concluiu o comando sem retry, erro ou nova criação. O
inventário somente leitura da lista do João encontrou 11 grupos duplicados,
65 tarefas abertas nesses grupos e 54 tarefas excedentes legadas. O fluxo
novo passa a conviver deterministicamente com esse passivo sem ampliá-lo; a
limpeza das tarefas antigas permanece fora de escopo e exige decisão humana.

Pré-checagem do segundo piloto em 17/09/2026: o banco DEV não possui outro
cliente elegível completo. O único registro ativo fora do João está sem nome,
sem `list_id` do ClickUp e sem diagnósticos simulados. O piloto não foi
liberado para evitar criação em destino incorreto. É necessário cadastrar ou
indicar um segundo cliente DEV válido antes de ampliar a entrega real.

Segundo piloto identificado manualmente em 17/09/2026: Sirlei
(`f6c49f47-8654-4ca2-adda-5bb46606689a`) estava vinculada por
`linked_owner_id`, motivo pelo qual a seleção inicial baseada apenas em
`user_id` não a encontrou. A conta DEV foi validada com plano Gestão, robô
ativo, pasta ClickUp `90139231219` e lista Demandas Gerais `901314734171`.

A auditoria shadow da Sirlei avaliou 121 anúncios: 117 concluídos, quatro
inelegíveis e zero falhas finais. Foram gerados 79 previews, sem entrega ao
ClickUp: 31 preços divergentes, 25 problemas de experiência, 12 FULL, seis
catálogo, quatro qualidade e uma categoria. Um HTTP 400 permanente revelou
que erros determinísticos por item ainda eram reagendados; a classificação
foi corrigida para encerrar 400/404 como inelegíveis, mantendo retry somente
para falhas transitórias. Build e 113 testes passaram.

O lote real controlado da Sirlei usou três tipos: `COMPETITION` no
`MLB4198434885`, `INCORRECT_CATEGORY` no `MLB4906958445` e
`QUALITY_UP_PRICE` no `MLB4013629857`. Catálogo e qualidade reutilizaram
tarefas abertas; categoria criou exatamente a subtarefa `86akkrqka` no pai
`86akc1d5k`. Os três comandos terminaram `delivered`, com zero retries e zero
erros. Uma segunda emissão com novas chaves também terminou `delivered`, sem
chamadas de criação, preservando exatamente um filho aberto em cada grupo.
Os workers temporários foram encerrados e nenhuma flag foi persistida.

Investigação paralela do onboarding de produção: a leitura direta da lista
da Usedez confirmou 17 tarefas criadas, mas o fluxo ainda não havia chegado ao
Google Sheets. Faltavam seis tarefas previstas pelo código e todos os
checkpoints das planilhas estavam vazios. A causa do `429` era o fan-out do
onboarding no ClickUp: a lista inteira era consultada novamente antes de cada
tarefa. O fluxo local foi alterado para fazer uma leitura única, reutilizar os
checkpoints persistidos, manter cache na execução, espaçar mutações e honrar
`Retry-After` com jitter. Build e 112 testes passaram. Nenhum cadastro de
produção foi reexecutado e a correção ainda depende de deploy.

### Fase 3 — worker do ClickUp

- Fazer a auditoria gravar comandos na outbox.
- Criar entrypoint `clickupWorker.ts`.
- Implementar limitação global, `Retry-After`, jitter e idempotência.
- Manter o fluxo antigo atrás de feature flag durante a validação.

### Fase 4 — separar sincronização

- Criar entrypoint `listingSyncWorker.ts` consumindo somente `listing-sync-v2-queue`.
- Retirar essa fila do worker geral depois da validação.
- Testar conta acima de 2.000 anúncios e retomada após interrupção.

### Fase 5 — Railway homologação

- Criar os três serviços de worker em homologação.
- Usar concorrência de um cliente inicialmente.
- Rodar uma conta pequena, uma média e a conta de 2.166 anúncios.
- Interromper um worker propositalmente e validar retomada.
- Simular `429` e confirmar que a auditoria continua.

### Fase 6 — execução paralela controlada em produção

- Ativar o novo fluxo para uma conta piloto por feature flag.
- Executar o fluxo antigo em modo de comparação, sem duplicar tarefas ClickUp.
- Comparar diagnósticos, quantidades e duração.
- Expandir para 10%, 50% e 100% das contas.

### Fase 7 — troca definitiva

- Alterar o Action para somente disparar a auditoria semanal.
- Desativar os workers temporários do Action.
- Remover consumo das filas novas pelo worker geral.
- Manter rollback por feature flag durante pelo menos dois ciclos semanais.

## 13. Critérios de aceite

O novo fluxo somente será considerado pronto quando:

- nenhuma conta tiver dois blocos simultâneos;
- cliente grande não bloquear clientes menores;
- reinício do worker continuar do checkpoint;
- um anúncio concluído não for repetido dentro da mesma execução;
- `429` do ClickUp não falhar nem pausar a auditoria Mercado Livre;
- uma conta nova entrar sem mudança de código;
- a conta de 2.166 anúncios concluir integralmente;
- sincronização acima de 1.000 anúncios continuar correta;
- painel permanecer responsivo durante auditoria;
- execução e pendências puderem ser acompanhadas no banco e nos logs.

## 14. Rollback

- Todos os novos consumidores usam nomes de fila versionados.
- O fluxo novo fica protegido por feature flags.
- As migrations são aditivas; nenhuma coluna atual é removida.
- Em caso de falha, pausar os novos serviços e reativar temporariamente o Action atual.
- Comandos ainda não entregues ao ClickUp permanecem no Supabase para reprocessamento.

## 15. Decisões fechadas antes da execução

- Mesmo ambiente `production`, com serviços separados.
- Sincronização terá worker próprio.
- Auditoria completa será semanal.
- Haverá uma rotina diária leve para novos anúncios e retomadas.
- Processamento será justo por rodadas, e não um worker preso até terminar toda a conta.
- ClickUp será desacoplado da auditoria.
- Supabase será a fonte permanente dos checkpoints.
- Implantação será gradual, sem troca direta em produção.
