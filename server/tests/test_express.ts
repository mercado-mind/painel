import app from '../src/index';
import axios from 'axios';
import { Server } from 'http';

async function testExpressRateLimit() {
    console.log("🔥 Iniciando servidor de teste na porta 3005...");
    const server: Server = app.listen(3005);
    
    console.log("💥 Disparando 315 requisições de SPAM para a API base...");
    
    let success = 0;
    let rateLimited = 0;
    let otherErrors = 0;
    let lastOtherError = null;

    for (let i = 0; i < 315; i++) {
        try {
            await axios.get('http://localhost:3005/');
            success++;
        } catch (e: any) {
            if (e.response && e.response.status === 429) {
                rateLimited++;
            } else {
                otherErrors++;
                lastOtherError = e.message;
            }
        }
    }
    
    console.log(`\n📊 RESULTADO PROTEÇÃO GLOBAL CONTRA SPAM:`);
    console.log(`✅ Aceitas: ${success} (Esperado 300)`);
    console.log(`⛔ Bloqueadas (429): ${rateLimited} (Esperado 15)`);
    if (otherErrors > 0) {
        console.log(`❌ Outros Erros: ${otherErrors} (Último: ${lastOtherError})`);
    }

    if (success === 300 && rateLimited === 15) {
        console.log("✅ TESTE DE PROTEÇÃO API: SUCESSO! Estamos blindados contra spam.");
    } else {
        console.warn("⚠️ TESTE DE PROTEÇÃO API: Falhou. Verifique.");
    }
    
    server.close();
    process.exit(0);
}

setTimeout(testExpressRateLimit, 1000);
