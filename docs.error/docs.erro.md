2026-05-05 20:00:11.340 [info] [EXPRESS] Request: POST /api/ml/listings/create-zero - OriginalUrl: /api/ml/listings/create-zero
2026-05-05 20:00:11.861 [info] [MLListingService] Conta ML: 791112756
2026-05-05 20:00:11.861 [info] [MLListingService] Identificando fluxo: NOVO (UP). Variações: true
2026-05-05 20:00:11.861 [info] [MLListingService] Iniciando publicação no NOVO FLUXO (Loop de itens independentes)
2026-05-05 20:00:11.861 [info] [MLListingService] Publicando variação SKU: taçakalana380ml
2026-05-05 20:00:11.861 [info] [MLListingService] Payload final da variação:
 {
  "family_name": "Taça De Vinho Luxo 380ml Kalana Transparente Sofisticada",
  "category_id": "MLB192369",
  "price": 59.9,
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
      "value_name": "10 dias"
    }
  ],
  "shipping": {
    "mode": "me2",
    "local_pick_up": false,
    "free_shipping": false
  },
  "seller_custom_field": "taçakalana380ml",
  "pictures": [
    {
      "id": "736315-MLB111236139007_052026"
    },
    {
      "id": "754318-MLB110306210988_052026"
    },
    {
      "id": "742742-MLB110305564772_052026"
    },
    {
      "id": "962828-MLB110305973720_052026"
    },
    {
      "id": "989246-MLB110306003456_052026"
    }
  ],
  "attributes": [
    {
      "id": "BRAND",
      "value_name": "OpenStok"
    },
    {
      "id": "LINE",
      "value_name": "Taça Kalana"
    },
    {
      "id": "MODEL",
      "value_name": "taca vinho premium 380ml vidro transparente kalana elegante fino acabamento ideal presente jantar ocasiões especiais unidade"
    },
    {
      "id": "DRINKING_GLASS_PRODUCT_TYPE",
      "value_id": "6530860",
      "value_name": "Taças"
    },
    {
      "id": "PATTERN_NAME",
      "value_name": "Kalana"
    },
    {
      "id": "SALE_FORMAT",
      "value_id": "1359391",
      "value_name": "Unidade"
    },
    {
      "id": "VOLUME_CAPACITY",
      "value_name": "380 mL"
    },
    {
      "id": "HEIGHT",
      "value_name": "22 cm"
    },
    {
      "id": "MATERIAL",
      "value_id": "2431731",
      "value_name": "Vidro"
    },
    {
      "id": "IS_PERSONALIZED_PRODUCT",
      "value_id": "242084",
      "value_name": "Não"
    },
    {
      "id": "INCLUDES_LID",
      "value_id": "242084",
      "value_name": "Não"
    },
    {
      "id": "RECOMMENDED_DRINKS",
      "value_id": "2431727",
      "value_name": "Champanhe"
    },
    {
      "id": "RECOMMENDED_DRINKS",
      "value_id": "2431729",
      "value_name": "Água"
    },
    {
      "id": "RECOMMENDED_DRINKS",
      "value_id": "2431728",
      "value_name": "Vinho"
    },
    {
      "id": "RECOMMENDED_DRINKS",
      "value_id": "6530870",
      "value_name": "Whisky"
    },
    {
      "id": "RECOMMENDED_DRINKS",
      "value_id": "6530871",
      "value_name": "Sucos e refrigerantes"
    },
    {
      "id": "IS_DISHWASHER_SAFE",
      "value_id": "242084",
      "value_name": "Não"
    },
    {
      "id": "IS_DISPOSABLE",
      "value_id": "242084",
      "value_name": "Não"
    },
    {
      "id": "WITH_STRAW",
      "value_id": "242084",
      "value_name": "Não"
    },
    {
      "id": "ITEM_CONDITION",
      "value_id": "2230284",
      "value_name": "Novo"
    },
    {
      "id": "INMETRO_CERTIFICATION_REGISTRATION_NUMBER",
      "value_id": "-1",
      "value_name": null
    },
    {
      "id": "IS_KIT",
      "value_id": "242084",
      "value_name": "Não"
    },
    {
      "id": "COLOR",
      "value_name": "Transparente"
    },
    {
      "id": "SELLER_SKU",
      "value_name": "taçakalana380ml"
    },
    {
      "id": "GTIN",
      "value_name": "7890018629354"
    },
    {
      "id": "PATTERN_NAME",
      "value_name": "Kalana"
    },
    {
      "id": "SALE_FORMAT",
      "value_id": "1359391",
      "value_name": "Unidade"
    },
    {
      "id": "UNITS_PER_PACK",
      "value_name": "1"
    }
  ]
}
2026-05-05 20:00:11.925 [error] [MLListingService] Erro na variação: {
  message: 'body.required_fields',
  error: 'validation_error',
  status: 400,
  cause: [
    {
      department: 'items',
      cause_id: 369,
      type: 'error',
      code: 'body.required_fields',
      references: [Array],
      message: 'The body does not contains some or none of the following properties [title]'
    },
    {
      department: 'items',
      cause_id: 374,
      type: 'error',
      code: 'body.invalid_fields',
      references: [Array],
      message: 'The field family name is invalid'
    }
  ]
}