# Recebimento de notificações do Mercado Livre

> Funcionalidade preparada, mas pausada. A rota não está registrada e a tabela não deve ser criada até a ativação desta etapa.

Endpoint: `POST https://SEU_DOMINIO/api/webhooks/mercado-livre`.
Já registrado no backend, sem autenticação de sessão do painel. No Express direto também existe `/webhooks/mercado-livre`; na publicação use a URL com `/api`.

## Preparação e ativação

1. Aplique as migrations do projeto no ambiente de destino. A migration `ml_notification_inbox` cria a tabela exclusiva do backend com RLS e acesso apenas para `service_role`. O arquivo [sql/ml-notification-inbox.sql](sql/ml-notification-inbox.sql) permanece como referência para auditoria ou aplicação manual controlada.
2. Configure no backend `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `ML_CLIENT_ID` (já usados pela integração). Opcionalmente, `ML_NOTIFICATION_APP_IDS=123,456` substitui `ML_CLIENT_ID` para receber eventos de vários aplicativos. Nunca coloque a service role no frontend.
3. Publique o backend e abra `GET /api/webhooks/mercado-livre`. O retorno `{"status":"online","method":"POST"}` comprova a rota; não verifica o banco. Execute o POST abaixo para verificar persistência.
4. No gerenciador de aplicativos do Mercado Livre, configure a URL pública HTTPS acima como callback de notificações e habilite os tópicos desejados. Comece por `items` e `orders_v2` se disponíveis para o aplicativo. Essa configuração não foi feita automaticamente.
5. Faça uma alteração real em um anúncio da conta conectada e confira a tabela. O domínio deve aceitar chamadas externas sem proteção de login do provedor de hospedagem.

## Teste manual em PowerShell

Substitua `application_id` pelo `ML_CLIENT_ID` configurado. Este teste só registra o envelope: não consulta nem altera anúncios.

```powershell
$notification = @{
    _id = [guid]::NewGuid().ToString()
    resource = '/items/MLB123456789'
    user_id = '123456789'
    application_id = 'SEU_ML_CLIENT_ID'
    topic = 'items'
    attempts = 1
    sent = [DateTime]::UtcNow.ToString('o')
    received = [DateTime]::UtcNow.ToString('o')
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri 'https://SEU_DOMINIO/api/webhooks/mercado-livre' -ContentType 'application/json' -Body $notification
# Repita com o mesmo $notification: deve retornar sucesso sem criar outra linha.
```

Resultado esperado: HTTP 200 com `{"received":true}`. Para testar localmente, use `http://localhost:3000/api/webhooks/mercado-livre` com o backend em execução.

No SQL Editor:

```sql
select notification_id, seller_id, topic, resource, status, received_at, payload
from public.ml_notification_inbox
order by received_at desc
limit 50;
```

## Comportamento e limites desta etapa

- Salva o envelope completo com status `pending` antes de responder HTTP 200. Não dispara trabalho em memória depois da resposta, sendo compatível com execução serverless.
- Reenvios com o mesmo ID/aplicativo/vendedor são ignorados atomicamente, sem sobrescrever o status. Sem `_id` ou `id`, usa aplicativo, vendedor, tópico, recurso e `received` como identidade. `sent` e `attempts` não alteram a identidade.
- HTTP 400 para corpo inválido; 403 para aplicativo inesperado; 413 acima de 32 KB; 503 para ausência de configuração ou falha de persistência. Falhas não são confirmadas como recebidas.
- A rota fica fora da quota global por IP do painel para suportar remetentes compartilhados do Mercado Livre. Controle de tráfego abusivo deve ser configurado na infraestrutura conforme o volume observado.
- `application_id` é um filtro, não prova de autenticidade. Os envelopes são dados não verificados. O futuro consumidor deve resolver o vendedor na integração, consultar o recurso pela API oficial com o token da conta, validar propriedade e aplicar regras idempotentes. Não executar ações de negócio confiando apenas no POST público.
- Esta entrega recebe e armazena notificações. Ainda não há consumidor que atualize pedidos, anúncios ou dispare auditorias; os eventos permanecem pendentes. Não existe requisito de Redis ou de worker para testar o recebimento.
- O Mercado Livre orienta HTTP 200 em até 500 ms. O caminho contém uma única gravação no banco; medir a latência real depois do deploy, inclusive cold starts. Há timeout de 4 segundos na gravação para falhas; esse timeout não garante a meta de 500 ms. Hospede API e banco próximos e acompanhe falhas/latência antes de ampliar o volume.
- Planeje retenção/arquivamento da tabela conforme o volume; não apague pendências. Remover eventos processados também encerra sua janela de deduplicação.

Referência: [documentação oficial de notificações](https://developers.mercadolivre.com.br/produto-receba-notificacoes).

## Verificação do código

Na raiz do repositório:

```powershell
node node_modules/tsx/dist/cli.mjs --test server/tests/mlNotifications.test.ts
node node_modules/typescript/bin/tsc --project server/tsconfig.json --noEmit
```

Os testes HTTP usam armazenamento simulado; não substituem o POST contra o banco de destino após aplicar o SQL.
