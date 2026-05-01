export interface MLError {
    id: number;
    type: 'error' | 'warning';
    code: string;
    message: string;
    description: string;
    solution: string;
}

export const ML_ERRORS: Record<number, MLError> = {
    101: {
        id: 101,
        type: 'error',
        code: 'body.invalid_field_types',
        message: 'invalid property type: [$FIELD_ID] expected URL-Friendly String but was String value: $VALUE.',
        description: 'O campo $FIELD_ID tem valores inválidos $VALUE.',
        solution: 'Para os valores disponíveis dos campos, consulte os atributos da categoria.'
    },
    109: {
        id: 109,
        type: 'error',
        code: 'item.price.invalid',
        message: 'The category $CATEGORY_ID requires a minimum price of $VALUE.',
        description: 'O preço está abaixo do permitido para esta categoria.',
        solution: 'Aumente o preço para o valor mínimo permitido pela categoria do produto.'
    },
    126: {
        id: 126,
        type: 'error',
        code: 'item.category_id.invalid',
        message: "Is not allowed to post in category $CATEGORY_ID. Make sure you're posting in a leaf category.",
        description: '"listing_allowed": false não permite publicar nesta categoria.',
        solution: 'Certifique-se de estar publicando em uma categoria final (folha) que permita anúncios.'
    },
    129: {
        id: 129,
        type: 'error',
        code: 'item.price.invalid',
        message: 'Price must be less than 9999999999.',
        description: 'O preço supera o máximo permitido.',
        solution: 'Corrija o campo price com um valor válido e menor que o limite máximo.'
    },
    147: {
        id: 147,
        type: 'error',
        code: 'item.attributes.missing_required',
        message: 'The attributes [$ATTRIBUTE_ID] are required for category $CATEGORY_ID and channel marketplace.',
        description: 'O atributo $ATTRIBUTE_ID é obrigatório para esta categoria.',
        solution: 'Preencha o atributo obrigatório que está faltando na ficha técnica.'
    },
    154: {
        id: 154,
        type: 'error',
        code: 'item.attributes.invalid_length',
        message: 'Invalid value length for attribute $ATTRIBUTE_ID. Maximum length is 255.',
        description: 'A longitude máxima para o atributo $ATTRIBUTE_ID foi superada.',
        solution: 'Reduza o tamanho do texto informado no atributo. O limite é de 255 caracteres.'
    },
    173: {
        id: 173,
        type: 'error',
        code: 'item.listing_type_id.requiresPictures',
        message: 'Item pictures are mandatory for listing type gold_special.',
        description: 'As imagens são obrigatórias para este tipo de anúncio.',
        solution: 'Adicione pelo menos uma imagem válida ao anúncio.'
    },
    201: {
        id: 201,
        type: 'error',
        code: 'item.pictures.max',
        message: 'Items in category $CATEGORY_ID cannot exceeds $NUMBER pictures.',
        description: 'As imagens excedem a quantidade máxima permitida.',
        solution: 'Remova algumas imagens para ficar dentro do limite permitido pela categoria.'
    },
    204: {
        id: 204,
        type: 'error',
        code: 'item.pictures.picture_not_found',
        message: 'Picture id $PICTURE_ID does not exist.',
        description: 'A imagem não existe ou não foi encontrada.',
        solution: 'Tente carregar a imagem novamente ou verifique se o link/ID da imagem é válido.'
    },
    369: {
        id: 369,
        type: 'error',
        code: 'body.required_fields',
        message: 'The variations[$VARIATION_NUMBER] does not contains attribute_combinations, $ATTRIBUTE_ID.',
        description: 'O atributo $ATTRIBUTE_ID é obrigatório para as variações.',
        solution: 'Preencha os atributos obrigatórios em todas as variações do anúncio.'
    },
    372: {
        id: 372,
        type: 'error',
        code: 'tem.attributes.non_existent.limit_exceded',
        message: 'The attribute_combinations not existing in category $CATEGORY_ID exceed allowed amount.',
        description: 'Algum dos atributos especificados nas variações não existe ou está repetido.',
        solution: 'Verifique se os atributos das variações (como Cor e Tamanho) estão corretos e não duplicados.'
    },
    394: {
        id: 394,
        type: 'error',
        code: 'item.attribute.values.name.invalid',
        message: 'Attribute $ATTRIBUTE_ID has a values entry with name too long.',
        description: 'A longitude máxima para o atributo $ATTRIBUTE_ID foi superada.',
        solution: 'Reduza o nome do valor informado no atributo para menos de 255 caracteres.'
    },
    7710: {
        id: 7710,
        type: 'error',
        code: 'item.attribute.product_identifier.invalid',
        message: 'Product Identifier [GTIN] has invalid values.',
        description: 'O identificador de produtos (EAN/GTIN) contém caracteres inválidos.',
        solution: 'Adicione um identificador de produto válido (apenas números).'
    },
    7711: {
        id: 7711,
        type: 'error',
        code: 'item.attribute.product_identifier.invalid_format',
        message: 'Product Identifier [GTIN] contains values with invalid format.',
        description: 'O identificador do produto (GTIN/EAN) tem formato incorreto.',
        solution: 'Verifique se o código de barras (GTIN) informado está correto e tem o número de dígitos esperado.'
    },
    7712: {
        id: 7712,
        type: 'error',
        code: 'item.attribute.product_identifier.invalid_by_domain_catalog',
        message: 'Product Identifier [GTIN] corresponds to category [$CATEGORY_ID].',
        description: 'O identificador de produto enviado corresponde a um produto de outra categoria.',
        solution: 'Adicione um código GTIN/EAN que corresponda exatamente à categoria que você está publicando.'
    },
    7714: {
        id: 7714,
        type: 'error',
        code: 'item.attribute.product_identifier.invalid_format',
        message: 'The universal code has an incorrect format.',
        description: 'Ao menos um atributo do tipo (GTIN, EAN, UPC, JAN, etc) é inválido.',
        solution: 'Corrija o código universal informado. Ele deve seguir os padrões internacionais de identificação.'
    },
    7810: {
        id: 7810,
        type: 'error',
        code: 'item.attribute.missing_conditional_required',
        message: 'The attributes [$ATTRIBUTE_ID] are required for category [$CATEGORY_ID].',
        description: 'O GTIN ou outro atributo condicional é obrigatório para esta categoria.',
        solution: 'Preencha o código universal (EAN/GTIN) ou o atributo obrigatório solicitado.'
    },
    3701: {
        id: 3701,
        type: 'error',
        code: 'item.attribute.invalid_product_identifier',
        message: 'Enter a universal code that you have not used in another brand listing.',
        description: 'O GTIN foi utilizado para outras publicações de outra marca ou domínio.',
        solution: 'Use um código universal (GTIN/EAN) exclusivo para este produto e marca.'
    },
    3702: {
        id: 3702,
        type: 'error',
        code: 'item.attribute.invalid_sanitary_registry_value',
        message: 'The value you entered in {$ATTRIBUTE_ID} is incorrect.',
        description: 'Possui erros de formato em dados de registro sanitário.',
        solution: 'Corrija o atributo de registro sanitário com um valor válido conforme o exemplo do Mercado Livre.'
    },
    3703: {
        id: 3703,
        type: 'error',
        code: 'item.pictures.invalid_size',
        message: 'The photos must have a minimum size of 500 pixels on at least one side.',
        description: 'As fotos devem ter um tamanho mínimo de 500 pixels em ao menos um dos lados.',
        solution: 'Carregue fotos de alta qualidade com resolução mínima de 500x500 pixels.'
    },
    3704: {
        id: 3704,
        type: 'error',
        code: 'item.attribute.missing_catalog_required',
        message: 'The {$FIELD_ID} field is mandatory and was not added.',
        description: 'Falta completar algum dos atributos obrigatórios do catálogo.',
        solution: 'Verifique a ficha técnica e preencha todos os atributos marcados como obrigatórios.'
    },
    3705: {
        id: 3705,
        type: 'error',
        code: 'item.title.minimum_length',
        message: 'You should include more main features in the title.',
        description: 'O título deve incluir mais detalhes sobre o produto ofertado.',
        solution: 'Melhore o seu título adicionando a marca, modelo e principais características do produto.'
    },
    3706: {
        id: 3706,
        type: 'error',
        code: 'item.pictures.unavailable',
        message: 'An error occurred while processing the photo. Please upload it again.',
        description: 'Falha no processamento da imagem principal.',
        solution: 'Tente reenviar a publicação. Se o erro persistir, troque a imagem principal.'
    },
    3707: {
        id: 3707,
        type: 'error',
        code: 'item.descriptions.length_exceeded',
        message: 'You exceeded the character limit. Shorten the description.',
        description: 'A descrição não deve superar o limite de caracteres.',
        solution: 'Reduza o tamanho da sua descrição para ficar dentro do limite permitido.'
    },
    3708: {
        id: 3708,
        type: 'error',
        code: 'item.attribute.number_invalid_format',
        message: 'The value you entered in {$FIELD_ID} is incorrect.',
        description: 'O valor informado no campo é incorreto (formato numérico).',
        solution: 'Certifique-se de preencher apenas números nos campos numéricos da ficha técnica.'
    },
    3709: {
        id: 3709,
        type: 'error',
        code: 'item.attribute.invalid_sale_units',
        message: 'Invalid SALE_FORMAT or UNITS_PER_PACK combination.',
        description: 'Conflito entre o Formato de Venda e as Unidades por Kit.',
        solution: 'Se o formato for "Unidade", as unidades por kit devem ser 1. Se for "Pack", deve ser maior que 1.'
    },
    3711: {
        id: 3711,
        type: 'error',
        code: 'item.attribute.gtin_invalid_domain',
        message: 'The {$GTIN} universal code corresponds to another category.',
        description: 'O GTIN informado já pertence a outro produto em outra categoria.',
        solution: 'Adicione um identificador de produto (EAN/GTIN) válido e exclusivo para esta categoria.'
    },
    3712: {
        id: 3712,
        type: 'error',
        code: 'item.attribute.gtin_invalid_brand',
        message: 'The {$GTIN} universal code corresponds to another brand.',
        description: 'O código universal informado corresponde a outra marca diferente da informada.',
        solution: 'Certifique-se de que o EAN/GTIN informado pertence à marca correta do produto.'
    },
    4210: {
        id: 4210,
        type: 'error',
        code: 'invalid.title.gender',
        message: 'Please make sure you enter a gender that matches the title.',
        description: 'O título refere-se a um gênero diferente do indicado no atributo GENDER.',
        solution: 'Ajuste o título ou o campo Gênero na ficha técnica para que ambos coincidam.'
    },
    3510: {
        id: 3510,
        type: 'error',
        code: 'attribute.invalid_value',
        message: 'Attribute is not valid, item values invalid.',
        description: 'Um ou mais atributos informados não são válidos para esta categoria.',
        solution: 'Revise os valores informados na ficha técnica e certifique-se de selecionar opções válidas.'
    }
};

export function getMLErrorDetails(causeId: number, defaultMessage: string = 'Erro desconhecido no Mercado Livre') {
    const error = ML_ERRORS[causeId];
    if (error) {
        return {
            description: error.description,
            solution: error.solution,
            code: error.code
        };
    }
    return {
        description: defaultMessage,
        solution: 'Verifique os dados informados ou tente novamente mais tarde.',
        code: 'unknown_error'
    };
}
