import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(__dirname, '..');

test('listings worker consumes only the listings worker mode', () => {
    const entrypoint = fs.readFileSync(path.join(root, 'src/listingSyncWorker.ts'), 'utf8');
    assert.match(entrypoint, /WORKER_TYPE = 'listings'/);
    assert.match(entrypoint, /import\('\.\/worker'\)/);
});

test('audit worker starts conservatively and allows bounded configuration', () => {
    const worker = fs.readFileSync(path.join(root, 'src/auditWorker.ts'), 'utf8');
    assert.match(worker, /ML_AUDIT_CLIENT_CONCURRENCY/);
    assert.match(worker, /Math\.min\(10, Math\.max\(1,/);
    assert.match(worker, /\|\| 1/);
});

test('Railway worker image is self-contained from the server root', () => {
    const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile.railway-worker'), 'utf8');
    assert.match(dockerfile, /COPY package\.json package-lock\.json/);
    assert.match(dockerfile, /COPY src \.\/src/);
    assert.doesNotMatch(dockerfile, /COPY server\//);
});

test('Railway worker config cannot inherit the root health-worker Dockerfile', () => {
    const config = JSON.parse(fs.readFileSync(path.join(root, 'railway.worker.json'), 'utf8'));
    assert.equal(config.build.builder, 'DOCKERFILE');
    assert.equal(config.build.dockerfilePath, 'Dockerfile.railway-worker');
    assert.equal(config.deploy.startCommand, undefined);
});
