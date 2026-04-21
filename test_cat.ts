import axios from 'axios';
import 'dotenv/config';

async function test() {
    try {
        // Busca a grade 4125650 para ver a estrutura real de rows
        const resp = await axios.get(`https://api.mercadolibre.com/catalog/charts/4125650`);
        const grid = resp.data;
        console.log("Grid name:", grid.name);
        
        // Mostra os primeiros 3 rows com todos os campos para entender a estrutura
        const first3 = grid.rows?.slice(0, 3) || [];
        console.log("First 3 rows JSON:", JSON.stringify(first3, null, 2));
    } catch (e: any) {
        // Se não tiver acesso direto, tenta via search
        console.log("Trying search approach...");
        try {
            const resp2 = await axios.post(
                'https://api.mercadolibre.com/catalog/charts/search?offset=0&limit=5',
                { domain_id: "MLB-BLOUSES", attributes: [] }
            );
            const grid = resp2.data?.charts?.[0];
            console.log("Grid ID:", grid?.id, "Name:", grid?.name);
            console.log("First row:", JSON.stringify(grid?.rows?.[0], null, 2));
        } catch(e2: any) {
            console.error("Both failed:", e2.message);
        }
    }
}
test();
