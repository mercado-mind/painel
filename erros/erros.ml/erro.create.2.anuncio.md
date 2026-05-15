2026-05-15 13:42:06.975 [info] [EXPRESS] Request: POST /api/ml/listings/create-zero - OriginalUrl: /api/ml/listings/create-zero
2026-05-15 13:42:07.368 [info] [MLListingService] Conta ML: 1339677571
2026-05-15 13:42:07.368 [info] [MLListingService] Identificando fluxo: NOVO (UP). Variações: true
2026-05-15 13:42:07.368 [info] [MLListingService] Iniciando publicação no NOVO FLUXO (Loop de itens independentes)
2026-05-15 13:42:07.368 [info] [MLListingService] Publicando variação SKU: kit400abaixadordelingua
2026-05-15 13:42:07.368 [info] [MLListingService] Payload final da variação:
 {
  "family_name": "Abaixador Língua Theoto Madeira 400 Unidades Oferta",
  "category_id": "MLB269605",
  "price": 39,
  "available_quantity": 10,
  "condition": "new",
  "currency_id": "BRL",
  "buying_mode": "buy_it_now",
  "listing_type_id": "gold_special",
  "sale_terms": [
    {
      "id": "WARRANTY_TYPE",
      "value_name": "Garantia do vendedor"
    },
    {
      "id": "WARRANTY_TIME",
      "value_name": "30 dias"
    }
  ],
  "shipping": {
    "mode": "me2",
    "local_pick_up": false,
    "free_shipping": false
  },
  "seller_custom_field": "kit400abaixadordelingua",
  "pictures": [
    {
      "id": "818038-MLB110786959282_052026"
    },
    {
      "id": "827212-MLB111747131929_052026"
    },
    {
      "id": "886512-MLB111747102287_052026"
    },
    {
      "id": "938368-MLB110786634802_052026"
    },
    {
      "id": "978391-MLB110786929662_052026"
    },
    {
      "id": "839576-MLB110786929722_052026"
    }
  ],
  "attributes": [
    {
      "id": "BRAND",
      "value_name": "Ky Group"
    },
    {
      "id": "TREATMENT_AREA",
      "value_id": "2472037",
      "value_name": "Corpo"
    },
    {
      "id": "UNITS_PER_PACKAGE",
      "value_name": "100 cm"
    },
    {
      "id": "SKIN_TYPE",
      "value_id": "415414",
      "value_name": "Normal"
    },
    {
      "id": "WITH_DOUBLE_STRIP",
      "value_id": "242084",
      "value_name": "Não"
    },
    {
      "id": "SALE_FORMAT",
      "value_id": "1359392",
      "value_name": "Kit"
    },
    {
      "id": "UNITS_PER_PACK",
      "value_name": "400"
    },
    {
      "id": "IS_SUITABLE_FOR_SHORT_HAIR",
      "value_id": "242085",
      "value_name": "Sim"
    },
    {
      "id": "IS_DERMATOLOGICALLY_TESTED",
      "value_id": "-1",
      "value_name": null
    },
    {
      "id": "INCLUDES_POST_DEPILATORY_WIPES",
      "value_id": "242084",
      "value_name": "Não"
    },
    {
      "id": "ANVISA_PRIOR_NOTIFICATION_COMMUNICATION_DOCUMENT_NUMBER",
      "value_id": "-1",
      "value_name": null
    },
    {
      "id": "AFE_CERTIFICATION_NUMBER",
      "value_id": "-1",
      "value_name": null
    },
    {
      "id": "CONAMA_LICENSE_NUMBER",
      "value_id": "-1",
      "value_name": null
    },
    {
      "id": "ITEM_CONDITION",
      "value_id": "2230284",
      "value_name": "Novo"
    },
    {
      "id": "MANUAL_TITLE",
      "value_name": "Abaixador Língua Theoto 400 Unidades Frete Grátis"
    },
    {
      "id": "SCENT",
      "value_id": "-1",
      "value_name": null
    },
    {
      "id": "MODEL",
      "value_name": "abaixador língua madeira Theoto kit 400 unidades descartável estética hospital depilação profissional"
    },
    {
      "id": "IS_KIT",
      "value_id": "242085",
      "value_name": "Sim"
    },
    {
      "id": "SELLER_SKU",
      "value_name": "kit400abaixadordelingua"
    },
    {
      "id": "GTIN",
      "value_name": "7898686788151"
    },
    {
      "id": "UNITS_PER_PACKAGE",
      "value_name": "400"
    },
    {
      "id": "SKIN_TYPE",
      "value_id": "415414",
      "value_name": "Normal"
    },
    {
      "id": "SALE_FORMAT",
      "value_id": "1359392",
      "value_name": "Kit"
    },
    {
      "id": "UNITS_PER_PACK",
      "value_name": "400"
    }
  ]
}
2026-05-15 13:42:11.414 [info] [MLListingService] Novo anúncio duplicado MLB4682932939 inserido no banco com sucesso.
2026-05-15 13:42:12.421 [error] [MLListingService] Erro ao escalar cópia independente 2: Erro na validação do ML: {"cause":[{"department":"structured-data","cause_id":3702,"type":"error","code":"item.attribute.invalid_sanitary_registry_value","references":["item.attributes"],"message":"O valor que você inseriu em \"Número do documento de Notificação/Comunicação prévia na Anvisa\" está incorreto."}],"message":"Validation error","error":"validation_error","status":400}