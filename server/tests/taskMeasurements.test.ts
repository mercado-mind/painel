import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePackageMeasurements } from '../src/utils/taskMeasurements';

test('package measurements accept positive decimal values with comma or dot', () => {
    assert.deepEqual(parsePackageMeasurements({
        altura: '20.5', largura: '15', comprimento: '30,2', peso: '1,5',
    }), { altura: 20.5, largura: 15, comprimento: 30.2, peso: 1.5 });
});

test('package measurements reject missing, zero, negative and invalid values', () => {
    assert.equal(parsePackageMeasurements({ altura: '', largura: '15', comprimento: '30', peso: '1' }), null);
    assert.equal(parsePackageMeasurements({ altura: '0', largura: '15', comprimento: '30', peso: '1' }), null);
    assert.equal(parsePackageMeasurements({ altura: '-2', largura: '15', comprimento: '30', peso: '1' }), null);
    assert.equal(parsePackageMeasurements({ altura: 'abc', largura: '15', comprimento: '30', peso: '1' }), null);
});
