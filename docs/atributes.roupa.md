[
    {
        "id": "BRAND",
        "name": "Marca",
        "tags": {
            "catalog_required": true,
            "required": true,
            "grid_filter": true
        },
        "hierarchy": "PARENT_PK",
        "relevance": 1,
        "value_type": "string",
        "value_max_length": 255,
        "values": [
            {
                "id": "498493",
                "name": "47 Street"
            },
            {
                "id": "433269",
                "name": "Brooksfield"
            },
            {
                "id": "23136",
                "name": "Calvin Klein"
            },
            {
                "id": "23093",
                "name": "Carolina Herrera"
            },
            {
                "id": "112848",
                "name": "Dior"
            },
            {
                "id": "23618",
                "name": "Dolce & Gabbana"
            },
            {
                "id": "120751",
                "name": "Emporio Armani"
            },
            {
                "id": "477119",
                "name": "Forever 21"
            },
            {
                "id": "498494",
                "name": "Ginebra"
            },
            {
                "id": "14741",
                "name": "Gucci"
            },
            {
                "id": "433280",
                "name": "Jazmin Chebar"
            },
            {
                "id": "23001",
                "name": "Lacoste"
            },
            {
                "id": "23288",
                "name": "Lanvin"
            },
            {
                "id": "14679",
                "name": "Levi's"
            },
            {
                "id": "498496",
                "name": "Muaa"
            },
            {
                "id": "462298",
                "name": "Rapsodia"
            },
            {
                "id": "120745",
                "name": "Sarkany"
            },
            {
                "id": "498497",
                "name": "St. John"
            },
            {
                "id": "15037",
                "name": "Valentino"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros",
        "hint": "Informe a marca verdadeira do produto ou 'Genérica' se não tiver marca."
    },
    {
        "id": "MODEL",
        "name": "Modelo",
        "tags": {
            "catalog_required": true,
            "required": true
        },
        "hierarchy": "PARENT_PK",
        "relevance": 1,
        "value_type": "string",
        "value_max_length": 255,
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "GENDER",
        "name": "Gênero",
        "tags": {
            "catalog_required": true,
            "required": true,
            "grid_template_required": true,
            "grid_filter": true
        },
        "hierarchy": "PARENT_PK",
        "relevance": 1,
        "value_type": "list",
        "values": [
            {
                "id": "339665",
                "name": "Feminino"
            },
            {
                "id": "339666",
                "name": "Masculino"
            },
            {
                "id": "339668",
                "name": "Meninas"
            },
            {
                "id": "339667",
                "name": "Meninos"
            },
            {
                "id": "371795",
                "name": "Bebês"
            },
            {
                "id": "19159491",
                "name": "Sem gênero infantil"
            },
            {
                "id": "110461",
                "name": "Sem gênero"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "COLOR",
        "name": "Cor",
        "tags": {
            "allow_variations": true,
            "defines_picture": true,
            "required": true
        },
        "hierarchy": "CHILD_PK",
        "relevance": 1,
        "value_type": "string",
        "value_max_length": 255,
        "values": [
            {
                "id": "52019",
                "name": "Verde-escuro"
            },
            {
                "id": "283160",
                "name": "Azul-turquesa"
            },
            {
                "id": "52022",
                "name": "Água"
            },
            {
                "id": "283162",
                "name": "Índigo"
            },
            {
                "id": "52036",
                "name": "Lavanda"
            },
            {
                "id": "283163",
                "name": "Rosa-chiclete"
            },
            {
                "id": "51998",
                "name": "Bordô"
            },
            {
                "id": "52003",
                "name": "Nude"
            },
            {
                "id": "52055",
                "name": "Branco"
            },
            {
                "id": "283161",
                "name": "Azul-marinho"
            },
            {
                "id": "52008",
                "name": "Creme"
            },
            {
                "id": "52045",
                "name": "Rosa-pálido"
            },
            {
                "id": "283153",
                "name": "Palha"
            },
            {
                "id": "283150",
                "name": "Laranja-claro"
            },
            {
                "id": "52028",
                "name": "Azul"
            },
            {
                "id": "52043",
                "name": "Rosa-claro"
            },
            {
                "id": "283148",
                "name": "Coral-claro"
            },
            {
                "id": "283149",
                "name": "Coral"
            },
            {
                "id": "52021",
                "name": "Azul-celeste"
            },
            {
                "id": "52031",
                "name": "Azul-aço"
            },
            {
                "id": "283156",
                "name": "Cáqui"
            },
            {
                "id": "52001",
                "name": "Bege"
            },
            {
                "id": "51993",
                "name": "Vermelho"
            },
            {
                "id": "51996",
                "name": "Terracota"
            },
            {
                "id": "283165",
                "name": "Cinza"
            },
            {
                "id": "52035",
                "name": "Violeta"
            },
            {
                "id": "283154",
                "name": "Marrom-claro"
            },
            {
                "id": "52049",
                "name": "Preto"
            },
            {
                "id": "283155",
                "name": "Marrom-escuro"
            },
            {
                "id": "52053",
                "name": "Prateado"
            },
            {
                "id": "52047",
                "name": "Violeta-escuro"
            },
            {
                "id": "51994",
                "name": "Rosa"
            },
            {
                "id": "52007",
                "name": "Amarelo"
            },
            {
                "id": "283157",
                "name": "Verde-limão"
            },
            {
                "id": "52012",
                "name": "Dourado-escuro"
            },
            {
                "id": "52015",
                "name": "Verde-claro"
            },
            {
                "id": "283151",
                "name": "Laranja-escuro"
            },
            {
                "id": "52024",
                "name": "Azul-petróleo"
            },
            {
                "id": "52051",
                "name": "Cinza-escuro"
            },
            {
                "id": "283152",
                "name": "Chocolate"
            },
            {
                "id": "52014",
                "name": "Verde"
            },
            {
                "id": "283164",
                "name": "Dourado"
            },
            {
                "id": "52000",
                "name": "Laranja"
            },
            {
                "id": "52033",
                "name": "Azul-escuro"
            },
            {
                "id": "52010",
                "name": "Ocre"
            },
            {
                "id": "283158",
                "name": "Verde-musgo"
            },
            {
                "id": "52005",
                "name": "Marrom"
            },
            {
                "id": "52038",
                "name": "Lilás"
            },
            {
                "id": "52042",
                "name": "Fúcsia"
            },
            {
                "id": "338779",
                "name": "Ciano"
            },
            {
                "id": "52029",
                "name": "Azul-claro"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "FABRIC_DESIGN",
        "name": "Desenho do tecido",
        "tags": {
            "allow_variations": true,
            "defines_picture": true
        },
        "hierarchy": "CHILD_PK",
        "relevance": 1,
        "value_type": "string",
        "value_max_length": 255,
        "values": [
            {
                "id": "508605",
                "name": "Geométrico"
            },
            {
                "id": "508607",
                "name": "Listras"
            },
            {
                "id": "930483",
                "name": "Lisa"
            }
        ],
        "tooltip": "Refere-se ao design da estampa. Este campo deve ser preenchido com valores no masculino, se aplicável, por exemplo: 'Liso' 'Florido' 'Listrado' 'Geométrico'.",
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "SIZE",
        "name": "Tamanho",
        "tags": {
            "allow_variations": true,
            "required": true
        },
        "hierarchy": "CHILD_PK",
        "relevance": 1,
        "value_type": "string",
        "value_max_length": 255,
        "values": [
            {
                "id": "3259486",
                "name": "G7"
            },
            {
                "id": "3259489",
                "name": "UN"
            },
            {
                "id": "3635470",
                "name": "G5"
            },
            {
                "id": "3423409",
                "name": "5"
            },
            {
                "id": "3423411",
                "name": "7"
            },
            {
                "id": "4119847",
                "name": "4"
            },
            {
                "id": "3259470",
                "name": "6-9 M"
            },
            {
                "id": "3423405",
                "name": "1"
            },
            {
                "id": "3423407",
                "name": "3"
            },
            {
                "id": "3189094",
                "name": "16"
            },
            {
                "id": "3189167",
                "name": "10"
            },
            {
                "id": "3259473",
                "name": "18-24 M"
            },
            {
                "id": "4119848",
                "name": "6"
            },
            {
                "id": "3259483",
                "name": "G4"
            },
            {
                "id": "3259446",
                "name": "12"
            },
            {
                "id": "3259469",
                "name": "3-6 M"
            },
            {
                "id": "10490141",
                "name": "G"
            },
            {
                "id": "4077651",
                "name": "XGG"
            },
            {
                "id": "4137526",
                "name": "EEG"
            },
            {
                "id": "3423416",
                "name": "14"
            },
            {
                "id": "2282666",
                "name": "M"
            },
            {
                "id": "3259487",
                "name": "G8"
            },
            {
                "id": "3189098",
                "name": "18"
            },
            {
                "id": "433336",
                "name": "GG"
            },
            {
                "id": "3329193",
                "name": "2"
            },
            {
                "id": "17552780",
                "name": "P"
            },
            {
                "id": "3567843",
                "name": "0-1 M"
            },
            {
                "id": "3423412",
                "name": "8"
            },
            {
                "id": "3423417",
                "name": "XXG"
            },
            {
                "id": "3635471",
                "name": "G6"
            },
            {
                "id": "3259471",
                "name": "9-12 M"
            },
            {
                "id": "3567844",
                "name": "2-3 M"
            },
            {
                "id": "6367305",
                "name": "Único"
            },
            {
                "id": "3330808",
                "name": "PP"
            },
            {
                "id": "3259482",
                "name": "G3"
            },
            {
                "id": "3635466",
                "name": "G1"
            },
            {
                "id": "3259472",
                "name": "12-18 M"
            },
            {
                "id": "3423413",
                "name": "9"
            },
            {
                "id": "3259481",
                "name": "G2"
            },
            {
                "id": "4160489",
                "name": "EG"
            },
            {
                "id": "3259490",
                "name": "Sob medida"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "SIZE_GRID_ROW_ID",
        "name": "ID da linha da guia de tamanhos",
        "tags": {
            "hidden": true,
            "variation_attribute": true
        },
        "hierarchy": "CHILD_PK",
        "relevance": 1,
        "value_type": "grid_row_id",
        "value_max_length": 255,
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "MAIN_COLOR",
        "name": "Cor principal",
        "tags": {
            "variation_attribute": true
        },
        "hierarchy": "CHILD_DEPENDENT",
        "relevance": 1,
        "type": "color",
        "value_type": "list",
        "values": [
            {
                "id": "2450295",
                "name": "Preto",
                "metadata": {
                    "rgb": "000000"
                }
            },
            {
                "id": "2450293",
                "name": "Azul",
                "metadata": {
                    "rgb": "1717FF"
                }
            },
            {
                "id": "2450307",
                "name": "Vermelho",
                "metadata": {
                    "rgb": "FF0000"
                }
            },
            {
                "id": "2450311",
                "name": "Violeta",
                "metadata": {
                    "rgb": "9F00FF"
                }
            },
            {
                "id": "2450291",
                "name": "Marrom",
                "metadata": {
                    "rgb": "A0522D"
                }
            },
            {
                "id": "2450314",
                "name": "Verde",
                "metadata": {
                    "rgb": "0DA600"
                }
            },
            {
                "id": "2450327",
                "name": "Laranja",
                "metadata": {
                    "rgb": "FF8C00"
                }
            },
            {
                "id": "2450278",
                "name": "Azul celeste",
                "metadata": {
                    "rgb": "83DDFF"
                }
            },
            {
                "id": "2450312",
                "name": "Rosa",
                "metadata": {
                    "rgb": "FCB1BE"
                }
            },
            {
                "id": "2450289",
                "name": "Dourado",
                "metadata": {
                    "rgb": "FFD700"
                }
            },
            {
                "id": "2450303",
                "name": "Prateado",
                "metadata": {
                    "rgb": "CBCFD0"
                }
            },
            {
                "id": "2450296",
                "name": "Amarelo",
                "metadata": {
                    "rgb": "FFED00"
                }
            },
            {
                "id": "2450294",
                "name": "Cinza",
                "metadata": {
                    "rgb": "E1E1E1"
                }
            },
            {
                "id": "2450308",
                "name": "Branco",
                "metadata": {
                    "rgb": "FFFFFF"
                }
            },
            {
                "id": "46671867",
                "name": "Multicolorido",
                "metadata": {
                    "rgb": "FFFFFF"
                }
            },
            {
                "id": "2450281",
                "name": "Bege",
                "metadata": {
                    "rgb": "F5F3DC",
                    "parent_id": "2450291"
                }
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "BLOUSE_MATERIAL",
        "name": "Material da blusa",
        "tags": {
            "multivalued": true
        },
        "hierarchy": "FAMILY",
        "relevance": 1,
        "value_type": "string",
        "value_max_length": 255,
        "values": [
            {
                "id": "498510",
                "name": "Seda fría"
            },
            {
                "id": "498506",
                "name": "Poliéster"
            },
            {
                "id": "2430424",
                "name": "Lycra"
            },
            {
                "id": "498508",
                "name": "Seda"
            },
            {
                "id": "498505",
                "name": "Algodão"
            },
            {
                "id": "19284504",
                "name": "Algodão orgânico"
            },
            {
                "id": "19284616",
                "name": "Bambú"
            },
            {
                "id": "39231805",
                "name": "Couro"
            },
            {
                "id": "39231806",
                "name": "Jean"
            },
            {
                "id": "39231807",
                "name": "Renda"
            },
            {
                "id": "39231808",
                "name": "Ribana"
            },
            {
                "id": "39231809",
                "name": "Lã"
            },
            {
                "id": "39231810",
                "name": "Malha"
            },
            {
                "id": "39231811",
                "name": "Linho"
            },
            {
                "id": "39231812",
                "name": "Lurex"
            },
            {
                "id": "39231813",
                "name": "Microfibra"
            },
            {
                "id": "7743739",
                "name": "Modal"
            },
            {
                "id": "39231814",
                "name": "Ribana"
            },
            {
                "id": "39231815",
                "name": "Popeline"
            },
            {
                "id": "39231816",
                "name": "Raiom"
            },
            {
                "id": "39231817",
                "name": "Red"
            },
            {
                "id": "7743738",
                "name": "Cetim"
            },
            {
                "id": "39231819",
                "name": "PU"
            },
            {
                "id": "39231820",
                "name": "Veludo"
            },
            {
                "id": "39231821",
                "name": "Tule"
            },
            {
                "id": "39231822",
                "name": "Viscose"
            },
            {
                "id": "39283427",
                "name": "Chiffon"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "SLEEVE_TYPE",
        "name": "Tipo de manga",
        "tags": {
            "required": true
        },
        "hierarchy": "FAMILY",
        "relevance": 1,
        "value_type": "list",
        "values": [
            {
                "id": "466804",
                "name": "Curta"
            },
            {
                "id": "466805",
                "name": "Longa"
            },
            {
                "id": "498514",
                "name": "3/4"
            },
            {
                "id": "39084468",
                "name": "Alças finas"
            },
            {
                "id": "39231826",
                "name": "Sem mangas"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "STYLES",
        "name": "Estilos",
        "tags": {
            "multivalued": true
        },
        "hierarchy": "FAMILY",
        "relevance": 1,
        "value_type": "string",
        "value_max_length": 255,
        "values": [
            {
                "id": "3329324",
                "name": "Elegante"
            },
            {
                "id": "3329326",
                "name": "Hippie"
            },
            {
                "id": "3329328",
                "name": "Sexy"
            },
            {
                "id": "432205",
                "name": "Vintage"
            },
            {
                "id": "12040094",
                "name": "Casual"
            },
            {
                "id": "39084470",
                "name": "Festa"
            },
            {
                "id": "39084471",
                "name": "Rockeiro"
            },
            {
                "id": "18121769",
                "name": "Romântico"
            },
            {
                "id": "26047780",
                "name": "Praiano"
            },
            {
                "id": "39231827",
                "name": "Trabalho"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "WEDGE_SHAPE",
        "name": "Forma de caimento",
        "tags": {},
        "hierarchy": "FAMILY",
        "relevance": 1,
        "value_type": "list",
        "values": [
            {
                "id": "12039025",
                "name": "Reta"
            },
            {
                "id": "34241294",
                "name": "Larga"
            },
            {
                "id": "34241295",
                "name": "Slim"
            },
            {
                "id": "34241296",
                "name": "Oversized"
            },
            {
                "id": "39231828",
                "name": "Crop Top"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "RELEASE_SEASON",
        "name": "Temporada de lançamento",
        "tags": {},
        "hierarchy": "FAMILY",
        "relevance": 1,
        "value_type": "list",
        "values": [
            {
                "id": "994283",
                "name": "Primavera/Verão"
            },
            {
                "id": "994284",
                "name": "Outono/Inverno"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "WITH_RECYCLED_MATERIALS",
        "name": "Com materiais reciclados",
        "tags": {},
        "hierarchy": "FAMILY",
        "relevance": 1,
        "value_type": "boolean",
        "values": [
            {
                "id": "242084",
                "name": "Não",
                "metadata": {
                    "value": false
                }
            },
            {
                "id": "242085",
                "name": "Sim",
                "metadata": {
                    "value": true
                }
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "GTIN",
        "name": "Código universal de produto",
        "tags": {
            "multivalued": true,
            "variation_attribute": true,
            "used_hidden": true,
            "validate": true,
            "conditional_required": true
        },
        "hierarchy": "PRODUCT_IDENTIFIER",
        "relevance": 1,
        "type": "product_identifier",
        "value_type": "string",
        "value_max_length": 255,
        "tooltip": "Como posso encontrar o código?\n\nÉ a sequência numérica que identifica um produto de nível global e tem entre 8 e 14 dígitos. Procure-o na embalagem ou etiqueta, próximo ao código de barras. Adicione um código por variação de produto. Caso não o encontre, você pode solicitá-lo ao fabricante ou usar um buscador de códigos na internet.",
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros",
        "hint": "Pode ser um EAN, UPC ou outro GTIN"
    },
    {
        "id": "SIZE_GRID_ID",
        "name": "ID da guia de tamanhos",
        "tags": {},
        "hierarchy": "FAMILY",
        "relevance": 1,
        "value_type": "grid_id",
        "value_max_length": 255,
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "RELEASE_YEAR",
        "name": "Ano de lançamento",
        "tags": {
            "hidden": true
        },
        "hierarchy": "FAMILY",
        "relevance": 2,
        "value_type": "number",
        "value_max_length": 18,
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "NECK_TYPE",
        "name": "Tipo de gola",
        "tags": {
            "hidden": true
        },
        "hierarchy": "FAMILY",
        "relevance": 2,
        "value_type": "list",
        "values": [
            {
                "id": "3630113",
                "name": "Alta"
            },
            {
                "id": "498519",
                "name": "Canoa"
            },
            {
                "id": "498521",
                "name": "Coração"
            },
            {
                "id": "2327388",
                "name": "Decote V"
            },
            {
                "id": "498517",
                "name": "Frente única"
            },
            {
                "id": "498515",
                "name": "Mao"
            },
            {
                "id": "39231831",
                "name": "Polo"
            },
            {
                "id": "498520",
                "name": "Quadrado"
            },
            {
                "id": "2327387",
                "name": "Redondo"
            },
            {
                "id": "39084478",
                "name": "Tomara que caia"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "SLEEVE_STYLE",
        "name": "Estilo das mangas",
        "tags": {
            "hidden": true
        },
        "hierarchy": "FAMILY",
        "relevance": 2,
        "value_type": "string",
        "value_max_length": 255,
        "values": [
            {
                "id": "498533",
                "name": "Drapeada"
            },
            {
                "id": "498535",
                "name": "Bufante"
            },
            {
                "id": "498530",
                "name": "Justa"
            },
            {
                "id": "498534",
                "name": "Raglan"
            },
            {
                "id": "498532",
                "name": "Em camadas"
            },
            {
                "id": "498529",
                "name": "Boca de sino"
            },
            {
                "id": "498531",
                "name": "Morcego"
            },
            {
                "id": "498536",
                "name": "Quimono"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "COMPOSITION",
        "name": "Composição",
        "tags": {
            "hidden": true,
            "multivalued": true
        },
        "hierarchy": "FAMILY",
        "relevance": 2,
        "value_type": "string",
        "value_max_length": 255,
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "MPN",
        "name": "MPN",
        "tags": {
            "hidden": true,
            "multivalued": true,
            "variation_attribute": true
        },
        "hierarchy": "PRODUCT_IDENTIFIER",
        "relevance": 2,
        "type": "product_identifier",
        "value_type": "string",
        "value_max_length": 255,
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "IS_SUITABLE_FOR_WASHING_MACHINE",
        "name": "É adequado para máquina de lavar roupa",
        "tags": {
            "hidden": true
        },
        "hierarchy": "FAMILY",
        "relevance": 2,
        "value_type": "boolean",
        "values": [
            {
                "id": "242084",
                "name": "Não",
                "metadata": {
                    "value": false
                }
            },
            {
                "id": "242085",
                "name": "Sim",
                "metadata": {
                    "value": true
                }
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "IS_SUITABLE_FOR_IRONING",
        "name": "É adequado para passar a ferro",
        "tags": {
            "hidden": true
        },
        "hierarchy": "FAMILY",
        "relevance": 2,
        "value_type": "boolean",
        "values": [
            {
                "id": "242084",
                "name": "Não",
                "metadata": {
                    "value": false
                }
            },
            {
                "id": "242085",
                "name": "Sim",
                "metadata": {
                    "value": true
                }
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "IS_SUITABLE_FOR_DRY_CLEANING",
        "name": "É adequado para lavagem à seco",
        "tags": {
            "hidden": true
        },
        "hierarchy": "FAMILY",
        "relevance": 2,
        "value_type": "boolean",
        "values": [
            {
                "id": "242084",
                "name": "Não",
                "metadata": {
                    "value": false
                }
            },
            {
                "id": "242085",
                "name": "Sim",
                "metadata": {
                    "value": true
                }
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "IS_SUITABLE_FOR_TUMBLE_DRYER",
        "name": "É adequado para secadora de roupa",
        "tags": {
            "hidden": true
        },
        "hierarchy": "FAMILY",
        "relevance": 2,
        "value_type": "boolean",
        "values": [
            {
                "id": "242084",
                "name": "Não",
                "metadata": {
                    "value": false
                }
            },
            {
                "id": "242085",
                "name": "Sim",
                "metadata": {
                    "value": true
                }
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "ITEM_CONDITION",
        "name": "Condição do item",
        "tags": {
            "hidden": true
        },
        "hierarchy": "ITEM",
        "relevance": 2,
        "value_type": "list",
        "values": [
            {
                "id": "2230284",
                "name": "Novo"
            },
            {
                "id": "2230581",
                "name": "Usado"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "SELLER_SKU",
        "name": "SKU",
        "tags": {
            "hidden": true,
            "variation_attribute": true
        },
        "hierarchy": "ITEM",
        "relevance": 1,
        "value_type": "string",
        "value_max_length": 255,
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "SELLER_PACKAGE_WIDTH",
        "name": "Largura da embalagem do vendor",
        "tags": {
            "hidden": true
        },
        "hierarchy": "ITEM",
        "relevance": 1,
        "value_type": "number_unit",
        "value_max_length": 255,
        "allowed_units": [
            {
                "id": "cm",
                "name": "cm"
            }
        ],
        "default_unit": "cm",
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "SELLER_PACKAGE_LENGTH",
        "name": "Comprimento da embalagem do vendor",
        "tags": {
            "hidden": true
        },
        "hierarchy": "ITEM",
        "relevance": 1,
        "value_type": "number_unit",
        "value_max_length": 255,
        "allowed_units": [
            {
                "id": "cm",
                "name": "cm"
            }
        ],
        "default_unit": "cm",
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "SELLER_PACKAGE_HEIGHT",
        "name": "Altura da embalagem do vendor",
        "tags": {
            "hidden": true
        },
        "hierarchy": "ITEM",
        "relevance": 1,
        "value_type": "number_unit",
        "value_max_length": 255,
        "allowed_units": [
            {
                "id": "cm",
                "name": "cm"
            }
        ],
        "default_unit": "cm",
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "SELLER_PACKAGE_WEIGHT",
        "name": "Peso da embalagem do vendor",
        "tags": {
            "hidden": true
        },
        "hierarchy": "ITEM",
        "relevance": 1,
        "value_type": "number_unit",
        "value_max_length": 255,
        "allowed_units": [
            {
                "id": "g",
                "name": "g"
            }
        ],
        "default_unit": "g",
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "IS_KIT",
        "name": "É kit",
        "tags": {
            "hidden": true
        },
        "hierarchy": "ITEM",
        "relevance": 2,
        "value_type": "boolean",
        "values": [
            {
                "id": "242084",
                "name": "Não",
                "metadata": {
                    "value": false
                }
            },
            {
                "id": "242085",
                "name": "Sim",
                "metadata": {
                    "value": true
                }
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "PRODUCT_DATA_SOURCE",
        "name": "Fonte do produto",
        "tags": {
            "hidden": true
        },
        "hierarchy": "ITEM",
        "relevance": 2,
        "value_type": "string",
        "value_max_length": 255,
        "tooltip": "Indique o país de origem do produto.",
        "example": "Brasil",
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    }
]

