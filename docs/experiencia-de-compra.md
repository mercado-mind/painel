Consultar a documentação: https://developers.mercadolivre.com.br/pt_br/experiencia-de-compra    

## Experiência de compra
Reputação por item é um algoritmo que aplica regras novas para posicionar cada item conforme o seu rendimento, com base em distintos indicadores de atenção ao cliente. A iniciativa busca ajudar o vendedor a detectar problemas em seus itens para melhorar a qualidade de sua atenção com base em suas reclamações e cancelamentos.

O impacto será no front do Mercado Livre, alterando as vistas das listas de publicações, métricas, editor massivo online (EMON) e modificações individuais, cada uma com um com experiências visuais diferentes.
O objetivo desta documentação é oferecer uma origem única, devolvendo os conteúdos de experiência de compra em um contrato específico para integradores. Desta maneira facilitando a manutenção dos textos e otimizando a qualidade do serviço.

### Nota
Será incluída na experiência já conhecida do recurso /health , a nova experiência de compras que conta com distintos níveis e soluções.
Permite mostrar aos vendedores a experiência de compra que oferecem em suas publicações, a fim de entender como o item está performando com relação às reclamações e cancelamentos gerados. Desta forma, pode identificar o tipo de problema que está gerando, como fazer para melhorar esta situação e quais são as consequências de sua performance.

### Chamada:

curl -X GET -H 'Authorization: Bearer $ACCESS_TOKEN' https://api.mercadolibre.com/reputation/items/$ITEM_ID/purchase_experience/integrators

### Resposta:
{
    "item_id": "MLA1391786841",
    "title": {
        "text": "Experiencia de compra"
    },
    "subtitles": [
        {
            "order": 0,
            "text": "Tienes un problema con este producto. Revisa los consejos sobre cómo mejorar."
        },
        {
            "order": 1,
            "text": "La experiencia que brinda tu publicación afecta tu exposición y podríamos pausarla."
        }
    ],
    "actions": [
        {
            "order": 0,
            "text": "Modificar publicación"
        },
        {
            "order": 1,
            "text": "Pausar desde el listado"
        }
    ],
    "reputation": {
        "color": "orange",
        "text": "Media",
        "value": 50
    },
    "status": {
        "id": "active"
    },
    "metrics_details": {
        "problems": [
            {
                "order": 0,
                "key": "PRODUCT",
                "color": "#7267E4",
                "quantity": "1 problema",
                "cancellations": 1,
                "claims": 0,
                "tag": "PROBLEMA PRINCIPAL",
                "level_two": {
                    "key": "POOR_CONDITION",
                    "title": {
                        "text": "Estaban en mal estado"
                    }
                },
                "level_three": {
                    "key": "BROKEN_PRODUCT",
                    "title": {
                        "text": "El producto llegó abierto y/o dañado"
                    },
                    "remedy": {
                        "text": "Revisa que los productos que vendes y su embalaje estén en buenas condiciones antes de enviarlos o despacharlos. "
                    }
                }
            }
        ],
        "distribution": {
            "from": "2023-07-04T19:08:56Z",
            "to": "2023-11-04T19:08:56Z",
            "level_one": [
                {
                    "key": "PRODUCT",
                    "title": {
                        "text": "Con el producto entregado"
                    },
                    "color": "#7267E4",
                    "percentage": 100.0,
                    "quantities_level_two": [
                        {
                            "key": "POOR_CONDITION",
                            "title": {
                                "text": "Estaban en mal estado"
                            },
                            "quantity": 11
                        }
                    ]
                }
            ]
        }
    }
}

### Campos da resposta
item_id: identificação do item que está sendo consultado.
freeze: aviso de freezado de experiência pelo qual não gera ações sobre o item.
status: informação do estado da publicação. (active | paused | moderated).
title: motivo principal pelo qual o item está no estado atual.
subtitles: detalhes pelos quais o item está no estado atual.
actions: acionáveis possíveis para modificar a situação atual do item.
reputation: cor, detalhe e valor atual da reputação segundo a experiência de compra.
metrics_details: detalhe dos problemas, níveis, possíveis soluções, acionáveis e a distribuição para dar detalhes da reputação do item.