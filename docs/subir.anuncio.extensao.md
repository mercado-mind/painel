Isso é o que retorna do draft:
[
    {
        "id": "8068d9fa-72c2-4f01-9573-37bd7254b3aa",
        "user_id": "239fddec-19cd-4734-a60a-139aa85dead4",
        "owner_id": "ec34070c-045d-4de8-b71d-d8b14b5607dd",
        "title": "Mini Bolsa New Era Transversal Mlb New York Yankees Original",
        "payload": {
            "Título": "Mini Bolsa New Era Transversal Mlb New York Yankees Original",
            "Categorias": [
                "Calçados, Roupas e Bolsas",
                "Malas e Bolsas",
                "Bolsas"
            ],
            "Descrição": "Seja muito bem-vindo!\n \nLOJA SUPER VESTIX NO MERCADO LIVRE\n \n  ENVIO RÁPIDO E GRÁTIS. PARA OS PEDIDO COM CONFIRMAÇÃO DE PAGAMENTO ATÉ AS 13H SERÃO ENVIADOS NO MESMO DIA.  \n  \n  SOMOS REVENDEDOR AUTORIZADO DA MARCA.\n \n  A SUPER VESTIX é uma loja multimarcas focada em trazer autoestima e bem estar aos nossos clientes, 10 anos atuando no mercado e trazendo grandes marcas com a mais alta qualidade disponível.  \n \nMini Bolsa Transversal MLB New York Yankees Preta\n  possui um compartimento principal fechado com zíper, um segundo compartimento frontal de rápido. Seu compartimento interno serve para pequenos itens e bolso traseiro para armazenamento adicional. Ela possui capacidade de 1,5 litros com as seguintes dimensões: altura 21cm, largura 15cm e profundidade de 5cm.\n \n  Características únicas!\n \n- Produto 100% original;\n- Alça Regulável\n- 3 Compartimentos\n - Divisão Interna\n - Capacidade 1,5L\n - Altura 21Cm\n - Largura 15Cm\n - Profundidade 5Cm\n - Importada\n- Composição: 100% poliéster\n - Licença oficial\n- Produto com garantia de 30 dias após o recebimento;\n- Alta qualidade e fácil limpeza;\n- Produto líder de vendas na SUPER VESTIX - Compra 100% segura.\n - Fotos reais do produto;\n - Trabalhamos com a Coleta do Mercado Livre (Somos um dos envios mais rápido da plataforma).\n\n Recomendação de lavagem na etiqueta do boné.\n \n   Agradecemos pela preferência e caso tenha alguma dúvida não hesite em nos PERGUNTAR. EQUIPE SUPER VESTIX.",
            "Características 1": {
                "Idade": "Adultos",
                "Marca": "New Era",
                "Modelo": "Bag,",
                "Gênero": "Sem gênero",
                "É vegano": "Não",
                "Tipo de bolsa": "Transversal",
                "Cor das alças": "Preto",
                "Material externo": "Poliéster"
            },
            "Características 4": {
                "Altura": "21 cm",
                "Largura": "15 cm"
            },
            "Características gerais": {
                "Idade": "Adultos",
                "Marca": "New Era",
                "Modelo": "Bag,",
                "Gênero": "Sem gênero",
                "É vegano": "Não",
                "Tipo de bolsa": "Transversal",
                "Cor das alças": "Preto",
                "Material externo": "Poliéster"
            },
            "Características da bolsa": {
                "Com fecho": "Não",
                "É reversível": "Não",
                "Material interno": "Tecido",
                "Com forro interno": "Não",
                "Com logo da marca": "Não",
                "Com materiais reciclados": "Não",
                "Com mecanismo antirroubo": "Não",
                "Com bolso interno com fecho": "Não"
            },
            "Características geraisMarcaNew EraModeloBag,Tipo de bolsaTransversalIdadeAdultosMaterial externoPoliésterCor das alçasPretoGêneroSem gêneroÉ veganoNão": {
                "Altura": "21 cm",
                "Largura": "15 cm"
            },
            "Características geraisMarcaNew EraModeloBag,Tipo de bolsaTransversalIdadeAdultosMaterial externoPoliésterCor das alçasPretoGêneroSem gêneroÉ veganoNãoPeso e dimensõesAltura21 cmLargura15 cm": {
                "Com fecho": "Não",
                "É reversível": "Não",
                "Material interno": "Tecido",
                "Com forro interno": "Não",
                "Com logo da marca": "Não",
                "Com materiais reciclados": "Não",
                "Com mecanismo antirroubo": "Não",
                "Com bolso interno com fecho": "Não"
            }
        },
        "status": "pending",
        "created_at": "2026-04-28T17:58:52.887489+00:00",
        "updated_at": "2026-04-28T17:58:52.887489+00:00"
    }
]

http://localhost:3000/api/ml/categories?owner_id=ec34070c-045d-4de8-b71d-d8b14b5607dd

E isso retorna:
Ai no caso ja seria: 
Pegar: Calçados, Roupas e Bolsas
Depois acessar: Malas e Bolsas
E depois acessar: Bolsas 
Até chegar o final das categorias que temos.
Não precisa ter pressa para mostrar tudo, até porque vai ter que carregar essas categorias, depois os atributos, relacionar o que temos com o que o ML pede
[
    {
        "id": "MLB5672",
        "name": "Acessórios para Veículos"
    },
    {
        "id": "MLB271599",
        "name": "Agro"
    },
    {
        "id": "MLB1403",
        "name": "Alimentos e Bebidas"
    },
    {
        "id": "MLB1071",
        "name": "Animais"
    },
    {
        "id": "MLB1367",
        "name": "Antiguidades e Coleções"
    },
    {
        "id": "MLB1368",
        "name": "Arte, Papelaria e Armarinho"
    },
    {
        "id": "MLB1384",
        "name": "Bebês"
    },
    {
        "id": "MLB1246",
        "name": "Beleza e Cuidado Pessoal"
    },
    {
        "id": "MLB1132",
        "name": "Brinquedos e Hobbies"
    },
    {
        "id": "MLB1430",
        "name": "Calçados, Roupas e Bolsas"
    },
    {
        "id": "MLB1039",
        "name": "Câmeras e Acessórios"
    },
    {
        "id": "MLB1743",
        "name": "Carros, Motos e Outros"
    },
    {
        "id": "MLB1574",
        "name": "Casa, Móveis e Decoração"
    },
    {
        "id": "MLB1051",
        "name": "Celulares e Telefones"
    },
    {
        "id": "MLB1500",
        "name": "Construção"
    },
    {
        "id": "MLB5726",
        "name": "Eletrodomésticos"
    },
    {
        "id": "MLB1000",
        "name": "Eletrônicos, Áudio e Vídeo"
    },
    {
        "id": "MLB1276",
        "name": "Esportes e Fitness"
    },
    {
        "id": "MLB263532",
        "name": "Ferramentas"
    },
    {
        "id": "MLB12404",
        "name": "Festas e Lembrancinhas"
    },
    {
        "id": "MLB1144",
        "name": "Games"
    },
    {
        "id": "MLB1459",
        "name": "Imóveis"
    },
    {
        "id": "MLB1499",
        "name": "Indústria e Comércio"
    },
    {
        "id": "MLB1648",
        "name": "Informática"
    },
    {
        "id": "MLB218519",
        "name": "Ingressos"
    },
    {
        "id": "MLB1182",
        "name": "Instrumentos Musicais"
    },
    {
        "id": "MLB3937",
        "name": "Joias e Relógios"
    },
    {
        "id": "MLB1196",
        "name": "Livros, Revistas e Comics"
    },
    {
        "id": "MLB1168",
        "name": "Música, Filmes e Seriados"
    },
    {
        "id": "MLB264586",
        "name": "Saúde"
    },
    {
        "id": "MLB1540",
        "name": "Serviços"
    },
    {
        "id": "MLB1953",
        "name": "Mais Categorias"
    }
]


Retorno dos atribustos ex da categoria:
[
    {
        "id": "BRAND",
        "name": "Marca",
        "tags": {
            "catalog_required": true,
            "required": true
        },
        "hierarchy": "PARENT_PK",
        "relevance": 1,
        "value_type": "string",
        "value_max_length": 255,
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
        "id": "COLOR",
        "name": "Cor",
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
                "id": "283148",
                "name": "Coral-claro"
            },
            {
                "id": "283149",
                "name": "Coral"
            },
            {
                "id": "283150",
                "name": "Laranja-claro"
            },
            {
                "id": "283151",
                "name": "Laranja-escuro"
            },
            {
                "id": "283156",
                "name": "Cáqui"
            },
            {
                "id": "283157",
                "name": "Verde-limão"
            },
            {
                "id": "283158",
                "name": "Verde-musgo"
            },
            {
                "id": "283152",
                "name": "Chocolate"
            },
            {
                "id": "283153",
                "name": "Palha"
            },
            {
                "id": "283154",
                "name": "Marrom-claro"
            },
            {
                "id": "283155",
                "name": "Marrom-escuro"
            },
            {
                "id": "283164",
                "name": "Dourado"
            },
            {
                "id": "51993",
                "name": "Vermelho"
            },
            {
                "id": "283165",
                "name": "Cinza"
            },
            {
                "id": "51994",
                "name": "Rosa"
            },
            {
                "id": "283160",
                "name": "Azul-turquesa"
            },
            {
                "id": "51996",
                "name": "Terracota"
            },
            {
                "id": "283161",
                "name": "Azul-marinho"
            },
            {
                "id": "283162",
                "name": "Índigo"
            },
            {
                "id": "51998",
                "name": "Bordô"
            },
            {
                "id": "283163",
                "name": "Rosa-chiclete"
            },
            {
                "id": "52000",
                "name": "Laranja"
            },
            {
                "id": "52001",
                "name": "Bege"
            },
            {
                "id": "52003",
                "name": "Nude"
            },
            {
                "id": "52005",
                "name": "Marrom"
            },
            {
                "id": "52007",
                "name": "Amarelo"
            },
            {
                "id": "52008",
                "name": "Creme"
            },
            {
                "id": "52010",
                "name": "Ocre"
            },
            {
                "id": "52012",
                "name": "Dourado-escuro"
            },
            {
                "id": "52014",
                "name": "Verde"
            },
            {
                "id": "52015",
                "name": "Verde-claro"
            },
            {
                "id": "52019",
                "name": "Verde-escuro"
            },
            {
                "id": "52021",
                "name": "Azul-celeste"
            },
            {
                "id": "52022",
                "name": "Água"
            },
            {
                "id": "52024",
                "name": "Azul-petróleo"
            },
            {
                "id": "52028",
                "name": "Azul"
            },
            {
                "id": "52029",
                "name": "Azul-claro"
            },
            {
                "id": "52031",
                "name": "Azul-aço"
            },
            {
                "id": "52033",
                "name": "Azul-escuro"
            },
            {
                "id": "52035",
                "name": "Violeta"
            },
            {
                "id": "52036",
                "name": "Lavanda"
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
                "id": "52043",
                "name": "Rosa-claro"
            },
            {
                "id": "52045",
                "name": "Rosa-pálido"
            },
            {
                "id": "52047",
                "name": "Violeta-escuro"
            },
            {
                "id": "52049",
                "name": "Preto"
            },
            {
                "id": "52051",
                "name": "Cinza-escuro"
            },
            {
                "id": "52053",
                "name": "Prateado"
            },
            {
                "id": "52055",
                "name": "Branco"
            },
            {
                "id": "338779",
                "name": "Ciano"
            }
        ],
        "attribute_group_id": "OTHERS",
        "attribute_group_name": "Outros"
    },
    {
        "id": "MATERIALS",
        "name": "Materiais",
        "tags": {
            "multivalued": true
        },
        "hierarchy": "FAMILY",
        "relevance": 1,
        "value_type": "string",
        "value_max_length": 255,
        "values": [
            {
                "id": "2431881",
                "name": "Madeira"
            },
            {
                "id": "112648",
                "name": "Metal"
            },
            {
                "id": "2748302",
                "name": "Plástico"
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
        "id": "EMPTY_GTIN_REASON",
        "name": "Motivo de GTIN vazio",
        "tags": {
            "hidden": true,
            "variation_attribute": true,
            "conditional_required": true
        },
        "hierarchy": "ITEM",
        "relevance": 1,
        "value_type": "list",
        "values": [
            {
                "id": "17055158",
                "name": "O produto é uma peça artesanal"
            },
            {
                "id": "17055159",
                "name": "O produto é um kit ou pack"
            },
            {
                "id": "17055160",
                "name": "O produto não tem código cadastrado"
            },
            {
                "id": "17055161",
                "name": "Outro motivo"
            }
        ],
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