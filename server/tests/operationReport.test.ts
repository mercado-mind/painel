import assert from 'node:assert/strict';
import test from 'node:test';
import {
    aggregateOperationReport,
    RequestObservationRow,
} from '../src/ml/telemetry/operationReport';

function row(overrides: Partial<RequestObservationRow>): RequestObservationRow {
    return {
        occurred_at: '2026-08-28T12:00:00.000Z',
        operation_id: '00000000-0000-4000-8000-000000000001',
        operation_type: 'PRICE_UPDATE',
        execution_class: 'DIRECT',
        priority: 'P1',
        owner_id: 'owner-1',
        event_type: 'api_request',
        direction: 'outbound',
        provider: 'mercadolivre',
        endpoint: '/items/:item_id',
        status_code: 200,
        success: true,
        duration_ms: 100,
        estimated_requests: 4,
        actual_requests: 1,
        estimated_duration_ms: 3_000,
        ...overrides,
    };
}

test('aggregates estimated versus actual requests by operation', () => {
    const rows = [
        row({ actual_requests: 1 }),
        row({ occurred_at: '2026-08-28T12:00:00.100Z', endpoint: '/sites/MLB/listing_prices', actual_requests: 2 }),
        row({ occurred_at: '2026-08-28T12:00:00.200Z', endpoint: '/shipping_options/free', actual_requests: 3 }),
        row({ occurred_at: '2026-08-28T12:00:00.300Z', actual_requests: 4 }),
        row({
            occurred_at: '2026-08-28T12:00:00.500Z',
            event_type: 'backend_request',
            direction: 'inbound',
            provider: 'backend',
            endpoint: '/api/ml/listings/:item_id',
            duration_ms: 500,
            actual_requests: 4,
        }),
    ];

    const report = aggregateOperationReport(rows);
    assert.equal(report.summary.totalRuns, 1);
    assert.equal(report.summary.estimatedRequests, 4);
    assert.equal(report.summary.actualRequests, 4);
    assert.equal(report.summary.requestDelta, 0);
    assert.equal(report.runs[0].accuracyPercentage, 100);
    assert.equal(report.runs[0].status, 'completed');
    assert.equal(report.runs[0].actualDurationMs, 500);
});

test('uses reported request count to include retries and exposes 429', () => {
    const rows = [
        row({ status_code: 429, success: false, actual_requests: 1 }),
        row({ occurred_at: '2026-08-28T12:00:01.000Z', actual_requests: 5 }),
        row({
            occurred_at: '2026-08-28T12:00:02.000Z',
            event_type: 'backend_request',
            direction: 'inbound',
            provider: 'backend',
            success: true,
            status_code: 200,
            actual_requests: 5,
        }),
    ];

    const report = aggregateOperationReport(rows);
    assert.equal(report.runs[0].actualRequests, 5);
    assert.equal(report.runs[0].requestDelta, 1);
    assert.equal(report.runs[0].rateLimitedRequests, 1);
    assert.equal(report.runs[0].failedProviderRequests, 1);
    assert.equal(report.runs[0].status, 'completed');
});

test('marks a run without an inbound completion event as incomplete', () => {
    const report = aggregateOperationReport([row({})]);
    assert.equal(report.runs[0].status, 'incomplete');
    assert.equal(report.summary.incomplete, 1);
});
