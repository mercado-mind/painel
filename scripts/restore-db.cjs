// scripts/restore-db.cjs - Restaura dados de um backup JSON para o banco de homologação
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');

// 1. Carregar chaves do banco de DESTINO (.env.local)
const envLocalPath = path.join(__dirname, '..', '.env.local');
if (fs.existsSync(envLocalPath)) {
    dotenv.config({ path: envLocalPath });
} else {
    console.error('Erro: Arquivo .env.local não encontrado. Configure o banco de destino primeiro.');
    process.exit(1);
}

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    console.error('Erro: SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausentes no .env.local');
    process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

async function main() {
    const backupDir = path.join(__dirname, '..', 'backups');
    const files = fs.readdirSync(backupDir).filter(f => f.endsWith('.json')).sort().reverse();

    if (files.length === 0) {
        console.error('Erro: Nenhum backup JSON encontrado na pasta /backups');
        process.exit(1);
    }

    const backupFile = path.join(backupDir, files[0]);
    console.log(`=== Restaurando Backup ===`);
    console.log(`Arquivo: ${files[0]}`);
    console.log(`Destino: ${SUPABASE_URL}\n`);

    const backupContent = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
    const tables = Object.keys(backupContent.data);

    // Ordem de inserção para evitar problemas de Foreign Key (simplificada)
    // Primeiro tabelas que não dependem de outras
    const priorityOrder = ['user_roles', 'subscriptions', 'plans', 'ml_tokens'];
    const sortedTables = [
        ...priorityOrder.filter(t => tables.includes(t)),
        ...tables.filter(t => !priorityOrder.includes(t))
    ];

    for (const table of sortedTables) {
        const data = backupContent.data[table];
        if (!data || data.length === 0) continue;

        process.stdout.write(`  Restaurando "${table}" (${data.length} registros)...`);

        // Inserir em lotes de 100 para não estourar payload
        const batchSize = 100;
        let successCount = 0;
        let errorCount = 0;

        for (let i = 0; i < data.length; i += batchSize) {
            const batch = data.slice(i, i + batchSize);
            const { error } = await supabase.from(table).upsert(batch, { onConflict: 'id' });

            if (error) {
                // Tenta inserir um por um se o lote falhar (pode ser problema de esquema)
                for (const item of batch) {
                    const { error: singleError } = await supabase.from(table).upsert(item, { onConflict: 'id' });
                    if (!singleError) successCount++; else errorCount++;
                }
            } else {
                successCount += batch.length;
            }
        }

        console.log(` OK (${successCount} sucessos, ${errorCount} falhas)`);
    }

    console.log(`\n=== Restauração Concluída ===`);
}

main().catch(err => {
    console.error('\nErro fatal na restauração:', err);
});
