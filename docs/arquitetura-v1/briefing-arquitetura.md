
Essa é a chave do clickup: 
[TOKEN REVOGADO/REMOVIDO DO DOCUMENTO]
Pode fazer você mesmo


Fica dando isso:

{"error":"invalid_client","error_description":"Invalid client_id","state":"oauth_s_6a90a25be66c81919e664105bc207d2b"}

Esse erro não está relacionado à sua chave pessoal. O que está falhando é o OAuth da integração do ClickUp no ChatGPT:

invalid_client / Invalid client_id

Ou seja, o conector está tentando autenticar via OAuth, mas o client_id usado pela integração não está sendo aceito pelo ClickUp. A própria documentação do ClickUp separa os dois métodos: token pessoal pk_... é usado diretamente no header da API; já integrações/MCP usam OAuth com client_id, client_secret e authorization code. 

Tem um ponto importante: a chave que você colou aqui deve ser revogada/regenerada agora, porque ela ficou exposta na conversa. No ClickUp: Settings → Apps → API Token → Regenerate. A documentação confirma que esses tokens pk_... são tokens pessoais e não expiram automaticamente. 

Para o conector oficial do ClickUp aqui, sua chave pessoal não resolve esse invalid_client; o MCP oficial aceita apenas OAuth, não API keys próprias. 

Então temos dois caminhos:

Tentar novamente o conector ClickUp quando o OAuth estiver funcionando — é o caminho mais simples dentro do ChatGPT.

Integrar ClickUp via API diretamente no nosso projeto/ambiente, usando um novo token pessoal armazenado em variável de ambiente, nunca no código nem no chat. Aí conseguimos criar as tarefas da sprint programaticamente. O ClickUp suporta isso oficialmente usando Authorization: {personal_token}. 

Como já estamos trabalhando com GitHub/Vercel/Supabase, eu escolheria o segundo caminho caso o OAuth continue quebrado: colocamos o novo token como secret seguro e usamos a API do ClickUp para localizar Mercado Mind TI → Sprint e criar todas as tarefas.


Faz isso via api mesmo 

Dá para fazer via API, mas encontrei uma barreira de segurança importante: o ambiente bloqueou quando tentei transmitir sua chave do ClickUp para o Supabase. Então eu não consigo pegar o token escrito no chat e gravá-lo automaticamente como secret.

O caminho seguro é você fazer uma única configuração manual no Supabase PAINEL MIND - DEV:

Abra Supabase → PAINEL MIND - DEV → Vault.

Crie um secret com o nome:
clickup_api_token

No valor, coloque um token novo do ClickUp. Recomendo regenerar o que você colocou aqui, porque ele ficou exposto na conversa.

Salve.

Depois disso, me diga apenas:

“Adicionei o token no Vault”

A partir daí eu consigo fazer o restante sem você montar nada:

Supabase Vault
      ↓
ClickUp API
      ↓
localizar Workspace
      ↓
Mercado Mind TI
      ↓
Lista Sprint
      ↓
criar tarefas e subtarefas
Eu mesmo localizo os IDs do Workspace/Space/Folder/List pela API e crio toda a sprint que definimos. A chave fica criptografada no Vault e não precisa aparecer novamente no chat, GitHub ou código.


Vamos deixar isso e voltar para o foco!

Eu quero pensar na estrutura primeiro, então para isso quero que comece a fazer uma varredura no painel, analisando os endpoints, para ver como esta funcionando o nosso painel! 
E como deveria ser o correto dele, monte o fluxograma correto que deveria ser feito

Imagem gerada: Infográfico Arquitetura do Painel Mind


Editar


Imagem gerada: Fluxograma e Relatório da Arquitetura Mind


Editar



Texto colado.txt
Documento
Vou te mandar o nosso observador


Sim. Antes do briefing eu faria uma última fase de descoberta, porque agora já temos informação suficiente para transformar a arquitetura em números e regras concretas.

O observador já prova que conseguimos reconstruir uma operação inteira usando request_id + source_route + endpoint + duration_ms + status_code. Por exemplo, /api/ml/metrics dispara Orders, Ads, Visits e Billing dentro da mesma operação; também mostra o limite explícito de Billing em 5 req/min e casos de local_rate_limited.

Eu fecharia estas descobertas antes de escrever o briefing final:

Mapa completo de todas as operações ML. Não somente endpoints, mas “ação de negócio → chamadas geradas”. Ex.: METRICS_LOAD → advertiser + campaigns + orders + billing + visits; LISTINGS_SYNC → search + details + prices + health. Isso vira nosso Operation Catalog.

Custo real por operação. Para cada request_id, calcular actual_requests, chamadas por endpoint, duração total, 429, timeout e quantidade de itens envolvidos. Assim descobrimos coisas como: “métricas de uma conta com X pedidos custa 27 chamadas”; “sync de 650 anúncios custa 900 chamadas”. Depois o Estimator nasce desses números.

Burst e concorrência reais. Não basta saber que foram 40 mil chamadas/dia. Precisamos descobrir quantas saem no mesmo segundo. O próprio observador mostra várias /orders/search praticamente simultâneas dentro do mesmo fluxo. Isso vai definir concurrency por endpoint e o hard limit do Gateway.

Limites reais por endpoint. Billing já revelou 5 requests/minute. Precisamos procurar respostas semelhantes em Moderations, Ads, Pricing, Performance etc. O Gateway deve ter uma matriz como billing=4/min, orders=X, prices=Y, e não um único limite global.

Chamadas inúteis ou impossíveis. Já apareceu, por exemplo, Advertising retornando 404 porque determinada conta não tem permissão para PADS. Isso não deveria continuar sendo consultado repetidamente para aquela conta; o sistema pode guardar a capacidade da conta e evitar a chamada. Esse mesmo raciocínio provavelmente explica parte dos 400/404 e precisa ser aplicado a Moderations.

Duplicidade e single-flight. Precisamos identificar situações como dois usuários/telas pedindo a mesma métrica para owner + período ao mesmo tempo. Nesse caso queremos 1 chamada real → N consumidores, não N consultas ao ML. Também vale mapear polling do frontend: o observador mostra repetição de /api/ml/sync-status, /api/ml/accounts, /api/auth/me etc.; mesmo quando isso não toca o ML, adiciona pressão sobre Vercel e banco.

Retry amplification e timeout real. Esse ponto é importante: existem registros em que uma tentativa individual fala em timeout de 5 segundos, mas a operação observada permanece dezenas ou até centenas de segundos devido à cadeia de tentativas/retries. Precisamos medir attempts, retry_delay, actual_total_duration e distinguir timeout externo de tempo total da operação. Isso influencia diretamente a decisão DIRECT vs BACKGROUND.

O que realmente precisa consultar o ML. Para cada rota, classificar LOCAL, DIRECT, BG_FAST, BG_HEAVY. Listings e Pricing normais já tendem a ser DB-first; precisamos achar todas as exceções em que abrimos uma tela e chamamos o ML sem necessidade.

Todos os caminhos que burlam o Gateway atual. No código precisamos finalizar a varredura por axios, fetch, SDK ou qualquer acesso direto a api.mercadolibre.com. A regra arquitetural final será: nenhuma saída ML fora do Gateway, seja Vercel, Railway, robô ou worker.

Capacidade por cliente e projeção de crescimento. Com o custo real das operações, conseguimos simular algo muito mais útil que “18.000/h”: 20 clientes, 50, 100 e 500 clientes; quantas sincronizações simultâneas podemos processar; tamanho esperado da fila; tempo de conclusão; quando precisaríamos aumentar workers ou quota.

O que eu gostaria de ter na mão antes do briefing
Eu fecharia quatro artefatos técnicos:

Artefato	O que responde
Operation Catalog	O que o Painel faz com o ML
Endpoint Policy Matrix	Quanto cada endpoint pode consumir
Execution Matrix	LOCAL / DIRECT / BG FAST / BG HEAVY
Capacity Model	Quanto a arquitetura suporta
Aí conseguimos escrever algo concreto como:

METRICS_REFRESH

Estimativa:
Orders      7 chamadas
Billing    12 chamadas
Ads         3 chamadas
Visits      1 chamada
────────────────────
Total      23 chamadas

Billing limit:
4/min operacional

Tempo mínimo esperado:
~3 min

requires_immediate_response:
false

priority:
P2

DECISÃO:
BACKGROUND_FAST

Executor:
Railway

Resultado:
Supabase snapshot

Frontend:
mostra snapshot existente
e atualiza quando terminar
E:

PRICE_UPDATE

Itens:
1

Estimativa:
1 request

Endpoint:
Prices

requires_immediate_response:
true

priority:
P1

DECISÃO:
DIRECT

Executor:
Vercel

Caminho:
Vercel → Gateway → ML
Aí o briefing deixa de dizer simplesmente “vamos colocar Railway, Redis e Gateway”.

Ele passa a dizer:

“Esta operação vai para Railway por estas métricas; esta fica síncrona por estas métricas; este endpoint recebe este limite porque observamos este comportamento; e esperamos esta capacidade com 100 clientes.”

Eu faria essa investigação agora, antes de começar qualquer implementação. O próximo passo mais produtivo seria cruzar código + observador e montar o primeiro Operation Catalog completo do Mercado Livre. A partir dele, praticamente todo o restante do briefing cai no lugar.



GitHub
 mercado-mind/painel.git
Pode se conectar, e navegue pela MAIN, para obter todas essas respostas.
NÃO ALTERE OU PUBLIQUE NADA!

Pode levar o tempo que for para analisar cada codigo. 

Concluí uma auditoria somente leitura da main, tomando como referência o HEAD atual 2f4844feeadd24aaf4fe0f79ff7852bfd9a905bb. Não criei branch, commit, arquivo, PR, issue, deploy nem alterei configuração alguma.

Eu não li arquivos irrelevantes ao problema — por exemplo, implementação interna de Canva ou ClickUp sem relação com ML —, mas percorri os caminhos críticos que envolvem Mercado Livre, Vercel, Redis, BullMQ, workers, GitHub Actions, observabilidade e os hooks do frontend que provocam essas operações. Com isso, já temos material suficiente para montar o briefing arquitetural com bastante precisão.

1. A conclusão principal
A arquitetura que estávamos desenhando faz sentido, mas agora temos uma justificativa muito mais concreta.

Hoje o Painel tem quatro problemas misturados:

1. Não existe uma classificação central das operações.
2. Nem toda chamada ML passa pelo mesmo cliente.
3. O rate limit atual é local ao processo.
4. Trabalho pesado ainda pode ficar preso à request da Vercel.
O MLApiClient atual usa Bottleneck com maxConcurrent=3 e minTime=333ms, mais três retries para rede, 429 e 5xx. Mas esse Bottleneck existe na memória de cada processo Node. Portanto, duas instâncias Vercel + dois workers podem ter quatro limitadores independentes acreditando que podem consumir três chamadas simultaneamente.

Isso valida exatamente nosso desenho:

                 OPERAÇÃO
                    ↓
               ESTIMATOR
                    ↓
              ORCHESTRATOR
                    ↓
       ┌────────────┼─────────────┐
       │            │             │
     LOCAL        DIRECT       BACKGROUND
       │            │             │
   Supabase      Vercel         BullMQ
                    │             ↓
                    │          Railway
                    │             │
                    └─────┬───────┘
                          ↓
                     ML GATEWAY
                          ↓
                         Redis
                          ↓
                   Mercado Livre
2. O Gateway realmente precisa substituir vários caminhos
Há código usando corretamente MLApiClient, mas também existem chamadas diretas por axios.

Encontrei chamadas diretas relevantes em:

Metrics;

Robot;

SKU;

Shipping Modes;

alguns fallbacks de Performance/Experience;

upload de imagem;

OAuth/token;

outros fluxos pontuais.

A busca do código confirma Metrics, Robot, SKU, Account e Listing entre os consumidores diretos.

Portanto uma regra futura deve ser:

PRODUÇÃO

Nenhum:
axios → api.mercadolibre.com

Nenhum:
fetch → api.mercadolibre.com

Todos:
MLGateway.request(...)
OAuth pode ser tratado como bucket/especialização própria, mas ainda observável e coordenado.

3. O Estimator é ainda mais importante do que imaginávamos
Descobri que algumas das nossas estimativas conceituais anteriores estavam simplificadas demais.

Por exemplo:

“Alterar preço = 1 request.”

Hoje não é.

O fluxo de alteração de preço atual primeiro chama calculatePricing(), que consulta:

GET /items/{id}
GET /sites/MLB/listing_prices
GET /users/{seller}/shipping_options/free
Depois atualiza o anúncio:

PUT /items/{id}
Portanto:

PRICE_UPDATE

estimativa atual:
≈ 4 chamadas ML
Isso é um exemplo perfeito de por que o Orquestrador não pode classificar custo olhando somente para o nome da ação.

4. Primeiro Operation Catalog que já conseguimos construir
Operação	Custo ML atual aproximado	Hoje	Alvo	Prioridade
Abrir Listings	0	Supabase	LOCAL	—
Abrir Pricing	0	Supabase	LOCAL	—
Listar contas ML	0	Supabase	LOCAL	—
Sync status	0	Supabase	LOCAL	—
Health já cacheado	0	Supabase	LOCAL	—
Alterar campo simples	~1	Vercel → ML	DIRECT	P1
Alterar preço	~4	Vercel → ML	DIRECT	P1
Buscar preço de 1 item	1	Vercel → ML	DIRECT	P2
Calcular preço	~3	Vercel → ML	DIRECT	P2
Shipping Mode	1	Vercel → ML direto	DIRECT	P2
Detalhe de item	1	Vercel → ML	DIRECT	P2
SKU search	1–2 + itens encontrados	Vercel direto	variável	P2
Metrics refresh	variável/alto	Vercel síncrono	BG	P2
Sync completo	centenas/milhares	Vercel síncrono	BG HEAVY	P3
Health completo	~2 × itens elegíveis	BullMQ/fallback Vercel	BG HEAVY	P3
Bulk Pricing	~3+ × item	misto	BG HEAVY	P3
Recalculate All	~3 × item	BullMQ/Actions	BG HEAVY	P3
Transferir promoção	páginas + itens	síncrono	variável/BG	P3
Robot audit	alto	Actions/BullMQ	BG HEAVY	P4
Robot performance	~2 × item	BullMQ	BG HEAVY	P4
Isso já é praticamente a base do OperationPolicy.

5. O Sync de 650 anúncios é realmente pesado
Agora temos fórmula baseada no código.

O Sync consulta seis status:

active
paused
closed
under_review
inactive
payment_required
com paginação de 100.

Depois:

/details
20 itens por request
Para 650:

ceil(650 / 20)
= 33 requests
E depois faz:

GET /items/{id}/prices
para cada anúncio.

Ou seja:

650 prices
Só a primeira camada já fica aproximadamente:

Search de IDs       ~6–10+
Multiget details     33
Prices              650
────────────────────────
≈ 689+ requests
E depois existe Saúde.

6. Saúde pode custar mais do que o próprio Sync
Para cada anúncio elegível a Saúde faz:

GET /item/{id}/performance
+
GET /reputation/items/{id}/purchase_experience/integrators
Portanto:

2 requests por item
Se fossem 650 elegíveis:

650 × 2
=
1.300 requests
Somando grosseiramente:

Sync Layer 1      ~690+
Health           ~1.300
──────────────────────
≈ 1.990 requests ML
Não estou dizendo que toda conta de 650 sempre fará exatamente 1.990, porque depende de status, catálogo e elegibilidade.

Mas a ordem de grandeza é essa.

Isso confirma sem dúvida:

FULL_SYNC nunca deve ser DIRECT.

7. E hoje o Sync ainda bloqueia a Vercel
O frontend chama:

/api/ml/listings?owner_id=X&sync=true
e espera terminar.

O controller faz:

await MLListingService.syncListings(...)
antes de responder.

Então o fluxo atual é:

CLIENTE
↓
VERCEL
↓
~700 requests ML
↓
Supabase
↓
resposta HTTP
Esse é exatamente o fluxo que deve virar:

CLIENTE
↓
VERCEL
↓
Estimator
↓
~690 requests estimadas
↓
Orchestrator
↓
BACKGROUND_HEAVY
↓
BullMQ
↓
resposta 202

        enquanto isso:

Railway
↓
Gateway
↓
ML
↓
Supabase
8. Metrics é atualmente o ponto mais urgente
O controller de Metrics também espera tudo terminar.

E o serviço faz bastante fanout.

Orders usa:

limit = 50
concurrency = 5
Promise.all(...)
Depois Billing trabalha em lotes de 20 pedidos.

Só que entre os lotes existe:

wait(180ms)
Enquanto nosso observador provou que esse endpoint permite aproximadamente:

5 requests / minuto
Então temos hoje uma incompatibilidade enorme:

Código:
1 batch a cada 180ms

ML:
5 batches/min
≈ 1 a cada 12s
Esse é um dos motivos objetivos dos milhares de 429.

9. Metrics também possui cache, mas é local demais
Existe:

billingDetailsCache = new Map()
com TTL de cinco minutos.

E:

billingDetailsInFlight = new Map()
para evitar duplicidade.

A ideia é boa.

Mas:

Vercel Instance A
Map A

Vercel Instance B
Map B

Vercel Instance C
Map C
Não há single-flight global.

O alvo deve ser:

Redis

metrics:{owner}:{range}
billing:{owner}:{orders_hash}
Assim:

10 usuários
pedem mesma métrica
↓
Redis single-flight
↓
1 refresh real
↓
10 consumidores
10. O frontend está multiplicando Metrics
Os hooks de Metrics têm:

staleTime: 60s
refetchInterval: 5min
refetchOnMount: "always"
refetchOnWindowFocus: true
E hoje cada revalidação vai ao serviço que consulta o ML.

Então:

abre tela
→ ML

troca de aba
→ ML

volta foco
→ ML

5 minutos
→ ML
Isso deve mudar para:

abre tela
↓
snapshot Supabase/Redis
↓
imediato

snapshot stale?
↓
enqueue refresh
11. O Robô explica muito dos erros de Moderations
O código atual faz:

under_review search
paused search
poor_quality_thumbnail search
junta os candidatos e depois consulta:

/moderations/last_moderation/{item}-ITM
em grupos de cinco com Promise.all.

E o mais importante:

.catch(() => null)
Ou seja, a chamada falha e a lógica simplesmente ignora.

Isso combina muito bem com os dados fornecidos pelo próprio ML:

Moderations
~97% erro
Não significa necessariamente que só precisamos diminuir velocidade.

Existe uma grande probabilidade de haver problema semântico na seleção dos itens ou no uso desse recurso.

Antes de colocar Moderations dentro do Gateway com tráfego normal, eu classificaria:

MODERATIONS

status:
QUARANTINED / NEEDS_REVIEW

priority:
P4

concurrency:
1

volume:
mínimo

até entendermos os 400/404
12. Worker concurrency 1 não significa 1 request ML
Isso é importante.

O worker.ts configura:

concurrency: 1
para os Workers BullMQ.

Parece seguro.

Só que dentro de um job temos:

Promise.all(5 performance)
depois:

Promise.all(5 experience)
Então:

BullMQ concurrency = 1
significa:

um JOB ao mesmo tempo.

Não:

uma REQUEST ML ao mesmo tempo.

O Gateway é necessário justamente para controlar a segunda coisa.

13. E dois GitHub Workers pioram esse efeito
O robot.yml atual da main lança dois workers:

worker_id: [1, 2]
Cada um tem seus próprios processos e seus próprios Promise.all.

Portanto:

Worker 1
5 requests

Worker 2
5 requests

Vercel A
3 requests

Vercel B
3 requests
podem existir sem conhecimento mútuo.

É exatamente isso que Redis + Gateway resolve.

14. O Worker atual foi desenhado para morrer
Isso também confirma nossa decisão de Railway.

O worker.ts, quando vê as filas vazias por 30 segundos:

process.exit(0)
Isso faz sentido em GitHub Actions.

Não faz sentido no Worker persistente do Railway.

No alvo:

Railway Worker
↓
fila vazia?
↓
continua vivo
↓
aguarda próximo job
15. GitHub Actions hoje está sendo usado como mecanismo de “acordar Worker”
Isso ficou bem claro no fluxo de Pricing.

recalculate-all:

coloca jobs no BullMQ
↓
POST repository_dispatch GitHub
↓
GitHub Action sobe
↓
checkout
↓
setup Node
↓
npm install
↓
npm run worker
O workflow confirma essa estrutura.

A importação por planilha faz a mesma coisa: cria job persistente no Supabase, enfileira lotes no BullMQ e depois dispara GitHub Actions para começar o worker.

Isso nos dá uma migração bastante limpa:

HOJE

BullMQ
↓
"preciso acordar alguém"
↓
GitHub Action
↓
Worker
Depois:

BullMQ
↓
Railway já está ouvindo
↓
Worker começa imediatamente
E mantemos Actions apenas para cron/CI/admin.

16. A infraestrutura de filas já está melhor do que parecia
Não precisamos inventar BullMQ.

Já existem quatro filas:

client-audit-queue
performance-batch-queue
pricing-batch-queue
pricing-import-queue
com retries e backoff.

Portanto não faremos uma reescrita total.

A evolução será mais parecida com:

FILAS EXISTENTES
       ↓
normalizar payload
       ↓
adicionar OperationType
       ↓
adicionar priority
       ↓
Railway workers
       ↓
Gateway
17. Já existe inclusive um excelente exemplo de lock distribuído
MLTokenService já implementa:

local Promise single-flight
+
Redis NX lock
para impedir duas instâncias de renovarem o mesmo token.

Exatamente o conceito que queremos aplicar a:

sync:{owner}
metrics:{owner}:{range}
billing:{owner}:{hash}
Então a equipe já possui esse padrão no próprio código.

18. SKU também precisa entrar no Estimator
Hoje a busca SKU faz:

Busca SKU com aspas
e, se não encontrou:

Busca SKU sem aspas
Depois consulta /items/{id} individualmente para todos os resultados.

Portanto:

SKU_SEARCH

estimativa:

1
+
fallback possível 1
+
N itens encontrados
Exemplo:

1 resultado
≈ 2–3 requests
→ DIRECT
Mas:

50 resultados
≈ 51–52
→ BACKGROUND_FAST
Essa é exatamente a operação dinâmica que o Orchestrator deve classificar pelo custo.

19. Promotions também é variável
Listar promoções:

1 request
Mas listar itens:

ceil(total_items / 50)
E transferir uma campanha:

listar páginas
+
1 POST por item ativo
Então:

TRANSFER 3 itens
→ poderia ser DIRECT

TRANSFER 700 itens
→ BG HEAVY
Outra ótima aplicação do Estimator.

20. Size Grid pode esconder um processo pesado numa tela
Esse foi um achado interessante.

A busca normal tenta:

POST /catalog/charts/search
1 chamada.

Mas se o ML rejeita os filtros ou não retorna guias, existe fallback.

Esse fallback pode:

buscar até 300 anúncios
↓
3 páginas search
↓
multiget de 20 em 20
↓
até 15 requests
↓
encontrar chart IDs
↓
consultar até 50 charts
No pior caso aproximado:

3 searches
+
15 multigets
+
50 chart details
=
~68 requests
para uma ação que, olhando apenas para o nome:

“Buscar tabela de tamanho”

pareceria pequena.

Mais uma razão para o Operation Profile.

21. Accounts é um excelente exemplo de LOCAL
GET /api/ml/accounts não consulta o Mercado Livre.

Ele monta as contas a partir de:

user_roles
ml_tokens
Supabase Auth
Portanto:

ACCOUNTS_LIST
estimated_requests: 0
execution: LOCAL
Já:

GET shipping-modes
faz uma consulta ML direta.

Portanto:

SHIPPING_MODE
estimated_requests: 1
execution: DIRECT
priority: P2
22. Listings normal também já é LOCAL
Esse ponto é positivo.

Frontend carrega:

/listings
+
/pricing
em paralelo, mas ambos vêm do banco.

O backend também confirma que sem sync=true não sincroniza automaticamente.

Então não precisamos “reconstruir” esse fluxo.

Precisamos preservar:

OPEN LISTINGS
↓
LOCAL
↓
Supabase
23. A observabilidade atual é uma peça muito valiosa
A implementação usa AsyncLocalStorage e correlaciona:

request_id
owner_id
user_id
source_route
provider
endpoint
status_code
duration_ms
error_code
error_message
E ela captura tanto:

MLApiClient
quanto:

axios direto legado
Isso significa que eu não criaria um observador novo.

Eu evoluiria o existente.

Adicionaríamos:

operation_id
operation_type
execution_class

estimated_requests
actual_requests

priority

endpoint_bucket

attempt
queue_job_id

executor:
vercel | railway | github_actions
Aí poderemos medir:

PRICE_UPDATE

Estimated:
4 requests

Actual:
4 requests

Estimated duration:
1.2s

Actual:
880ms
24. Isso também permite o Estimator se corrigir sozinho
Exemplo:

LISTINGS_SYNC
items = 650

Estimator:
689 requests

Resultado real:
704 requests
Guardamos.

Depois:

LISTINGS_SYNC
items = 720

Estimator pode recalibrar.
Sem IA.

Inicialmente fazemos com estatística e coeficientes.

25. Minha proposta para o modelo de custo mudou um pouco
Depois dessa auditoria eu não usaria somente:

estimated_requests: 750
Usaria:

estimated_requests: {
    total: 750,

    endpoints: {
        item_search: 7,
        items_multiget: 33,
        prices: 650,
        performance: 0,
        billing: 0
    }
}
E também:

estimated_rate_cost: {
    global: 750,
    billing_tokens: 0,
    moderation_tokens: 0
}
Isso é muito importante.

Porque:

20 requests Prices
podem terminar rapidamente.

Enquanto:

20 Billing
com limite real de 5/min podem ocupar vários minutos.

26. Então o Estimator deve estimar duas coisas
Volume
estimated_requests
e:

Tempo mínimo devido aos buckets
estimated_network_duration
Por exemplo:

METRICS

orders:
8 requests

billing:
15 requests

ads:
3

visits:
1

TOTAL:
27
27 parece baixo.

Só que:

Billing:
15 requests

Gateway operacional:
4/min
Então:

~3,75 minutos
só para consumir esse bucket, dependendo dos tokens disponíveis naquele instante.

Resultado:

BACKGROUND
Sem dúvida.

27. Regra do Orchestrator que agora considero ideal
Eu usaria algo mais próximo disso:

Operation Profile
        ↓
Estimator
        ↓
┌────────────────────────────┐
│ Requests totais            │
│ Requests por endpoint      │
│ Itens                      │
│ Tempo estimado             │
│ Precisa retorno imediato?  │
│ Pode usar snapshot?        │
│ Prioridade                 │
│ Custo endpoint             │
└─────────────┬──────────────┘
              ↓
         Redis State
              ↓
┌────────────────────────────┐
│ quota global disponível    │
│ endpoint tokens            │
│ cooldown                   │
│ queue depth                │
│ workers                    │
│ single-flight existente    │
└─────────────┬──────────────┘
              ↓
       EXECUTION PLAN
Resultado:

LOCAL
DIRECT
BACKGROUND_FAST
BACKGROUND_HEAVY
28. Eu não usaria Score puro
Depois de estudar o código, eu faria uma combinação:

Regras absolutas
FULL_SYNC
→ BG_HEAVY

ROBOT_SCAN
→ BG_HEAVY

RECALCULATE_ALL
→ BG_HEAVY
Regras variáveis
SKU_SEARCH
PROMOTION_TRANSFER
SIZE_GRID_SEARCH
PRICE_BATCH
dependem da estimativa.

Regras de urgência
PRICE_UPDATE single
ITEM_EDIT single
→ DIRECT/P1
salvo impossibilidade temporária extrema.

Isso torna o comportamento previsível.

29. Uma primeira política de decisão possível
Não fecharia esses números antes dos testes, mas para V1:

LOCAL
ML requests = 0
DIRECT

estimated_requests <= 5
AND
estimated_duration <= ~3s
AND
requires_immediate_response = true
BACKGROUND_FAST

6–30 calls
OR
duration > 3s
OR
doesn't need immediate response
BACKGROUND_HEAVY

>30 calls
OR
bulk
OR
scan
OR
sync
OR
estimated duration measured in minutes
Mas endpoint especial pode sobrepor tudo.

Por exemplo:

Billing 5 requests
não deveria ser DIRECT só porque 5 <= 5.

30. Endpoint Policy Matrix inicial
Com código + observador + estatísticas que você me forneceu:

Bucket	Política inicial
Global app	normal ~3 req/s
Global hard	4 req/s
Billing	4 req/min, concurrency 1
Prices	~2 req/s, conc. 2 inicialmente
Orders	conc. 2 inicialmente
Moderations	conc. 1 / volume mínimo até corrigir
Performance	baixo/background
Experience	baixo/background
Direct P1	preemptivo/prioridade máxima
Billing não é hipótese: o próprio endpoint respondeu 5 requests/min.

31. Retry também precisa ser responsabilidade do Gateway
Hoje o MLApiClient automaticamente faz até três retries em 429.

Isso pode ser contraproducente.

Se:

10 chamadas
↓
429
e cada uma tenta mais três vezes:

10
↓
+ retries
↓
potencialmente 40 tentativas
É o chamado retry amplification.

No Gateway eu faria:

429
↓
bucket entra cooldown
↓
Retry-After?
↓
sim → obedece
↓
não → política do endpoint
↓
reagenda
Não cada request tentando resolver individualmente.

32. Segurança: encontrei uma questão para o briefing
As rotas do robô possuem proteção por CRON_SECRET, mas existe um valor fallback hardcoded quando a variável não está configurada.

No hardening:

CRON_SECRET ausente
↓
fail closed
↓
rota indisponível
Nunca:

secret ausente
↓
usar fallback conhecido no código
Não é o foco da sprint de performance, mas eu colocaria no briefing.

33. Outro detalhe: inbound rate limiter não é outbound limiter
Temos:

global 2000/15min
auth 10/min
sync 15/min
refresh 60/min
Isso protege:

CLIENTE → NOSSA API
Não:

NOSSA API → ML
O Gateway resolve o segundo.

São dois sistemas separados e devem continuar assim.

34. E Vercel realmente está concentrando o backend
O vercel.json reescreve:

/api/*
→ /api/index.ts
E esse Express monta praticamente todo o backend, incluindo /ml.

Portanto a arquitetura alvo não precisa quebrar Express agora.

Podemos continuar:

Vercel
Express BFF
Só precisamos tirar dele trabalho demorado.

35. O Railway não exige reescrever nossas filas
Isso agora ficou muito claro.

Hoje:

Vercel
BullMQ
Redis
GitHub Action
worker.ts
Alvo:

Vercel
BullMQ
Redis
Railway
worker.ts
A maior mudança operacional inicialmente é:

worker atual
"morre depois de ficar idle"

↓

worker Railway
"fica ouvindo"
E todas as chamadas que esse worker fizer passam pelo Gateway.

36. O que eu classificaria hoje como LOCAL
GET listings normal
GET pricing normal
GET accounts
GET sync-status
GET health cache
pricing import status
disconnect account
draft operations locais
Nenhum precisa ir ao ML.

37. DIRECT
Principalmente:

UPDATE_PRICE_SINGLE      P1
EDIT_ITEM_SINGLE         P1
CREATE_SINGLE_ITEM       P1/P2
GET_ITEM_DETAILS         P2
GET_PRICE_SINGLE         P2
PREDICT_CATEGORY         P2
GET_CATEGORY             P2
SHIPPING_MODE            P2
SIZE_GRID_DETAIL         P2
Sempre via:

Vercel
↓
Orchestrator
↓
DIRECT
↓
Gateway
↓
ML
38. BACKGROUND_FAST
Exemplos:

METRICS_REFRESH pequeno
SKU_SEARCH com muitos resultados
PRICE_BATCH médio
SIZE_GRID fallback
PROMOTION_ITEMS grande
Mas Metrics provavelmente vai pender bastante para background por causa de Billing.

39. BACKGROUND_HEAVY
Sem discussão:

LISTINGS_FULL_SYNC
HEALTH_SYNC
ROBOT_SCAN
ROBOT_PERFORMANCE
RECALCULATE_ALL
BULK_PRICING
PRICING_IMPORT
LARGE_PROMOTION_TRANSFER
BATCH_DUPLICATION / SCALING grande
40. E há operações que podem mudar de classe
Esse é o ponto que você gostou — e a auditoria confirmou que vale muito.

Exemplo:

PRICE_BATCH

2 itens
~2 requests
→ DIRECT
versus:

PRICE_BATCH

500 itens
~500 requests
→ BG_HEAVY
Promoções:

3 itens
→ DIRECT
900 itens
→ BG_HEAVY
Size Grid:

search normal
1 request
→ DIRECT
fallback:

~68 requests
→ pode virar BG_FAST
41. O ExecutionPlan deveria registrar a decisão
Eu faria retornar internamente algo assim:

operation:
LISTINGS_FULL_SYNC

items:
650

estimated_requests:
  total: 690
  item_search: 7
  multiget: 33
  prices: 650

priority:
P3

requires_immediate_response:
false

execution:
BACKGROUND_HEAVY

reason:
REQUEST_VOLUME_HIGH

executor:
RAILWAY
E para preço:

operation:
PRICE_UPDATE

items:
1

estimated_requests:
4

priority:
P1

requires_immediate_response:
true

execution:
DIRECT

reason:
INTERACTIVE_WRITE

executor:
VERCEL
42. O observador pode medir depois se acertamos
Teremos:

estimated_requests: 4
actual_requests: 4

estimated_duration: 1.2s
actual_duration: 0.9s
Ou:

estimated_requests: 690
actual_requests: 714
Isso é exatamente o ciclo:

ESTIMAR
↓
DECIDIR
↓
EXECUTAR
↓
OBSERVAR
↓
CALIBRAR
43. O que eu considero os maiores gargalos atuais, em ordem
P0 — Metrics/Billing: endpoint tem limite real de 5/min e o código espaça lotes em apenas 180 ms. Além disso, Metrics roda síncrono e o frontend revalida frequentemente.

P0 — Ausência de rate limit distribuído: o Bottleneck atual é local ao processo.

P0 — chamadas diretas ML: Robot/Metrics/SKU/etc. burlam o cliente central.

P1 — Sync completo preso à request Vercel: ~centenas de chamadas antes da resposta.

P1 — Robot com fanout interno: BullMQ concurrency 1, mas Promise.all abre múltiplas chamadas externas.

P1 — Moderations: enorme taxa de erro e falhas atualmente são absorvidas como null, dificultando aprender com elas.

P1 — Worker efêmero: adequado a Actions, inadequado ao Railway persistente.

44. O que NÃO precisamos reconstruir
Isso também é importante para não transformar a sprint numa reescrita.

Eu manteria:

Supabase atual;

estrutura de ml_listings;

item_pricing;

health cache;

token encryption;

Redis atual;

BullMQ;

filas existentes inicialmente;

Express/Vercel;

React Query;

observabilidade;

lógica funcional de cálculo;

lógica funcional do robô inicialmente;

GitHub Actions para cron/CI;

fluxo de autenticação.

O trabalho é principalmente criar uma camada de governança em volta do que já existe.

45. Portanto o núcleo novo seria pequeno conceitualmente
server/src/ml/

operations/
    catalog.ts
    estimator.ts
    types.ts

orchestrator/
    executionRouter.ts
    policies.ts

gateway/
    client.ts
    globalLimiter.ts
    endpointLimiter.ts
    retryPolicy.ts
    priority.ts
    cooldown.ts

jobs/
    definitions.ts
Não estou propondo criar isso agora; é apenas a decomposição arquitetural resultante da auditoria.

46. E a ordem de implementação que agora considero mais segura
Não começaria movendo Metrics para Railway imediatamente.

Eu faria:

FASE 1
Operation Catalog + tipos
Nenhuma mudança de comportamento.

Depois:

FASE 2
Estimator em shadow mode
Sistema continua funcionando como hoje, mas registra:

"eu teria estimado 27 requests"
Depois compara com o Observador.

Depois:

FASE 3
Gateway distribuído
Ainda começamos migrando chamadas de baixo risco.

Depois:

FASE 4
Orchestrator shadow mode
Ele registra:

"eu teria escolhido BACKGROUND"
mas ainda não muda fluxo.

Depois:

FASE 5
Railway Worker
Depois migramos:

Metrics
Sync
Robot
Bulk
um por um.

Isso reduz muito o risco de quebrarmos funcionalidades.

47. O resultado da investigação
Agora eu considero que temos material suficiente para escrever um briefing técnico que não seja:

“Vamos colocar Railway e Gateway.”

Mas algo muito mais sério:

“Vamos introduzir uma camada central de classificação, estimativa, orquestração e controle distribuído sobre todas as operações Mercado Livre, mantendo Vercel para operações interativas de baixo custo e deslocando operações de alto custo para workers persistentes, com políticas por endpoint determinadas por telemetria real.”

E já conseguimos explicar por que cada fluxo vai para cada lugar, com fórmulas baseadas no código atual.

O desenho final que saiu da auditoria
                         PAINEL

                           │
                           ▼
                        VERCEL
                           │
                           ▼
                   OPERATION CATALOG
                           │
                           ▼
                       ESTIMATOR
                           │
                           ▼
                     ORCHESTRATOR
                           │
        ┌──────────────────┼──────────────────┐
        │                  │                  │
      LOCAL              DIRECT           BACKGROUND
        │                  │                  │
        ▼                  │                  ▼
    SUPABASE               │                BULLMQ
                           │                  │
                           │                  ▼
                           │               RAILWAY
                           │                  │
                           └─────────┬────────┘
                                     ▼
                                 ML GATEWAY
                                     │
                                     ▼
                                   REDIS
                   ┌─────────────────┼────────────────┐
                   │                 │                │
               Global limit      Endpoint limit    Priority
                   │                 │                │
                   └─────────────────┼────────────────┘
                                     ▼
                              MERCADO LIVRE
                                     │
                                     ▼
                                OBSERVADOR
                                     │
                                     ▼
                                 SUPABASE
                                     │
                                     ▼
                              CALIBRA ESTIMATOR
Minha recomendação é parar a descoberta aqui e partir para o briefing. Continuar lendo módulos não relacionados ao tráfego ML provavelmente terá retorno marginal baixo; já cobrimos os consumidores, executores, filas e gatilhos que determinam a nova arquitetura.

E reforçando: nenhuma alteração foi feita no repositório ou na main.


Então me mande o briefing mais completo, de tudo que será feito e como deverá ser feito.
Qual era o erro que estavamos tendo, qual foi a analise, qual será a solução, como será a arquitetura agora, quero que me passe tudo tudo, sem esquecer nada, pois compartilharei com o codex

Abaixo está o briefing completo, já estruturado para você compartilhar diretamente com o Codex. Ele parte do código atual da main, dos dados reais de consumo da aplicação e do observador que vocês já possuem.

BRIEFING TÉCNICO COMPLETO — REESTRUTURAÇÃO DA INTEGRAÇÃO MERCADO LIVRE DO PAINEL MIND
0. REGRA DE EXECUÇÃO E CONTROLE DE VERSÃO
Este trabalho deve ser feito de forma incremental, auditável e sem risco para produção.

Regra absoluta
NÃO ALTERAR, COMMITAR, MERGEAR OU PUBLICAR NADA DIRETAMENTE NA main.

A main deve ser utilizada apenas como referência do estado atual do sistema.

Todo desenvolvimento deve ocorrer na branch de homologação destinada a este trabalho.

A promoção para produção só poderá acontecer mediante autorização explícita.

Não aproveitar esta reestruturação para fazer refactors não relacionados, mudanças visuais ou alterações funcionais paralelas.

1. CONTEXTO
O Painel Mind integra intensamente com a API do Mercado Livre para:

anúncios;

preços;

precificação;

métricas;

faturamento;

pedidos;

publicidade;

promoções;

performance de anúncios;

experiência de compra;

moderações;

catálogo;

tabelas de medidas;

logística;

robôs de auditoria;

sincronizações;

atualização de tokens OAuth.

O sistema cresceu progressivamente e hoje possui múltiplos mecanismos de acesso ao Mercado Livre.

Alguns fluxos utilizam um cliente central denominado MLApiClient.

Outros acessam api.mercadolibre.com diretamente através de axios.

Além disso, algumas operações pesadas ainda são executadas dentro da mesma requisição HTTP que atende o usuário na Vercel.

O resultado é uma arquitetura funcional, porém com dificuldade de controlar globalmente:

concorrência;

throughput;

limites específicos de endpoints;

prioridade entre usuário e robô;

retries;

duplicidade de chamadas;

trabalho pesado;

escalabilidade;

observabilidade do custo de cada operação.

2. PROBLEMAS OBSERVADOS EM PRODUÇÃO
2.1. Alto volume de requisições
Os dados fornecidos da aplicação Mercado Livre mostram:

Últimos 7 dias
281.333 requests
Distribuição aproximada:

200 = 218.022
400 = 47.336
404 = 8.417
429 = 6.929
Ou seja:

429 ≈ 2,46%
Últimos 15 dias
401.375 requests
8.265 respostas 429
Últimos 30 dias
701.919 requests
9.399 respostas 429
O volume absoluto já é significativo, mas o problema principal não é somente quantidade.

É como as requisições são distribuídas no tempo e entre endpoints diferentes.

3. PRIMEIRO ERRO PRINCIPAL: RATE LIMIT 429
O sistema estava recebendo milhares de respostas:

HTTP 429
Too Many Requests
Inicialmente poderia parecer simplesmente que o limite global do aplicativo Mercado Livre estava sendo ultrapassado.

A aplicação possui:

max_requests_per_hour = 18.000
Porém a análise mostrou que isso não explica sozinho os erros.

Existem limites específicos para determinados recursos.

O caso mais importante encontrado foi Billing.

O próprio Mercado Livre respondeu:

Rate limit exceeded: 5 requests per minute
Portanto Billing possui um limite muito menor que o limite global da aplicação.

Isso significa que uma arquitetura baseada apenas em:

3 requests/segundo
ou:

4 requests/segundo
globalmente não protege o sistema.

É necessário controlar também buckets específicos por endpoint.

4. PROBLEMA CRÍTICO EM BILLING
O serviço atual de métricas utiliza:

/billing/integration/group/ML/order/details
em batches de até 20 pedidos.

O código atualmente espera somente:

180ms
entre batches.

Entretanto o próprio Mercado Livre informou:

5 requests/minute
Isso equivale aproximadamente a:

1 request a cada 12 segundos
Portanto existe uma incompatibilidade severa:

IMPLEMENTAÇÃO ATUAL:
1 batch a cada ~180ms

LIMITE OBSERVADO:
1 batch a cada ~12s
Essa diferença explica uma parcela importante dos 429 observados em Metrics.

Política inicial recomendada para Billing
Não consumir os cinco tokens conhecidos.

Começar com margem de segurança:

4 requests/minuto
concurrency = 1
Equivalentemente:

~1 request a cada 15 segundos
O quinto request/minuto fica como margem operacional.

5. SEGUNDO PROBLEMA: RATE LIMIT ATUAL NÃO É DISTRIBUÍDO
Existe um MLApiClient central usando Bottleneck:

maxConcurrent: 3
minTime: 333
e retry de erros de rede, 429 e 5xx.

Isso parece uma proteção global, porém não é.

Esse Bottleneck existe na memória do processo Node.

Consequentemente:

Vercel Instance A
→ Bottleneck A

Vercel Instance B
→ Bottleneck B

GitHub Worker 1
→ Bottleneck C

GitHub Worker 2
→ Bottleneck D
Cada processo acredita possuir seu próprio orçamento de requisições.

Não existe coordenação global.

Então, mesmo que cada processo individualmente esteja fazendo:

3 req/s
o conjunto poderia produzir:

3 + 3 + 3 + 3
=
12 req/s
sem nenhum processo perceber.

O Gateway novo precisa utilizar Redis para coordenar o consumo global.

6. TERCEIRO PROBLEMA: CHAMADAS ML FORA DO CLIENTE CENTRAL
O código possui diversos acessos diretos com Axios.

Foram identificados acessos relevantes em:

Metrics;

Robot;

SKU;

Account/Shipping;

Listing;

Performance;

upload de imagem;

OAuth/token;

alguns fluxos auxiliares.

A busca no código confirma mlMetricsService, mlRobotService, mlSkuService, mlAccountController e mlListingController entre os consumidores diretos.

Isso elimina a possibilidade de governar globalmente o tráfego usando somente MLApiClient.

Regra futura
Nenhum código de produção poderá fazer diretamente:

axios.get("https://api.mercadolibre.com/...")
axios.post(...)
axios.put(...)
axios.delete(...)
nem equivalente via fetch.

O caminho obrigatório será:

ML Gateway
7. QUARTO PROBLEMA: OPERAÇÕES PESADAS PRESAS À REQUEST DA VERCEL
O principal exemplo é sincronização de anúncios.

O frontend chama:

GET /api/ml/listings?owner_id=X&sync=true
e aguarda essa chamada terminar.

No backend:

await MLListingService.syncListings(...)
ocorre antes da resposta HTTP.

Portanto o fluxo atual é:

Usuário
↓
Vercel
↓
Sincronização completa
↓
centenas de requests ML
↓
grava banco
↓
responde usuário
Isso é incompatível com uma arquitetura serverless eficiente.

8. CUSTO REAL APROXIMADO DE UMA SINCRONIZAÇÃO
A sincronização consulta seis status:

active
paused
closed
under_review
inactive
payment_required
com paginação de até 100 itens.

Depois busca detalhes em batches de 20.

Para uma conta com 650 anúncios:

ceil(650 / 20)
=
33 requests de detalhes
Em seguida, para cada anúncio, consulta:

/items/{item_id}/prices
Portanto:

~650 requests de preço
Uma estimativa simplificada para camada 1:

Search IDs          ≈ 6–10+
Details             ≈ 33
Prices              ≈ 650
────────────────────────
Total               ≈ 689+


9. CAMADA DE HEALTH É AINDA MAIS CARA
Para cada anúncio elegível são consultados:

/item/{id}/performance
e:

/reputation/items/{id}/purchase_experience/integrators


Portanto:

2 requests por item elegível
Se uma conta tivesse 650 itens elegíveis:

650 × 2
=
1.300 requests
Uma sincronização completa poderia, em determinado cenário, aproximar-se de:

Layer 1     ~690
Health     ~1300
────────────────
~1990 requests
Não é uma constante.

Depende de:

quantidade de anúncios;

status;

catálogo;

elegibilidade para performance.

Mas mostra a ordem de grandeza.

Conclusão
FULL_SYNC deve ser obrigatoriamente:

BACKGROUND_HEAVY
Nunca deve permanecer preso a uma request HTTP da Vercel.

10. QUINTO PROBLEMA: METRICS É FANOUT SÍNCRONO
MLMetricsController obtém o token e aguarda:

MLMetricsService.getMetrics(...)
antes de responder ao usuário.

Metrics pode consultar:

Advertiser;

Campaigns;

Daily Ads;

Orders;

Visits;

Billing;

Ads search.

Orders utiliza paginação de 50.

As páginas posteriores são disparadas em grupos com:

concurrency = 5
Promise.all(...)


Portanto uma simples abertura da tela de Metrics pode gerar dezenas de requests ML.

11. O FRONTEND MULTIPLICA ESSAS CONSULTAS
Os hooks de métricas estão configurados com:

staleTime: 60 segundos
refetchInterval: 5 minutos
refetchOnMount: always
refetchOnWindowFocus: true


Isso significa que Metrics pode ser reexecutado quando:

usuário abre tela
usuário volta para a aba
query remonta
passam 5 minutos
cache fica stale
Hoje essas revalidações podem chegar novamente ao Mercado Livre.

Arquitetura futura
A tela deverá ler:

snapshot de métricas
em Supabase/Redis.

Não deve recalcular toda a conta durante a abertura.

12. MÉTRICAS DEVERÃO USAR STALE-WHILE-REVALIDATE
Novo fluxo:

Usuário abre Metrics
↓
Backend consulta snapshot
↓
retorna imediatamente
↓
snapshot está fresh?
    ├─ SIM → terminou
    └─ NÃO
        ↓
      cria refresh em background
        ↓
      Railway
        ↓
      Gateway
        ↓
      Mercado Livre
        ↓
      atualiza snapshot
Enquanto o refresh acontece:

dados anteriores continuam visíveis
O usuário nunca deve ficar aguardando Billing.

13. SINGLE-FLIGHT DISTRIBUÍDO PARA METRICS
Hoje Billing possui cache local:

billingDetailsCache = new Map()
billingDetailsInFlight = new Map()


A ideia é boa, mas funciona apenas dentro da mesma instância Node.

A nova solução precisa usar Redis.

Exemplo de chave:

metrics:{owner_id}:{date_from}:{date_to}
Se dez solicitações idênticas chegarem simultaneamente:

10 consumidores
↓
Redis single-flight
↓
1 refresh real
↓
10 consumidores recebem/reutilizam resultado
14. SEXTO PROBLEMA: RETRY AMPLIFICATION
O MLApiClient atual executa até três retries para:

network error;

429;

5xx.



Isso pode amplificar uma crise.

Exemplo:

10 requests
↓
todos recebem 429
↓
cada um tenta novamente 3 vezes
Potencialmente:

10 requests originais
+
30 retries
=
40 tentativas
Quando o provider está dizendo:

pare de enviar requests
o sistema responde com:

vou mandar mais requests
Política futura
429 deve gerar:

detecção do bucket
↓
cooldown compartilhado Redis
↓
bloqueio temporário de novas requests daquela classe
↓
respeitar Retry-After quando existir
↓
reagendar operação
Retry não deve ser uma decisão isolada de cada chamada.

15. SÉTIMO PROBLEMA: BULLMQ CONCURRENCY 1 NÃO SIGNIFICA CONCURRENCY ML 1
Os workers usam:

concurrency: 1


Isso controla jobs.

Mas dentro de um job existem chamadas como:

Promise.all(5 performance requests)
e:

Promise.all(5 experience requests)


Portanto:

BullMQ concurrency = 1
significa:

1 job simultâneo
e não:

1 request ML simultânea
A concorrência externa deve ser controlada pelo Gateway.

16. O ROBÔ ATUAL TEM FANOUT E ACESSOS DIRETOS
O Robot faz diretamente consultas como:

/users/{seller}/items/search
/moderations/last_moderation/{id}-ITM
/items/{id}/price_to_win
/domain_discovery
/performance
/purchase_experience
/items/{id}/prices
utilizando Axios direto em vários locais.

O Robot deverá continuar sendo background.

Prioridade:

P4
Nunca deve competir com alteração de preço ou ação interativa do usuário.

17. MODERATIONS PRECISA SER TRATADO COMO ENDPOINT PROBLEMÁTICO
Nos dados fornecidos pela aplicação Mercado Livre:

Moderations:
~97% de erro
No código atual, várias chamadas de moderação simplesmente fazem:

.catch(() => null)
e continuam.

Isso esconde o motivo funcional dos erros.

O problema pode envolver:

item não elegível;

endpoint incorreto para determinado estado;

recurso não disponível;

identificador incompatível;

outra regra semântica do ML.

Não assumir que Moderations é somente rate limit.

Política inicial
MODERATIONS

priority = P4
concurrency = 1
traffic = mínimo
status = NEEDS_REVIEW
Antes de aumentar volume, entender os 400/404.

18. O ROBÔ JÁ USA FILAS E ISSO DEVE SER PRESERVADO
Hoje existem:

client-audit-queue
performance-batch-queue
pricing-batch-queue
pricing-import-queue


Há retries e backoffs BullMQ.

Não substituir BullMQ.

Não criar outro sistema de filas desnecessariamente.

A evolução será sobre a infraestrutura atual.

19. GITHUB ACTIONS HOJE FUNCIONA COMO EXECUTOR TEMPORÁRIO
O robô diário dispara dispatcher e depois dois workers GitHub Actions.

Pricing também dispara um repository_dispatch e sobe um GitHub Action que:

checkout
setup-node
npm install
npm run worker


Pricing Import possui lógica semelhante.

Isso funciona, porém não é adequado para uma fila interativa.

Existe latência de:

dispatch
↓
runner
↓
VM
↓
checkout
↓
Node
↓
npm install
↓
worker
20. NOVO PAPEL DO GITHUB ACTIONS
GitHub Actions continuará sendo utilizado.

Mas sua função deverá ser:

scheduler
CI/CD
backup
jobs administrativos
contingência
Exemplo do Robot:

03:00
↓
GitHub Action
↓
dispatcher
↓
descobre contas
↓
coloca jobs no BullMQ
↓
Action encerra
Quem processa:

Railway Worker
21. RAILWAY SERÁ O EXECUTOR PERSISTENTE
O worker Railway deverá ser um processo Node persistente.

Ele utilizará o mesmo repositório/backend.

Sua responsabilidade:

conectar Redis
↓
ficar ouvindo BullMQ
↓
receber job
↓
executar operação
↓
chamar Gateway
↓
persistir resultado
Não precisa necessariamente possuir endpoint público.

22. O WORKER ATUAL PRECISA SER ADAPTADO PARA PROCESSO PERSISTENTE
Hoje o worker.ts verifica se as filas estão vazias e, após período de inatividade:

process.exit(0)


Isso faz sentido dentro de GitHub Actions.

No Railway deverá existir modo persistente:

fila vazia
↓
não encerra
↓
continua aguardando jobs
Pode haver duas modalidades:

WORKER_MODE=ephemeral
para Actions/contingência;

e:

WORKER_MODE=persistent
para Railway.

23. VERCEL CONTINUA NO PROJETO
Não remover Vercel.

A arquitetura atual usa:

/api/*
→ /api/index.ts


e o Express concentra as rotas da API.

Isso pode continuar.

Vercel deverá assumir:

Frontend
+
BFF/API
+
operações rápidas
+
operações síncronas interativas
+
criação de jobs
+
leitura de status
Não executar:

sync completo
robot
recalculate-all
bulk imports
long-running Metrics
health scan completo
24. SUPABASE CONTINUA COMO SOURCE OF TRUTH DURÁVEL
Responsabilidades do Supabase:

usuários
tokens
contas
listings
pricing
metrics snapshots
health cache
jobs persistentes
operation runs
logs
resultados
configuração
O painel deve continuar DB-first.

25. REDIS PASSA A TER PAPEL MUITO MAIS IMPORTANTE
Redis será responsável pelo estado temporário/distribuído:

rate limits
endpoint buckets
cooldowns
single-flight
locks
queue coordination
caches quentes
gateway pressure
Regra mental:

Supabase:
o que o sistema sabe de forma durável?

Redis:
o que está acontecendo agora?
26. BULLMQ CONTINUA RESPONDENDO
O que precisa ser executado?
Railway responde:

Quem vai executar?
Gateway responde:

Quando e como podemos chamar o ML?
27. NOVO NÚCLEO DA ARQUITETURA
Devem ser criadas quatro abstrações centrais:

Operation Catalog
Estimator
Orchestrator
ML Gateway
Elas terão responsabilidades diferentes.

28. OPERATION CATALOG
O Operation Catalog descreve todas as operações conhecidas.

Exemplo:

PRICE_UPDATE
LISTINGS_SYNC
METRICS_REFRESH
ROBOT_SCAN
SKU_SEARCH
PROMOTION_TRANSFER
SIZE_GRID_SEARCH
Cada operação deve possuir metadados.

Exemplo:

type OperationDefinition = {
  type: OperationType;
  priority: Priority;
  requiresImmediateResponse: boolean;
  defaultExecutionClass?: ExecutionClass;
  hardExecutionClass?: ExecutionClass;
  estimator: OperationEstimator;
};
29. ESTIMATOR
Responsabilidade:

Quanto esta operação provavelmente vai custar?
O Estimator NÃO executa a operação.

Ele retorna previsão.

Exemplo:

type OperationEstimate = {
  items: number;

  estimatedRequests: {
    total: number;
    byEndpoint: Record<string, number>;
  };

  estimatedDurationMs: number;

  endpointCosts: Record<string, number>;

  confidence: number;
};
30. POR QUE ESTIMAR POR ENDPOINT
Não utilizar somente:

estimated_requests = 30
Porque:

30 Prices
não possui o mesmo custo operacional de:

30 Billing
Billing possui limite observado de 5/min.

Então:

estimatedRequests: {
  total: 30,

  byEndpoint: {
    orders: 8,
    billing: 15,
    advertising: 6,
    visits: 1
  }
}
é muito mais útil.

31. ESTIMAR TEMPO MÍNIMO
O Estimator deve considerar também o bucket.

Exemplo:

billing = 15 requests
Política operacional:

4/minuto
Então o tempo mínimo associado a Billing é da ordem de vários minutos.

Mesmo que:

total_requests = 27
pareça pequeno.

Resultado:

BACKGROUND
32. ORCHESTRATOR
Responsabilidade:

Onde esta operação deve ser executada?
Entradas:

Operation Definition
+
Estimate
+
Gateway State
+
Queue State
Saída:

ExecutionPlan
33. EXECUTION PLAN
Sugestão:

type ExecutionPlan = {
  operationId: string;
  operationType: OperationType;

  executionClass:
    | "LOCAL"
    | "DIRECT"
    | "BACKGROUND_FAST"
    | "BACKGROUND_HEAVY";

  executor:
    | "VERCEL"
    | "RAILWAY";

  priority:
    | "P1"
    | "P2"
    | "P3"
    | "P4";

  estimatedRequests: number;
  estimatedDurationMs: number;

  reason: ExecutionReason;
};
Motivos possíveis:

NO_EXTERNAL_REQUESTS
INTERACTIVE_WRITE
REQUEST_VOLUME_HIGH
ESTIMATED_DURATION_HIGH
ENDPOINT_RATE_LIMIT
GATEWAY_PRESSURE_HIGH
HARD_BACKGROUND_POLICY
ENDPOINT_COOLDOWN
34. CLASSES DE EXECUÇÃO
LOCAL
Nenhuma chamada ML.

estimated_requests = 0
Executa no backend normal.

Exemplos:

abrir listings
abrir pricing
listar accounts
consultar sync status
health cache
job status
DIRECT
Operação pequena, interativa e que necessita resultado imediato.

Fluxo:

Vercel
↓
Orchestrator
↓
Gateway
↓
Mercado Livre
↓
Supabase
↓
usuário
BACKGROUND_FAST
Operação pequena/média que não precisa bloquear usuário.

Fluxo:

Vercel
↓
BullMQ
↓
Railway
↓
Gateway
↓
ML
BACKGROUND_HEAVY
Operação grande.

Sempre processada por worker.

Exemplos:

FULL_SYNC
ROBOT
HEALTH
BULK
RECALCULATE_ALL
35. PRIORIDADES
P1 — Interação crítica do usuário
Exemplos:

alterar preço
editar anúncio
publicar anúncio
P1 deve preemptar background.

P2 — Interação e leituras relevantes
detalhes
SKU
Metrics refresh
Shipping
Categories
P3 — Background solicitado pelo usuário
sync manual
bulk pricing
import
promotion transfer grande
P4 — Automação
robot
auditorias
health enrichment
scheduled scans
P4 nunca deve consumir toda capacidade impedindo P1.

36. ML GATEWAY
O Gateway será a única política oficial de saída para Mercado Livre.

Importante:

NÃO criar inicialmente um servidor Gateway separado.
Gateway deve ser uma biblioteca/módulo compartilhado dentro do backend.

Exemplo:

server/src/ml-gateway/
Vercel importa localmente.

Railway importa localmente.

Não existe hop:

Vercel → servidor gateway → ML
O caminho é:

Vercel
↓
Gateway Module
↓
Redis
↓
ML
e:

Railway
↓
Gateway Module
↓
Redis
↓
ML
Conceito:

Centralizar a inteligência, não centralizar todo o tráfego numa única máquina.

37. RESPONSABILIDADES DO GATEWAY
O Gateway deverá controlar:

base URL
headers
auth
timeouts
rate limit global
rate limit por endpoint
prioridade
retry
Retry-After
cooldown
single-flight quando aplicável
circuit breaker
telemetria
request counting
38. POLÍTICA GLOBAL INICIAL
Aplicativo:

18.000 requests/hora
Isso equivale teoricamente a:

5 req/s em média
Não trabalhar no limite máximo.

Política inicial sugerida:

normal target ≈ 3 req/s
hard ceiling ≈ 4 req/s
Com Redis distribuído.

Esses valores precisam ser parametrizáveis.

Não hardcode irreversível.

39. ENDPOINT POLICY MATRIX INICIAL
Sugestão inicial:

GLOBAL
target: ~3 req/s
hard: ~4 req/s
BILLING
4 requests/min
concurrency: 1
PRICES
~2 req/s inicialmente
concurrency: 2
ORDERS
concurrency: 2 inicialmente
MODERATIONS
concurrency: 1
priority: P4
modo conservador
PERFORMANCE
background
baixa concorrência
EXPERIENCE
background
baixa concorrência
Valores não conhecidos devem começar conservadores e ser calibrados pelo observador.

40. GATEWAY DEVE USAR REDIS
Possíveis estruturas conceituais:

ml:rate:global
ml:rate:billing
ml:rate:orders
ml:rate:prices
Cooldown:

ml:cooldown:billing
Locks:

lock:sync:{owner}
Single-flight:

singleflight:metrics:{owner}:{range}
A implementação exata pode usar token bucket, leaky bucket ou biblioteca distribuída compatível com Redis.

O requisito é:

todos os processos enxergarem o mesmo orçamento
41. OAUTH/TOKEN REFRESH
O MLTokenService já implementa:

Promise local
+
Redis NX lock
para impedir refresh simultâneo em múltiplos processos.

Esse comportamento deve ser preservado.

É um bom modelo de coordenação distribuída para outras operações.

Não quebrar essa lógica durante a migração.

42. PRICE UPDATE — CLASSIFICAÇÃO REAL
Antes se poderia assumir:

alterar preço = 1 request
Mas o código atual faz tipicamente:

GET /items/{id}
GET /listing_prices
GET /shipping_options/free
PUT /items/{id}


Portanto:

PRICE_UPDATE
estimated_requests ≈ 4
Como é uma escrita interativa:

priority: P1
execution: DIRECT
executor: VERCEL
43. PRICE CALCULATION
Hoje calculatePricing() consulta pelo menos:

item details
listing fees
shipping cost


Portanto:

PRICE_CALCULATE
≈ 3 requests/item
Individual:

DIRECT
Em massa:

BACKGROUND
44. BULK PRICING
Hoje processBulkPricing() processa item por item e pode, para cada anúncio:

search SKU
get price
calculatePricing
dependendo do modo.

Portanto o custo depende de:

id_type
price_source
número de itens
número de matches por SKU
O Estimator precisa refletir isso.

Bulk grande:

BACKGROUND_HEAVY
45. RECALCULATE ALL
Já usa BullMQ em batches de dez.

Continuará background.

A principal mudança será:

não precisar acordar GitHub Worker
Railway estará ouvindo a fila.

46. PRICING IMPORT
O fluxo atual já está próximo da arquitetura alvo:

cria job Supabase
↓
divide em lotes de 10
↓
BullMQ
↓
worker
↓
salva progresso/resultados


Esse padrão deve servir como referência para Full Sync.

A diferença é que hoje ele ainda dispara GitHub Actions para acordar o executor.

Railway eliminará essa etapa.

47. FULL SYNC NOVO
Não utilizar:

GET listings?sync=true
como processo pesado síncrono.

Criar operação específica.

Exemplo:

POST /api/ml/listings/sync
Resposta:

202 Accepted
Payload:

{
  "job_id": "...",
  "operation_id": "...",
  "status": "queued",
  "execution": "background_heavy"
}
48. SYNC_RUN DURÁVEL
Criar estrutura persistente para acompanhar sincronização.

Exemplo conceitual:

sync_runs
Campos:

id
owner_id
user_id
status

total_items
processed_items

current_stage

estimated_requests
actual_requests

progress

created_at
started_at
updated_at
completed_at

error_code
error_message
Status:

queued
running
completed
completed_with_errors
failed
cancelled
49. ETAPAS DO SYNC
Exemplo:

DISCOVERING_ITEMS
FETCHING_DETAILS
FETCHING_PRICES
SAVING_LISTINGS
CLEANUP
QUEUING_HEALTH
COMPLETED
Frontend poderá mostrar:

Encontrando anúncios...
650 encontrados

Buscando detalhes...
340 / 650

Atualizando preços...
280 / 650

Salvando...

Concluído.
Usuário poderá continuar utilizando o painel.

50. LOCK DE SINCRONIZAÇÃO
Evitar duas sincronizações completas simultâneas para mesma conta.

Redis:

lock:sync:{owner_id}
Se novo sync chegar enquanto existe um em curso:

opções:

retornar job existente
ou:

informar already_running
Não criar dois trabalhos idênticos.

51. METRICS SNAPSHOTS
Criar armazenamento durável para snapshots.

Pode ser uma tabela como:

ml_metrics_snapshots
Campos conceituais:

owner_id
date_from
date_to

summary
commerce_summary
campaigns
daily_data

generated_at
expires_at
refresh_status

request_count
duration_ms
52. TTL DE METRICS
Valores iniciais sugeridos:

TODAY
2–5 minutos
7 dias
5–10 minutos
15/30 dias
10–15 minutos
período histórico fechado
30–60 minutos
Esses TTLs devem ser configuráveis.

53. ADS E CAPABILITIES
Foi observado que certas contas podem não ter acesso a Product Ads e gerar 404 repetidamente.

O sistema deve aprender capacidades da conta.

Exemplo:

account_capabilities
ou campos equivalentes:

supports_product_ads
supports_performance
supports_flex
...
Se uma conta já foi identificada como sem Product Ads:

não repetir indefinidamente uma consulta que sabemos que devolverá 404.

Possibilitar revalidação periódica, mas não em cada abertura de tela.

54. SKU SEARCH
Hoje:

1 busca com SKU entre aspas
Se vazio:

1 busca sem aspas
Depois:

GET /items/{id}
para cada resultado.

Estimator:

1
+
fallback potencial
+
N detalhes
Exemplo:

1 resultado
≈ 2–3 requests
→ DIRECT
Muitos resultados:

→ BACKGROUND_FAST
Melhoria futura possível:

usar multiget quando aplicável, reduzindo N requests individuais.

55. PROMOTIONS
Listar promoções:

~1 request
Listar itens:

ceil(total / 50)
Transferir:

páginas da origem
+
1 POST por item transferido


Portanto a mesma operação pode mudar de classe.

Exemplo:

3 itens
→ DIRECT
700 itens
→ BACKGROUND_HEAVY
56. SIZE GRID
Busca comum:

POST /catalog/charts/search
Mas o fallback pode:

buscar até 300 anúncios
multiget em lotes de 20
consultar até 50 charts


Estimativa de pior cenário próximo de:

3 item searches
+
15 multigets
+
até 50 chart details
≈ 68 requests
Portanto SIZE_GRID_SEARCH também precisa ser variável.

57. ACCOUNTS
GET /api/ml/accounts é DB-first.

Consulta principalmente:

user_roles
ml_tokens
Supabase Auth
e não precisa do Mercado Livre.

Classificação:

LOCAL
Shipping Modes consulta ML.

Classificação:

DIRECT
P2
~1 request
58. LISTINGS NORMAL
O frontend já busca Listings e Pricing do backend em paralelo, e não chama preço real durante o carregamento normal.

Preservar:

OPEN LISTINGS
↓
Supabase
↓
LOCAL
Não transformar navegação normal em chamada ML.

59. HEALTH CACHE
Performance e Experience já possuem caminhos de cache no banco.

Preservar e fortalecer o comportamento DB-first.

Fallback direto ao ML só quando necessário.

Idealmente o fallback também passará pelo Orchestrator/Gateway.

60. OBSERVADOR ATUAL DEVE SER PRESERVADO E EVOLUÍDO
O sistema já utiliza AsyncLocalStorage e captura:

request_id
owner_id
user_id
route
provider
endpoint
status_code
duration_ms
error


Não reconstruir telemetria do zero.

Adicionar campos.

61. NOVOS CAMPOS DE OBSERVABILIDADE
Adicionar:

operation_id
operation_type

execution_class
executor

priority

estimated_requests
actual_requests

endpoint_bucket

attempt
retry_reason

queue_name
queue_job_id

gateway_wait_ms
provider_duration_ms
total_duration_ms

singleflight_hit
cache_hit

rate_limit_remaining
cooldown_applied
quando aplicável.

62. CONTAGEM REAL DE REQUESTS POR OPERAÇÃO
Toda chamada feita pelo Gateway deverá incrementar contador associado ao operation_id.

No final:

estimated_requests
vs
actual_requests
Exemplo:

LISTINGS_SYNC

estimated: 690
actual: 714
Esses dados servirão para calibrar o Estimator.

63. SHADOW MODE DO ESTIMATOR
Antes de permitir que o Estimator controle execução:

calcular normalmente mas não alterar comportamento.

Exemplo de log:

operation:
PRICE_UPDATE

estimated_requests:
4

actual_requests:
4
Ou:

operation:
LISTINGS_SYNC

estimated:
690

actual:
715
Ajustar fórmulas com dados reais.

64. SHADOW MODE DO ORCHESTRATOR
O Orchestrator também deve inicialmente operar sem mudar execução.

Exemplo:

CURRENT_EXECUTION:
DIRECT

ORCHESTRATOR_WOULD_CHOOSE:
BACKGROUND_HEAVY
Isso permite validar regras antes de alterar experiência real.

65. OPERATION CATALOG INICIAL
Primeiras operações sugeridas:

LISTINGS_READ
LISTINGS_SYNC
ITEM_DETAILS
ITEM_EDIT
ITEM_CREATE
ITEM_DUPLICATE

PRICE_READ
PRICE_BATCH
PRICE_CALCULATE
PRICE_UPDATE
PRICING_BULK
PRICING_IMPORT
PRICING_RECALCULATE_ALL

METRICS_READ
METRICS_REFRESH
ADS_METRICS_REFRESH

SKU_SEARCH

PROMOTIONS_LIST
PROMOTION_ITEMS
PROMOTION_TRANSFER

SIZE_GRID_SEARCH
SIZE_GRID_DETAILS

SHIPPING_MODE

ROBOT_GENERAL_SCAN
ROBOT_PERFORMANCE_SCAN
HEALTH_REFRESH

TOKEN_REFRESH
66. PRIMEIRA EXECUTION MATRIX
LOCAL
LISTINGS_READ
PRICING_READ
ACCOUNTS_READ
SYNC_STATUS
HEALTH_CACHE_READ
PRICING_IMPORT_STATUS
DIRECT
ITEM_DETAILS
ITEM_EDIT single
PRICE_READ single
PRICE_CALCULATE single
PRICE_UPDATE single
SHIPPING_MODE
CATEGORY/PREDICTION
SIZE_GRID_DETAILS
small SKU search
small Promotion operation
BACKGROUND_FAST
METRICS_REFRESH pequeno
ADS refresh
SKU com muitos resultados
PRICE_BATCH médio
SIZE_GRID fallback
PROMOTION_ITEMS grande
BACKGROUND_HEAVY
LISTINGS_SYNC
HEALTH_REFRESH completo
ROBOT_GENERAL_SCAN
ROBOT_PERFORMANCE_SCAN
PRICING_BULK
PRICING_IMPORT
PRICING_RECALCULATE_ALL
large Promotion Transfer
large Duplicate/Scaling
67. PRIMEIRA REGRA DE DECISÃO
Não utilizar apenas threshold numérico.

Combinar:

hard policy
+
estimated requests
+
estimated duration
+
endpoint cost
+
requires immediate response
+
gateway state
Base inicial:

0 external requests
→ LOCAL
<= 5 requests
AND <= ~3 segundos
AND immediate response required
→ DIRECT
6–30
OR >3 segundos
OR no immediate response
→ BACKGROUND_FAST
>30
OR bulk
OR scan
OR sync
OR minutos estimados
→ BACKGROUND_HEAVY
Exceção:

Billing
pode mandar uma operação com poucas requests para background por causa do limite específico.

68. REGRAS ABSOLUTAS
Independentemente do Score:

LISTINGS_SYNC
→ BACKGROUND_HEAVY
ROBOT_*
→ BACKGROUND_HEAVY
PRICING_RECALCULATE_ALL
→ BACKGROUND_HEAVY
PRICING_IMPORT
→ BACKGROUND_HEAVY
Operações de escrita individuais:

PRICE_UPDATE
ITEM_EDIT
preferencialmente:

DIRECT/P1
69. NÃO USAR IA PARA DECIDIR EXECUÇÃO
A primeira versão deve ser determinística.

Utilizar:

regras
coeficientes
telemetria
estatísticas
Não usar LLM ou Machine Learning para decidir entre Vercel/Railway.

No futuro, os coeficientes podem ser autoajustados.

70. ESTRUTURA DE CÓDIGO SUGERIDA
Uma organização possível:

server/src/ml/
  operations/
    types.ts
    catalog.ts
    estimators/
      listings.ts
      pricing.ts
      metrics.ts
      robot.ts
      promotions.ts
      sku.ts
      sizeGrid.ts

  orchestrator/
    orchestrator.ts
    executionPolicy.ts
    executionPlan.ts

  gateway/
    gateway.ts
    gatewayClient.ts
    endpointClassifier.ts
    rateLimiter.ts
    priority.ts
    retryPolicy.ts
    cooldown.ts
    circuitBreaker.ts

  telemetry/
    operationTelemetry.ts

  jobs/
    jobTypes.ts
    jobDispatcher.ts
Não precisa necessariamente usar exatamente estes nomes.

A separação de responsabilidades é o requisito.

71. NÃO CRIAR MICROSSERVIÇO GATEWAY AGORA
Evitar:

Vercel
↓
HTTP Gateway Server
↓
ML
Isso adicionaria:

latência
novo deployment
novo ponto de falha
novo networking
novo custo
Neste estágio, Gateway deverá ser módulo compartilhado.

Se futuramente houver escala suficiente:

poderá ser extraído para um serviço horizontalmente escalável.

72. CONTROLE DE PRIORIDADE NO GATEWAY
O Gateway deve preferir P1.

Exemplo:

Robot tem 2.000 requests pendentes
Usuário clica:

alterar preço
O request de preço não deve esperar toda fila P4.

Comportamento:

P1
↑
P2
↑
P3
↑
P4
Implementar fairness para P4 não sofrer starvation infinito, mas prioridade interativa é obrigatória.

73. CIRCUIT BREAKER
Para endpoint que começa a retornar grande volume de:

429
500
502
503
timeouts
Gateway deve poder abrir circuito.

Exemplo:

billing
↓
múltiplos 429
↓
circuit OPEN
↓
não disparar novas chamadas
↓
cooldown
↓
HALF_OPEN
↓
teste controlado
74. BACKPRESSURE
Se a capacidade do Gateway estiver comprometida:

não continuar alimentando indefinidamente requests síncronas.

Orchestrator deverá poder converter operação elegível:

DIRECT
para:

BACKGROUND_FAST
quando não houver obrigatoriedade absoluta de resposta imediata.

75. RATE LIMIT INBOUND CONTINUA EXISTINDO
Hoje o backend possui:

global = 2000/15min
auth = 10/min
sync = 15/min
refresh = 60/min


Esses limites protegem:

Usuário → Painel
O Gateway protege:

Painel → Mercado Livre
Não confundir os dois.

76. SEGURANÇA — CRON SECRET
As rotas do Robot usam CRON_SECRET.

Existe fallback hardcoded no código.

Esse comportamento deve ser removido durante hardening.

Regra:

CRON_SECRET ausente
→ rota falha fechada
Não:

usar segredo default conhecido
77. SEGURANÇA — LOGS
Nunca registrar:

Authorization
Bearer token
access_token
refresh_token
client_secret
cookie
API key
O observador atual já possui sanitização de URL e payload.

Preservar e fortalecer.

Nunca logar AxiosError completo caso ele contenha config.headers.

78. TIMEOUTS
Timeout precisa variar por classe.

Não utilizar um único timeout enorme.

Exemplo:

DIRECT
timeout curto
BACKGROUND
timeout de request controlado
+
retry/requeue
Uma operação background pode levar minutos, mas cada chamada individual ao ML não deve ficar pendurada indefinidamente.

79. IDEMPOTÊNCIA
Operações background devem possuir chave idempotente sempre que possível.

Exemplos:

LISTINGS_SYNC:{owner}
METRICS_REFRESH:{owner}:{range}
ROBOT_SCAN:{owner}:{date}
Evitar processamento duplicado após retry do worker.

80. JOBS NÃO DEVEM DESAPARECER
BullMQ pode remover jobs concluídos, mas estado funcional importante precisa ser durável.

Para operações que o usuário acompanha:

usar Supabase.

Exemplos:

sync_runs
pricing_import_jobs
operation_runs
metrics_refresh_runs
BullMQ é transporte/executor.

Supabase é histórico.

81. OPERATION_RUNS
É recomendável possuir estrutura genérica:

operation_runs
Campos conceituais:

id
operation_type
owner_id
user_id

execution_class
executor
priority

status

estimated_requests
actual_requests

estimated_duration_ms
actual_duration_ms

reason

queue_name
queue_job_id

started_at
completed_at

error
metadata
Isso será extremamente útil para observabilidade.

82. FRONTEND — PADRÃO ÚNICO
Frontend não deve conhecer detalhes internos de Railway.

Ele deve conhecer apenas:

completed
ou:

queued/running
Exemplo DIRECT:

{
  "execution": "direct",
  "status": "completed",
  "data": {}
}
Background:

{
  "execution": "background",
  "status": "queued",
  "job_id": "...",
  "operation_id": "..."
}
83. UI DE PROGRESSO
Para background:

mostrar:

Em fila
Preparando
Processando
Salvando
Concluído
Se houver item count:

250 / 650
Não manter modal bloqueando navegação.

Usuário deve poder fechar e continuar no painel.

84. POLLING OU REALTIME
Primeira versão pode usar polling controlado.

Exemplo:

2–5 segundos durante operação ativa
Depois pode evoluir para Supabase Realtime.

Não utilizar polling extremamente frequente.

85. LISTINGS PRECISA CONTINUAR UTILIZÁVEL DURANTE SYNC
Enquanto o sync acontece:

mostrar dados atuais do Supabase.

No final:

invalidate query
↓
refetch DB
Não apagar dados antigos no início da sincronização.

86. MÉTRICAS PRECISAM CONTINUAR VISÍVEIS DURANTE REFRESH
Mesma regra:

snapshot velho
+
indicador "atualizando"
Nunca:

zerar cards
+
esperar ML
87. ARQUITETURA ALVO COMPLETA
                         CLIENTE
                            │
                            ▼
                         VERCEL
                    Frontend + API/BFF
                            │
                            ▼
                    OPERATION CATALOG
                            │
                            ▼
                        ESTIMATOR
                            │
                            ▼
                      ORCHESTRATOR
                            │
          ┌─────────────────┼──────────────────┐
          │                 │                  │
        LOCAL             DIRECT           BACKGROUND
          │                 │                  │
          ▼                 │                  ▼
      SUPABASE              │                BULLMQ
                            │                  │
                            │                  ▼
                            │               RAILWAY
                            │               WORKER
                            │                  │
                            └──────────┬───────┘
                                       ▼
                                  ML GATEWAY
                                       │
                                       ▼
                                     REDIS
                     ┌─────────────────┼─────────────────┐
                     │                 │                 │
               Global Budget     Endpoint Buckets    Priority
                     │                 │                 │
                     ├──────────── Cooldowns ────────────┤
                     │                 │                 │
                     └──────────── Single Flight ────────┘
                                       │
                                       ▼
                                 MERCADO LIVRE
                                       │
                                       ▼
                                   OBSERVADOR
                                       │
                  ┌────────────────────┴─────────────────┐
                  │                                      │
                  ▼                                      ▼
              SUPABASE                                REDIS
           histórico/snapshot                   estado temporário
                  │
                  ▼
            CALIBRA ESTIMATOR
88. RESPONSABILIDADES FINAIS
Vercel
Receber request
Autenticar
Consultar banco/cache
Executar operação pequena
Criar job
Responder rápido
Supabase
Source of truth
Estado persistente
Snapshots
Jobs
Resultados
Histórico
Logs
Tokens
Redis
Rate limit distribuído
Locks
Cooldown
Single-flight
Cache quente
Estado do Gateway
BullMQ
BullMQ
Fila de trabalho
Retries de jobs
Prioridade de jobs
Railway
Worker persistente
Processamento pesado
ML Gateway
Toda comunicação outbound com ML
Rate policy
Retry policy
Prioridade
Observabilidade
GitHub Actions
Cron
CI/CD
Backup
Dispatcher
Jobs administrativos
Contingência
Observador
Medir o que realmente aconteceu
Estimator
Prever custo
Orchestrator
Decidir execução
89. PLANO DE IMPLEMENTAÇÃO EM FASES
FASE 0 — BASELINE
Antes de mudar comportamento:

capturar baseline:

request volume
429
400
404
latência
timeout
requests por source_route
requests por owner
requests por endpoint
Guardar período de comparação.

90. FASE 1 — OPERATION CATALOG
Criar:

OperationType
Priority
ExecutionClass
OperationDefinition
Não mudar comportamento.

Catalogar primeiro:

Pricing
Listings
Metrics
Robot
SKU
Promotions
Size Grid
Accounts
Token
91. FASE 2 — ESTIMATOR SHADOW MODE
Implementar estimativas.

Ainda não redirecionar fluxo.

Logs devem mostrar:

estimated vs actual
Validar usando observador.

92. FASE 3 — ENRIQUECER OBSERVABILIDADE
Adicionar:

operation_id
operation_type
actual_requests
estimated_requests
execution
priority
Garantir correlação completa.

93. FASE 4 — GATEWAY V1
Criar módulo Gateway.

Inicialmente:

centralizar cliente
timeouts
telemetria
endpoint classification
Depois:

Redis rate limiter
Migrar chamadas aos poucos.

94. FASE 5 — REDIS DISTRIBUTED RATE LIMIT
Implementar:

global bucket
+
endpoint bucket
Começar principalmente com:

Billing
Prices
Orders
Performance
Moderations
Testar P1 vs P4.

95. FASE 6 — MIGRAR ACESSOS DIRETOS
Substituir Axios direto para ML progressivamente.

Prioridade:

Metrics
Robot
SKU
Account Shipping
Listing fallbacks
Upload/OAuth conforme política
Ao final:

busca no repositório por:

api.mercadolibre.com
não deve retornar novos acessos de produção fora dos módulos autorizados do Gateway/OAuth.

96. FASE 7 — ORCHESTRATOR SHADOW MODE
Calcular:

ExecutionPlan
sem alterar execução.

Comparar decisão planejada com comportamento atual.

97. FASE 8 — RAILWAY WORKER
Subir worker persistente.

Inicialmente processando workload de baixo risco.

Não migrar tudo de uma vez.

Validar:

Redis connection
BullMQ
Supabase
Gateway
logs
restart
deployment
98. FASE 9 — MIGRAR FULL SYNC
Criar:

POST listings/sync
Adicionar:

sync_runs
Worker processa.

Frontend acompanha.

Eliminar espera síncrona do sync completo.

99. FASE 10 — MIGRAR METRICS
Criar snapshots.

Implementar stale-while-revalidate.

Billing passa obrigatoriamente pelo bucket:

4/min
Adicionar single-flight Redis.

Esse passo deverá produzir uma redução significativa de 429.

100. FASE 11 — MIGRAR ROBOT
Robot continuará BullMQ.

GitHub Action passa apenas a disparar jobs.

Railway executa.

Todas requests ML passam Gateway.

P4.

101. FASE 12 — MIGRAR PRICING/IMPORT
Eliminar necessidade de GitHub repository_dispatch para iniciar processamento normal.

Railway já estará consumindo.

Manter Actions como fallback operacional se desejado.

102. FASE 13 — PROMOTIONS / SKU / SIZE GRID
Aplicar decisão dinâmica do Orchestrator.

Operações pequenas continuam direct.

Grandes vão background.

103. FASE 14 — HARDENING
Remover:

CRON_SECRET fallback
raw AxiosError
acessos diretos ML
rate limit local não coordenado
background process inseguro na Vercel
Revisar segurança e secrets.

104. FASE 15 — CAPACITY MODEL
Com dados reais:

simular:

20 clientes
50 clientes
100 clientes
500 clientes
Calcular:

requests/dia
requests/hora
queue depth
tempo de sync
tempo Metrics
workers necessários
105. TESTES OBRIGATÓRIOS
Gateway
Testar:

global rate limit
endpoint rate limit
prioridade
Retry-After
429
500
timeout
circuit breaker
Redis failure
106. TESTE DE CONCORRÊNCIA DISTRIBUÍDA
Subir múltiplos processos.

Exemplo:

Vercel simulation A
Vercel simulation B
Worker A
Worker B
Todos consultando Gateway.

Verificar:

o limite global continua único
107. TESTE BILLING
Disparar workload que demande mais de cinco requests.

Confirmar:

Gateway não ultrapassa política definida
e:

não aparecem bursts
108. TESTE DE PRIORIDADE
Criar fila P4 longa.

Enquanto ela roda:

disparar:

PRICE_UPDATE P1
Confirmar que P1 executa rapidamente.

109. TESTE SINGLE-FLIGHT
Disparar dez requests simultâneos:

same owner
same metrics range
Esperado:

1 refresh ML
9 reuse/wait
110. TESTE FULL SYNC
Conta grande.

Confirmar:

HTTP retorna rápido
job continua
progress atualiza
painel continua utilizável
dados aparecem no final
111. TESTE DE RESTART DO WORKER
Durante job:

reiniciar Railway.

Job deve:

reprocessar/retry
sem corrupção.

Operações precisam ser idempotentes.

112. TESTE DE DUPLICIDADE
Clicar Sync duas vezes.

Esperado:

1 sync real
e não:

2 × 700 requests
113. CRITÉRIOS DE ACEITE — GATEWAY
Considerar concluído quando:

todas as chamadas ML relevantes usam Gateway;

Redis coordena todos os processos;

existe global bucket;

existem endpoint buckets;

429 gera cooldown;

prioridade funciona;

telemetria identifica operation_id;

nenhum token sensível aparece em logs.

114. CRITÉRIOS DE ACEITE — SYNC
request inicial rápida;

processamento background;

progresso durável;

lock por owner;

UI não bloqueada;

recuperação de erro;

actual_requests observável.

115. CRITÉRIOS DE ACEITE — METRICS
abertura lê snapshot;

Billing não executa na request da tela;

single-flight;

TTL configurável;

429 Billing próximo de zero em regime normal;

dados anteriores permanecem disponíveis durante refresh.

116. CRITÉRIOS DE ACEITE — ROBOT
GitHub não precisa manter worker longo;

Railway processa;

P4;

ML somente via Gateway;

batches controlados;

erros de Moderations observáveis.

117. CRITÉRIOS DE ACEITE — PRICING
preço individual continua responsivo;

bulk usa background;

PRICE_UPDATE continua confirmando ML antes de indicar sucesso;

nenhuma ação P4 bloqueia alteração de preço.

118. ROLLBACK
Cada migração deve ser isolável por feature flag/configuração.

Exemplo:

USE_NEW_ML_GATEWAY
USE_ASYNC_LISTINGS_SYNC
USE_ASYNC_METRICS
USE_RAILWAY_WORKER
Se uma fase apresentar problema:

desativar somente aquela parte.

Evitar big-bang migration.

119. NÃO FAZER DURANTE ESSA REESTRUTURAÇÃO
Não:

reescrever frontend inteiro;

trocar Supabase;

trocar BullMQ;

remover Vercel;

converter tudo para microserviços;

alterar regras de negócio sem necessidade;

refatorar módulos não relacionados;

otimizar prematuramente tudo;

aumentar concorrência para “ficar mais rápido” sem observar provider;

usar timeout maior como solução arquitetural;

mover toda chamada ML para Railway.

120. IMPORTANTE: NEM TUDO PASSA PELO RAILWAY
Gateway não significa Railway.

O Orchestrator decide.

Exemplo:

PRICE_UPDATE
↓
DIRECT
↓
Vercel
↓
Gateway
↓
ML
Outro:

FULL_SYNC
↓
BACKGROUND_HEAVY
↓
BullMQ
↓
Railway
↓
Gateway
↓
ML
Gateway é política.

Railway é executor background.

121. MODELO MENTAL FINAL
Vercel:
O que o usuário está pedindo?
Operation Catalog:
Que tipo de operação é essa?
Estimator:
Quanto isso provavelmente custa?
Orchestrator:
Onde devemos executar?
BullMQ:
O que precisa ser feito?
Railway:
Quem fará o trabalho pesado?
Gateway:
Quando e como podemos chamar o Mercado Livre?
Redis:
O que está acontecendo agora globalmente?
Supabase:
O que sabemos e precisamos guardar?
Observador:
O que realmente aconteceu?
GitHub Actions:
O que precisa começar por horário ou evento administrativo?
122. FLUXO IDEAL — OPERAÇÃO DIRECT
Usuário
↓
Vercel
↓
Operation Catalog
↓
Estimator
↓
estimated_requests = 4
↓
Orchestrator
↓
DIRECT / P1
↓
Gateway
↓
Redis Budget
↓
Mercado Livre
↓
Supabase
↓
Resposta
123. FLUXO IDEAL — OPERAÇÃO BACKGROUND
Usuário
↓
Vercel
↓
Operation Catalog
↓
Estimator
↓
estimated_requests = 690
↓
Orchestrator
↓
BACKGROUND_HEAVY / P3
↓
BullMQ
↓
HTTP 202
Depois:

Railway
↓
Gateway
↓
Redis
↓
Mercado Livre
↓
Supabase
↓
progress
↓
completed
124. FLUXO IDEAL — METRICS
Usuário
↓
Vercel
↓
Supabase/Redis snapshot
↓
Resposta imediata
Se stale:

Orchestrator
↓
single-flight Redis
↓
BullMQ
↓
Railway
↓
Gateway
↓
Orders bucket
Ads bucket
Billing bucket 4/min
Visits bucket
↓
novo snapshot
125. FLUXO IDEAL — ROBOT
GitHub Actions Cron
↓
Dispatcher
↓
BullMQ jobs
↓
Action encerra

Railway
↓
P4
↓
Gateway
↓
Redis shared budget
↓
Mercado Livre
↓
Supabase / Alerts / ClickUp
126. RESULTADO ESPERADO
Após a migração, esperamos:

redução drástica de 429
redução de timeouts Vercel
navegação mais rápida
Metrics não bloqueando usuário
Sync executando de forma segura
Robot sem competir com usuários
rate limit realmente global
visibilidade do custo de cada funcionalidade
capacidade de crescer número de clientes
127. PRINCÍPIO MAIS IMPORTANTE DA NOVA ARQUITETURA
Não queremos simplesmente:

limitar requests
Queremos construir um sistema que saiba:

o que está sendo pedido
quanto vai custar
qual é a prioridade
qual endpoint será consumido
qual quota existe naquele momento
onde deve executar
como deve executar
e o que realmente aconteceu
Esse é o objetivo do:

Operation Catalog
+
Estimator
+
Orchestrator
+
Gateway
+
Observer
128. ORDEM RECOMENDADA AO CODEX
Não começar pelo Railway.

Não começar movendo Metrics.

Não começar substituindo todos os Axios de uma vez.

Executar nesta ordem:

1. Operation Types / Catalog
2. Estimator shadow mode
3. Observabilidade por operation_id
4. Gateway base
5. Redis distributed limits
6. Migrar chamadas ML para Gateway gradualmente
7. Orchestrator shadow mode
8. Railway persistent worker
9. Async Full Sync
10. Metrics snapshots + Billing policy
11. Robot
12. Pricing/import
13. Promotions/SKU/SizeGrid
14. Hardening
15. Capacity tests
Cada fase deve ser:

implementada
testada
validada em homologação
observada
antes de avançar para a seguinte.

129. REGRA FINAL DE SEGURANÇA PARA A IMPLEMENTAÇÃO
Nenhuma alteração deverá ser promovida automaticamente para produção.

O Codex deverá:

trabalhar exclusivamente no ambiente/branch de homologação definido para este projeto;

manter commits pequenos e temáticos;

não alterar funcionalidades não relacionadas;

não realizar merge na main;

não publicar deploy de produção;

preservar compatibilidade durante a migração;

documentar cada alteração arquitetural;

fornecer testes e evidências antes da próxima fase.

A migração deve ser incremental e reversível.

130. RESUMO EXECUTIVO
Problema anterior
O Painel possui grande volume de chamadas ML, com milhares de 429, muitos 400/404, chamadas concorrentes não coordenadas e operações pesadas rodando dentro de requests da Vercel.

Diagnóstico
O sistema possui rate limiter local por processo, acessos diretos ao ML, fanout em Metrics/Robot, retry amplification e desconhecimento de limites específicos como Billing 5/min.

O volume por operação também é muito maior do que aparenta.

Exemplo:

Alterar preço ≈ 4 requests
Sync 650 anúncios ≈ ~690 requests antes de Health
Health pode acrescentar ~2 requests por anúncio elegível
Metrics pode gerar dezenas de requests e consumir Billing extremamente limitado
Solução
Criar uma camada central:

Operation Catalog
→ Estimator
→ Orchestrator
→ Local / Direct / Background
→ ML Gateway
com:

Vercel
Supabase
Redis
BullMQ
Railway
GitHub Actions
Observador
cada um com responsabilidade clara.

Resultado desejado
O Painel deixa de ser um conjunto de funcionalidades que chamam o Mercado Livre independentemente e passa a operar como uma plataforma coordenada, em que toda chamada externa possui:

operação
estimativa
prioridade
executor
budget
endpoint policy
telemetria
Essa é a arquitetura que deverá sustentar o crescimento do Painel Mind.

Esse documento já pode ser enviado ao Codex como briefing principal da reestruturação. A parte mais importante para ele é respeitar a ordem das fases: primeiro instrumentar e classificar, depois controlar, e só então deslocar workload para Railway; assim evitamos uma migração “big bang” e conseguimos provar cada decisão com a telemetria existente.

Conexão interrompida. Aguardando a resposta completa


