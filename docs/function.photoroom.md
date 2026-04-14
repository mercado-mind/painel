# Ferramentas do Photoroom para imagens de produtos para marketplaces

## Manequim Fantasma  
O recurso **Manequim Fantasma** transforma fotos de roupas em imagens elegantes em que a peça aparece sobre um manequim invisível, destacando o caimento e o drapeado【1†L141-L145】【4†L119-L123】. Para usar na API, basta definir o parâmetro `ghostMannequin.mode=ai.auto` ao enviar a imagem do produto【4†L119-L123】. Opcionalmente você pode fornecer `ghostMannequin.prompt` – um texto curto para guiar o estilo da geração (por exemplo, “ghost mannequin”)【5†L232-L236】. Também é possível ajustar o tamanho e aspecto da imagem resultante com `ghostMannequin.size` (por exemplo, `SQUARE_HD` por padrão, ou `PORTRAIT_HD_4_3`, etc.)【5†L242-L249】. 

*Exemplo de uso:*  
```bash
curl --request POST \
  --url https://image-api.photoroom.com/v2/edit \
  --header 'x-api-key: SUA_API_KEY' \
  --form imageFile=@/caminho/para/imagem.jpg \
  --form ghostMannequin.mode=ai.auto \
  --output resultado.png
```  
Este comando aplica o efeito de manequim fantasma na imagem de roupa. A API retornará uma nova imagem (padrão 1024×1024) com fundo transparente ou limpo, onde a roupa parece estar em um manequim invisível.

## Modelo Virtual  
O **Modelo Virtual** converte fotos de roupa em imagens de estilo editorial, colocando a peça sobre um modelo humano em um cenário virtual【1†L69-L72】【11†L197-L200】. Para ativar, use `virtualModel.mode=ai.auto`【11†L197-L200】. Em seguida, você deve escolher o modelo e o ambiente (cenário) desejados:

- **Modelo do manequim (`virtualModel.model`)**: pode usar modelos predefinidos como `avery`, `sam`, `taylor`, etc., definindo `virtualModel.model.preset.name=avery`【11†L209-L218】. Ou envie uma foto de modelo customizado via `virtualModel.model.custom.imageFile` (upload) ou `virtualModel.model.custom.imageUrl` (URL)

## Modelos
avery, sam, taylor, kendall, jordan, casey, maya, reece, 
lena, julia, jackson, sophia, emma, ava, zoe, fiona

- **Cenário (`virtualModel.scene`)**: escolha uma cena predefinida como `street`, `library`, `bedroom`, etc., com `virtualModel.scene.preset.name=street`【11†L296-L304】. Alternativamente, forneça uma imagem de fundo customizada via `virtualModel.scene.custom.imageFile/Url`【11†L399-L408】.

## Cenarios
random, street, bedroom, sunset, factory, studio, coloredstudio, concretestudio, beach, tropical, library, forest, 
businessdistrict, countryside,  flowers, goldenlight, mountain, pool,  latincity, cafe, asiancity, nightlights, desert

- **Posição (`virtualModel.pose`)**: especifique a pose do modelo, por exemplo `virtualModel.pose=standing`, `crossedarms`, `seated`, etc.【11†L418-L422】.

## Posições: 
random, standing, 34turn, powerstance, walkingforward, 
handinpocket, crossedarms, 
back, overtheshoulder, seated, adjustingclothing e
playfulspin 

Por padrão a API remove o fundo original da foto de roupa. Se você quiser manter o fundo original ao inserir o modelo virtual, defina `removeBackground=false` e `referenceBox=originalImage`【6†L158-L160】. Além dos parâmetros principais, existem outros auxiliares: por exemplo, `virtualModel.prompt` permite adicionar texto livre para ajustar o estilo (ex.: “street style”)【8†L560-L564】, e `virtualModel.size` ajusta o formato de saída (padrão `SQUARE_HD`, opções similares às do Manequim Fantasma)【8†L570-L578】.  

*Exemplo de uso:*  
```bash
curl --request POST \
  --url https://image-api.photoroom.com/v2/edit \
  --header 'x-api-key: SUA_API_KEY' \
  --form imageFile=@/produto.jpg \
  --form virtualModel.mode=ai.auto \
  --form virtualModel.model.preset.name=avery \
  --form virtualModel.scene.preset.name=street \
  --form virtualModel.pose=standing \
  --form removeBackground=false \
  --form referenceBox=originalImage \
  --output modelo.png
```  
Este exemplo mantém o fundo original (nenhuma remoção de fundo), posiciona a roupa num cenário urbano (`street`) e em pose de pé, usando o modelo predefinido “avery”【6†L158-L160】【11†L418-L422】.

## Posicionamento  
A API oferece controle preciso de **posicionamento** do objeto (por exemplo, a roupa) dentro da imagem final【15†L151-L159】【25†L345-L353】. Por padrão, a “caixa de referência” (`referenceBox`) que limita o objeto é o **subjectBox** (a área recortada da roupa), e ela é redimensionada para “**caber**” (`fit`) no espaço disponível, sendo centrada【15†L151-L159】【25†L345-L353】. Se preferir que o objeto preencha todo espaço possível, defina `scaling=fill` no pedido【15†L151-L159】. Você também pode adicionar margens (espaço vazio) ao redor da imagem usando `padding`. Por exemplo, `padding=0.1` adiciona 10% de margem em todos os lados【15†L173-L181】. É possível especificar margens individuais (esquerda, direita, cima, baixo) com `paddingLeft`, `paddingTop` etc. Por exemplo, `paddingLeft=0.2` adiciona 20% da largura como margem à esquerda【15†L189-L197】.  

Além disso, o parâmetro `referenceBox` aceita dois valores: `subjectBox` (padrão) ou `originalImage`. O valor `referenceBox=originalImage` mantém o objeto exatamente na posição que tinha na imagem original【25†L345-L353】. Isso é útil, por exemplo, se você quiser trocar o fundo por outro (mantendo o enquadramento original). Para ajustar o alinhamento, use `horizontalAlignment=left|center|right` e `verticalAlignment=top|center|bottom`【25†L391-L399】【25†L415-L423】. Por exemplo, `horizontalAlignment=left` alinha o objeto à esquerda da imagem, enquanto `verticalAlignment=bottom` o alinha embaixo.

## Editar com IA  
A opção **Editar com IA** (antiga “Descrever uma alteração”) permite modificar automaticamente uma imagem existente através de instruções de texto【17†L124-L132】【1†L114-L122】. Para usar, defina `editWithAI.mode=ai.auto` e passe a descrição desejada em `editWithAI.prompt`. Por exemplo, para “mudar a cor do sapato para vermelho”, envie `editWithAI.prompt="Mudar a cor do sapato para vermelho"`【17†L129-L132】. A API então altera a imagem de acordo. Este recurso pode adicionar/retirar objetos, mudar fundos, ajustar cores e mais【17†L124-L132】. 

Você pode controlar a aleatoriedade dos resultados com `editWithAI.seed` (um inteiro fixo)【19†L330-L338】: usando a mesma seed, prompt e imagem, a API tende a gerar saídas semelhantes. No exemplo abaixo, `removeBackground=false` e `referenceBox=originalImage` são usados para manter o contexto da cena original, mas você pode omiti-los se quiser que o fundo seja removido:

```bash
curl --request POST \
  --url https://image-api.photoroom.com/v2/edit \
  --header 'x-api-key: SUA_API_KEY' \
  --form imageFile=@/imagem.jpg \
  --form removeBackground=false \
  --form referenceBox=originalImage \
  --form editWithAI.mode=ai.auto \
  --form editWithAI.prompt="Adicionar uma cor de fundo brilhante e remover sombras" \
  --output editada.png
```  
Este pedido preserva o fundo original e aplica a edição de acordo com o prompt.【17†L154-L160】【19†L330-L338】

## Criar qualquer imagem  
Com **Criar qualquer imagem**, você pode gerar uma nova imagem completamente por IA a partir de um texto, sem partir de uma foto de produto【21†L117-L124】. Para isso use o parâmetro `imageFromPrompt.prompt`. Por exemplo:  
```bash
curl --request POST \
  --url https://image-api.photoroom.com/v2/edit \
  --header 'x-api-key: SUA_API_KEY' \
  --form 'imageFromPrompt.prompt=três canecas em uma mesa de café rústico' \
  --form imageFromPrompt.seed=12345 \
  --form imageFromPrompt.size=SQUARE_HD \
  --form removeBackground=false \
  --output gerada.png
```  
Este comando diz: “gere uma imagem de três canecas em mesa rústica”【21†L157-L163】. O parâmetro `imageFromPrompt.seed` é opcional e garante reprodutibilidade (mesmo prompt+seed = mesma imagem)【21†L170-L174】. Você também pode especificar `imageFromPrompt.size` para escolher o formato (padrão `SQUARE_HD`, ou `LANDSCAPE_16_9`, `PORTRAIT_4_3`, etc.)【21†L179-L187】. Por padrão a IA gera um fundo conforme o prompt e em seguida remove o fundo do objeto; se quiser manter o fundo gerado, defina `removeBackground=false`【21†L141-L143】. Essa opção é útil para criar cenários ou composições do zero (por exemplo, planos de fundo estilizados para seus produtos).

## Vista de cima (Flat Lay)  
O modo **Vista de cima (Flat Lay)** cria imagens de roupa vistas de cima, com visual limpo e pronto para e-commerce【1†L129-L133】【23†L119-L122】. Basta usar `flatLay.mode=ai.auto` na chamada API【23†L119-L122】. Você pode adicionar um prompt em `flatLay.prompt` para guiar o estilo (“um flat lay limpo em estúdio”, por exemplo)【23†L231-L235】. Também existe `flatLay.size` para ajustar o formato da imagem (padrão `SQUARE_HD`, outros tamanhos como em outros modos)【23†L241-L248】. O resultado padrão é 1024×1024 pixels【23†L170-L174】. Por exemplo:  
```bash
curl --request POST \
  --url https://image-api.photoroom.com/v2/edit \
  --header 'x-api-key: SUA_API_KEY' \
  --form imageFile=@/roupa.jpg \
  --form flatLay.mode=ai.auto \
  --output flatlay.png
```  
Esse comando gera uma foto de cima da peça de roupa, sem modelo ou manequim【23†L119-L122】.

## Recomendações de fluxo de trabalho  
Para vendedores que desejam gerar imagens de produto a partir de fotos iniciais, um fluxo típico pode ser: 

1. **Remover fundo (opcional):** se a imagem original do produto tiver fundo complexo, use a API de *Remove Background* do Photoroom ou defina `removeBackground=true` no pedido. Isso isola a peça para aplicar efeitos.  
2. **Escolher o formato final:**
   - Para fotos de catálogo com fundo branco ou neutro, use **Manequim Fantasma** (`ghostMannequin.mode=ai.auto`) ou **Flat Lay** (`flatLay.mode=ai.auto`)【4†L119-L123】【23†L119-L122】. Esses modos criam visual minimalista da roupa.  
   - Para imagens de estilo de vida, use **Modelo Virtual** ou **Editar com IA**. O *Modelo Virtual* coloca a roupa num modelo em um cenário definido【11†L209-L218】【6†L158-L160】. Já o *Editar com IA* permite inserir o produto em cenários criativos por meio de um prompt, como “colocar a camiseta em uma foto de praia ao pôr-do-sol”.  
3. **Ajustar posicionamento:** após gerar a imagem, verifique se a peça está bem enquadrada. Use parâmetros de *Posicionamento* (por exemplo, `scaling=fill`, `padding` ou `horizontalAlignment`, `verticalAlignment`) para centralizar ou redimensionar como desejar【15†L151-L159】【25†L391-L399】. Se usar *Editar com IA* ou *Modelo Virtual*, definir `referenceBox=originalImage` pode manter o posicionamento original do produto ao trocar o fundo【25†L345-L353】.  
4. **Refinar e iterar:** experimente prompts diferentes em `prompt` ou mude presets de modelo/cenário para conseguir o visual ideal. Você também pode combinar recursos: por exemplo, gerar um *Flat Lay* e depois aplicar *Editar com IA* para ajustar cores ou fundos, ou primeiro usar *Remove Background* e depois *Manequim Fantasma*.  

Seguindo estes passos, o vendedor pode transformar fotos simples de produtos em imagens profissionais, consistentes com os requisitos de marketplaces, usando os recursos do Photoroom【1†L141-L145】【17†L129-L132】. Cada recurso é documentado nas URLs oficiais (ver links abaixo) e nos exemplos aqui mencionados.

**Fontes:** documentação oficial do Photoroom, incluindo seções específicas para cada recurso【4†L119-L123】【11†L209-L218】【15†L151-L159】【17†L129-L132】【21†L157-L163】【23†L119-L122】. Cada recurso descrito acima pode ser encontrado nos guias da API Plus do Photoroom.


## Fundos de IA

Visão geral
A API de edição de imagens permite que você crie facilmente novos planos de fundo para suas imagens.

Essa funcionalidade utiliza Inteligência Artificial Generativa para criar dinamicamente novos planos de fundo que combinam perfeitamente com o assunto da imagem original.


https://docs.photoroom.com/image-editing-api-plus-plan/ai-backgrounds