import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldPersistRequestObservation, shouldPersistSystemLog, SLOW_REQUEST_MS } from '../src/utils/logger';

const req = (extra: Record<string, any> = {}) => ({ observability: true, event_type: 'backend_request', success: true, duration_ms: 120, ...extra });

test('requisição normal que deu certo não vai para o banco', () => {
    assert.equal(shouldPersistSystemLog('info', req()), false);
    assert.equal(shouldPersistRequestObservation('info', req()), false);
    assert.equal(shouldPersistRequestObservation('info', req({ event_type: 'api_request', direction: 'outbound' })), false);
});

test('erro vai para os dois; aviso (4xx) só para request_observations', () => {
    assert.equal(shouldPersistSystemLog('error', req({ success: false })), true);
    assert.equal(shouldPersistRequestObservation('error', req({ success: false })), true);
    assert.equal(shouldPersistSystemLog('warn', req({ success: false })), false);
    assert.equal(shouldPersistRequestObservation('warn', req({ success: false })), true);
});

test('lenta e passo de operação do robô continuam guardados (relatório de operações)', () => {
    assert.equal(shouldPersistRequestObservation('info', req({ duration_ms: SLOW_REQUEST_MS })), true);
    assert.equal(shouldPersistRequestObservation('info', req({ duration_ms: SLOW_REQUEST_MS - 1 })), false);
    assert.equal(shouldPersistRequestObservation('info', req({ operation_id: 'op-1' })), true);
    assert.equal(shouldPersistSystemLog('info', req({ operation_id: 'op-1' })), false);
});

test('logSystemEvent (sem observability) segue a regra que já existia', () => {
    assert.equal(shouldPersistSystemLog('info', { origem: 'cadastro' }), true);
    assert.equal(shouldPersistRequestObservation('info', { origem: 'cadastro' }), false);
});
