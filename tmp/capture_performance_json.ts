import { supabase } from '../api/src/config/supabase';
import { MLTokenService } from '../api/src/services/mlTokenService';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

async function testPerformanceAPI() {
    try {
        console.log("🚀 Iniciando teste de Performance API para captura de JSON real...");

        // 1. Pegar um cliente (o primeiro que tiver list_id para ser um teste real)
        const { data: account, error } = await supabase
            .from('ml_tokens')
            .select('owner_id, ml_user_id')
            .not('list_id', 'is', null)
            .limit(1)
            .single();

        if (error || !account) {
            console.error("❌ Nenhum cliente com list_id encontrado para teste.");
            return;
        }

        console.log(`👤 Cliente selecionado: ${account.owner_id}`);

        // 2. Obter token
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken("", account.owner_id);

        // 3. Buscar um item ATIVO desse cliente
        const searchResponse = await axios.get(
            `https://api.mercadolibre.com/users/${mlUserId}/items/search?status=active&limit=1`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );

        const itemId = searchResponse.data.results?.[0];
        if (!itemId) {
            console.error("❌ Nenhum item ativo encontrado para este cliente.");
            return;
        }

        console.log(`📦 Item selecionado: ${itemId}`);

        // 4. Chamar a API de Performance
        console.log(`🔍 Chamando a API de Performance para o item ${itemId}...`);
        const perfResponse = await axios.get(
            `https://api.mercadolibre.com/items/${itemId}/performance`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );

        const jsonContent = JSON.stringify(perfResponse.data, null, 4);
        const fileName = 'resultado-qualidade-real.json';
        const docPath = path.join('c:', 'Users', 'limax', 'Downloads', 'painel', 'docs', fileName);

        // 5. Salvar o JSON no arquivo
        fs.writeFileSync(docPath, jsonContent);
        console.log(`✅ JSON salvo com sucesso em: ${docPath}`);

        // 6. Atualizar o arquivo qualidade-de-anuncio.md com o exemplo real
        const mdPath = 'c:/Users/limax/Downloads/painel/docs/qualidade-de-anuncio.md';
        let mdContent = fs.readFileSync(mdPath, 'utf8');

        const newSection = `\n\n## Exemplo de Retorno Real (Capturado em ${new Date().toLocaleString()})\n\n\`\`\`json\n${jsonContent}\n\`\`\`\n`;
        fs.appendFileSync(mdPath, newSection);
        console.log(`✅ Arquivo .md atualizado.`);

    } catch (err: any) {
        console.error("❌ Erro durante o teste:", err.response?.data || err.message);
    }
}

testPerformanceAPI();
