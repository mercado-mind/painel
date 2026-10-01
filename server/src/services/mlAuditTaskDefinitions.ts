export type AuditTaskDefinition = { parentName: string; description: (itemId: string) => string };

const DEFINITIONS: Record<string, AuditTaskDefinition> = {
    CATALOG_ELIGIBILITY: { parentName: 'Elegíveis para catálogo', description: () =>
        'Item elegível para catálogo. Verifique as condições para migrar e ganhar exposição.' },
    MODERATION: { parentName: 'Moderações/Pausados', description: () =>
        'O anúncio sofreu uma moderação ou foi pausado. Verifique os motivos no Mercado Livre e corrija.' },
    COMPETITION: { parentName: 'Perdendo no catálogo', description: () =>
        'O anúncio está perdendo no catálogo. Verifique preço e condições para recuperar a primeira posição.' },
    INCORRECT_CATEGORY: { parentName: 'Categorias Divergentes', description: () =>
        'O anúncio está em uma categoria possivelmente incorreta. Confirme a sugestão no Mercado Livre.' },
    FULL_INVENTORY_LOW_HEALTH: { parentName: 'Estoque Parado no FULL', description: () =>
        'Item no Mercado Envios FULL com saúde abaixo de 30%. Avalie promoção ou retirada de estoque.' },
    PRICE_DIVERGENCE: { parentName: 'Preço Divergente do Calculado', description: () =>
        'O preço no Mercado Livre diverge em mais de R$ 3,00 do preço salvo no sistema.' },
    PURCHASE_EXPERIENCE_ISSUE: { parentName: 'Problemas de Experiência de Compra', description: () =>
        'A experiência de compra deste anúncio está abaixo do limite configurado para a conta.' },
};

const QUALITY_NAMES: Record<string, string> = {
    UP_PROMOTIONS: 'Melhorar Qualidade: Promoções',
    UP_PRICE: 'Melhorar Qualidade: Preço/Atacado',
    UP_PICTURES: 'Melhorar Qualidade: Imagens',
    UP_TECHNICAL_SPECIFICATIONS_MAIN: 'Melhorar Qualidade: Ficha Técnica',
    UP_GTIN: 'Melhorar Qualidade: Código Universal',
};

export function auditTaskDefinition(issueType: string): AuditTaskDefinition | null {
    if (DEFINITIONS[issueType]) return DEFINITIONS[issueType];
    const qualityKey = issueType.startsWith('QUALITY_') ? issueType.slice('QUALITY_'.length) : '';
    const parentName = QUALITY_NAMES[qualityKey];
    return parentName ? { parentName, description: () => `Melhoria de qualidade pendente: ${parentName}.` } : null;
}
