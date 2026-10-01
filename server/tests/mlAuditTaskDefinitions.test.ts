import assert from 'node:assert/strict';
import test from 'node:test';
import { auditTaskDefinition } from '../src/services/mlAuditTaskDefinitions';

test('real delivery maps every shadow issue type to the legacy parent group', () => {
    const expected: Record<string, string> = {
        CATALOG_ELIGIBILITY: 'Elegíveis para catálogo',
        MODERATION: 'Moderações/Pausados', COMPETITION: 'Perdendo no catálogo',
        INCORRECT_CATEGORY: 'Categorias Divergentes', FULL_INVENTORY_LOW_HEALTH: 'Estoque Parado no FULL',
        PRICE_DIVERGENCE: 'Preço Divergente do Calculado',
        PURCHASE_EXPERIENCE_ISSUE: 'Problemas de Experiência de Compra',
        QUALITY_UP_PRICE: 'Melhorar Qualidade: Preço/Atacado',
    };
    for (const [issue, parent] of Object.entries(expected)) {
        assert.equal(auditTaskDefinition(issue)?.parentName, parent);
    }
    assert.equal(auditTaskDefinition('UNKNOWN'), null);
});
