import { supabase } from './config/supabase';
import { MLTokenService } from './services/mlTokenService';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

async function testPerformanceAPI() {
    try {
        console.log("🚀 Iniciando teste de Performance API para captura de JSON real...");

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

        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken("", account.owner_id);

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

        console.log(`🔍 Chamando a API de Performance para o item ${itemId}...`);
        const perfResponse = await axios.get(
            `https://api.mercadolibre.com/item/${itemId}/performance`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );

        const jsonContent = JSON.stringify(perfResponse.data, null, 4);

        // Caminhos fixos
        const fileName = 'resultado-qualidade-real.json';
        const docDir = path.join('c:', 'Users', 'limax', 'Downloads', 'painel', 'docs');
        const jsonPath = path.join(docDir, fileName);
        const mdPath = path.join(docDir, 'qualidade-de-anuncio.md');

        // Garantir que diretório existe (embora saibamos que existe)
        if (!fs.existsSync(docDir)) fs.mkdirSync(docDir, { recursive: true });

        fs.writeFileSync(jsonPath, jsonContent);
        console.log(`✅ JSON salvo em: ${jsonPath}`);

        const newSection = `\n\n## Exemplo de Retorno Real (Capturado em ${new Date().toLocaleString()})\n\n\`\`\`json\n${jsonContent}\n\`\`\`\n`;
        fs.appendFileSync(mdPath, newSection);
        console.log(`✅ Arquivo .md atualizado.`);

    } catch (err: any) {
        console.error("❌ Erro durante o teste:", err.response?.data || err.message);
    }
}

testPerformanceAPI();
