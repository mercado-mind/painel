## Consultar anunciante
Os anunciantes (advertiser_id) são aqueles que investem um orçamento para a criação e distribuição de anúncios publicitários, com o objetivo de promover seus produtos ou serviços. Consulte a lista de anunciantes que tem acesso a um usuário, segundo o tipo de produto que se requer.

https://api.mercadolibre.com/advertising/advertisers?product_id=PADS

## MODELO DE RETORNO ESPERADO

{
    "advertisers": [
        {
            "advertiser_id": 490504,
            "site_id": "MLB",
            "advertiser_name": "DIVERSOSAQUI1978",
            "account_name": "MLB-DIVERSOSAQUI1978-1881231182"
        }
    ]
}

## Pesquisa e métricas de todas as campanhas
Obtenha todas as campanhas de um anunciante e também suas métricas correspondentes.

https://api.mercadolibre.com/advertising/$ADVERTISER_SITE_ID/advertisers/$ADVERTISER_ID/product_ads/campaigns/search?limit=50&offset=0&date_from=2025-06-01&date_to=2025-07-20&metrics=clicks,prints,ctr,cost,cpc,acos,organic_units_quantity,organic_units_amount,organic_items_quantity,direct_items_quantity,indirect_items_quantity,advertising_items_quantity,cvr,roas,sov,direct_units_quantity,indirect_units_quantity,units_quantity,direct_amount,indirect_amount,total_amount


## MODELO DE RETORNO ESPERADO

{
    "paging": {
        "offset": 0,
        "total": 14,
        "limit": 4
    },
    "results": [
        {
            "id": 352851135,
            "name": "Crescimento (Curva B)",
            "status": "active",
            "last_updated": "2026-02-10T09:23:58.000Z",
            "date_created": "2025-05-19T21:18:19.000Z",
            "strategy": "PROFITABILITY",
            "acos_target": 10.0,
            "acos_top_search_target": 0.0,
            "roas_target": 10.0,
            "channel": "marketplace",
            "advertiser_id": 490504,
            "salesforce_event_id": 14,
            "budget": 20.0,
            "automatic_budget": false,
            "metrics": {
                "clicks": 29,
                "prints": 27542,
                "cost": 8.28,
                "cpc": 0.29,
                "ctr": 0.11,
                "direct_amount": 178.84,
                "indirect_amount": 70.5,
                "total_amount": 249.34,
                "direct_units_quantity": 8,
                "indirect_units_quantity": 3,
                "units_quantity": 11,
                "direct_items_quantity": 7,
                "indirect_items_quantity": 3,
                "advertising_items_quantity": 10,
                "organic_units_quantity": 4,
                "organic_units_amount": 80.0,
                "organic_items_quantity": 4,
                "acos": 3.32,
                "cvr": 37.93,
                "roas": 30.11,
                "sov": 71.43
            }
        },
        {
            "id": 353325531,
            "name": "Visibilidade (Curva C)",
            "status": "active",
            "last_updated": "2026-02-10T10:25:30.000Z",
            "date_created": "2025-07-09T23:50:06.000Z",
            "strategy": "PROFITABILITY",
            "acos_target": 10.0,
            "acos_top_search_target": 0.0,
            "roas_target": 10.0,
            "channel": "marketplace",
            "advertiser_id": 490504,
            "salesforce_event_id": 14,
            "budget": 15.0,
            "automatic_budget": false,
            "metrics": {
                "clicks": 33,
                "prints": 19338,
                "cost": 9.65,
                "cpc": 0.29,
                "ctr": 0.17,
                "direct_amount": 141.8,
                "indirect_amount": 41.56,
                "total_amount": 183.36,
                "direct_units_quantity": 7,
                "indirect_units_quantity": 2,
                "units_quantity": 9,
                "direct_items_quantity": 6,
                "indirect_items_quantity": 2,
                "advertising_items_quantity": 8,
                "organic_units_quantity": 3,
                "organic_units_amount": 59.0,
                "organic_items_quantity": 3,
                "acos": 5.26,
                "cvr": 27.27,
                "roas": 19.0,
                "sov": 72.73
            }
        },
        {
            "id": 355393203,
            "name": "Curva - Potencial",
            "status": "active",
            "last_updated": "2026-02-10T11:17:45.000Z",
            "date_created": "2025-12-11T21:09:07.000Z",
            "strategy": "PROFITABILITY",
            "acos_target": 8.33,
            "acos_top_search_target": 0.0,
            "roas_target": 12.0,
            "channel": "marketplace",
            "advertiser_id": 490504,
            "salesforce_event_id": 14,
            "budget": 20.0,
            "automatic_budget": false,
            "metrics": {
                "clicks": 65,
                "prints": 21108,
                "cost": 27.54,
                "cpc": 0.42,
                "ctr": 0.31,
                "direct_amount": 232.06,
                "indirect_amount": 0.0,
                "total_amount": 232.06,
                "direct_units_quantity": 8,
                "indirect_units_quantity": 0,
                "units_quantity": 8,
                "direct_items_quantity": 8,
                "indirect_items_quantity": 0,
                "advertising_items_quantity": 8,
                "organic_units_quantity": 14,
                "organic_units_amount": 362.0,
                "organic_items_quantity": 14,
                "acos": 11.87,
                "cvr": 12.31,
                "roas": 8.43,
                "sov": 36.36
            }
        },
        {
            "id": 353911430,
            "name": "Rentabilidade (Curva A)",
            "status": "active",
            "last_updated": "2026-02-10T08:50:14.000Z",
            "date_created": "2025-09-02T19:57:07.000Z",
            "strategy": "PROFITABILITY",
            "acos_target": 6.67,
            "acos_top_search_target": 0.0,
            "roas_target": 15.0,
            "channel": "marketplace",
            "advertiser_id": 490504,
            "salesforce_event_id": 14,
            "budget": 25.0,
            "automatic_budget": false,
            "metrics": {
                "clicks": 35,
                "prints": 25192,
                "cost": 9.88,
                "cpc": 0.28,
                "ctr": 0.14,
                "direct_amount": 194.59,
                "indirect_amount": 19.97,
                "total_amount": 214.56,
                "direct_units_quantity": 5,
                "indirect_units_quantity": 1,
                "units_quantity": 6,
                "direct_items_quantity": 5,
                "indirect_items_quantity": 1,
                "advertising_items_quantity": 6,
                "organic_units_quantity": 12,
                "organic_units_amount": 503.0,
                "organic_items_quantity": 12,
                "acos": 4.6,
                "cvr": 17.14,
                "roas": 21.72,
                "sov": 33.33
            }
        }
    ]
}

## Métricas diárias de campanhas

É só adicionar ao endpoint de "pesquisa e métricas de todas as campanhas" o parâmetro &aggregation_type=DAILY

Ficando desse modo: https://api.mercadolibre.com/advertising/$ADVERTISER_SITE_ID/advertisers/$ADVERTISER_ID/product_ads/campaigns/search?limit=50&offset=0&date_from=2025-06-01&date_to=2025-07-20&metrics=clicks,prints,ctr,cost,cpc,acos,organic_units_quantity,organic_units_amount,organic_items_quantity,direct_items_quantity,indirect_items_quantity,advertising_items_quantity,cvr,roas,sov,direct_units_quantity,indirect_units_quantity,units_quantity,direct_amount,indirect_amount,total_amount&aggregation_type=DAILY

## MODELO DE RETORNO ESPERADO

{
    "results": [
        {
            "clicks": 0,
            "prints": 0,
            "cost": 0.0,
            "cpc": 0.0,
            "direct_amount": 0.0,
            "indirect_amount": 0.0,
            "total_amount": 0.0,
            "direct_units_quantity": 0,
            "indirect_units_quantity": 0,
            "units_quantity": 0,
            "direct_items_quantity": 0,
            "indirect_items_quantity": 0,
            "advertising_items_quantity": 0,
            "organic_units_quantity": 0,
            "organic_items_quantity": 0,
            "acos": 0.0,
            "organic_units_amount": 0.0,
            "sov": 0.0,
            "ctr": 0.0,
            "cvr": 0.0,
            "roas": 0.0,
            "date": "2026-02-09"
        },
        {
            "clicks": 0,
            "prints": 0,
            "cost": 0.0,
            "cpc": 0.0,
            "direct_amount": 0.0,
            "indirect_amount": 0.0,
            "total_amount": 0.0,
            "direct_units_quantity": 0,
            "indirect_units_quantity": 0,
            "units_quantity": 0,
            "direct_items_quantity": 0,
            "indirect_items_quantity": 0,
            "advertising_items_quantity": 0,
            "organic_units_quantity": 0,
            "organic_items_quantity": 0,
            "acos": 0.0,
            "organic_units_amount": 0.0,
            "sov": 0.0,
            "ctr": 0.0,
            "cvr": 0.0,
            "roas": 0.0,
            "date": "2026-02-10"
        }
    ]
}

## Métricas sumarizadas de campanhas

Obtenha as métricas de todas as campanhas de um anunciante.

https://api.mercadolibre.com/advertising/mlb/advertisers/490504/product_ads/campaigns/search?limit=50&offset=0&date_from=2026-02-08&date_to=2026-02-09&metrics=clicks,prints,ctr,cost,cpc,acos,organic_units_quantity,organic_units_amount,organic_items_quantity,direct_items_quantity,indirect_items_quantity,advertising_items_quantity,cvr,roas,sov,direct_units_quantity,indirect_units_quantity,units_quantity,direct_amount,indirect_amount,total_amount&metrics_summary=true

{
    "paging": {
        "offset": 0,
        "total": 14,
        "limit": 50
    },
    "results": [
        {
            "id": 352851135,
            "name": "Crescimento (Curva B)",
            "status": "active",
            "last_updated": "2026-02-10T09:23:58.000Z",
            "date_created": "2025-05-19T21:18:19.000Z",
            "strategy": "PROFITABILITY",
            "acos_target": 10.0,
            "acos_top_search_target": 0.0,
            "roas_target": 10.0,
            "channel": "marketplace",
            "advertiser_id": 490504,
            "salesforce_event_id": 14,
            "budget": 20.0,
            "automatic_budget": false,
            "metrics": {
                "clicks": 57,
                "prints": 44205,
                "cost": 12.65,
                "cpc": 0.22,
                "ctr": 0.13,
                "direct_amount": 220.85,
                "indirect_amount": 57.6,
                "total_amount": 278.45,
                "direct_units_quantity": 10,
                "indirect_units_quantity": 3,
                "units_quantity": 13,
                "direct_items_quantity": 9,
                "indirect_items_quantity": 3,
                "advertising_items_quantity": 12,
                "organic_units_quantity": 4,
                "organic_units_amount": 79.0,
                "organic_items_quantity": 4,
                "acos": 4.54,
                "cvr": 22.81,
                "roas": 22.01,
                "sov": 75.0
            }
        },
        {
            "id": 353325531,
            "name": "Visibilidade (Curva C)",
            "status": "active",
            "last_updated": "2026-02-10T10:25:30.000Z",
            "date_created": "2025-07-09T23:50:06.000Z",
            "strategy": "PROFITABILITY",
            "acos_target": 10.0,
            "acos_top_search_target": 0.0,
            "roas_target": 10.0,
            "channel": "marketplace",
            "advertiser_id": 490504,
            "salesforce_event_id": 14,
            "budget": 15.0,
            "automatic_budget": false,
            "metrics": {
                "clicks": 51,
                "prints": 29725,
                "cost": 14.17,
                "cpc": 0.28,
                "ctr": 0.17,
                "direct_amount": 141.8,
                "indirect_amount": 98.86,
                "total_amount": 240.66,
                "direct_units_quantity": 7,
                "indirect_units_quantity": 5,
                "units_quantity": 12,
                "direct_items_quantity": 7,
                "indirect_items_quantity": 5,
                "advertising_items_quantity": 12,
                "organic_units_quantity": 5,
                "organic_units_amount": 102.0,
                "organic_items_quantity": 5,
                "acos": 5.89,
                "cvr": 23.53,
                "roas": 16.98,
                "sov": 70.59
            }
        },
        {
            "id": 355393203,
            "name": "Curva - Potencial",
            "status": "active",
            "last_updated": "2026-02-10T11:17:45.000Z",
            "date_created": "2025-12-11T21:09:07.000Z",
            "strategy": "PROFITABILITY",
            "acos_target": 8.33,
            "acos_top_search_target": 0.0,
            "roas_target": 12.0,
            "channel": "marketplace",
            "advertiser_id": 490504,
            "salesforce_event_id": 14,
            "budget": 20.0,
            "automatic_budget": false,
            "metrics": {
                "clicks": 109,
                "prints": 34378,
                "cost": 39.95,
                "cpc": 0.37,
                "ctr": 0.32,
                "direct_amount": 423.58,
                "indirect_amount": 0.0,
                "total_amount": 423.58,
                "direct_units_quantity": 14,
                "indirect_units_quantity": 0,
                "units_quantity": 14,
                "direct_items_quantity": 14,
                "indirect_items_quantity": 0,
                "advertising_items_quantity": 14,
                "organic_units_quantity": 24,
                "organic_units_amount": 971.0,
                "organic_items_quantity": 24,
                "acos": 9.43,
                "cvr": 12.84,
                "roas": 10.6,
                "sov": 36.84
            }
        },
        {
            "id": 353911430,
            "name": "Rentabilidade (Curva A)",
            "status": "active",
            "last_updated": "2026-02-10T08:50:14.000Z",
            "date_created": "2025-09-02T19:57:07.000Z",
            "strategy": "PROFITABILITY",
            "acos_target": 6.67,
            "acos_top_search_target": 0.0,
            "roas_target": 15.0,
            "channel": "marketplace",
            "advertiser_id": 490504,
            "salesforce_event_id": 14,
            "budget": 25.0,
            "automatic_budget": false,
            "metrics": {
                "clicks": 38,
                "prints": 34010,
                "cost": 9.23,
                "cpc": 0.24,
                "ctr": 0.11,
                "direct_amount": 193.69,
                "indirect_amount": 0.0,
                "total_amount": 193.69,
                "direct_units_quantity": 5,
                "indirect_units_quantity": 0,
                "units_quantity": 5,
                "direct_items_quantity": 5,
                "indirect_items_quantity": 0,
                "advertising_items_quantity": 5,
                "organic_units_quantity": 16,
                "organic_units_amount": 657.0,
                "organic_items_quantity": 16,
                "acos": 4.77,
                "cvr": 13.16,
                "roas": 20.98,
                "sov": 23.81
            }
        }
    ],
    "metrics_summary": {
        "clicks": 255,
        "prints": 142318,
        "cost": 76.0,
        "cpc": 0.3,
        "ctr": 0.18,
        "direct_amount": 979.92,
        "indirect_amount": 156.46,
        "total_amount": 1136.38,
        "direct_units_quantity": 36,
        "indirect_units_quantity": 8,
        "units_quantity": 44,
        "direct_items_quantity": 35,
        "indirect_items_quantity": 8,
        "advertising_items_quantity": 43,
        "organic_units_quantity": 49,
        "organic_units_amount": 1809.0,
        "organic_items_quantity": 49,
        "acos": 6.69,
        "cvr": 17.25,
        "roas": 14.95,
        "sov": 46.74
    }
}

## Busca e métricas de todos os anúncios

Obtenha todos os anúncios e métricas correspondentes a estes.

curl -X  GET -H 'Authorization: Bearer $ACCESS_TOKEN' -H 'api-version: 2' https://api.mercadolibre.com/advertising/advertiser_site/advertisers/advertiser_id/product_ads/ads/search?limit=50&offset=0&date_from=2024-02-01&date_to=2024-03-28&metrics=clicks,prints,ctr,cost,cpc,acos,organic_units_quantity,organic_units_amount,organic_items_quantity,direct_items_quantity,indirect_items_quantity,advertising_items_quantity,cvr,roas,sov,direct_units_quantity,indirect_units_quantity,units_quantity,direct_amount,indirect_amount,total_amount

## MODELO DE RETORNO ESPERADO

{
   "paging": {
       "offset": 0,
       "last_item_id": null,
       "total": 387,
       "limit": 50
   },
   "results": [
       {
           "item_id": "MLM12345678",
           "campaign_id": 0,
           "price": 16999.0,
           "title": "Pantalla Samsung Led Smart Tv De 65 Pulgadas 4k/uhd",
           "status": "active",
           "has_discount": false,
           "catalog_listing": true,
           "logistic_type": "default",
           "listing_type_id": "gold_pro",
           "domain_id": "MLM-TELEVISIONS",
           "date_created": "2024-03-15T14:41:47Z",
           "buy_box_winner": false,
           "tags": [],
           "channel": "marketplace",
           "official_store_id": 111,
           "brand_value_id": "222",
           "brand_value_name": "Marca",
           "condition": "new",
           "current_level": "unknown",
           "deferred_stock": false,
           "picture_id": "ABCD_12345_XS",
           "thumbnail": "http://http2.mlstatic.com/D_870627-MLA111111_022024-I.jpg",
           "permalink": "https://articulo.mercadolibre.com.mx/MLM-12345678-pulgadas-4kuhd-_JM",
           "recommended": false,
           "metrics": {
               "clicks": 0,
               "prints": 0,
               "cost": 0.01,
               "cpc": 0.01,
               "acos": 0.01,
               "organic_units_quantity": 0,
               "organic_items_quantity": 0,
               "direct_items_quantity": 0,
               "indirect_items_quantity": 0,
               "advertising_items_quantity": 0,
               "direct_units_quantity": 0,
               "indirect_units_quantity": 0,
               "units_quantity": 0,
               "direct_amount": 0.01,
               "indirect_amount": 0.01,
               "total_amount": 0.01
           }
       }
   ]
}