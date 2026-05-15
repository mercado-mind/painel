2026-05-15 13:08:43.232 [info] [EXPRESS] Request: POST /api/ml/listings/create-zero - OriginalUrl: /api/ml/listings/create-zero
2026-05-15 13:08:43.546 [info] [MLListingService] Conta ML: 1339677571
2026-05-15 13:08:43.546 [info] [MLListingService] Identificando fluxo: NOVO (UP). Variações: true
2026-05-15 13:08:43.546 [info] [MLListingService] Iniciando publicação no NOVO FLUXO (Loop de itens independentes)
2026-05-15 13:08:43.546 [info] [MLListingService] Publicando variação SKU: kit100abaixadordelingua
2026-05-15 13:08:43.546 [info] [MLListingService] Payload final da variação:
 {
  "family_name": "Abaixador Língua Theoto Madeira 100 Unidades",
  "category_id": "MLB269605",
  "price": 32,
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
  "seller_custom_field": "kit100abaixadordelingua",
  "pictures": [
    {
      "id": "786797-MLB111744590541_052026"
    },
    {
      "id": "852935-MLB111744590577_052026"
    },
    {
      "id": "685591-MLB111745417471_052026"
    },
    {
      "id": "966929-MLB111745596869_052026"
    },
    {
      "id": "616321-MLB110784783902_052026"
    },
    {
      "id": "888807-MLB111745981089_052026"
    }
  ],
  "attributes": [
    {
      "id": "BRAND",
      "value_name": "Theoto"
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
      "value_id": "1359391",
      "value_name": "Unidade"
    },
    {
      "id": "IS_SUITABLE_FOR_SHORT_HAIR",
      "value_id": "242085",
      "value_name": "Sim"
    },
    {
      "id": "IS_DERMATOLOGICALLY_TESTED",
      "value_id": "242085",
      "value_name": "Sim"
    },
    {
      "id": "INCLUDES_POST_DEPILATORY_WIPES",
      "value_id": "242084",
      "value_name": "Não"
    },
    {
      "id": "ANVISA_PRIOR_NOTIFICATION_COMMUNICATION_DOCUMENT_NUMBER",
      "value_name": "9480284840"
    },
    {
      "id": "AFE_CERTIFICATION_NUMBER",
      "value_name": "049204808402"
    },
    {
      "id": "CONAMA_LICENSE_NUMBER",
      "value_name": "900294848"
    },
    {
      "id": "ITEM_CONDITION",
      "value_id": "2230284",
      "value_name": "Novo"
    },
    {
      "id": "MANUAL_TITLE",
      "value_name": "Palito Depilação Theoto 100 Unidades Madeira Theoto"
    },
    {
      "id": "SCENT",
      "value_id": "-1",
      "value_name": null
    },
    {
      "id": "UNITS_PER_PACK",
      "value_name": "100"
    },
    {
      "id": "SELLER_SKU",
      "value_name": "kit100abaixadordelingua"
    },
    {
      "id": "GTIN",
      "value_name": "7898613900847"
    },
    {
      "id": "UNITS_PER_PACKAGE",
      "value_name": "100"
    },
    {
      "id": "SKIN_TYPE",
      "value_id": "415414",
      "value_name": "Normal"
    },
    {
      "id": "SALE_FORMAT",
      "value_id": "1359391",
      "value_name": "Unidade"
    },
    {
      "id": "UNITS_PER_PACK",
      "value_name": "100"
    }
  ]
}
2026-05-15 13:08:45.837 [error] [MLListingService] Erro ao escalar cópia independente 1: Erro na validação do ML: {"cause":[{"department":"structured-data","cause_id":3709,"type":"error","code":"item.attribute.invalid_sale_units","references":["item.attributes"],"message":"\"Unidades por kit\": Insira 1 neste campo porque você preencheu \"Unidade\" no campo \"Formato de venda\"."},{"department":"structured-data","cause_id":3702,"type":"error","code":"item.attribute.invalid_sanitary_registry_value","references":["item.attributes"],"message":"O valor que você inseriu em \"Número do documento de Notificação/Comunicação prévia na Anvisa\" está incorreto."},{"department":"structured-data","cause_id":2510,"type":"warning","code":"update.item.attribute.business_conditional.value_name","references":["item.attributes[13].values"],"message":"Attribute [UNITS_PER_PACK] to be modified - values [(null,100)] should be [(null,1)]"}],"message":"Validation error","error":"validation_error","status":400}
2026-05-15 13:08:46.833 [error] [MLListingService] Erro ao escalar cópia independente 2: Erro na validação do ML: {"cause":[{"department":"structured-data","cause_id":2510,"type":"warning","code":"update.item.attribute.business_conditional.value_name","references":["item.attributes[13].values"],"message":"Attribute [UNITS_PER_PACK] to be modified - values [(null,100)] should be [(null,1)]"},{"department":"structured-data","cause_id":3709,"type":"error","code":"item.attribute.invalid_sale_units","references":["item.attributes"],"message":"\"Unidades por kit\": Insira 1 neste campo porque você preencheu \"Unidade\" no campo \"Formato de venda\"."},{"department":"structured-data","cause_id":3702,"type":"error","code":"item.attribute.invalid_sanitary_registry_value","references":["item.attributes"],"message":"O valor que você inseriu em \"Número do documento de Notificação/Comunicação prévia na Anvisa\" está incorreto."}],"message":"Validation error","error":"validation_error","status":400}