import assert from 'node:assert/strict';
import test from 'node:test';
import { diagnosePerformance, monitoredQualityKey } from '../src/services/mlPerformanceDiagnosis';

const thresholds = { health: 60, experience: 100 };

test('quality diagnosis matches legacy monitored variables and threshold', () => {
    const diagnosis = diagnosePerformance('MLB1', {
        score: 59,
        buckets: [{ variables: [
            { key: 'UP_PRICE', title: 'Melhorar preço', score: 4, status: 'PENDING' },
            { key: 'UNMONITORED', title: 'Ignorar', score: 2, status: 'PENDING' },
            { key: 'UP_GTIN', title: 'GTIN pronto', score: 1, status: 'COMPLETED' },
        ] }],
    }, null, thresholds);

    assert.deepEqual(diagnosis.qualityIssue, {
        itemId: 'MLB1', score: 59,
        pendingVariables: [{ key: 'UP_PRICE', title: 'Melhorar preço', score: 4 }],
    });
    assert.equal(diagnosis.purchaseExperienceIssue, null);
});

test('quality at threshold is healthy and score zero is preserved', () => {
    const atThreshold = diagnosePerformance('MLB2', { score: 60, buckets: [{ variables: [
        { key: 'UP_PICTURES', title: 'Fotos', status: 'PENDING' },
    ] }] }, null, thresholds);
    const zero = diagnosePerformance('MLB3', { score: 0, buckets: [{ variables: [
        { key: 'UP_GTIN', title: 'GTIN', status: 'PENDING' },
    ] }] }, null, thresholds);

    assert.equal(atThreshold.qualityIssue, null);
    assert.equal(zero.qualityIssue?.score, 0);
});

test('purchase experience follows account threshold independently of quality', () => {
    const diagnosis = diagnosePerformance('MLB4', { score: 100, buckets: [] }, {
        reputation: { color: 'red', value: 70 },
        metrics_details: { problems: [{ level_three: { title: { text: 'Atrasos' } } }] },
    }, thresholds);

    assert.deepEqual(diagnosis.purchaseExperienceIssue, {
        itemId: 'MLB4', color: 'red', value: 70, summary: 'Atrasos',
    });
    assert.equal(diagnosis.qualityIssue, null);
});

test('quality key guard accepts only the same five variables as legacy robot', () => {
    assert.equal(monitoredQualityKey('UP_PROMOTIONS'), true);
    assert.equal(monitoredQualityKey('UP_TECHNICAL_SPECIFICATIONS_MAIN'), true);
    assert.equal(monitoredQualityKey('UNMONITORED'), false);
    assert.equal(monitoredQualityKey(null), false);
});
