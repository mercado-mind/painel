Consultar a ficha técnica de tabela de medidas
Para criar uma tabela de medidas, devemos determinar a estrutura de seus atributos, para isso você deve fazer um POST para o recurso /domains/$domain_id/technical_specs?section=grids, enviando no body todos os atributos reconhecidos ao consultar a ficha técnica do domínio com a tag grid_template_required.


Existem 3 tipos de tabela de medidas: marca (BRAND), padrão do Mercado Livre (STANDARD) ou personalizada/específica (SPECIFIC).


No Uruguai, Colômbia, Peru, Equador e Chile teremos apenas a experiência de tabela de medidas personalizadas/específicas (SPECIFIC).


Chamada:

curl -X POST -H 'Authorization: Bearer $ACCESS_TOKEN' -H "Content-Type: application/json" -d{...}https://api.mercadolibre.com/domains/$DOMAIN_ID/technical_specs?section=grids
Exemplo que consulta o detalhe da ficha técnica para uma tabela de medidas da marca (MARCA) Nike gênero mulher:

curl -X POST -H 'Authorization: Bearer $ACCESS_TOKEN' -H "Content-Type: application/json" -d
    '
    {
        "attributes": [
            {
                "id": "BRAND",
                "name": "Marca",
                "value_id": "14671",
                "value_name": "Nike",
                "value_struct": null,
                "values": [
                    {
                        "id": "14671",
                        "name": "Nike",
                        "struct": null
                    }
                ],
                "attribute_group_id": "OTHERS",
                "attribute_group_name": "Otros"
            },
            {
                "id": "GENDER",
                "name": "Género",
                "value_id": "339665",
                "value_name": "Mujer",
                "value_struct": null,
                "values": [
                    {
                        "id": "339665",
                        "name": "Mujer",
                        "struct": null
                    }
                ],
                "attribute_group_id": "OTHERS",
                "attribute_group_name": "Otros"
            }
        ]
    }'
    https://api.mercadolibre.com/domains/MLA-SNEAKERS/technical_specs?section=grids
Resposta com o detalhe da ficha técnica da tabela de medidas:

Nota:
Considere esta resposta para a especificação do JSON na criação da tabela de medidas personalizada. .
{
    "input": {
        "groups": [
            {
                "id": "SIZE_CHART",
                "label": "Guía de talles",
                "relevance": 1,
                "section": "GRIDS",
                "ui_config": {},
                "components": [
                    {
                        "component": "GRID",
                        "label": "Guia de Talles",
                        "ui_config": {
                            "max_allowed": 75,
                            "allow_custom_value": true,
                            "allow_filtering": false
                        },
                        "components": [
                            {
                                "component": "TEXT_OUTPUT",
                                "label": "Género",
                                "ui_config": {},
                                "attributes": [
                                    {
                                        "id": "GENDER",
                                        "name": "Género",
                                        "value_type": "string",
                                        "tags": [
                                            "grid_template_required",
                                            "grid_filter",
                                            "fixed",
                                            "catalog_required",
                                            "required"
                                        ],
                                        "values": [
                                            {
                                                "id": "339665",
                                                "name": "Mujer"
                                            }
                                        ],
                                        "hierarchy": "PARENT_PK",
                                        "relevance": 1
                                    }
                                ],
                                "unified_units": []
                            },
                            {
                                "component": "TEXT_OUTPUT",
                                "label": "Marca",
                                "ui_config": {},
                                "attributes": [
                                    {
                                        "id": "BRAND",
                                        "name": "Marca",
                                        "value_type": "string",
                                        "value_max_length": 255,
                                        "tags": [
                                            "grid_filter",
                                            "catalog_required",
                                            "required"
                                        ],
                                        "hierarchy": "PARENT_PK",
                                        "relevance": 1
                                    }
                                ],
                                "unified_units": []
                            },
                            {
                                "component": "TEXT_INPUT",
                                "label": "Edad",
                                "ui_config": {},
                                "attributes": [
                                    {
                                        "id": "AGE_GROUP",
                                        "name": "Edad",
                                        "value_type": "string",
                                        "value_max_length": 255,
                                        "tags": [
                                            "hidden",
                                            "read_only",
                                            "grid_filter"
                                        ],
                                        "hierarchy": "PARENT_PK",
                                        "relevance": 1
                                    }
                                ],
                                "unified_units": []
                            },
                            {
                                "component": "TEXT_INPUT",
                                "label": "Estilo",
                                "ui_config": {},
                                "attributes": [
                                    {
                                        "id": "STYLE",
                                        "name": "Estilo",
                                        "value_type": "string",
                                        "value_max_length": 255,
                                        "tags": [
                                            "grid_filter",
                                            "required"
                                        ],
                                        "hierarchy": "FAMILY",
                                        "relevance": 1
                                    }
                                ],
                                "unified_units": []
                            },
                            {
                                "component": "TEXT_INPUT",
                                "label": "Deportes recomendados",
                                "ui_config": {},
                                "attributes": [
                                    {
                                        "id": "RECOMMENDED_SPORTS",
                                        "name": "Deportes recomendados",
                                        "value_type": "string",
                                        "value_max_length": 255,
                                        "tags": [
                                            "multivalued",
                                            "grid_filter"
                                        ],
                                        "hierarchy": "FAMILY",
                                        "relevance": 1
                                    }
                                ],
                                "unified_units": []
                            },
                            {
                                "component": "NUMBER_UNIT_INPUT",
                                "label": "Largo del pie",
                                "ui_config": {
                                    "allow_custom_value": false,
                                    "allow_filtering": false
                                },
                                "attributes": [
                                    {
                                        "id": "FOOT_LENGTH",
                                        "name": "Largo del pie",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "required"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_PK",
                                        "relevance": 1
                                    }
                                ],
                                "default_unified_unit_id": "cm",
                                "unified_units": [
                                    {
                                        "id": "\"",
                                        "name": "\""
                                    },
                                    {
                                        "id": "cm",
                                        "name": "cm"
                                    }
                                ]
                            },
                            {
                                "component": "TEXT_INPUT",
                                "label": "Talle de marca",
                                "ui_config": {
                                    "allow_custom_value": false,
                                    "allow_filtering": false
                                },
                                "attributes": [
                                    {
                                        "id": "MANUFACTURER_SIZE",
                                        "name": "Talle de marca",
                                        "value_type": "string",
                                        "value_max_length": 255,
                                        "tags": [
                                            "unique",
                                            "main_attribute_candidate"
                                        ],
                                        "hierarchy": "ITEM",
                                        "relevance": 1
                                    }
                                ],
                                "unified_units": []
                            },
                            {
                                "component": "NUMBER_UNIT_INPUT",
                                "label": "AR",
                                "ui_config": {
                                    "allow_custom_value": false,
                                    "allow_filtering": false
                                },
                                "attributes": [
                                    {
                                        "id": "AR_SIZE",
                                        "name": "AR",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "main_attribute_candidate"
                                        ],
                                        "default_unit_id": "AR",
                                        "units": [
                                            {
                                                "id": "AR",
                                                "name": "AR"
                                            }
                                        ],
                                        "hierarchy": "CHILD_PK",
                                        "relevance": 1
                                    }
                                ],
                                "default_unified_unit_id": "AR",
                                "unified_units": [
                                    {
                                        "id": "AR",
                                        "name": "AR"
                                    }
                                ]
                            },
                            {
                                "component": "NUMBER_UNIT_INPUT",
                                "label": "US-F",
                                "ui_config": {
                                    "allow_custom_value": false,
                                    "allow_filtering": false
                                },
                                "attributes": [
                                    {
                                        "id": "F_US_SIZE",
                                        "name": "US-F",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "main_attribute_candidate"
                                        ],
                                        "default_unit_id": "US",
                                        "units": [
                                            {
                                                "id": "US",
                                                "name": "US"
                                            }
                                        ],
                                        "hierarchy": "CHILD_PK",
                                        "relevance": 1
                                    }
                                ],
                                "default_unified_unit_id": "US",
                                "unified_units": [
                                    {
                                        "id": "US",
                                        "name": "US"
                                    }
                                ]
                            },
                            {
                                "component": "NUMBER_UNIT_INPUT",
                                "label": "EU",
                                "ui_config": {
                                    "allow_custom_value": false,
                                    "allow_filtering": false
                                },
                                "attributes": [
                                    {
                                        "id": "EU_SIZE",
                                        "name": "EU",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "main_attribute_candidate"
                                        ],
                                        "default_unit_id": "EU",
                                        "units": [
                                            {
                                                "id": "EU",
                                                "name": "EU"
                                            }
                                        ],
                                        "hierarchy": "CHILD_PK",
                                        "relevance": 1
                                    }
                                ],
                                "default_unified_unit_id": "EU",
                                "unified_units": [
                                    {
                                        "id": "EU",
                                        "name": "EU"
                                    }
                                ]
                            },
                            {
                                "component": "NUMBER_UNIT_INPUT",
                                "label": "UK",
                                "ui_config": {
                                    "allow_custom_value": false,
                                    "allow_filtering": false
                                },
                                "attributes": [
                                    {
                                        "id": "UK_SIZE",
                                        "name": "UK",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "main_attribute_candidate"
                                        ],
                                        "default_unit_id": "UK",
                                        "units": [
                                            {
                                                "id": "UK",
                                                "name": "UK"
                                            }
                                        ],
                                        "hierarchy": "CHILD_PK",
                                        "relevance": 1
                                    }
                                ],
                                "default_unified_unit_id": "UK",
                                "unified_units": [
                                    {
                                        "id": "UK",
                                        "name": "UK"
                                    }
                                ]
                            }
                        ]
                    }
                ]
            }
        ]
    }
 }
Ao consultar a ficha técnica da tabela de medidas em domínios de TOPS and BOTTOMS encontrará um tipo de dado list o qual determina os possíveis valores de uma lista cerrada, estes valores devem ser considerados no momento de criar uma tabela de meninas personalizadas nestes domínios.

"attributes": [
   {
       "id": "FILTRABLE_SIZE",
       "name": "Talle estándar",
       "value_type": "list",
       "value_max_length": 255,
       "tags": [
           "vip_hidden",
           "hidden",
           "read_only",
           "variation_attribute",
           "required"
       ],
       "values": [
           {
               "id": "4147746",
               "name": "26"
           },
           {
               "id": "3259523",
               "name": "27"
           },
           {
               "id": "3259504",
               "name": "28"
           },
           {
               "id": "3259505",
               "name": "29"
           },
           {
               "id": "3259506",
               "name": "30"
           },
           {
               "id": "3259507",
               "name": "31"
           },
           {
               "id": "3189126",
               "name": "32"
           },
           {
               "id": "3189128",
               "name": "33"
           },
           {
               "id": "3189130",
               "name": "34"
           },
           {
               "id": "4608574",
               "name": "35"
           },
           {
               "id": "3259450",
               "name": "36"
           },
           {
               "id": "3259451",
               "name": "38"
           },
           {
               "id": "3189142",
               "name": "40"
           },
           {
               "id": "3259453",
               "name": "42"
           },
           {
               "id": "3259454",
               "name": "44"
           },
           {
               "id": "3189154",
               "name": "46"
           },
           {
               "id": "3189158",
               "name": "48"
           },
           {
               "id": "3189161",
               "name": "50"
           },
           {
               "id": "4146158",
               "name": "52"
           },
           {
               "id": "3259459",
               "name": "54"
           },
           {
               "id": "3259460",
               "name": "56"
           },
           {
               "id": "4294027",
               "name": "58"
           },
           {
               "id": "4294028",
               "name": "60"
           },
           {
               "id": "3259463",
               "name": "62"
           },
           {
               "id": "3259464",
               "name": "64"
           },
           {
               "id": "3259465",
               "name": "66"
           },
           {
               "id": "3259466",
               "name": "68"
           },
           {
               "id": "2920269",
               "name": "70"
           },
           {
               "id": "5576727",
               "name": "72"
           },
           {
               "id": "5576729",
               "name": "74"
           },
           {
               "id": "5576730",
               "name": "76"
           }
       ],
       "hierarchy": "ITEM",
       "relevance": 2
   }
]
Adicionalmente, para domínios de TOPS and BOTTOMS é permitida a criação de tabela de medidas especificando as medidas corporais ou medidas da roupa, em ambos casos você poderá reconhecer pela ficha técnica por meio das tags BODY_MEASURE ou CLOTHING_MEASURE.


Exemplo do atributo GARMENT_LENGTH_FROM usado em medidas de roupa:

"attributes": [
    {
                                           "id": "LENGTH_FROM_INSEAM_TO_ANKLE_FROM",
                                           "name": "Comprimento da virilha ao tornozelo de",
                                           "value_type": "number_unit",
                                           "value_max_length": 255,
                                           "tags": [
                                               "BODY_MEASURE"
                                           ],
                                           "default_unit_id": "cm",
                                           "units": [
                                               {
                                                   "id": "\"",
                                                   "name": "\""
                                               },
                                               {
                                                   "id": "cm",
                                                   "name": "cm"
                                               }
                                           ],
                                           "hierarchy": "CHILD_DEPENDENT",
                                           "relevance": 3
                                       }
    ]



    ## Response 

    {
    "input": {
        "groups": [
            {
                "id": "SIZE_CHART",
                "label": "Guía de Tamanho",
                "relevance": 1,
                "section": "GRIDS",
                "ui_config": {},
                "components": [
                    {
                        "component": "GRID",
                        "label": "Guía de Tamanho",
                        "ui_config": {
                            "max_allowed": 75,
                            "allow_custom_value": true,
                            "allow_filtering": false
                        },
                        "components": [
                            {
                                "component": "TEXT_OUTPUT",
                                "label": "Gênero",
                                "ui_config": {},
                                "attributes": [
                                    {
                                        "id": "GENDER",
                                        "name": "Gênero",
                                        "value_type": "string",
                                        "tags": [
                                            "grid_template_required",
                                            "grid_filter",
                                            "fixed",
                                            "catalog_required",
                                            "required"
                                        ],
                                        "values": [
                                            {
                                                "id": "339665",
                                                "name": "Feminino"
                                            }
                                        ],
                                        "hierarchy": "PARENT_PK",
                                        "relevance": 1
                                    }
                                ],
                                "unified_units": []
                            },
                            {
                                "component": "TEXT_OUTPUT",
                                "label": "Marca",
                                "ui_config": {},
                                "attributes": [
                                    {
                                        "id": "BRAND",
                                        "name": "Marca",
                                        "value_type": "string",
                                        "value_max_length": 255,
                                        "tags": [
                                            "grid_filter",
                                            "catalog_required",
                                            "required"
                                        ],
                                        "hierarchy": "PARENT_PK",
                                        "relevance": 1
                                    }
                                ],
                                "unified_units": []
                            },
                            {
                                "component": "TEXT_INPUT",
                                "label": "Tamanho na etiqueta",
                                "ui_config": {
                                    "allow_custom_value": false,
                                    "allow_filtering": false
                                },
                                "attributes": [
                                    {
                                        "id": "SIZE",
                                        "name": "Tamanho na etiqueta",
                                        "value_type": "string",
                                        "value_max_length": 255,
                                        "tags": [
                                            "unique",
                                            "allow_variations",
                                            "main_attribute_candidate",
                                            "required"
                                        ],
                                        "hierarchy": "CHILD_PK",
                                        "relevance": 1
                                    }
                                ],
                                "unified_units": []
                            },
                            {
                                "component": "COMBO",
                                "label": "Equivalências",
                                "ui_config": {
                                    "allow_custom_value": false,
                                    "allow_filtering": false
                                },
                                "attributes": [
                                    {
                                        "id": "FILTRABLE_SIZE",
                                        "name": "Equivalências",
                                        "value_type": "list",
                                        "value_max_length": 255,
                                        "tags": [
                                            "vip_hidden",
                                            "hidden",
                                            "read_only",
                                            "multivalued",
                                            "variation_attribute",
                                            "required"
                                        ],
                                        "values": [
                                            {
                                                "id": "19792292",
                                                "name": "XPP"
                                            },
                                            {
                                                "id": "13853812",
                                                "name": "PP"
                                            },
                                            {
                                                "id": "13853813",
                                                "name": "P"
                                            },
                                            {
                                                "id": "12917795",
                                                "name": "M"
                                            },
                                            {
                                                "id": "13853814",
                                                "name": "G"
                                            },
                                            {
                                                "id": "13853815",
                                                "name": "GG"
                                            },
                                            {
                                                "id": "12917774",
                                                "name": "XG"
                                            },
                                            {
                                                "id": "12917785",
                                                "name": "XGG"
                                            },
                                            {
                                                "id": "12917804",
                                                "name": "G1"
                                            },
                                            {
                                                "id": "12917798",
                                                "name": "G2"
                                            },
                                            {
                                                "id": "12917801",
                                                "name": "G3"
                                            },
                                            {
                                                "id": "12917807",
                                                "name": "G4"
                                            },
                                            {
                                                "id": "12917765",
                                                "name": "G5"
                                            },
                                            {
                                                "id": "13853820",
                                                "name": "G6"
                                            },
                                            {
                                                "id": "16516783",
                                                "name": "G7"
                                            },
                                            {
                                                "id": "16516784",
                                                "name": "G8"
                                            }
                                        ],
                                        "hierarchy": "ITEM",
                                        "relevance": 2
                                    }
                                ]
                            },
                            {
                                "component": "LINKED_BY_CONNECTOR_INPUT",
                                "label": "Contorno do peito",
                                "ui_config": {
                                    "connector": " - ",
                                    "hint": "De - Ate"
                                },
                                "attributes": [
                                    {
                                        "id": "CHEST_CIRCUMFERENCE_FROM",
                                        "name": "Contorno do peito de",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "BODY_MEASURE",
                                            "required"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    },
                                    {
                                        "id": "CHEST_CIRCUMFERENCE_TO",
                                        "name": "Contorno do peito ate",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "BODY_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    }
                                ],
                                "default_unified_unit_id": "cm",
                                "unified_units": [
                                    {
                                        "id": "\"",
                                        "name": "\""
                                    },
                                    {
                                        "id": "cm",
                                        "name": "cm"
                                    }
                                ]
                            },
                            {
                                "component": "LINKED_BY_CONNECTOR_INPUT",
                                "label": "Circunferência da cintura",
                                "ui_config": {
                                    "connector": " - ",
                                    "hint": "De - Ate"
                                },
                                "attributes": [
                                    {
                                        "id": "WAIST_CIRCUMFERENCE_FROM",
                                        "name": "Circunferência da cintura de",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "BODY_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    },
                                    {
                                        "id": "WAIST_CIRCUMFERENCE_TO",
                                        "name": "Circunferência da cintura ate",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "BODY_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    }
                                ],
                                "default_unified_unit_id": "cm",
                                "unified_units": [
                                    {
                                        "id": "\"",
                                        "name": "\""
                                    },
                                    {
                                        "id": "cm",
                                        "name": "cm"
                                    }
                                ]
                            },
                            {
                                "component": "LINKED_BY_CONNECTOR_INPUT",
                                "label": "Altura da pessoa",
                                "ui_config": {
                                    "connector": " - ",
                                    "hint": "De - Ate"
                                },
                                "attributes": [
                                    {
                                        "id": "PERSON_HEIGHT_FROM",
                                        "name": "Altura da pessoa de",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "BODY_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    },
                                    {
                                        "id": "PERSON_HEIGHT_TO",
                                        "name": "Altura da pessoa ate",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "BODY_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    }
                                ],
                                "default_unified_unit_id": "cm",
                                "unified_units": [
                                    {
                                        "id": "\"",
                                        "name": "\""
                                    },
                                    {
                                        "id": "cm",
                                        "name": "cm"
                                    }
                                ]
                            },
                            {
                                "component": "LINKED_BY_CONNECTOR_INPUT",
                                "label": "Circunferência do quadril",
                                "ui_config": {
                                    "connector": " - ",
                                    "hint": "De - Ate"
                                },
                                "attributes": [
                                    {
                                        "id": "HIP_CIRCUMFERENCE_FROM",
                                        "name": "Circunferência do quadril de",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "BODY_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    },
                                    {
                                        "id": "HIP_CIRCUMFERENCE_TO",
                                        "name": "Circunferência do quadril ate",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "BODY_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    }
                                ],
                                "default_unified_unit_id": "cm",
                                "unified_units": [
                                    {
                                        "id": "\"",
                                        "name": "\""
                                    },
                                    {
                                        "id": "cm",
                                        "name": "cm"
                                    }
                                ]
                            },
                            {
                                "component": "LINKED_BY_CONNECTOR_INPUT",
                                "label": "Contorno do pescoço",
                                "ui_config": {
                                    "connector": " - ",
                                    "hint": "De - Ate"
                                },
                                "attributes": [
                                    {
                                        "id": "NECK_CIRCUMFERENCE_FROM",
                                        "name": "Contorno do pescoço de",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "BODY_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    },
                                    {
                                        "id": "NECK_CIRCUMFERENCE_TO",
                                        "name": "Contorno do pescoço ate",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "BODY_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    }
                                ],
                                "default_unified_unit_id": "cm",
                                "unified_units": [
                                    {
                                        "id": "\"",
                                        "name": "\""
                                    },
                                    {
                                        "id": "cm",
                                        "name": "cm"
                                    }
                                ]
                            },
                            {
                                "component": "LINKED_BY_CONNECTOR_INPUT",
                                "label": "Largura do peito da roupa",
                                "ui_config": {
                                    "connector": " - ",
                                    "hint": "Desde - Hasta"
                                },
                                "attributes": [
                                    {
                                        "id": "GARMENT_CHEST_WIDTH_FROM",
                                        "name": "Largura do peito da roupa de",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "CLOTHING_MEASURE",
                                            "required"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    },
                                    {
                                        "id": "GARMENT_CHEST_WIDTH_TO",
                                        "name": "Largura do peito da roupa ate",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "CLOTHING_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    }
                                ],
                                "default_unified_unit_id": "cm",
                                "unified_units": [
                                    {
                                        "id": "\"",
                                        "name": "\""
                                    },
                                    {
                                        "id": "cm",
                                        "name": "cm"
                                    }
                                ]
                            },
                            {
                                "component": "LINKED_BY_CONNECTOR_INPUT",
                                "label": "Comprimento da roupa",
                                "ui_config": {
                                    "connector": " - ",
                                    "hint": "Desde - Hasta"
                                },
                                "attributes": [
                                    {
                                        "id": "GARMENT_LENGTH_FROM",
                                        "name": "Comprimento da roupa de",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "CLOTHING_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    },
                                    {
                                        "id": "GARMENT_LENGTH_TO",
                                        "name": "Comprimento da roupa ate",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "CLOTHING_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    }
                                ],
                                "default_unified_unit_id": "cm",
                                "unified_units": [
                                    {
                                        "id": "\"",
                                        "name": "\""
                                    },
                                    {
                                        "id": "cm",
                                        "name": "cm"
                                    }
                                ]
                            },
                            {
                                "component": "LINKED_BY_CONNECTOR_INPUT",
                                "label": "Largura dos ombros da roupa",
                                "ui_config": {
                                    "connector": " - ",
                                    "hint": "Desde - Hasta"
                                },
                                "attributes": [
                                    {
                                        "id": "GARMENT_SHOULDER_WIDTH_FROM",
                                        "name": "Largura dos ombros da roupa de",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "CLOTHING_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    },
                                    {
                                        "id": "GARMENT_SHOULDER_WIDTH_TO",
                                        "name": "Largura dos ombros da roupa ate",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "CLOTHING_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    }
                                ],
                                "default_unified_unit_id": "cm",
                                "unified_units": [
                                    {
                                        "id": "\"",
                                        "name": "\""
                                    },
                                    {
                                        "id": "cm",
                                        "name": "cm"
                                    }
                                ]
                            },
                            {
                                "component": "LINKED_BY_CONNECTOR_INPUT",
                                "label": "Largura da manga da roupa",
                                "ui_config": {
                                    "connector": " - ",
                                    "hint": "Desde - Hasta"
                                },
                                "attributes": [
                                    {
                                        "id": "GARMENT_SLEEVE_LENGTH_FROM",
                                        "name": "Largura da manga da roupa de",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "CLOTHING_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    },
                                    {
                                        "id": "GARMENT_SLEEVE_LENGTH_TO",
                                        "name": "Largura da manga da roupa ate",
                                        "value_type": "number_unit",
                                        "value_max_length": 255,
                                        "tags": [
                                            "CLOTHING_MEASURE"
                                        ],
                                        "default_unit_id": "cm",
                                        "units": [
                                            {
                                                "id": "\"",
                                                "name": "\""
                                            },
                                            {
                                                "id": "cm",
                                                "name": "cm"
                                            }
                                        ],
                                        "hierarchy": "CHILD_DEPENDENT",
                                        "relevance": 3
                                    }
                                ],
                                "default_unified_unit_id": "cm",
                                "unified_units": [
                                    {
                                        "id": "\"",
                                        "name": "\""
                                    },
                                    {
                                        "id": "cm",
                                        "name": "cm"
                                    }
                                ]
                            }
                        ]
                    }
                ]
            }
        ]
    }
}