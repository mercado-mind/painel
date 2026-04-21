import { MLApiClient } from "./services/mlApiClient";
import { MLTokenService } from "./services/mlTokenService";

async function test() {
    try {
        const owner_id = "f6c49f47-8654-4ca2-adda-5bb46606689a"; 
        const domain_id = "MLB-SNEAKERS"; // sapatos

        const { supabase } = require('./config/supabase');
        // Pega os dados do token logado
        const { data: tokenRecord } = await supabase.from('ml_tokens').select('*').eq('owner_id', owner_id).single();
        if (!tokenRecord) return console.log("Token not found");
        
        console.log("Teste com ML user:", tokenRecord.owner_id);
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(tokenRecord.user_id, tokenRecord.owner_id);

        const payload = {
            domain_id: domain_id.replace(/^MLB-/, ''),
            site_id: "MLB",
            seller_id: Number(mlUserId),
            attributes: [
                {
                    id: "GENDER",
                    values: [ { name: "Mujer" } ] // Usando Mujer para testar como na documentação
                },
                {
                    id: "BRAND",
                    values: [ { name: "adidas" } ] // Usando adidas
                }
            ]
        };

        console.log("\nTesting POST /catalog/charts/search with payload:", JSON.stringify(payload, null, 2));
        
        const response = await MLApiClient.post('/catalog/charts/search?offset=0&limit=100', payload, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        
        console.log("\nStatus:", response.status);
        console.log("Total grids:", response.data?.paging?.total);
        console.log("\nExemplo da primeira grid encontrada:");
        console.log(JSON.stringify(response.data?.charts?.[0] || "Nenhuma", null, 2).substring(0, 1000));
        
    } catch(e: any) {
        console.log("\nErro na requisição:", e.response?.data || e.message);
    }
}
test();
