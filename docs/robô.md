## Brifieng do robô

Qualidade do anúncio
Promoção
Anúncio que vai ser desativado/ja esta sendo afetado

Anúncio:
-Retornar os que estão elegiveis para catalago
-Os que estão sofrendo, com possibilidade de serem pausados (em geral)
-Anúnciado em categoria incorreta antes que seja pausado
-Foto com possibilidade de ser pausado
- Qualidade do anúncio que não retornar 
-Parcelamento
-Clips
-Estoque

Qualidade do anúncio para nós:
-Promoção
-Preço de atacado
-Imagens
-Preço mais alto que concorrência
-Flex

Identificar itens com problemas com estoque full/flex
Aonde esses itens fica parado sem venda e acaba perdendo pontuação do flex.

Promoção: 
Padrão m1 - Padrão m2 (Bolar um plano para entrar nas Promoções relevantes - passando de um para o outro.)
Pegar os itens ja precificados e comparar com preço para sinalizar quando tiver diferente 


ATENÇÃO: TOMAR CUIDADO PARA QUE O ENDPOINT QUE RETORNA OS POSSIVEIS ITENS DE CAIDA NÃO SEJA RELACIONADO COM A EXPERIENCIA DE COMPRA


## Catálogo

Url: https://developers.mercadolivre.com.br/pt_br/concorrencia-em-catalogo#Detalhe-da-concorr%C3%AAncia

Elegibilidade de catalogo: https://developers.mercadolivre.com.br/pt_br/elegibilidade-de-catalogo

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN'
https://api.mercadolibre.com/users/$USER_ID/items/search?tags=catalog_listing_eligible

## Response modelo
{
   "seller_id":"658869707",
   "query":null,
   "paging":{
      "limit":50,
      "offset":0,
      "total":0
   },
   "results":[
    "MLA123789456",
    "MLA456789123",
    "MLA132465798"
   ],
   "orders":[...
   ],
   "available_orders":[...
                ]
}

## Gerenciar moderações

Url: https://developers.mercadolivre.com.br/pt_br/gerenciar-moderacoes

Este guia irá te ajudar a consultar, entender e agir sobre as moderações aplicadas às suas publicações.

Inativa: A publicação foi removida, o vendedor não pode modificá-la ou recuperá-la.
Inativa para revisar: A publicação foi pausada e pode ser reativada realizando alterações nela.
Ativa com perda de exposição: A publicação está perdendo exposição e é necessário fazer mudanças nas fotos ou completar a ficha técnica para que atenda aos requisitos.

Nota:
O moderation_reference_id segue o formato: element_id + "-” + element_type.
Para construí-lo corretamente a partir de uma notificação do tópico /items, pegue o valor do campo source e adicione o sufixo -ITM.

Sufixos: ITM: publicação | QUE: perguntas e respostas | REV: avaliações de produtos.

Exemplo: Notificação → id: MLA1234567890 → moderation_reference_id: MLA1234567890-ITM .

curl -L -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' 
'https://api.mercadolibre.com/moderations/last_moderation/$MODERATION_REFERENCE_ID'

## Response modelo

[
  {
    "name": "POOR_QUALITY_THUMBNAIL",
    "id": "7123400815",
    "date_created": "2021-04-14T10:47:05.270-0400",
    "evidences": [
      {
        "text_matched": "604505-MLA82848669458_022025",
        "section_name": "pictures"
      },
      {
        "text_matched": "MLA29272",
        "section_name": "category"
      }
    ],
    "wordings": [
      {
        "type": "REMEDY",
        "value": "Corrija sua publicação para vender no Mercado Livre."
      },
      {
        "type": "REASON",
        "value": "Seu anúncio foi pausado porque, aparentemente, descumpre nossas Políticas de Cadastro de Anúncios."
      }
    ]
  }
]

Campos da resposta
name: nome do filtro que gerou a moderação
id: identificador único da moderação ativa. Uma vez que a moderação é resolvida, deixa de existir e não deve ser usado como referência persistente.
date_created: data de criação da moderação. Formato: YYYY-MM-DD
evidences: referência de onde a infração foi encontrada
text_matched: Valor ou texto específico que foi detectado como infração (por exemplo, um ID de imagem ou categoria).
section_name: Seção do conteúdo onde a infração foi identificada. Por exemplo: pictures, category.
wordings: Mensagens explicativas associadas à moderação
type: REASON: motivo da infração | REMEDY: ação sugerida para corrigi-la
value: Texto da mensagem correspondente, dirigido ao usuário, explicando o motivo ou a ação a tomar.

## Fullfiment

Url: http://developers.mercadolivre.com.br/pt_br/envios-fulfillment


## Catalogo competição

GET https://api.mercadolibre.com/items/{ITEM_ID}/price_to_win?version=v2

## Response modelo  
{
    "item_id": "MLB5023705370",
    "current_price": 32,
    "currency_id": "BRL",
    "price_to_win": 32,
    "boosts": [
        {
            "id": "fulfillment",
            "status": "boosted",
            "description": "Envios Full"
        },
        {
            "id": "free_installments",
            "status": "opportunity",
            "description": "Pagamento sem juros"
        },
        {
            "id": "free_shipping",
            "status": "boosted",
            "description": "Frete grátis"
        },
        {
            "id": "shipping_collect",
            "status": "opportunity",
            "description": "Envios com coleta"
        },
        {
            "id": "same_day_shipping",
            "status": "not_apply",
            "description": "Envios no mesmo dia"
        }
    ],
    "status": "winning",
    "consistent": true,
    "visit_share": "maximum",
    "competitors_sharing_first_place": 0,
    "reason": [],
    "catalog_product_id": "MLB39458129",
    "winner": {
        "item_id": "MLB5023705370",
        "price": 32,
        "currency_id": "BRL",
        "boosts": [
            {
                "id": "fulfillment",
                "status": "boosted",
                "description": "Envios Full"
            },
            {
                "id": "free_installments",
                "status": "opportunity",
                "description": "Pagamento sem juros"
            },
            {
                "id": "free_shipping",
                "status": "boosted",
                "description": "Frete grátis"
            },
            {
                "id": "shipping_collect",
                "status": "opportunity",
                "description": "Envios com coleta"
            },
            {
                "id": "same_day_shipping",
                "status": "not_apply",
                "description": "Envios no mesmo dia"
            }
        ]
    }
}

boosted ✅
Você TEM esse benefício ativo
opportunity ⚠️
Você NÃO TEM, mas se adicionar, melhora suas chances
not_applicable ⛔
Não se aplica ao seu produto


Endpoint para identificar itens que estão no catalogo
https://api.mercadolibre.com/users/$USER_ID/items/search?catalog_listing=true

## Response modelo
{
    "seller_id": "1894336444",
    "results": [
        "MLB5003383484",
        "MLB5023705370",
        "MLB3895978955",
        "MLB3952565737",
        "MLB3952472979",
        "MLB5267381244",
        "MLB5297059364",
        "MLB4058982655",
        "MLB3800023215",
        "MLB4115561171",
        "MLB4115522515",
        "MLB4115521879",
        "MLB5484026278",
        "MLB4119113265",
        "MLB4119000065",
        "MLB5829778998",
        "MLB4310830725"
    ],
    "paging": {
        "limit": 50,
        "offset": 0,
        "total": 17
    },
    "query": null,
    "orders": [
        {
            "id": "stop_time_asc",
            "name": "Order by stop time ascending"
        }
    ],
    "available_orders": [
        {
            "id": "stop_time_asc",
            "name": "Order by stop time ascending"
        },
        {
            "id": "stop_time_desc",
            "name": "Order by stop time descending"
        },
        {
            "id": "start_time_asc",
            "name": "Order by start time ascending"
        },
        {
            "id": "start_time_desc",
            "name": "Order by start time descending"
        },
        {
            "id": "available_quantity_asc",
            "name": "Order by available quantity ascending"
        },
        {
            "id": "available_quantity_desc",
            "name": "Order by available quantity descending"
        },
        {
            "id": "sold_quantity_asc",
            "name": "Order by sold quantity ascending"
        },
        {
            "id": "sold_quantity_desc",
            "name": "Order by sold quantity descending"
        },
        {
            "id": "price_asc",
            "name": "Order by price ascending"
        },
        {
            "id": "price_desc",
            "name": "Order by price descending"
        },
        {
            "id": "last_updated_desc",
            "name": "Order by lastUpdated descending"
        },
        {
            "id": "last_updated_asc",
            "name": "Order by last updated ascending"
        },
        {
            "id": "total_sold_quantity_asc",
            "name": "Order by total sold quantity ascending"
        },
        {
            "id": {
                "id": "total_sold_quantity_desc",
                "field": "sold_quantity",
                "missing": "_last",
                "order": "desc"
            },
            "name": "Order by total sold quantity descending"
        },
        {
            "id": {
                "id": "inventory_id_asc",
                "field": "inventory_id",
                "missing": "_last",
                "order": "asc"
            },
            "name": "Order by inventory id ascending"
        }
    ]
}