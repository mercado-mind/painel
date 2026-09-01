import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';

const sourceRoot = join(process.cwd(), 'src');
const allowedDirectMLFiles = new Set([
    // OAuth precisa criar/renovar a credencial antes do tráfego operacional.
    'controllers/authController.ts',
    'services/mlTokenService.ts',
    'services/mlGlobalTokenService.ts',
    // Utilitário manual de diagnóstico, não carregado pela aplicação.
    'temp_capture.ts',
]);

function tsFiles(directory: string): string[] {
    return readdirSync(directory).flatMap((name) => {
        const path = join(directory, name);
        return statSync(path).isDirectory() ? tsFiles(path) : path.endsWith('.ts') ? [path] : [];
    });
}

test('nenhuma saída operacional ML usa axios/fetch diretamente', () => {
    const bypasses: string[] = [];
    const directCall = /(?:axios\.(?:get|post|put|patch|delete)|fetch)\s*\([\s\S]{0,400}?api\.mercadolibre\.com/g;

    for (const file of tsFiles(sourceRoot)) {
        const relativePath = relative(sourceRoot, file).replaceAll('\\', '/');
        if (allowedDirectMLFiles.has(relativePath)) continue;
        const source = readFileSync(file, 'utf8');
        if (directCall.test(source)) bypasses.push(relativePath);
        directCall.lastIndex = 0;
    }

    assert.deepEqual(bypasses, [], `Bypasses do Gateway encontrados: ${bypasses.join(', ')}`);
});
