import {
    OperationDefinition,
    OperationType,
    operationTypes,
} from './types';

function defineOperation(
    definition: OperationDefinition,
): OperationDefinition {
    return Object.freeze(definition);
}

const definitions: OperationDefinition[] = [
    defineOperation({ type: 'LISTINGS_READ', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'LOCAL', hardExecutionClass: 'LOCAL', description: 'Lê anúncios persistidos sem consultar o Mercado Livre.' }),
    defineOperation({ type: 'LISTINGS_SYNC', priority: 'P3', requiresImmediateResponse: false, defaultExecutionClass: 'BACKGROUND_HEAVY', hardExecutionClass: 'BACKGROUND_HEAVY', description: 'Sincroniza completamente os anúncios de uma conta.' }),
    defineOperation({ type: 'SYNC_STATUS', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'LOCAL', hardExecutionClass: 'LOCAL', description: 'Consulta o progresso persistido de uma sincronização.' }),
    defineOperation({ type: 'ITEM_DETAILS', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Consulta os detalhes de um anúncio.' }),
    defineOperation({ type: 'ITEM_EDIT', priority: 'P1', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Edita um anúncio individual.' }),
    defineOperation({ type: 'ITEM_CREATE', priority: 'P1', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Cria um anúncio individual.' }),
    defineOperation({ type: 'ITEM_DUPLICATE', priority: 'P3', requiresImmediateResponse: false, defaultExecutionClass: 'BACKGROUND_FAST', description: 'Duplica ou escala anúncios; a classe final dependerá da quantidade.' }),
    defineOperation({ type: 'PRICE_READ', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Consulta o preço de um item.' }),
    defineOperation({ type: 'PRICE_BATCH', priority: 'P3', requiresImmediateResponse: false, defaultExecutionClass: 'BACKGROUND_FAST', description: 'Consulta ou processa preços em lote.' }),
    defineOperation({ type: 'PRICE_CALCULATE', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Calcula o preço de um item; em massa deve mudar para background.' }),
    defineOperation({ type: 'PRICE_UPDATE', priority: 'P1', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Atualiza o preço e confirma a escrita no Mercado Livre.' }),
    defineOperation({ type: 'PRICING_READ', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'LOCAL', hardExecutionClass: 'LOCAL', description: 'Lê dados persistidos de precificação.' }),
    defineOperation({ type: 'PRICING_SAVE_LOCAL', priority: 'P1', requiresImmediateResponse: true, defaultExecutionClass: 'LOCAL', hardExecutionClass: 'LOCAL', description: 'Salva o Preço Final desejado em item_pricing sem alterar o preço real do Mercado Livre.' }),
    defineOperation({ type: 'PRICING_BULK', priority: 'P3', requiresImmediateResponse: false, defaultExecutionClass: 'BACKGROUND_HEAVY', hardExecutionClass: 'BACKGROUND_HEAVY', description: 'Executa precificação em massa.' }),
    defineOperation({ type: 'PRICING_IMPORT', priority: 'P3', requiresImmediateResponse: false, defaultExecutionClass: 'BACKGROUND_HEAVY', hardExecutionClass: 'BACKGROUND_HEAVY', description: 'Importa precificação por job durável.' }),
    defineOperation({ type: 'PRICING_IMPORT_STATUS', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'LOCAL', hardExecutionClass: 'LOCAL', description: 'Consulta o progresso persistido de uma importação.' }),
    defineOperation({ type: 'PRICING_RECALCULATE_ALL', priority: 'P3', requiresImmediateResponse: false, defaultExecutionClass: 'BACKGROUND_HEAVY', hardExecutionClass: 'BACKGROUND_HEAVY', description: 'Recalcula todos os preços em background.' }),
    defineOperation({ type: 'METRICS_READ', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'LOCAL', hardExecutionClass: 'LOCAL', description: 'Lê um snapshot persistido de métricas.' }),
    defineOperation({ type: 'METRICS_REFRESH', priority: 'P2', requiresImmediateResponse: false, defaultExecutionClass: 'BACKGROUND_FAST', description: 'Atualiza o snapshot de métricas.' }),
    defineOperation({ type: 'ADS_METRICS_REFRESH', priority: 'P2', requiresImmediateResponse: false, defaultExecutionClass: 'BACKGROUND_FAST', description: 'Atualiza métricas de publicidade quando a conta possui capacidade.' }),
    defineOperation({ type: 'SKU_SEARCH', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Busca anúncios por SKU; muitos resultados devem ir para background.' }),
    defineOperation({ type: 'PROMOTIONS_LIST', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Lista promoções.' }),
    defineOperation({ type: 'PROMOTION_ITEMS', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Lista itens de uma promoção; grandes volumes podem ir para background.' }),
    defineOperation({ type: 'PROMOTION_TRANSFER', priority: 'P3', requiresImmediateResponse: false, defaultExecutionClass: 'BACKGROUND_FAST', description: 'Transfere itens entre promoções; grandes volumes são background heavy.' }),
    defineOperation({ type: 'SIZE_GRID_SEARCH', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Busca tabela de medidas; fallback extenso deve ir para background.' }),
    defineOperation({ type: 'SIZE_GRID_DETAILS', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Consulta detalhes de uma tabela de medidas.' }),
    defineOperation({ type: 'ACCOUNTS_READ', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'LOCAL', hardExecutionClass: 'LOCAL', description: 'Lista contas persistidas sem consultar o Mercado Livre.' }),
    defineOperation({ type: 'SHIPPING_MODE', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Consulta a modalidade logística da conta.' }),
    defineOperation({ type: 'ROBOT_GENERAL_SCAN', priority: 'P4', requiresImmediateResponse: false, defaultExecutionClass: 'BACKGROUND_HEAVY', hardExecutionClass: 'BACKGROUND_HEAVY', description: 'Executa auditoria geral automatizada.' }),
    defineOperation({ type: 'ROBOT_PERFORMANCE_SCAN', priority: 'P4', requiresImmediateResponse: false, defaultExecutionClass: 'BACKGROUND_HEAVY', hardExecutionClass: 'BACKGROUND_HEAVY', description: 'Executa auditoria automatizada de performance.' }),
    defineOperation({ type: 'HEALTH_CACHE_READ', priority: 'P2', requiresImmediateResponse: true, defaultExecutionClass: 'LOCAL', hardExecutionClass: 'LOCAL', description: 'Lê Health persistido.' }),
    defineOperation({ type: 'HEALTH_REFRESH', priority: 'P4', requiresImmediateResponse: false, defaultExecutionClass: 'BACKGROUND_HEAVY', hardExecutionClass: 'BACKGROUND_HEAVY', description: 'Atualiza Performance e Experience em background.' }),
    defineOperation({ type: 'TOKEN_REFRESH', priority: 'P1', requiresImmediateResponse: true, defaultExecutionClass: 'DIRECT', description: 'Atualiza credenciais OAuth com política específica.' }),
];

export const operationCatalog: ReadonlyMap<OperationType, OperationDefinition> =
    new Map(definitions.map((definition) => [definition.type, definition]));

if (operationCatalog.size !== operationTypes.length) {
    throw new Error('Operation Catalog contains missing or duplicated operation types.');
}

export function getOperationDefinition(
    type: OperationType,
): OperationDefinition {
    const definition = operationCatalog.get(type);
    if (!definition) {
        throw new Error(`Unknown ML operation: ${type}`);
    }
    return definition;
}
