Consultar a documentação: https://developers.mercadolivre.com.br/pt_br/qualidade-das-publicacoes

## Qualidade de anúncio
O recurso /performance permite mostrar aos usuários (vendedores) a qualidade das publicações, sabendo quais ações foram concluídas e quais estão pendentes. Desta forma, podem atingir os objetivos de publicação e aumentar a qualidade das publicações, melhorando a exposição do item e também a experiência de venda e compra.


Para saber o nível de qualidade de um item, compartilhamos o recurso /performance. Nele você poderá ver todos os dados de qualidade do item, a quantidade de objetivos alcançados e as ações aplicáveis. E também, você sabe em que nível ele se encontra atualmente.

### Chamada:

```bash
curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' https://api.mercadolibre.com/item/$ITEM_ID/performance

```

### Resposta:

```json
{
    "entity_type": "ITEM",
    "entity_id": "MLA1435540505",
    "score": 69,
    "level": "Good",
    "level_wording": "Profesional"
    "calculated_at": "2024-07-02T14:56:58Z",
    "buckets": [
        {
            "key": "CHARACTERISTICS",
            "type": "",
            "status": "PENDING",
            "score": 74.337616,
            "title": "Datos del producto",
            "calculated_at": "2024-07-02T14:56:58Z",
            "variables": [
                {
                    "key": "GTIN",
                    "status": "COMPLETED",
                    "score": 100,
                    "calculated_at": "2024-07-02T14:56:58Z",
                    "title": "Indicá el código universal de tu producto para no perder exposición",
                    "rules": [
                        {
                            "key": "HAS_GTIN",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2024-07-02T14:56:58Z",
                            "wordings": {
                                "title": "Asegurate de completar el código que pertenezca a este producto para estar más arriba en los resultados de búsqueda.",
                                "label": "Completar código universal",
                                "link": "https://www.mercadolibre.com.ar/syi/core/modify?taskId=universal_code_no_variations&itemId=MLA1435540505"
                            }
                        }
                    ]
                },
                {
                    "key": "PICTURES",
                    "status": "PENDING",
                    "score": 33.333336,
                    "calculated_at": "2024-07-02T14:56:58Z",
                    "title": "Mejorá las fotos para tener más visitas",
                    "rules": [
                        {
                            "key": "PICTURES_QUANTITY_MIN",
                            "status": "PENDING",
                            "progress": 0.33333334,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2024-07-02T14:56:58Z",
                            "wordings": {
                                "title": "Agregá más fotos para mostrar tu producto desde diferentes ángulos, subí 3 como mínimo.",
                                "label": "Agregar fotos",
                                "link": "https://www.mercadolibre.com.ar/syi/core/modify?taskId=picture_uploader_task&itemId=MLA1435540505"
                            }
                        }
                    ]
                },
                {
                    "key": "TITLE",
                    "status": "COMPLETED",
                    "score": 100,
                    "calculated_at": "2024-07-02T14:56:58Z",
                    "title": "Corregí el título para que puedan encontrar tu producto más fácil",
                    "rules": [
                        {
                            "key": "TITLE_LENGTH_MIN",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2024-07-02T14:56:58Z",
                            "wordings": {
                                "title": "Sumá más detalles, el título debe tener al menos 3 palabras.",
                                "label": "Mejorar título",
                                "link": "https://www.mercadolibre.com.ar/syi/core/modify?taskId=title_task&itemId=MLA1435540505"
                            }
                        }
                    ]
                },
                {
                    "key": "TECHNICAL_SPECIFICATIONS_MAIN",
                    "status": "PENDING",
                    "score": 47.499996,
                    "calculated_at": "2024-07-02T14:56:58Z",
                    "title": "Corregí las características para recibir menos preguntas y devoluciones",
                    "rules": [
                        {
                            "key": "TS_MAIN_QUANTITY",
                            "status": "PENDING",
                            "progress": 0.67499995,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2024-07-02T14:56:58Z",
                            "wordings": {
                                "title": "Completá las características principales.",
                                "label": "Completar características",
                                "link": "https://www.mercadolibre.com.ar/syi/core/modify?taskId=technical_specifications_task&itemId=MLA1435540505"
                            }
                        },
                        {
                            "key": "TS_MAIN_QUALITY_INCOMPLETE_REQUIRED",
                            "status": "PENDING",
                            "progress": 1,
                            "mode": "WARNING",
                            "calculated_at": "2024-07-02T14:56:58Z",
                            "wordings": {
                                "title": "Completá los datos marcados como “requeridos”.",
                                "label": "Completar características",
                                "link": "https://www.mercadolibre.com.ar/syi/core/modify?taskId=technical_specifications_task&itemId=MLA1435540505"
                            }
                        }
                    ]
                }
            ]
        },
        {
            "key": "OFFER",
            "type": "",
            "status": "PENDING",
            "score": 61.111107,
            "title": "Condiciones de venta",
            "calculated_at": "2024-07-02T14:56:58Z",
            "variables": [
                {
                    "key": "STOCK_AVAILABILITY_TIME",
                    "status": "COMPLETED",
                    "score": 100,
                    "calculated_at": "2024-07-02T14:56:58Z",
                    "title": "Reducí el tiempo de disponibilidad para que tu publicación sea más competitiva",
                    "rules": [
                        {
                            "key": "BEST_STOCK_AVAILABILITY_TIME",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2024-07-02T14:56:58Z",
                            "wordings": {
                                "title": "Reducí el tiempo de disponibilidad para que tu publicación sea más competitiva",
                                "label": "Modificar tiempo",
                                "link": "https://www.mercadolibre.com.ar/syi/core/modify?taskId=stock_availability_task&itemId=MLA1435540505"
                            }
                        }
                    ]
                },
                {
                    "key": "FREE_SHIPPING",
                    "status": "COMPLETED",
                    "score": 100,
                    "calculated_at": "2024-07-02T14:56:58Z",
                    "title": "Ofrecé envío gratis para que tu publicación sea más competitiva",
                    "rules": [
                        {
                            "key": "HAS_FREE_SHIPPING",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2024-07-02T14:56:58Z",
                            "wordings": {
                                "title": "Ofrecé envío gratis para que tu publicación sea más competitiva",
                                "label": "Modificar envío",
                                "link": "https://www.mercadolibre.com.ar/syi/core/modify?taskId=shipping_task&itemId=MLA1435540505"
                            }
                        }
                    ]
                },
                {
                    "key": "ME",
                    "status": "COMPLETED",
                    "score": 100,
                    "calculated_at": "2024-07-02T14:56:58Z",
                    "title": "Ofrecé envíos con Mercado Libre para que te compren desde todo el país",
                    "rules": [
                        {
                            "key": "HAS_MERCADO_ENVIOS",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2024-07-02T14:56:58Z",
                            "wordings": {
                                "title": "Ofrecé envíos con Mercado Libre para que te compren desde todo el país",
                                "label": "Modificar envío",
                                "link": "https://www.mercadolibre.com.ar/syi/core/modify?taskId=shipping_task&itemId=MLA1435540505"
                            }
                        }
                    ]
                },
                {
                    "key": "FINANCING",
                    "status": "PENDING",
                    "score": 0,
                    "calculated_at": "2024-07-02T14:56:58Z",
                    "title": "Agregá cuotas al mismo precio que publicaste para que tu publicación sea más competitiva",
                    "rules": [
                        {
                            "key": "BEST_FINANCING",
                            "status": "PENDING",
                            "progress": 0,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2024-07-02T14:56:58Z",
                            "wordings": {
                                "title": "Agregá cuotas al mismo precio que publicaste para que tu publicación sea más competitiva",
                                "label": "Agregar cuotas",
                                "link": "https://www.mercadolibre.com.ar/syi/core/modify?taskId=listing_types_task&itemId=MLA1435540505"
                            }
                        }
                    ]
                },
                {
                    "key": "STOCK_DEPOSITO",
                    "status": "COMPLETED",
                    "score": 100,
                    "calculated_at": "2024-07-02T14:56:58Z",
                    "title": "Agregá más stock y evitá perder ventas",
                    "rules": [
                        {
                            "key": "HAS_STOCK_DEPOSITO",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2024-07-02T14:56:58Z",
                            "wordings": {
                                "title": "Asegurate de que tu publicación tenga 2 o más unidades disponibles.",
                                "label": "Agregar unidades",
                                "link": "https://www.mercadolibre.com.ar/syi/core/modify?taskId=stock_sku_task&itemId=MLA1435540505"
                            }
                        }
                    ]
                }
            ]
        }
    ]
}

### Campos da resposta
Estes são os detalhes dos dados retornados pela API: entity_type: Indica o tipo de entidade que é o ID consultado, se ITEM ou USER_PRODUCT.
entity_id: ID do ITEM/USER_PRODUCT.
score: Representa a porcentagem de qualidade do item. A escala vai de 0 a 100.
level: Identificação do nível de qualidade em que se encontra o item: Básica, Satisfatória e Profissional.
calculated_at: Data e hora do último cálculo da qualidade do item.
buckets: Lista de objetos do tipo bucket.
key: Identificador da entidade.
type: Indica se o bucket pertence a um ITEM ou a um USER_PRODUCT.
status: Indica em que estado se encontra a entidade. "PENDING" se faltam realizar ações ou "COMPLETED" se todas foram realizadas.
score: Indica que porcentagem tem cumprida.
calculated_at:Data e hora do último cálculo da entidade.
title: Texto principal da entidade.
variables: Lista de objetos do tipo variável.
key: Identificador da entidade.
status: Indica em que estado se encontra a entidade. "PENDING" se faltam realizar ações ou "COMPLETED" se todas foram realizadas.
score: Indica que porcentagem tem cumprida.
calculated_at: Data e hora do último cálculo da entidade.
title: Texto principal da entidade.
rules: Lista de objetos do tipo rule.
key: Identificador da entidade.
status: Indica em que estado se encontra a entidade. "PENDING" se faltam realizar ações ou "COMPLETED" se todas foram realizadas.
progress: Indica que porcentagem tem cumprida.
mode: Indica se a entidade é do tipo OPPORTUNITY, oportunidades para aumentar a qualidade da publicação, ou WARNING, problemas com a qualidade que reduzem o score até que não sejam resolvidos.
calculated_at: Data e hora do último cálculo da entidade.
wordings: Textos utilizados na entidade.
title: Texto principal da entidade.
label: Texto para representar o link.
link: URL que leva o vendedor a completar o objetivo.


### Erros

Possíveis erros na API:

Erro	Mensagem	Motivo
400	The request sent is not valid	Problemas de formatação da request
401	Caller must be the seller of the item	O item/user-product do usuário que você está enviando não pertence ao usuário do access_token
403	You do not have permission to access this resource	Problemas de permissões no access_token
404	Not found item performance	Dados de desempenho não gerados
500	We are presenting problems. We will solve them as soon as possible.	Error interno no servidor

## Exemplo de Retorno Real (Capturado em 27/02/2026, 14:51:38)

```json
{
    "entity_type": "USER_PRODUCT",
    "entity_id": "MLBU2965823382",
    "score": 50,
    "level": "medium",
    "calculated_at": "2026-02-25T21:42:03.852Z",
    "buckets": [
        {
            "key": "USER_PRODUCT",
            "type": "USER_PRODUCT",
            "status": "PENDING",
            "score": 73.3945,
            "title": "Dados do produto",
            "calculated_at": "2026-02-25T21:42:03Z",
            "variables": [
                {
                    "key": "UP_GTIN",
                    "status": "COMPLETED",
                    "score": 100,
                    "calculated_at": "2026-02-25T21:42:03Z",
                    "title": "Indique o código universal do seu produto para não perder exposição",
                    "rules": [
                        {
                            "key": "UP_HAS_GTIN",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2026-02-23T20:45:10Z",
                            "wordings": {
                                "title": "Certifique-se de preencher o código pertencente a este produto para ocupar os primeiros lugares nos resultados de busca.",
                                "label": "Preencher código",
                                "link": "https://www.mercadolivre.com.br/publicaciones/MLBU2965823382/modificar/omni/variation/dominio/universal-code-default?item_id=MLB5259491182"
                            }
                        }
                    ]
                },
                {
                    "key": "UP_STOCK_AVAILABILITY_TIME",
                    "status": "COMPLETED",
                    "score": 100,
                    "calculated_at": "2026-02-25T21:42:03Z",
                    "title": "Exclua o tempo de disponibilidade para que seu anúncio seja mais competitivo",
                    "rules": [
                        {
                            "key": "UP_BEST_STOCK_AVAILABILITY_TIME",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2026-02-23T20:45:10Z",
                            "wordings": {
                                "title": "Exclua o tempo de disponibilidade para deixar seu anúncio mais competitivo.",
                                "label": "Remover prazo",
                                "link": "https://www.mercadolivre.com.br/publicaciones/MLBU2965823382/modificar/omni/variation/dominio/stock-availability-default?item_id=MLB5259491182"
                            }
                        }
                    ]
                },
                {
                    "key": "UP_PICTURES",
                    "status": "COMPLETED",
                    "score": 100,
                    "calculated_at": "2026-02-25T21:42:03Z",
                    "title": "Melhore as fotos para ter mais visitas",
                    "rules": [
                        {
                            "key": "UP_PICTURES_QUANTITY_MIN",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2026-02-23T20:45:10Z",
                            "wordings": {
                                "title": "Adicione mais fotos para mostrar seu produto em diferentes ângulos, carregue pelo menos 3.",
                                "label": "Adicionar fotos",
                                "link": "https://www.mercadolivre.com.br/publicaciones/MLBU2965823382/modificar/omni/variation/dominio/picture-uploader-default"
                            }
                        }
                    ]
                },
                {
                    "key": "UP_TECHNICAL_SPECIFICATIONS_MAIN",
                    "status": "COMPLETED",
                    "score": 100,
                    "calculated_at": "2026-02-25T21:42:03Z",
                    "title": "Corrija as características para receber menos perguntas e devoluções",
                    "rules": [
                        {
                            "key": "UP_TS_MAIN_QUANTITY",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2026-02-23T20:45:10Z",
                            "wordings": {
                                "title": "Preencha as características principais",
                                "label": "Preencher",
                                "link": "https://www.mercadolivre.com.br/publicaciones/MLBU2965823382/modificar/omni/variation/dominio/techspecs-primary?item_id=MLB5259491182"
                            }
                        }
                    ]
                },
                {
                    "key": "UP_SHORTS",
                    "status": "PENDING",
                    "score": 0,
                    "calculated_at": "2026-02-25T21:42:03Z",
                    "title": "Inclua clips para não perder vendas",
                    "rules": [
                        {
                            "key": "UP_HAS_SHORTS",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2026-02-25T21:42:03Z",
                            "wordings": {
                                "title": "Crie vídeos de até um minuto em formato vertical",
                                "label": "Incluir clip",
                                "link": "https://www.mercadolivre.com.br/video/creator/upload?user_product_id=MLBU2965823382&item_id=MLB5259491182&item_syi=MLB5259491182&origin=quality#origin=quality"
                            }
                        },
                        {
                            "key": "UP_SHORTS_REJECTED",
                            "status": "PENDING",
                            "progress": 1,
                            "mode": "WARNING",
                            "calculated_at": "2026-02-25T21:42:03Z",
                            "wordings": {
                                "title": "Adicione um novo vídeo que cumpra os requisitos para que possamos anunciá-lo.",
                                "label": "Adicionar",
                                "link": "https://www.mercadolivre.com.br/video/creator/upload?item_id=MLB5259491182#origin=quality"
                            }
                        }
                    ]
                },
                {
                    "key": "UP_TITLE",
                    "status": "COMPLETED",
                    "score": 100,
                    "calculated_at": "2026-02-25T21:42:03Z",
                    "title": "Edite o título ou use nossa recomendação para atrair mais compradores",
                    "rules": [
                        {
                            "key": "UP_TITLE_LENGTH_MIN",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2026-02-23T20:45:10Z",
                            "wordings": {
                                "title": "Inclua mais detalhes. O título deve ter até 3 palavras.",
                                "label": "Adicionar detalhes",
                                "link": "https://www.mercadolivre.com.br/publicaciones/MLBU2965823382/modificar/omni/variation/dominio/title-default?item_id=MLB5259491182"
                            }
                        }
                    ]
                }
            ]
        },
        {
            "key": "MLB5259491182",
            "type": "ITEM",
            "status": "PENDING",
            "score": 16.000002,
            "title": "Condições de venda",
            "calculated_at": "2026-02-25T21:42:03Z",
            "variables": [
                {
                    "key": "UP_FREE_SHIPPING",
                    "status": "COMPLETED",
                    "score": 100,
                    "calculated_at": "2026-02-25T21:42:03Z",
                    "title": "Ofereça frete grátis para que seu anúncio seja mais competitivo",
                    "rules": [
                        {
                            "key": "UP_HAS_FREE_SHIPPING",
                            "status": "COMPLETED",
                            "progress": 1,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2026-02-23T20:45:10Z",
                            "wordings": {
                                "title": "Ofereça frete grátis para que seu anúncio seja mais competitivo",
                                "label": "Oferecer frete",
                                "link": "https://www.mercadolivre.com.br/syi/core/modify?taskId=shipping_task&itemId=MLB5259491182"
                            }
                        }
                    ]
                },
                {
                    "key": "UP_PROMOTIONS",
                    "status": "PENDING",
                    "score": 0,
                    "calculated_at": "2026-02-25T21:42:03Z",
                    "title": "Participe de uma promoção para receber mais visitas",
                    "rules": [
                        {
                            "key": "UP_HAS_PROMOTIONS",
                            "status": "PENDING",
                            "progress": 0,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2026-02-23T20:45:11Z",
                            "wordings": {
                                "title": "Participe de uma promoção para receber mais visitas",
                                "label": "Participar",
                                "link": "https://www.mercadolivre.com.br/anuncios/lista/promos?search=MLB5259491182"
                            }
                        }
                    ]
                },
                {
                    "key": "UP_PRICE",
                    "status": "PENDING",
                    "score": 0,
                    "calculated_at": "2026-02-25T21:42:03Z",
                    "title": "Baixe o preço para recuperar a exposição do seu anúncio",
                    "rules": [
                        {
                            "key": "UP_PRICE_PER_QUANTITY",
                            "status": "PENDING",
                            "progress": 0,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2026-02-23T20:45:11Z",
                            "wordings": {
                                "title": "Adicione preços de atacado",
                                "label": "Adicionar preços de atacado",
                                "link": "https://www.mercadolivre.com.br/syi/core/modify?taskId=prices_task&itemId=MLB5259491182"
                            }
                        }
                    ]
                },
                {
                    "key": "UP_FINANCING",
                    "status": "PENDING",
                    "score": 0,
                    "calculated_at": "2026-02-25T21:42:03Z",
                    "title": "Ofereça parcelamento sem juros para que seu anúncio seja mais competitivo",
                    "rules": [
                        {
                            "key": "UP_LISTING_TYPE_PREMIUM",
                            "status": "PENDING",
                            "progress": 0,
                            "mode": "OPPORTUNITY",
                            "calculated_at": "2026-02-23T20:45:11Z",
                            "wordings": {
                                "title": "Ofereça parcelamento sem juros para que seu anúncio seja mais competitivo.",
                                "label": "Incluir parcelas",
                                "link": "https://www.mercadolivre.com.br/syi/core/modify?taskId=listing_types_task&itemId=MLB5259491182"
                            }
                        }
                    ]
                }
            ]
        }
    ],
    "level_wording": "Satisfatória"
}
```
