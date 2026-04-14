VISÃO GERAL (O QUE VOCÊ PRECISA ENTENDER PRIMEIRO)

No Mercado Livre, um anúncio NÃO é só um título + preço.

Ele é um objeto estruturado com:

Item (anúncio)
User Product (produto real)
Categoria + atributos obrigatórios
Imagens validadas
Descrição separada
Variações (se houver)

👉 Se qualquer parte disso estiver errada → falha, bloqueio ou moderação

🔥 1. PUBLICAÇÃO DE PRODUTOS (CORE DO SISTEMA)
Endpoint principal:
POST https://api.mercadolibre.com/items
Estrutura base obrigatória:
{
  "title": "Título do produto",
  "category_id": "MLBXXXX",
  "price": 100,
  "currency_id": "BRL",
  "available_quantity": 10,
  "buying_mode": "buy_it_now",
  "listing_type_id": "gold_special",
  "condition": "new",
  "pictures": [{ "source": "URL" }],
  "attributes": [...]
}

📌 Importante:

O item é a “publicação visível”
Ele contém preço, estoque e condições de venda
⚠️ ERROS MAIS COMUNS (E COMO EVITAR)
❌ Categoria errada

→ Resolve: usar /sites/MLB/domain_discovery/search

❌ Atributos faltando

→ Resolve: /categories/{id}/attributes

❌ GTIN/EAN inválido

→ Ou manda correto ou NÃO manda (melhor que erro)

❌ Título fora do padrão

→ Pode gerar moderação automática

🧠 2. VALIDAÇÕES (O SEGREDO PRA NÃO DAR ERRO)

O ML tem uma etapa invisível:

👉 Validação antes de publicar

Se você ignorar isso → seu sistema quebra

✔️ O QUE VALIDAR ANTES DE PUBLICAR
1. Payload completo
Campos obrigatórios da categoria
Tipos corretos (string, number, etc)
2. Atributos obrigatórios
Cada categoria exige atributos diferentes
3. Imagens
Tamanho
Fundo
Sem texto
4. Preço
Compatível com regras do ML
💡 Insight importante

Você deve criar um endpoint interno tipo:

validate_product(payload) → retorna erros antes da API

👉 Isso sozinho já aumenta MUITO sua taxa de sucesso

📝 3. DESCRIÇÃO (SEPARADA DO ITEM)
Endpoint:
POST /items/{item_id}/description
📌 Regras importantes:
NÃO vai junto na criação do item
É uma chamada separada
Use texto simples (sem HTML pesado)

👉 Melhor performance e indexação

🚨 Limitações:
Até 10 imagens na descrição
Pode incluir vídeo do YouTube
💡 Melhor prática pra você

Gerar descrição em:

blocos simples
escaneável
sem HTML complexo
🖼️ 4. IMAGENS (CRÍTICO PRA NÃO SER BLOQUEADO)
📌 Fluxo correto:
1. Upload da imagem
POST /pictures/items/upload
2. Validar imagem
POST /moderations/pictures/diagnostic

👉 FAÇA ISSO SEMPRE

🚨 O QUE A API VERIFICA:
Fundo branco
Tamanho mínimo
Texto ou logo
Marca d’água
💣 ERRO CLÁSSICO:

Imagem bonita → mas com texto → anúncio derrubado

💡 Melhor arquitetura:
gerar_imagem → validar → aprovar → usar no anúncio
🎯 5. VARIAÇÕES (EXTREMAMENTE IMPORTANTE)
📌 Quando usar:
Cor
Tamanho
Voltagem
Modelo
Estrutura:
"variations": [
  {
    "attribute_combinations": [
      { "id": "COLOR", "value_name": "Preto" }
    ],
    "price": 100,
    "available_quantity": 10,
    "picture_ids": ["ID_DA_IMAGEM"]
  }
]
⚠️ Regras importantes:
Cada variação = um SKU
Máx. 30 variações
Cada uma pode ter preço e estoque próprio
💡 Insight avançado

O ML cria uma família de produtos automaticamente (family_id)

👉 Isso influencia SEO e ranking

🧠 6. USER PRODUCT (NÍVEL PROFISSIONAL)

Isso aqui separa amador de profissional:

Item = anúncio
User Product = produto real

👉 Um produto pode ter vários anúncios

Ex:

Mesmo produto → 3 preços diferentes

⚠️ 7. MODERAÇÕES (ONDE A MAIORIA ERRA)

Seu sistema precisa prever:

Pode acontecer:
Anúncio pausado
Perda de alcance
Rejeição silenciosa
Principais causas:
Imagem ruim
Título irregular
Categoria errada
Marca não autorizada
🧠 8. FLUXO PERFEITO (O QUE VOCÊ DEVE IMPLEMENTAR)

Aqui está o fluxo ideal para zero erro:

🔁 PIPELINE COMPLETO
1. Coleta de dados
API ML (item base)
concorrência
input manual
2. Enriquecimento
Categoria correta
atributos obrigatórios
EAN
3. Geração IA
título
descrição
estrutura
4. Imagens
gerar
validar (API ML)
5. Validação interna
campos obrigatórios
atributos
formatos
6. Publicação
POST /items
7. Pós-processo
descrição
ajustes
🚀 9. O QUE VAI FAZER SEU SISTEMA DAR CERTO (RESUMO)

Se você fizer isso aqui, você ganha:

✔️ Taxa alta de publicação
✔️ Menos moderação
✔️ Mais estabilidade
🔑 PRINCIPAIS PILARES
Validação antes de enviar
Categoria perfeita
Atributos completos
Imagem validada
Descrição separada
Variação bem estruturada
⚠️ O ERRO QUE QUEBRA 90% DOS SISTEMAS

👉 Tentar publicar direto sem validação



todas as URLs que você precisa consumir para montar um sistema de publicação nível produção no Mercado Livre

Organizei por etapas do seu pipeline, igual você vai estruturar no sistema.

🚀 🧠 1. BASE (DOCUMENTAÇÃO PRINCIPAL)

👉 Começa sempre aqui:

https://developers.mercadolivre.com.br/pt_br/api-docs-pt-br
🔥 🧠 2. PUBLICAÇÃO DE PRODUTOS (CORE)

👉 Endpoint principal do sistema:

https://developers.mercadolivre.com.br/pt_br/publicacao-de-produtos
⚠️ 🧠 3. VALIDAÇÕES (CRÍTICO PRA NÃO DAR ERRO)

👉 ESSA AQUI É UMA DAS MAIS IMPORTANTES:

https://developers.mercadolivre.com.br/pt_br/validacoes
📝 🧠 4. DESCRIÇÃO (SEPARADO DO ITEM)

👉 Não vai junto na criação:

https://developers.mercadolivre.com.br/pt_br/descricao-de-produtos
🖼️ 🧠 5. IMAGENS (UPLOAD + QUALIDADE)

👉 Fluxo completo de imagens:

https://developers.mercadolivre.com.br/pt_br/trabalhar-com-imagens
https://developers.mercadolivre.com.br/pt_br/diagnostico-de-imagens

📌 Regras importantes:

mínimo 500x500 px
ideal 1200x1200 px
🎯 🧠 6. VARIAÇÕES

👉 Produtos com cor, tamanho, etc:

https://developers.mercadolivre.com.br/pt_br/variacoes
🧠 🧩 7. CATEGORIA E ATRIBUTOS (OBRIGATÓRIO)

👉 Você PRECISA consumir isso:

https://developers.mercadolivre.com.br/pt_br/categorizacao-de-produtos
https://developers.mercadolivre.com.br/pt_br/atributos

📌 Cada categoria tem atributos obrigatórios

🔍 🧠 8. BUSCA E DADOS DE PRODUTO (PARA ENRIQUECIMENTO)

👉 Para pegar dados de concorrência / base:

https://developers.mercadolivre.com.br/pt_br/itens-e-buscas
🧠 🧠 9. USER PRODUCT (NÍVEL PROFISSIONAL)

👉 Estrutura real do ML:

https://developers.mercadolivre.com.br/pt_br/user-products
💰 🧠 10. PREÇOS (EVITAR ERROS COM VALOR)

👉 MUITO importante pra não quebrar publicação:

https://developers.mercadolivre.com.br/pt_br/api-de-precos
🔄 🧠 11. ATUALIZAÇÃO DE ANÚNCIOS

👉 Para manter sistema funcionando:

https://developers.mercadolivre.com.br/pt_br/servico-sincronizacao-de-publicacoes
🔔 🧠 12. NOTIFICAÇÕES (MONITORAMENTO)

👉 Sistema profissional usa isso:

https://developers.mercadolivre.com.br/pt_br/notificacoes
⚙️ 🧠 13. OUTROS IMPORTANTES (AVANÇADO)

👉 Esses complementam o sistema:

Preço por variação:
https://developers.mercadolivre.com.br/pt_br/preco-variacao
🚀 RESUMO (O QUE VOCÊ REALMENTE VAI USAR NO SISTEMA)

Se eu resumir pra produção:

🔑 ESSENCIAIS (OBRIGATÓRIO)
Publicação
Validações
Atributos
Categorias
Imagens
Descrição
Variações
🔥 AVANÇADO (DIFERENCIAL)
User Products
Preços
Notificações
Atualização