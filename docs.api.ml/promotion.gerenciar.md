Gerenciar promoções
Importante:
A partir de 28/08, o limite máximo de desconto permitido passa de 70% para 80%. Essa mudança se aplica a todas as modalidades configuráveis pelo seller: LIGHTNING, DOD, SELLER_CAMPAIGN, DEAL, PRICE_DISCOUNT
Com o recurso /seller-promotions você pode centralizar todos os tipos de promoções disponíveis como Campanhas tradicionais (DEAL), Campanhas com participação do Mercado Livre (MARKETPLACE_CAMPAIGN), Descontos individuais (PRICE_DISCOUNT), Ofertas relâmpago (LIGHTNING), Ofertas do dia (DOD), Desconto por volume (VOLUME), desconto pré-acordado por item (PRE NEGOTIATED), campanha do vendedor (SELLER_CAMPAIGN), campanhas com co-participação automatizada (SMART), campanha de preços competitivos (PRICE_MATCHING), campanha de liquidação de estoque Full (UNHEALTHY_STOCK) e campanhas de cupons do vendedor (SELLER_COUPON_CAMPAIGN). Além dos novos tipos de ofertas que disponibilizamos.


Características das promoções

Nome da campanha	Tipo da campanha	Definição de preço	Sugestão de preço	Bonificação MELI	Stock para participar	Deadline	Aprovação
Tradicional	DEAL	Usuário define	Não	Não	Não	Sim	Sim
Campanhas com co-participação	MARKETPLACE CAMPAIGN	Usuário aceita	Não	Sim	Não	Sim	Não
Desconto por volume	VOLUME	Usuário aceita	Não	Sim	Não	Sim	Não
Oferta do dia	DOD	Usuário define	Sim	Não	Sim, informativo	Não	Não
Oferta relâmpago	LIGHTNING	Usuário define	Sim	Não	Sim, obrigatório	Não	Não
Desconto pré-acordado por item	PRE_NEGOTIATED	Usuário concordar e aceita	Não	Sim	Sim	Sim	Não
Campanha do vendedor	SELLER CAMPAIGN	Usuário define e aceita	Não	Não	Não	Sim	Não
Campanhas com co-participação automatizada	SMART	Usuário aceita	Não	Sim	Não	Sim	Não
Campanha de preços competitivos	PRICE_MATCHING	Usuário aceita	Não	Sim	Não	Sim	Não
Campanha de liquidação de estoque Full	UNHEALTHY_STOCK	Usuário concordar e aceita	Não	Sim	Sim	Sim	Não


Disponibilidade por país

Site	Campanha tradicional
(DEAL)	Campanha com co-participação
(MARKETPLACE CAMPAIGN)	Desconto individual
(PRICE DISCOUNT)	Desconto por volume
(VOLUME)	Desconto pré-acordado por item
(PRE_NEGOTIATED)	Oferta do dia
(DOD)	Oferta relâmpago
(LIGHTNING)	Campanhas com co-participação automatizada
(SMART)	Campanha de preços competitivos
(PRICE_MATCHING)	Campanha de liquidação de estoque Full
(UNHEALTHY_STOCK)	Campanha do vendedor
(SELLER_CAMPAIGN)
MLA, MLB, MLM, MCO, MLC, MLU, MPE.	





















MLV e MEC	






















Nota:
A campanha de cupons do vendedor (SELLER_COUPON_CAMPAIGN) esta disponível somente para MLB.

Promoções do vendedor
Lembre-se de que um usuário pode ter mais de um convite e de diferentes tipos.

Chamada:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' 'https://api.mercadolibre.com/seller-promotions/users/$USER_ID?app_version=v2'
Exemplo:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' 'https://api.mercadolibre.com/seller-promotions/users/1356551933?app_version=v2'
Resposta:

{
    "results": [
        {
            "id": "P-MLB1806015",
            "type": "MARKETPLACE_CAMPAIGN",
            "status": "started",
            "start_date": "2023-04-20T02:00:00Z",
            "finish_date": "2023-08-01T02:00:00Z",
            "deadline_date": "2023-08-01T01:00:00Z",
            "name": "Campanha de teste v2",
            "benefits": {
                "type": "REBATE",
                "meli_percent": 5,
                "seller_percent": 25
            }
        },
        {
            "id": "P-MLB1806017",
            "type": "VOLUME",
            "status": "started",
            "start_date": "2023-04-20T03:00:00Z",
            "finish_date": "2023-08-01T02:00:00Z",
            "deadline_date": "2023-08-01T01:00:00Z",
            "name": "Leva 3 paga 2",
            "benefits": {
                "type": "VOLUME",
                "meli_percent": 9.9999,
                "seller_percent": 23.3331,
                "name": "3x2",
                "buy_quantity": 3,
                "pay_quantity": 2,
                "item_discount_percent": 33.333
            }
        },
        {
            "id": "P-MLB1806019",
            "type": "DEAL",
            "status": "started",
            "start_date": "2023-04-20T03:00:00Z",
            "finish_date": "2023-08-01T02:00:00Z",
            "deadline_date": "2023-08-01T01:00:00Z",
            "name": "deals de teste v2"
        },
        {
            "id": "P-MLB1809008",
            "type": "DEAL",
            "status": "started",
            "start_date": "2023-04-21T21:00:00Z",
            "finish_date": "2023-08-01T02:00:00Z",
            "deadline_date": "2023-08-01T01:00:00Z",
            "name": "Deals de test v2"
        },
        {
            "id": "P-MLB1809009",
            "type": "DEAL",
            "status": "started",
            "start_date": "2023-04-21T23:00:00Z",
            "finish_date": "2023-08-01T02:00:00Z",
            "deadline_date": "2023-08-01T01:00:00Z",
            "name": "campanha de teste tahi"
        }
    ],
    "paging": {
        "offset": 0,
        "limit": 50,
        "total": 5
    }
 }
Campos de resposta
id: código de identificação da promoção.
type: tipo de oferta (DEAL, MARKETPLACE_CAMPAIGN, DOD, LIGHTNING, VOLUME, PRICE DISCOUNT, PRE_NEGOTIATED, SELLER_CAMPAIGN, SMART, PRICE_MATCHING, UNHEALTHY_STOCK y SELLER_COUPON_CAMPAIGN).
status: estados.
start_date: data de início da promoção.
finish_date: data de fim da promoção.
deadline_date: prazo máximo para aceitar o convite para participar da oferta.
name: nome da promoção.
deadline_date: prazo máximo para aceitar o convite para participar da promoção.
benefits: configurações de benefícios de promoção.


Itens candidatos
O recurso /seller-promotions/candidates permite identificar os itens convidados a fazer parte de uma promoção. Sempre que um item passa a ter o status candidate em uma promoção é enviada uma notificação com o candidate_id>, com esse recurso é possível identificar o item, a promoção e o status.


Chamada:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN'  https://api.mercadolibre.com/seller-promotions/candidates/$CANDIDATE_ID?app_version=v2
Exemplo:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN'  https://api.mercadolibre.com/seller-promotions/candidates/CANDIDATE- MLB1254949426-803130663?app_version=v2
Resposta:

{    
    "id": "CANDIDATE-MLB1254949426-803130663",    
    "item_id": "MLB1254949426",    
    "promotion_id": "P-MLB4629001",    
    "type": "MARKETPLACE_CAMPAIGN",    
    "status": {        
    "id": "candidate"    
  } 
}
Campos da resposta


id: código de identificação do candidato.
item_id: item associado ao candidato.
promotion_id: id da promoção.
type: tipo de promoção (DEAL, MARKETPLACE_CAMPAIGN, DOD, LIGHTNING, VOLUME, PRICE DISCOUNT, PRE_NEGOTIATED, SELLER_CAMPAIGN, SMART, PRICE_MATCHING, UNHEALTHY_STOCK y SELLER_COUPON_CAMPAIGN).
status: status do candidato.


Nota:
O id do candidato se obtêm através da notificação do tópico public candidate.

Consultar Ofertas
O recurso /seller-promotions/offers> permite identificar as alterações que ocorreram na oferta de um item. Todas as alterações são enviadas por meio de notificações com o offer_id, com esse recurso é possível identificar o item, a promoção e o estado.


Chamada:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' https://api.mercadolibre.com/seller-promotions/offers/$OFFERS_ID?app_version=v2
Exemplo:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' https://api.mercadolibre.com/seller-promotions/offers/OFFER-MLB1970246686-42701792?app_version=v2
Resposta:

{    
    "id": "OFFER-MLB1970246686-42701792",    
    "item_id": "MLB1970246686",    
    "promotion_id": "P-MLB3329001",    
    "type": "DEAL",    
    "status": {        
    "id": "ACTIVE"    
  } 
}
Campos da resposta

id: código de identificação da oferta.
item_id: item associado à oferta.
promotion_id: id da promoção.
type: tipo de promoção (DEAL, MARKETPLACE_CAMPAIGN, DOD, LIGHTNING, VOLUME, PRICE DISCOUNT, PRE_NEGOTIATED, SELLER_CAMPAIGN, SMART, PRICE_MATCHING, UNHEALTHY_STOCK e SELLER_COUPON_CAMPAIGN).
status: estado da oferta (programada, ativa, inativa).

Nota:
O id da oferta é obtido por meio de uma notificação do tópico ofertas públicas.
Consultar os detalhes da promoção
Realize a seguinte consulta para acessar os detalhes específicos de uma campanha tradicional, uma campanha com participação Mercado Livre e para os descontos por volume.

Chamada:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' 'https://api.mercadolibre.com/seller-promotions/promotions/$PROMOTION_ID?promotion_type=$PROMOTION_TYPE&app_version=v2'
Para obter mais informação, acesse as documentações por campanha.


Estados
A seguir, você pode encontrar os possíveis estados que os diferentes tipos de promoções podem ter:

Estados de campanha tradicional

Estado de uma campanha co-financiada

Estado de campanha com desconto por quantidade

Estado de campanha pré-acordada por item e Campanha de liquidação de estoque Full

Estado de campanha co-financiada automatizada e campanhas de preços competitivos

Cupons do vendedor



Consultar itens da promoção
Para conhecer os itens que fazem parte de uma determinada promoção pode-se fazer a seguinte consulta:

Nota:
Nesta consulta você irá obter o estado do item da campanha.
Chamada:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' 'https://api.mercadolibre.com/seller-promotions/promotions/$PROMOTIONS_ID/items?promotion_type=PROMOTION_TYPE&app_version=v2'
Além disso, você pode consultar os itens de uma campanha.


Tradicional
Co-financiada
Desconto por quantidade
Desconto pré-acordado por item e Campanha de liquidação de estoque Full
Oferta do dia
Oferta relâmpago
Do vendedor
Co-financiada automatizada e campanhas de preços competitivos
Cupons do vendedor
Filtros
Você pode aplicar filtros por item_id, status e status_item:

item_id: Permite filtrar por um item específico.
status: Permite filtrar pelo estado da oferta: started, pending ou candidate.
status_item: Permite filtrar pelo estado dos itens que fazem parte da campanha, podendo ser active ou paused.
Nota:
Quando o filtro status_item é enviado, apenas os itens correspondentes ao estado consultado serão retornados: "active" ou "paused". Se este parâmetro não for incluído, a consulta, por padrão, retornará apenas os itens ativos no Mercado Livre. Caso seja enviado um valor diferente de "active" ou "paused", será respondido com um 400 - Bad Request.

Chamada:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' https://api.mercadolibre.com/seller-promotions/promotions/$PROMOTION_ID/items?promotion_type=$PROMOTION_TYPE&status=$STATUS&item_id=$ITEM_ID&app_version=v2
Exemplo de filtro por item_id:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' https://api.mercadolibre.com/seller-promotions/promotions/MLA1111/items?promotion_type=DEAL&item_id=MLA604400000&app_version=v2
Resposta:

 {
   "results": [
       {
           "id": "MLA604400000",
           "status": "started",
           "price": 23968,
           "original_price": 28549
       }
   ],
   "paging": {...}
}
Exemplo de filtro por status:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' /seller-promotions/promotions/MLA1111/items?promotion_type=DEAL&status=started&app_version=v2
Resposta:

  {
   "results": [
       {
            "id": "MLA639970000",
            "status": "started",
            "price": 4037,
            "original_price": 4427
        },
        {
            "id": "MLA639973333",
            "status": "started",
            "price": 6007,
            "original_price": 6587
        },
],
   "paging": [...]
}
Exemplo de filtro por status_item:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' /seller-promotions/promotions/MLA1111/items?promotion_type=DEAL&status_item=active&app_version=v2
Resposta:

  {
   "results": [
       {
            "id": "MLA639970000",
            "status": "started",
            "price": 4037,
            "original_price": 4427
        },
        {
            "id": "MLA639973333",
            "status": "started",
            "price": 6007,
            "original_price": 6587
        },
],
   "paging": [...]
}
Paginação
Importante:
- O query param para enviar este valor começa a chamar-se search_after e já não searchAfter. Mas o searchAfter continuará a ser aceito durante algum tempo.
- O valor de search_after será unificado para utilizar apenas valores diferentes, eliminando a ambiguidade.
Para realizar a paginação você deve usar o parâmetro de search_after.
Na resposta GET, devolvemos o parâmetro searchAfter, que será utilizado para recorrer aos resultados. É necessário recuperar este ID e efetuar o seguinte request com o query param search_after={search_after}. Este ID é um string, por isso devem aceitar string e utilizá-lo mais tarde nas suas chamadas.


Nota:
Se não utilizar o parâmetro limit, serão retornados por default 50 itens do total. Você poderá adicionar um limit máximo de 50.
Chamada:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' 'https://api.mercadolibre.com/seller-promotions/promotions/$PROMOTIONS_ID/items?promotion_type=$PROMOTION_TYPE&app_version=v2&limit=50&search_after={$SEARCH_AFTER}'
Exemplo de paginação:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' 'https://api.mercadolibre.com/seller-promotions/promotions/P-MLB13451002MLB9377/items?promotion_type=DEAL&app_version=v2&limit=50&search_after=d3e3fb02371ca8e49ceb3e998c4a1b8da189235497375e55d3027c7dacf5a4ef0175b2aaca4f4a0fdf31299947d82ba661037482172ba7f9cfb1b0250d3134aa71c889367aa7c1401e4c3ff5bd70ee14337dfaa18c99bbe5e52dc3a2c1b55b195131903ecbc60a1c639e01dbecf11b15126d4b38cdb6122182acde2eca1b1a42'
Resposta:

"results": [
       {
           "id": "MLB2674512266",
           "status": "candidate",
           "price": 0,
           "original_price": 0
       },
       {
           "id": "MLB2674506199",
           "status": "candidate",
           "price": 0,
           "original_price": 0
       },
       {
           "id": "MLB2674506138",
           "status": "candidate",
           "price": 0,
           "original_price": 0
       },
       {
           "id": "MLB2674505931",
           "status": "candidate",
           "price": 0,
           "original_price": 0
       },
       {
           "id": "MLB2674505924",
           "status": "candidate",
           "price": 0,
           "original_price": 0
 
 […]
 
 "paging": {
       "searchAfter": 
       "d3e3fb02371ca8e49ceb3e998c4a1b8da189235497375e55d3027c7dacf5a4ef0175b2aaca4f4a0fdf31299947d82ba661037482172ba7f9cfb1b0250d3134aa71c889367aa7c1401e4c3ff5bd70ee14337dfaa18c99bbe5e52dc3a2c1b55b195131903ecbc60a1c639e01dbecf11b15126d4b38cdb6122182acde2eca3b5b55",
       "limit": 50,
       "total": 14424
   }
}


Considerações
Será retornado earch_after em todas as páginas, exceto na última página.
A única forma de avançar na resposta (paginar) é através da utilização deste parâmetro.
Ao iterar os resultados, cada chamada devolverá o search_after que deve ser utilizado na chamada seguinte.
Utilize sempre o search_after que foi oferecido pela resposta ao request, que pode mudar e expirar (têm um TTL de 5 minutos).
Não é possível efetuar a paginação para trás.


Como participar
Você pode participar de diversos tipos de promoções e até oferecer um desconto individual para itens:

Indicando itens para uma campanha tradicional.
Indicando itens para uma campanha com participação do Mercado Livre.
Indicando items para desconto por volume.
Aceitando desconto pré-acordado por item.
Indicando itens para una oferta del dia.
Indicando itens para uma oferta relâmpago.
Oferecendo um desconto individual para uma publicação.
Indicando itens para una campanha do vendedor.
Indicando itens para uma campanha Smart.

Consultar as promoções de itens
Este recurso retorna todas as promoções associadas a um item. A resposta indica o status de participação do item em cada promoção e o preço correspondente no momento da consulta. Não inclui informações gerais da promoção.

Chamada:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' https://api.mercadolibre.com/seller-promotions/items/$ITEM_ID?app_version=v2
Exemplo:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' https://api.mercadolibre.com/seller-promotions/items/MLB3538191898?app_version=v2
Resposta:


{
  "id": "C-MLB13967",
  "type": "SELLER_COUPON_CAMPAIGN",
  "sub_type": "FIXED_PERCENTAGE",
  "fixed_percentage": 15,
  "status": "candidate",
  "price": 0,
  "original_price": 20,
  "start_date": "2025-09-03T00:00:00",
  "finish_date": "2025-09-09T23:59:59",
  "name": "Test"
}
{
  "id": "C-MLB139959",
  "type": "SELLER_COUPON_CAMPAIGN",
  "sub_type": "FIXED_AMOUNT",
  "fixed_amount": 10,
  "status": "started",
  "price": 0,
  "original_price": 20,
  "start_date": "2025-09-03T00:00:00",
  "finish_date": "2025-09-09T23:59:59",
  "name": "Esportivo"
}
{
  "id": "P-MLB4912006",
  "type": "PRICE_MATCHING_MELI_ALL",
  "ref_id": "OFFER-MLB4141870813-10000236971",
  "status": "started",
  "price": 18.2,
  "meli_percentage": 9,
  "seller_percentage": 0,
  "original_price": 20,
  "name": "test_Livre"
}
{
  "id": "P-MLB5108026",
  "type": "SMART",
  "ref_id": "CANDIDATE-MLB5457079540-70000147624",
  "status": "candidate",
  "price": 82.67,
  "meli_percentage": 4.6,
  "seller_percentage": 12.7,
  "original_price": 100,
  "name": "Promo test "
}
{
  "type": "PRICE_DISCOUNT",
  "status": "candidate",
  "price": 0,
  "original_price": 20,
  "name": "",
  "min_discounted_price": 6,
  "max_discounted_price": 19,
  "suggested_discounted_price": 18
}
{
  "type": "PRICE_DISCOUNT",
  "status": "started",
  "price": 14,
  "original_price": 20,
  "start_date": "2025-09-09T00:00:00",
  "finish_date": "2025-09-10T23:59:59",
  "name": ""
}
{
  "id": "C-MLB13962",
  "type": "SELLER_CAMPAIGN",
  "sub_type": "FLEXIBLE_PERCENTAGE",
  "status": "candidate",
  "price": 0,
  "original_price": 20,
  "start_date": "2025-09-02T00:00:00",
  "finish_date": "2025-09-08T23:59:59",
  "name": "desc por porc",
  "min_discounted_price": 6,
  "max_discounted_price": 19,
  "suggested_discounted_price": 18
}
{
  "id": "C-MLB14160",
  "type": "SELLER_CAMPAIGN",
  "sub_type": "FLEXIBLE_PERCENTAGE",
  "status": "started",
  "price": 14,
  "original_price": 20,
  "start_date": "2025-09-09T00:00:00",
  "finish_date": "2025-09-15T23:59:59",
  "name": "seller campaign"
},
{
  "id": "LGH-MLB1000",
  "type": "LIGHTNING",
  "ref_id": "CANDIDATE-MLB4141935865-70000146658",
  "status": "candidate",
  "price": 0,
  "original_price": 18.99,
  "min_discounted_price": 5.7,
  "max_discounted_price": 18.04,
  "suggested_discounted_price": 17.1,
  "stock": {
    "min": 1,
    "max": 2
  }
},
{
  "id": "LGH-MLB1000",
  "type": "LIGHTNING",
  "ref_id": "OFFER-MLB4141870813-10000237588",
  "status": "pending",
  "price": 12.9,
  "original_price": 20,
  "stock": {
    "remaining_stock": 1
  }
},
{
  "id": "DOD-MLB1000",
  "type": "DOD",
  "ref_id": "CANDIDATE-MLB4141935865-70000146656",
  "status": "candidate",
  "price": 10.99,
  "original_price": 18.99,
  "min_discounted_price": 5.7,
  "max_discounted_price": 18.04,
  "suggested_discounted_price": 17.1,
  "stock": {
    "min": 1,
    "max": 2
  }
},
{
  "id": "DOD-MLB1000",
  "type": "DOD",
  "ref_id": "OFFER-MLB4141870813-10000237589",
  "status": "pending",
  "price": 12.9,
  "original_price": 20,
  "stock": {}
}
{
  "id": "P-MLB5106026",
  "type": "DEAL",
  "status": "started",
  "price": 13.26,
  "original_price": 18.99,
  "start_date": "2025-07-30T16:00:00-03:00",
  "finish_date": "2025-10-04T23:00:00-03:00",
  "name": "Test_nuevo "
},
{
  "id": "P-MLB5106026",
  "type": "DEAL",
  "status": "candidate",
  "price": 0,
  "original_price": 18.99,
  "start_date": "2025-07-30T16:00:00-03:00",
  "finish_date": "2025-10-04T23:00:00-03:00",
  "name": "Test Tier 1 - nuevo ",
  "min_discounted_price": 5.7,
  "max_discounted_price": 18.04,
  "suggested_discounted_price": 17.1
},
{
  "id": "P-MLB4914006",
  "type": "MARKETPLACE_CAMPAIGN",
  "status": "candidate",
  "price": 80,
  "meli_percentage": 4,
  "seller_percentage": 16,
  "original_price": 100,
  "start_date": "2025-07-10T18:00:00Z",
  "finish_date": "2025-09-27T02:00:00Z",
  "name": "Test_refresh "
},
{
  "id": "P-MLB4914006",
  "type": "MARKETPLACE_CAMPAIGN",
  "status": "started",
  "price": 80,
  "meli_percentage": 4,
  "seller_percentage": 16,
  "original_price": 100,
  "start_date": "2025-07-10T18:00:00Z",
  "finish_date": "2025-09-27T02:00:00Z",
  "name": "Test_refresh "
},
{
  "id": "P-MLU4942004",
  "type": "PRE_NEGOTIATED",
  "ref_id": "CANDIDATE-MLU760878674-70000115453",
  "status": "candidate",
  "price": 4338,
  "meli_percentage": 4.2,
  "seller_percentage": 4.2,
  "original_price": 4738,
  "name": "prene_test"
},
{
  "id": "P-MLB5128002",
  "type": "BANK",
  "ref_id": "OFFER-MLB4141935865-10000237044",
  "sub_type": "COFINANCED",
  "status": "started",
  "meli_percentage": 6,
  "seller_percentage": 8,
  "original_price": 18.99,
  "start_date": "2025-09-04T11:54:50Z",
  "finish_date": "2025-10-05T02:00:00Z",
  "name": "Desconto no Pix",
  "payment_method": "PIX"
},
{
  "id": "P-MLB5128002",
  "type": "BANK",
  "ref_id": "CANDIDATE-MLB4141921895-70000146801",
  "sub_type": "COFINANCED",
  "status": "candidate",
  "meli_percentage": 6,
  "seller_percentage": 8,
  "original_price": 239.78,
  "start_date": "2025-08-01T14:00:00Z",
  "finish_date": "2025-10-05T02:00:00Z",
  "name": "Desconto no Pix",
  "payment_method": "PIX"
}

}
Campos de resposta:

id: Identificador da promoção

status: Status específico do item na promoção:

candidate: O item é elegível e pode participar da promoção
started: O item já está participando ativamente da promoção
pending: O item foi opt-in, mas a oferta ainda não iniciou
original_price: preço do item sem desconto.

min_discounted_price: Preço mínimo permitido para o item na promoção. Reflete o maior desconto possível.

max_discounted_price: Preço máximo pelo qual o item pode ser ofertado na promoção, garantindo descontos viáveis.

suggested_discounted_price: Preço sugerido para uma oferta atraente, baseado no histórico e contexto do item. Pode ser null se não houver sugestão disponível.


De acordo com o tipo de promoção

Deal

top_deal_price: Preço exclusivo disponível apenas para compradores em destaque (níveis 3 e 6 do Mercado Pontos). Esse campo aparece apenas se o item estiver ativo na campanha e o seller o tiver configurado no momento da adesão.


Marketplace campaign

ref_id: ID da oferta ou candidato (presente somente quando o status é started).

meli_percentage: Percentual de desconto oferecido pelo Mercado Livre.

seller_percentage: Percentual de desconto oferecido pelo vendedor.

price: preço do item na campanha


Seller campaign

sub_type: FLEXIBLE_PERCENTAGE.

price: preço do item na campanha


Volume

buy_quantity/pay_quantity_discount_percentage: preenchido conforme o subtipo da promoção.

allow_combination: permite a combinação de itens.

sub_type: pode ser BNGM - BNSP - SPONTH.


Oferta do dia e Oferta relâmpago

stock: Informação sobre o estoque mínimo e máximo requerido para que o item possa se candidatar à promoção.


Cupons

fixed_percentage: Percentual de desconto oferecido (apenas para o subtipo FIXED_PERCENTAGE).

sub_type: Subtipo da campanha. Indica se o cupom é de valor fixo (FIXED_AMOUNT) ou percentual (FIXED_PERCENTAGE).

fixed_amount: Valor fixo de desconto concedido (apenas para o subtipo FIXED_AMOUNT).




Modificar itens
Para modificar os itens que estão participando de uma oferta, pode fazer isso da seguinte maneira:

Modificar itens de uma campanha tradicional.
Modificar itens de uma campanha com participação do Mercado Livre.
Modificar itens de uma campanha com desconto por volume.
Nota:
Para editar os descontos individuais (PRICE DISCOUNT), as ofertas do dia (DOD) e as ofertas relâmpago (LIGHTNING) você deve excluir a promoção e aplicá-la novamente.


Delete massivo de ofertas
É possível eliminar em massa todas as ofertas que estão no item.

Nota:
Este delete massivo não se aplica para casos de ofertas de campanhas do tipo DOD e LIGHTNING. Para essas ofertas, é necessário continuar eliminando uma campanha por vez.

curl -X DELETE -H 'Authorization: Bearer $ACCESS_TOKEN' https://api.mercadolibre.com/seller-promotions/items/$ITEM_ID?app_version=v2
Exemplo:

curl -X DELETE -H 'Authorization: Bearer $ACCESS_TOKEN' https://api.mercadolibre.com/seller-promotions/items/MLA1399846831?app_version=v2
Resposta:


 {
   "successful_ids": [
       {
           "offer_id": "OFFER-MLA1399846831-10000081416",
           "error": null
       },
       {
           "offer_id": "OFFER-MLA1399846831-10000081567",
           "error": null
       }
   ],
   "errors": []
}
Em casos que o item tenha campanhas que não podem ser deletadas de forma massiva, a chamada terá uma resposta http 200, porém o response irá conter as mensagens de erros.


Exemplo onde nenhuma oferta pode ser eliminada:


{
   "successful_ids": [],
   "errors": [
       {
           "offer_id": "OFFER-MLA1399846831-10000081416",
           "error": "The offer of type DOD not allowed for delete."
       },
       {
           "offer_id": "OFFER-MLA1399846831-10000081828",
           "error": "The offer could not be deleted. Try again."
       }
   ]
}
Exemplo onde as ofertas foram eliminadas corretamente e também ocorreram erros:


{
   "successful_ids": [
       {
           "offer_id": "OFFER-MLA1399846831-10000081416",
           "error": null
       },
       {
           "offer_id": "OFFER-MLA1399846831-10000081417",
           "error": null
       }
   ],
   "errors": [
       {
           "offer_id": "OFFER-MLA1399846831-10000081418",
           "error": "The offer of type DOD not allowed for delete."
       },
       {
           "offer_id": "OFFER-MLA1399846831-10000081419",
           "error": "The offer could not be deleted. Try again."
       }
   ]
}
Possíveis erros
423_ENTITY_LOCKED: A solicitação não pôde ser processada porque o item está temporariamente bloqueado para realizar solicitações. A solicitação pode ser tentada novamente após alguns segundos.

400_BAD_REQUEST: Quando o formato do item é inválido.


Eliminar itens
Com este recurso é possível eliminar uma oferta do item antes que o prazo acabe:

Eliminando itens de uma campanha tradicional.
Eliminando itens de uma campanha com participação do Mercado Livre.
Eliminando itens em uma campanha de desconto por volume.
Eliminando desconto pré-acordado por item.
Eliminando itens em uma oferta do dia.
Eliminando itens em uma oferta relâmpago.
Eliminando desconto individual para um item.

Gestão de lista de exclusão para Campanhas Automáticas
Com este recurso, você poderá gerenciar a lista de exclusão automática para as promoções no Mercado Livre. Se deseja evitar que determinados sellers ou produtos participem de campanhas de forma automática, este guia mostrará como fazê-lo.


Consulta por Sellers
Você pode verificar se um seller está excluído da participação automática em promoções.


Chamada:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' 
'https://api.mercadolibre.com/seller-promotions/exclusion-list/seller?app_version=v2'
Resposta:

{
  "excluded": {not_excluded}
}
Parâmetros:

excluded: Indica se o seller está excluído.
"not_excluded": Não está excluído.
"excluded": Está excluído.
Gerenciar sellers da Lista de Exclusão
Você pode adicionar ou remover um seller da lista de exclusão para controlar sua participação em promoções automáticas.

Importante: Mercado Livre não criará ofertas de participação automática para sellers excluídos.


Chamada:

curl -X POST -H 'Authorization: Bearer $ACCESS_TOKEN'
    'https://api.mercadolibre.com/seller-promotions/exclusion-list/seller?app_version=v2'
    --data '{
    "exclusion_status": "true" 
    }'   
 
Parâmetros:

exclusion_status: Define a ação a realizar.
"true": Excluir o seller.
"false": Remover da exclusão.
Consulta por items
Você pode verificar se um item está excluído da participação automática em promoções.


Chamada:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' 
    'https://api.mercadolibre.com/seller-promotions/exclusion-list/seller/{item_id}?app_version=v2'
Resposta:

{
  "excluded": {excluded}
}
Parâmetros:

excluded: Indica se o item está excluído.
"excluded": Está excluído.
"not_excluded": Não está excluído.
Gerenciar items da Lista de Exclusão
Você pode adicionar ou remover um item da lista de exclusão para evitar ou permitir sua participação em promoções automáticas.

Importante: Mercado Livre não criará ofertas de participação automática para items excluídos.


Chamada:

curl -X POST -H 'Authorization: Bearer $ACCESS_TOKEN'
   https://api.mercadolibre.com/seller-promotions/exclusion-list/item?app_version=v2
--data '{
    "item_id": "12345678",
    "exclusion_status": "false"
}'
Parâmetros:

item_id: ID do produto a modificar.
exclusion: Define a ação a realizar.
"true": Excluir o item.
"false": Remover da exclusão.
Campanha de teste
Para fazer testes com campanhas teste, envie os dados de seu usuário e itens no seguinte Formulario.
Lembre-se de que os usuários quanto itens devem ser testes.


Nota:
Você deve adicionar o parâmetro version=test dentro das chamadas para interagir com as promoções de teste.