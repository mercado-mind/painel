import { MLApiClient } from '../src/services/mlApiClient';

async function testMLApiClient() {
    console.log("🚀 Iniciando teste de carga massiva (Bottleneck) para o Mercado Libre...");
    const startTime = Date.now();
    const promises = [];
    
    // Dispara 15 requisições simultâneas para o ML. 
    // Como definimos minTime: 333 (o que significa ~3 reqs por segundo),
    // 15 requests devem demorar na média de 15 * 333 = ~5000ms para terminar.
    for (let i = 0; i < 15; i++) {
        promises.push(
            MLApiClient.get('/sites/MLB/categories').then(() => {
                const elapsed = Date.now() - startTime;
                console.log(`✅ Req ${i+1} concluída em ${elapsed}ms`);
            }).catch(e => {
                console.error(`❌ Req ${i+1} FALHOU em ${Date.now() - startTime}ms`, e.message);
            })
        );
    }
    
    await Promise.all(promises);
    const totalTime = Date.now() - startTime;
    console.log(`⏱️ Tempo total (Bottleneck + Axios): ${totalTime}ms`);
    
    if (totalTime > 4500 && totalTime < 6000) {
        console.log("✅ RESULTADO BOTTLENECK: SUCESSO! A fila funcionou perfeitamente limitando as requisições a ~3/seg.");
    } else {
        console.warn("⚠️ RESULTADO BOTTLENECK: ATENÇÃO! O tempo de resposta foi diferente do esperado pela fila.");
    }
}

testMLApiClient();
