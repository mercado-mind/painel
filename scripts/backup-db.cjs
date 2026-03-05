const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Configurações vindas dos Secrets
const DB_PASSWORD = process.env.DB_PASSWORD;
const PROJECT_ID = 'dhgvskszxuhtbjldbkel';
const BACKUP_DIR = path.join(__dirname, '../backups');

if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const filename = `backup-${timestamp}.sql`;
const filepath = path.join(BACKUP_DIR, filename);

console.log('Iniciando backup do banco de dados...');

// Montamos a string de conexão tratando a senha para não dar erro com caracteres especiais
const encodedPassword = encodeURIComponent(DB_PASSWORD);
// Usamos o POOLER (porta 6543) com o usuário correto
const connectionString = `postgresql://postgres.${PROJECT_ID}:${encodedPassword}@aws-0-sa-east-1.pooler.supabase.com:6543/postgres`;

try {
    // Usamos o pg_dump que já vem no Ubuntu do GitHub
    // O segredo aqui é passar a URL via aspas simples para o shell
    console.log(`Conectando ao Pooler de São Paulo...`);
    execSync(`pg_dump '${connectionString}' -f ${filepath}`);

    console.log(`Backup concluído com sucesso: ${filename}`);
    console.log(`Status: Arquivo gerado em ${filepath}`);
} catch (error) {
    console.error('Erro ao realizar backup:');
    // Não printamos o erro completo para não expor a senha no log
    console.error(error.message.replace(encodedPassword, '****'));
    process.exit(1);
}
