2026-04-30 14:11:33.364 [info] [EXPRESS] Request: POST /api/ml/listings/create-zero - OriginalUrl: /api/ml/listings/create-zero
2026-04-30 14:11:33.685 [info] [MLListingService] Conta ML: 426922265
2026-04-30 14:11:33.685 [info] [MLListingService] Identificando fluxo: NOVO (UP). Variações: true
2026-04-30 14:11:33.685 [info] [MLListingService] Iniciando publicação no NOVO FLUXO (Loop de itens independentes)
2026-04-30 14:11:33.685 [info] [MLListingService] Publicando variação SKU: cremedepilatoriobrinde
2026-04-30 14:11:33.685 [info] [MLListingService] Payload final da variação:
 {
  "family_name": "Mousse Creme Depilatório Racco Depeeling 150mL + Brinde ",
  "category_id": "MLB32135",
  "price": 94.9,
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
      "value_name": "7 dias"
    }
  ],
  "shipping": {
    "mode": "me2",
    "local_pick_up": false,
    "free_shipping": false
  },
  "seller_custom_field": "cremedepilatoriobrinde",
  "pictures": [
    {
      "id": "947723-MLB111079232609_042026"
    },
    {
      "id": "830305-MLB111078795595_042026"
    },
    {
      "id": "668634-MLB111079438295_042026"
    },
    {
      "id": "860236-MLB111079143833_042026"
    },
    {
      "id": "719524-MLB110158749174_042026"
    },
    {
      "id": "728411-MLB111079438427_042026"
    }
  ],
  "attributes": [
    {
      "id": "BRAND",
      "value_name": "Sirlei"
    },
    {
      "id": "LINE",
      "value_name": "creme depilatorio racco depeeling remocao pelos uso corporal aplicacao pratica dermatologicamente testado com brinde"
    },
    {
      "id": "TREATMENT_AREA",
      "value_id": "2472037",
      "value_name": "Corpo"
    },
    {
      "id": "SALE_FORMAT",
      "value_id": "1359391",
      "value_name": "Unidade"
    },
    {
      "id": "GENDER",
      "value_id": "110461",
      "value_name": "Sem gênero"
    },
    {
      "id": "IS_IN_SHOWER_CREAM",
      "value_id": "242084",
      "value_name": "Não"
    },
    {
      "id": "IS_VEGAN",
      "value_id": "242084",
      "value_name": "Não"
    },
    {
      "id": "IS_DERMATOLOGICALLY_TESTED",
      "value_id": "242085",
      "value_name": "Sim"
    },
    {
      "id": "ITEM_CONDITION",
      "value_id": "2230284",
      "value_name": "Novo"
    },
    {
      "id": "IS_KIT",
      "value_id": "242084",
      "value_name": "Não"
    },
    {
      "id": "SELLER_PACKAGE_WIDTH",
      "value_name": "10 cm"
    },
    {
      "id": "SELLER_PACKAGE_LENGTH",
      "value_name": "10 cm"
    },
    {
      "id": "SELLER_PACKAGE_HEIGHT",
      "value_name": "10 cm"
    },
    {
      "id": "SELLER_PACKAGE_WEIGHT",
      "value_name": "150 g"
    },
    {
      "id": "SKIN_TYPE",
      "value_id": "415414",
      "value_name": "Normal"
    },
    {
      "id": "SELLER_SKU",
      "value_name": "cremedepilatoriobrinde"
    },
    {
      "id": "GTIN",
      "value_name": "7898592753113"
    }
  ]
}
2026-04-30 14:11:38.305 [error] [MLListingService] Erro na variação: {
  message: 'Validation error',
  error: 'validation_error',
  status: 400,
  cause: [
    {
      department: 'structured-data',
      cause_id: 2511,
      type: 'warning',
      code: 'create.item.attribute.business_conditional',
      references: [Array],
      message: 'Attribute [UNITS_PER_PACK] to be added with values [(null,1)]'
    },
    {
      department: 'structured-data',
      cause_id: 3709,
      type: 'error',
      code: 'item.attribute.invalid_sale_units',
      references: [Array],
      message: '"Unidades por kit": Preencha este campo porque você preencheu o "Unidade" no campo "Formato de venda".'
    }
  ]
}