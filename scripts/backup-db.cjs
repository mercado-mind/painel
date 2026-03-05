// backup-db.cjs - Backup diário via API REST (HTTPS)
// Não precisa de pg_dump, não depende de IPv4/IPv6, não precisa de CLI
// Usa a mesma conexão HTTPS que o painel já usa (porta 443)

const fs = require('fs');
const path = require('path');

const SUPABASE_URL = 'https://dhgvskszxuhtbjldbkel.supabase.co';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BACKUP_DIR = path.join(__dirname, '..', 'backups');

async function fetchJSON(url, headers) {
    const res = await fetch(url, { headers });
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} em ${url}: ${await res.text()}`);
    }
    return res.json();
}

async function main() {
    if (!SERVICE_ROLE_KEY) {
        console.error('Erro: SUPABASE_SERVICE_ROLE_KEY não está configurada nos Secrets do GitHub.');
        process.exit(1);
    }

    if (!fs.existsSync(BACKUP_DIR)) {
        fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }

    const headers = {
        'apikey': SERVICE_ROLE_KEY,
        'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
    };

    console.log('=== Backup Diário - Mercado Mind ===');
    console.log(`Hora: ${new Date().toISOString()}`);
    console.log(`Conectando via HTTPS em ${SUPABASE_URL}...\n`);

    // 1. Descobrir quais tabelas existem usando o OpenAPI spec do PostgREST
    const spec = await fetchJSON(`${SUPABASE_URL}/rest/v1/`, headers);

    // O PostgREST retorna um OpenAPI spec onde cada path é uma tabela
    const tableNames = Object.keys(spec.paths || {})
        .map(p => p.replace('/', ''))
        .filter(t => t && !t.startsWith('rpc'));

    console.log(`Tabelas encontradas (${tableNames.length}): ${tableNames.join(', ')}\n`);

    const backup = {
        _metadata: {
            created_at: new Date().toISOString(),
            project_id: 'dhgvskszxuhtbjldbkel',
            total_tables: tableNames.length,
            tables: {},
        },
        data: {},
    };

    let totalRows = 0;

    // 2. Para cada tabela, exportar todos os registros com paginação
    for (const table of tableNames) {
        process.stdout.write(`  Exportando "${table}"...`);
        let allRows = [];
        let offset = 0;
        const limit = 1000;

        while (true) {
            const url = `${SUPABASE_URL}/rest/v1/${encodeURIComponent(table)}?select=*&limit=${limit}&offset=${offset}&order=created_at.desc.nullsfirst`;
            try {
                const rows = await fetchJSON(url, {
                    ...headers,
                    'Prefer': 'count=exact',
                });
                if (!Array.isArray(rows) || rows.length === 0) break;
                allRows = allRows.concat(rows);
                if (rows.length < limit) break;
                offset += limit;
            } catch (err) {
                // Se der erro de ordenação, tenta sem order
                if (offset === 0) {
                    const urlNoOrder = `${SUPABASE_URL}/rest/v1/${encodeURIComponent(table)}?select=*&limit=${limit}&offset=${offset}`;
                    const rows = await fetchJSON(urlNoOrder, headers);
                    if (!Array.isArray(rows) || rows.length === 0) break;
                    allRows = allRows.concat(rows);
                    if (rows.length < limit) break;
                    offset += limit;
                } else {
                    break;
                }
            }
        }

        backup.data[table] = allRows;
        backup._metadata.tables[table] = allRows.length;
        totalRows += allRows.length;
        console.log(` ${allRows.length} registros`);
    }

    // 3. Salvar o backup como JSON
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `backup-${timestamp}.json`;
    const filepath = path.join(BACKUP_DIR, filename);

    fs.writeFileSync(filepath, JSON.stringify(backup, null, 2));

    const sizeKB = (fs.statSync(filepath).size / 1024).toFixed(1);
    console.log(`\n=== Backup Concluído ===`);
    console.log(`Arquivo: ${filename}`);
    console.log(`Tabelas: ${tableNames.length}`);
    console.log(`Total de registros: ${totalRows}`);
    console.log(`Tamanho: ${sizeKB} KB`);
}

main().catch(err => {
    console.error('\nErro fatal no backup:', err.message);
    process.exit(1);
});
