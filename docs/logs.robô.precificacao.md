> painel-api@1.0.0 worker
> tsx src/worker.ts
[ENV] Configurações carregadas.
[ENV] SUPABASE_URL: ***
[ENV] PROJETO: PRODUÇÃO (dhgvs)
🤖 [WORKER] Iniciando sistema de filas do robô...
✅ [WORKER] Workers aguardando tarefas no Redis.
[WORKER] Processando Lote de Performance (31 itens) para f2260425-929d-46b0-9e07-579d266a302f
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314723587] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314723587] [1/10] 🔄 Processando item: MLB4506945025
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4506945025, Preço=24.99, Custo=9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB200339, TaxRate=7, Title=Espuma Facial Mousse Micelar Rosa Mosqueta 150ml
[MLPriceService] Final Shipping Cost for MLB4506945025: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4506945025: Lucro=R$ 4.69, Frete=R$ 6.55, Imposto=R$ 1.75
[MLPriceService] [BATCH-1777314723587] [1/10] ✅ Sucesso: MLB4506945025 | Lucro: R$ 4.69 | Frete: R$ 6.55 | Taxa: R$ 1.75 (431ms)
[MLPriceService] [BATCH-1777314723587] [2/10] 🔄 Processando item: MLB4508166241
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4508166241, Preço=19.9, Custo=7, Extra=0, ForcedTax=7
[RobotPerformance] 🔍 Processando lote de 31 itens para f2260425-929d-46b0-9e07-579d266a302f...
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Sérum Facial Phallebeauty Antioleosidade Vitamina C 30ml Normal A Oleosa Dia/noite
[MLPriceService] Final Shipping Cost for MLB4508166241: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4508166241: Lucro=R$ 2.57, Frete=R$ 6.55, Imposto=R$ 1.39
[MLPriceService] [BATCH-1777314723587] [2/10] ✅ Sucesso: MLB4508166241 | Lucro: R$ 2.57 | Frete: R$ 6.55 | Taxa: R$ 1.39 (338ms)
[MLPriceService] [BATCH-1777314723587] [3/10] 🔄 Processando item: MLB5324333586
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5324333586, Preço=19.9, Custo=7.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Gloss Labial Volume E Hidratação Profunda 8,5ml - Envio Já!
[MLPriceService] Final Shipping Cost for MLB5324333586: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5324333586: Lucro=R$ 1.87, Frete=R$ 6.55, Imposto=R$ 1.39
[MLPriceService] [BATCH-1777314723587] [3/10] ✅ Sucesso: MLB5324333586 | Lucro: R$ 1.87 | Frete: R$ 6.55 | Taxa: R$ 1.39 (142ms)
[MLPriceService] [BATCH-1777314723587] [4/10] 🔄 Processando item: MLB4307224403
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4307224403, Preço=149.9, Custo=79.74, Extra=0, ForcedTax=7
[MLPriceService] 📦 Detalhes não encontrados no cache para MLB4307224403. Buscando na API do ML...
[MLPriceService] ❌ Erro ao buscar detalhes do item MLB4307224403: Request failed with status code 404
[MLPriceService] [BATCH-1777314723587] [4/10] ❌ Falha no item MLB4307224403: Não foi possível obter detalhes do item no ML: Request failed with status code 404
[MLPriceService] [BATCH-1777314723587] [5/10] 🔄 Processando item: MLB5324383720
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5324383720, Preço=19.9, Custo=7.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Gloss Labial Longa Duração Com Ácido Hialurônico - Promoção!
[MLPriceService] Final Shipping Cost for MLB5324383720: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5324383720: Lucro=R$ 1.87, Frete=R$ 6.55, Imposto=R$ 1.39
[MLPriceService] [BATCH-1777314723587] [5/10] ✅ Sucesso: MLB5324383720 | Lucro: R$ 1.87 | Frete: R$ 6.55 | Taxa: R$ 1.39 (199ms)
[MLPriceService] [BATCH-1777314723587] [6/10] 🔄 Processando item: MLB4508024185
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4508024185, Preço=19.9, Custo=7, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Sérum Facial Oil Free Phallebeauty 30ml Pele Oleosa Normal A Oleosa Dia/noite
[MLPriceService] Final Shipping Cost for MLB4508024185: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4508024185: Lucro=R$ 2.57, Frete=R$ 6.55, Imposto=R$ 1.39
[MLPriceService] [BATCH-1777314723587] [6/10] ✅ Sucesso: MLB4508024185 | Lucro: R$ 2.57 | Frete: R$ 6.55 | Taxa: R$ 1.39 (102ms)
[MLPriceService] [BATCH-1777314723587] [7/10] 🔄 Processando item: MLB1818182248
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB1818182248, Preço=78.9, Custo=47.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB32135, TaxRate=7, Title=Mousse Creme Depilatório Racco 150ml - Envio Super Rápido
[MLPriceService] Final Shipping Cost for MLB1818182248: 3
[MLPriceService] ✅ Cálculo finalizado para MLB1818182248: Lucro=R$ 11.43, Frete=R$ 3, Imposto=R$ 5.52
[MLPriceService] [BATCH-1777314723587] [7/10] ✅ Sucesso: MLB1818182248 | Lucro: R$ 11.43 | Frete: R$ 3 | Taxa: R$ 5.52 (104ms)
[MLPriceService] [BATCH-1777314723587] [8/10] 🔄 Processando item: MLB6419296422
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6419296422, Preço=29.9, Custo=9.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Sérum Facial Resvera Phállebeauty Antioxidante 30ml Normal Noite
[MLPriceService] Final Shipping Cost for MLB6419296422: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB6419296422: Lucro=R$ 8.17, Frete=R$ 6.55, Imposto=R$ 2.09
[MLPriceService] [BATCH-1777314723587] [8/10] ✅ Sucesso: MLB6419296422 | Lucro: R$ 8.17 | Frete: R$ 6.55 | Taxa: R$ 2.09 (130ms)
[MLPriceService] [BATCH-1777314723587] [9/10] 🔄 Processando item: MLB4270358027
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4270358027, Preço=78.9, Custo=45.8, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Racco Íntimo Black Friday Sabonete E Desodorante Spray
[MLPriceService] Final Shipping Cost for MLB4270358027: 7.85
[MLPriceService] ✅ Cálculo finalizado para MLB4270358027: Lucro=R$ 8.68, Frete=R$ 7.85, Imposto=R$ 5.52
[MLPriceService] [BATCH-1777314723587] [9/10] ✅ Sucesso: MLB4270358027 | Lucro: R$ 8.68 | Frete: R$ 7.85 | Taxa: R$ 5.52 (99ms)
[MLPriceService] [BATCH-1777314723587] [10/10] 🔄 Processando item: MLB5259491182
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5259491182, Preço=99, Custo=58, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB6284, TaxRate=7, Title=Perfume Masculino Emoções Roberto Carlos 50ml Racco Super Promoção Full Envio Já Mais Vendido Oferta Relâmpago Exclusiva
[MLPriceService] Final Shipping Cost for MLB5259491182: 12.35
[MLPriceService] ✅ Cálculo finalizado para MLB5259491182: Lucro=R$ 9.84, Frete=R$ 12.35, Imposto=R$ 6.93
[MLPriceService] [BATCH-1777314723587] [10/10] ✅ Sucesso: MLB5259491182 | Lucro: R$ 9.84 | Frete: R$ 12.35 | Taxa: R$ 6.93 (108ms)
[MLPriceService] [BATCH-1777314723587] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314723587] ✨ Lote finalizado com sucesso. 9 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314725800] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314725800] [1/10] 🔄 Processando item: MLB4013790797
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013790797, Preço=58.1, Custo=36, Extra=0, ForcedTax=7
❌ [WORKER] Falha no job de performance 1887: Request failed with status code 500
[WORKER] Processando Lote de Performance (20 itens) para 0ea3b1ab-5663-4863-9a37-628871757988
[MLPriceService] 📊 Dados base: Category=MLB456936, TaxRate=7, Title=Kit 3 Máscara Incolor Ruby Rose Para Cílios E Sombrancelha Incolor
[MLPriceService] Final Shipping Cost for MLB4013790797: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB4013790797: Lucro=R$ 2.73, Frete=R$ 7.75, Imposto=R$ 4.07
[MLPriceService] [BATCH-1777314725800] [1/10] ✅ Sucesso: MLB4013790797 | Lucro: R$ 2.73 | Frete: R$ 7.75 | Taxa: R$ 4.07 (105ms)
[MLPriceService] [BATCH-1777314725800] [2/10] 🔄 Processando item: MLB6419141250
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6419141250, Preço=29.9, Custo=9.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Sérum Antioxidante Pele Normal Phállebeauty 30ml Normal Noite
[MLPriceService] Final Shipping Cost for MLB6419141250: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB6419141250: Lucro=R$ 8.17, Frete=R$ 6.55, Imposto=R$ 2.09
[MLPriceService] [BATCH-1777314725800] [2/10] ✅ Sucesso: MLB6419141250 | Lucro: R$ 8.17 | Frete: R$ 6.55 | Taxa: R$ 2.09 (102ms)
[MLPriceService] [BATCH-1777314725800] [3/10] 🔄 Processando item: MLB4013806695
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013806695, Preço=56.08, Custo=33.69, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB456936, TaxRate=7, Title=Rímel Gel Incolor Ruby Rose Cílios E Sobrancelha - 3unidades Incolor
[MLPriceService] Final Shipping Cost for MLB4013806695: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB4013806695: Lucro=R$ 3.42, Frete=R$ 7.75, Imposto=R$ 3.93
[MLPriceService] [BATCH-1777314725800] [3/10] ✅ Sucesso: MLB4013806695 | Lucro: R$ 3.42 | Frete: R$ 7.75 | Taxa: R$ 3.93 (103ms)
[MLPriceService] [BATCH-1777314725800] [4/10] 🔄 Processando item: MLB4013734487
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013734487, Preço=42.9, Custo=24, Extra=0, ForcedTax=7
❌ [WORKER] Falha no job de performance 1888: Nenhuma conta do Mercado Livre vinculada encontrada.
[WORKER] Processando Lote de Performance (20 itens) para 0ea3b1ab-5663-4863-9a37-628871757988
[MLPriceService] 📊 Dados base: Category=MLB456936, TaxRate=7, Title=Rímel Incolor Ruby Rose 2 Unidades Para Cílios E Sobrancelha Incolor
[MLPriceService] Final Shipping Cost for MLB4013734487: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4013734487: Lucro=R$ 3.77, Frete=R$ 6.55, Imposto=R$ 3
[MLPriceService] [BATCH-1777314725800] [4/10] ✅ Sucesso: MLB4013734487 | Lucro: R$ 3.77 | Frete: R$ 6.55 | Taxa: R$ 3 (103ms)
[MLPriceService] [BATCH-1777314725800] [5/10] 🔄 Processando item: MLB4013656687
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013656687, Preço=25.9, Custo=12, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB456936, TaxRate=7, Title=Rímel Incolor Ruby Rose Para Cílios E Sobrancelhas - 3,8 Ml Incolor
[MLPriceService] Final Shipping Cost for MLB4013656687: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4013656687: Lucro=R$ 2.17, Frete=R$ 6.55, Imposto=R$ 1.81
[MLPriceService] [BATCH-1777314725800] [5/10] ✅ Sucesso: MLB4013656687 | Lucro: R$ 2.17 | Frete: R$ 6.55 | Taxa: R$ 1.81 (104ms)
[MLPriceService] [BATCH-1777314725800] [6/10] 🔄 Processando item: MLB3959087895
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3959087895, Preço=47.9, Custo=26, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Clareador Íntimo Com Ativos Que Hidratam E Iluminam A Pele Suave E Refrescante
[MLPriceService] Final Shipping Cost for MLB3959087895: 2
[MLPriceService] ✅ Cálculo finalizado para MLB3959087895: Lucro=R$ 9.84, Frete=R$ 2, Imposto=R$ 3.35
[MLPriceService] [BATCH-1777314725800] [6/10] ✅ Sucesso: MLB3959087895 | Lucro: R$ 9.84 | Frete: R$ 2 | Taxa: R$ 3.35 (100ms)
[MLPriceService] [BATCH-1777314725800] [7/10] 🔄 Processando item: MLB4506880907
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4506880907, Preço=24.99, Custo=9, Extra=0, ForcedTax=7
❌ [WORKER] Falha no job de performance 1889: Nenhuma conta do Mercado Livre vinculada encontrada.
[WORKER] Processando Lote de Performance (31 itens) para f2260425-929d-46b0-9e07-579d266a302f
[MLPriceService] 📊 Dados base: Category=MLB200339, TaxRate=7, Title=Limpeza Facial Mousse Micelar Anti-oleosidade 150ml
[MLPriceService] Final Shipping Cost for MLB4506880907: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4506880907: Lucro=R$ 4.69, Frete=R$ 6.55, Imposto=R$ 1.75
[MLPriceService] [BATCH-1777314725800] [7/10] ✅ Sucesso: MLB4506880907 | Lucro: R$ 4.69 | Frete: R$ 6.55 | Taxa: R$ 1.75 (101ms)
[MLPriceService] [BATCH-1777314725800] [8/10] 🔄 Processando item: MLB3670359012
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3670359012, Preço=78.4, Custo=44, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB198314, TaxRate=7, Title=Kit 2 Perfume Íntimo Racco 1015
[MLPriceService] Final Shipping Cost for MLB3670359012: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB3670359012: Lucro=R$ 10.97, Frete=R$ 7.75, Imposto=R$ 5.49
[MLPriceService] [BATCH-1777314725800] [8/10] ✅ Sucesso: MLB3670359012 | Lucro: R$ 10.97 | Frete: R$ 7.75 | Taxa: R$ 5.49 (99ms)
[MLPriceService] [BATCH-1777314725800] [9/10] 🔄 Processando item: MLB4013796755
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013796755, Preço=25.9, Custo=12, Extra=0, ForcedTax=7
[RobotPerformance] 🔍 Processando lote de 31 itens para f2260425-929d-46b0-9e07-579d266a302f...
[MLPriceService] 📊 Dados base: Category=MLB456936, TaxRate=7, Title=Rímel Gel Incolor Ruby Rose Fortalece Cílios E Sobrancelhas Incolor
[MLPriceService] Final Shipping Cost for MLB4013796755: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4013796755: Lucro=R$ 2.17, Frete=R$ 6.55, Imposto=R$ 1.81
[MLPriceService] [BATCH-1777314725800] [9/10] ✅ Sucesso: MLB4013796755 | Lucro: R$ 2.17 | Frete: R$ 6.55 | Taxa: R$ 1.81 (102ms)
[MLPriceService] [BATCH-1777314725800] [10/10] 🔄 Processando item: MLB5840798718
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5840798718, Preço=78.9, Custo=45.8, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Kit Íntimo Racco Sabonete + Desodorante Black Friday
[MLPriceService] Final Shipping Cost for MLB5840798718: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB5840798718: Lucro=R$ 8.78, Frete=R$ 7.75, Imposto=R$ 5.52
[MLPriceService] [BATCH-1777314725800] [10/10] ✅ Sucesso: MLB5840798718 | Lucro: R$ 8.78 | Frete: R$ 7.75 | Taxa: R$ 5.52 (100ms)
[MLPriceService] [BATCH-1777314725800] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314725800] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314726949] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314726949] [1/10] 🔄 Processando item: MLB5841166674
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5841166674, Preço=279.9, Custo=143.43, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB32135, TaxRate=7, Title=Kit 3 Mousse Depilatório Racco Depeeling Black Friday Todo Tipo De Pele
[MLPriceService] Final Shipping Cost for MLB5841166674: 42.9
[MLPriceService] ✅ Cálculo finalizado para MLB5841166674: Lucro=R$ 43.19, Frete=R$ 42.9, Imposto=R$ 19.59
[MLPriceService] [BATCH-1777314726949] [1/10] ✅ Sucesso: MLB5841166674 | Lucro: R$ 43.19 | Frete: R$ 42.9 | Taxa: R$ 19.59 (98ms)
[MLPriceService] [BATCH-1777314726949] [2/10] 🔄 Processando item: MLB4014743353
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4014743353, Preço=42.9, Custo=25.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29871, TaxRate=7, Title=Kit 3 Pó Solto Translúcido Phallebeauty Ph004 Woman S Be You Translúcido
[MLPriceService] Final Shipping Cost for MLB4014743353: 6.75
[MLPriceService] ✅ Cálculo finalizado para MLB4014743353: Lucro=R$ 2.07, Frete=R$ 6.75, Imposto=R$ 3
[MLPriceService] [BATCH-1777314726949] [2/10] ✅ Sucesso: MLB4014743353 | Lucro: R$ 2.07 | Frete: R$ 6.75 | Taxa: R$ 3 (97ms)
[MLPriceService] [BATCH-1777314726949] [3/10] 🔄 Processando item: MLB4507998723
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4507998723, Preço=19.9, Custo=7, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Sérum Facial Phallebeauty 30ml Uniformiza E Ilumina Normal A Oleosa Dia/noite
[MLPriceService] Final Shipping Cost for MLB4507998723: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4507998723: Lucro=R$ 2.57, Frete=R$ 6.55, Imposto=R$ 1.39
[MLPriceService] [BATCH-1777314726949] [3/10] ✅ Sucesso: MLB4507998723 | Lucro: R$ 2.57 | Frete: R$ 6.55 | Taxa: R$ 1.39 (96ms)
[MLPriceService] [BATCH-1777314726949] [4/10] 🔄 Processando item: MLB4510343697
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4510343697, Preço=78.9, Custo=28.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264880, TaxRate=7, Title=Kit 3 Sérum Resvera Antioxidante Phállebeauty 30ml
[MLPriceService] Final Shipping Cost for MLB4510343697: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB4510343697: Lucro=R$ 27.66, Frete=R$ 7.75, Imposto=R$ 5.52
[MLPriceService] [BATCH-1777314726949] [4/10] ✅ Sucesso: MLB4510343697 | Lucro: R$ 27.66 | Frete: R$ 7.75 | Taxa: R$ 5.52 (106ms)
[MLPriceService] [BATCH-1777314726949] [5/10] 🔄 Processando item: MLB4014705651
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4014705651, Preço=32.9, Custo=17, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29871, TaxRate=7, Title=Kit 2 Pó Solto Facial Phallebeauty Ph004 Fixa A Maquiagem Translúcido
[MLPriceService] Final Shipping Cost for MLB4014705651: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4014705651: Lucro=R$ 2.77, Frete=R$ 6.55, Imposto=R$ 2.3
[MLPriceService] [BATCH-1777314726949] [5/10] ✅ Sucesso: MLB4014705651 | Lucro: R$ 2.77 | Frete: R$ 6.55 | Taxa: R$ 2.3 (100ms)
[MLPriceService] [BATCH-1777314726949] [6/10] 🔄 Processando item: MLB4014729621
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4014729621, Preço=29.97, Custo=13, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29871, TaxRate=7, Title=Pó Solto Facial Translúcido Phallebeauty 2 Unidades Envio Já Translúcido
[MLPriceService] Final Shipping Cost for MLB4014729621: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4014729621: Lucro=R$ 4.42, Frete=R$ 6.55, Imposto=R$ 2.1
[MLPriceService] [BATCH-1777314726949] [6/10] ✅ Sucesso: MLB4014729621 | Lucro: R$ 4.42 | Frete: R$ 6.55 | Taxa: R$ 2.1 (102ms)
[MLPriceService] [BATCH-1777314726949] [7/10] 🔄 Processando item: MLB5301971828
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5301971828, Preço=32.9, Custo=15, Extra=0, ForcedTax=7
❌ [WORKER] Falha no job de performance 1890: Request failed with status code 500
[WORKER] Processando Lote de Performance (31 itens) para f2260425-929d-46b0-9e07-579d266a302f
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Kit 2 - Gloss Labial Sarah's Beauty - Ácido Hialurônico Rosa Claro E Prata
[MLPriceService] Final Shipping Cost for MLB5301971828: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5301971828: Lucro=R$ 4.77, Frete=R$ 6.55, Imposto=R$ 2.3
[MLPriceService] [BATCH-1777314726949] [7/10] ✅ Sucesso: MLB5301971828 | Lucro: R$ 4.77 | Frete: R$ 6.55 | Taxa: R$ 2.3 (88ms)
[MLPriceService] [BATCH-1777314726949] [8/10] 🔄 Processando item: MLB4510240937
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4510240937, Preço=78.99, Custo=28.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Kit 3 Sérum Antioxidante Phállebeauty Pele Normal 30ml Normal Noite
[MLPriceService] Final Shipping Cost for MLB4510240937: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB4510240937: Lucro=R$ 27.73, Frete=R$ 7.75, Imposto=R$ 5.53
[MLPriceService] [BATCH-1777314726949] [8/10] ✅ Sucesso: MLB4510240937 | Lucro: R$ 27.73 | Frete: R$ 7.75 | Taxa: R$ 5.53 (113ms)
[MLPriceService] [BATCH-1777314726949] [9/10] 🔄 Processando item: MLB4510305117
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4510305117, Preço=76.62, Custo=28.5, Extra=0, ForcedTax=7
[RobotPerformance] 🔍 Processando lote de 31 itens para f2260425-929d-46b0-9e07-579d266a302f...
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Kit 3 Sérum Facial Resvera Phállebeauty Antioxidante 30ml Normal Noite
[MLPriceService] Final Shipping Cost for MLB4510305117: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB4510305117: Lucro=R$ 25.82, Frete=R$ 7.75, Imposto=R$ 5.36
[MLPriceService] [BATCH-1777314726949] [9/10] ✅ Sucesso: MLB4510305117 | Lucro: R$ 25.82 | Frete: R$ 7.75 | Taxa: R$ 5.36 (92ms)
[MLPriceService] [BATCH-1777314726949] [10/10] 🔄 Processando item: MLB6419128042
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6419128042, Preço=29.9, Custo=9.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Sérum Resvera Antioxidante Phállebeauty 30ml Noite Normal Noite
[MLPriceService] Final Shipping Cost for MLB6419128042: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB6419128042: Lucro=R$ 8.17, Frete=R$ 6.55, Imposto=R$ 2.09
[MLPriceService] [BATCH-1777314726949] [10/10] ✅ Sucesso: MLB6419128042 | Lucro: R$ 8.17 | Frete: R$ 6.55 | Taxa: R$ 2.09 (90ms)
[MLPriceService] [BATCH-1777314726949] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314726949] ✨ Lote finalizado com sucesso. 10 itens atualizados.
❌ [WORKER] Falha no job de performance 1891: Request failed with status code 500
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314728050] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314728050] [1/10] 🔄 Processando item: MLB5299677472
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5299677472, Preço=43.9, Custo=23.35, Extra=0, ForcedTax=7
[WORKER] Processando Lote de Performance (31 itens) para f2260425-929d-46b0-9e07-579d266a302f
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Sabonete Íntimo - Higiene Delicada E Refrescante - Racco
[MLPriceService] Final Shipping Cost for MLB5299677472: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5299677472: Lucro=R$ 4.78, Frete=R$ 6.55, Imposto=R$ 3.07
[MLPriceService] [BATCH-1777314728050] [1/10] ✅ Sucesso: MLB5299677472 | Lucro: R$ 4.78 | Frete: R$ 6.55 | Taxa: R$ 3.07 (96ms)
[MLPriceService] [BATCH-1777314728050] [2/10] 🔄 Processando item: MLB4013629857
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013629857, Preço=25.9, Custo=12, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB456936, TaxRate=7, Title=Rímel Máscara Incolor Ruby Rose Gel Para Cílios Sobrancelha Incolor
[MLPriceService] Final Shipping Cost for MLB4013629857: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4013629857: Lucro=R$ 2.17, Frete=R$ 6.55, Imposto=R$ 1.81
[MLPriceService] [BATCH-1777314728050] [2/10] ✅ Sucesso: MLB4013629857 | Lucro: R$ 2.17 | Frete: R$ 6.55 | Taxa: R$ 1.81 (100ms)
[MLPriceService] [BATCH-1777314728050] [3/10] 🔄 Processando item: MLB5299654486
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5299654486, Preço=39.9, Custo=23.88, Extra=0, ForcedTax=7
[RobotPerformance] 🔍 Processando lote de 31 itens para f2260425-929d-46b0-9e07-579d266a302f...
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Gel De Massagem E Lubrificante Íntimos Morango Racco 74 Ml
[MLPriceService] Final Shipping Cost for MLB5299654486: 2
[MLPriceService] ✅ Cálculo finalizado para MLB5299654486: Lucro=R$ 6.44, Frete=R$ 2, Imposto=R$ 2.79
[MLPriceService] [BATCH-1777314728050] [3/10] ✅ Sucesso: MLB5299654486 | Lucro: R$ 6.44 | Frete: R$ 2 | Taxa: R$ 2.79 (95ms)
[MLPriceService] [BATCH-1777314728050] [4/10] 🔄 Processando item: MLB6304298502
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6304298502, Preço=69.9, Custo=43.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB70617, TaxRate=7, Title=Kit Make Beauty Cílios Gloss Labial Rosa Escuro Necessaire
[MLPriceService] Final Shipping Cost for MLB6304298502: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB6304298502: Lucro=R$ 4.27, Frete=R$ 7.75, Imposto=R$ 4.89
[MLPriceService] [BATCH-1777314728050] [4/10] ✅ Sucesso: MLB6304298502 | Lucro: R$ 4.27 | Frete: R$ 7.75 | Taxa: R$ 4.89 (89ms)
[MLPriceService] [BATCH-1777314728050] [5/10] 🔄 Processando item: MLB4447723185
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4447723185, Preço=119.9, Custo=72, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Kit Racco Sabonete Íntimo 3x210ml Ph Equilibrado
[MLPriceService] Final Shipping Cost for MLB4447723185: 14.35
[MLPriceService] ✅ Cálculo finalizado para MLB4447723185: Lucro=R$ 8.37, Frete=R$ 14.35, Imposto=R$ 8.39
[MLPriceService] [BATCH-1777314728050] [5/10] ✅ Sucesso: MLB4447723185 | Lucro: R$ 8.37 | Frete: R$ 14.35 | Taxa: R$ 8.39 (96ms)
[MLPriceService] [BATCH-1777314728050] [6/10] 🔄 Processando item: MLB4198588469
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4198588469, Preço=78.9, Custo=30.4, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264880, TaxRate=7, Title=Limpeza E Hidratação Pele Oleosa Kit Phállebeauty
[MLPriceService] Final Shipping Cost for MLB4198588469: 7.85
[MLPriceService] ✅ Cálculo finalizado para MLB4198588469: Lucro=R$ 25.66, Frete=R$ 7.85, Imposto=R$ 5.52
[MLPriceService] [BATCH-1777314728050] [6/10] ✅ Sucesso: MLB4198588469 | Lucro: R$ 25.66 | Frete: R$ 7.85 | Taxa: R$ 5.52 (110ms)
[MLPriceService] [BATCH-1777314728050] [7/10] 🔄 Processando item: MLB5780109062
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5780109062, Preço=21.21, Custo=6.7, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Gloss Labial Volume Rosé Phallebeauty Ácido Hialurônico Rose
[MLPriceService] Final Shipping Cost for MLB5780109062: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5780109062: Lucro=R$ 3.72, Frete=R$ 6.55, Imposto=R$ 1.48
[MLPriceService] [BATCH-1777314728050] [7/10] ✅ Sucesso: MLB5780109062 | Lucro: R$ 3.72 | Frete: R$ 6.55 | Taxa: R$ 1.48 (90ms)
[MLPriceService] [BATCH-1777314728050] [8/10] 🔄 Processando item: MLB4014544133
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4014544133, Preço=89.99, Custo=48, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB429549, TaxRate=7, Title=Kit 3 Gel Beijável Hidratante Phallebeauty -momentos Íntimos Morango Com Creme
[MLPriceService] Final Shipping Cost for MLB4014544133: 13.85
[MLPriceService] ✅ Cálculo finalizado para MLB4014544133: Lucro=R$ 10.59, Frete=R$ 13.85, Imposto=R$ 6.3
[MLPriceService] [BATCH-1777314728050] [8/10] ✅ Sucesso: MLB4014544133 | Lucro: R$ 10.59 | Frete: R$ 13.85 | Taxa: R$ 6.3 (100ms)
[MLPriceService] [BATCH-1777314728050] [9/10] 🔄 Processando item: MLB4028284141
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4028284141, Preço=19.9, Custo=7, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB4964, TaxRate=7, Title=Sutiã Adesivo Fita Boob Up Levanta Seios Invisível Envio Já Bege Liso Unico
[MLPriceService] Final Shipping Cost for MLB4028284141: 6.75
[MLPriceService] ✅ Cálculo finalizado para MLB4028284141: Lucro=R$ 1.97, Frete=R$ 6.75, Imposto=R$ 1.39
[MLPriceService] [BATCH-1777314728050] [9/10] ✅ Sucesso: MLB4028284141 | Lucro: R$ 1.97 | Frete: R$ 6.75 | Taxa: R$ 1.39 (98ms)
[MLPriceService] [BATCH-1777314728050] [10/10] 🔄 Processando item: MLB6203256092
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6203256092, Preço=130.9, Custo=79, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264880, TaxRate=7, Title=Conjunto Racco Depilação + Hidratação Aloe Vera
[MLPriceService] Final Shipping Cost for MLB6203256092: 17.65
[MLPriceService] ✅ Cálculo finalizado para MLB6203256092: Lucro=R$ 9.38, Frete=R$ 17.65, Imposto=R$ 9.16
[MLPriceService] [BATCH-1777314728050] [10/10] ✅ Sucesso: MLB6203256092 | Lucro: R$ 9.38 | Frete: R$ 17.65 | Taxa: R$ 9.16 (91ms)
[MLPriceService] [BATCH-1777314728050] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314728050] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314729142] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314729142] [1/10] 🔄 Processando item: MLB4014688653
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4014688653, Preço=19.99, Custo=8.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29871, TaxRate=7, Title=Pó Solto Translúcido Phallebeauty Acabamento Aveludado - 10g Translúcido
[MLPriceService] Final Shipping Cost for MLB4014688653: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4014688653: Lucro=R$ 0.94, Frete=R$ 6.55, Imposto=R$ 1.4
[MLPriceService] [BATCH-1777314729142] [1/10] ✅ Sucesso: MLB4014688653 | Lucro: R$ 0.94 | Frete: R$ 6.55 | Taxa: R$ 1.4 (92ms)
[MLPriceService] [BATCH-1777314729142] [2/10] 🔄 Processando item: MLB6203060948
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6203060948, Preço=130.9, Custo=79, Extra=0, ForcedTax=7
❌ [WORKER] Falha no job de performance 1892: Request failed with status code 500
[WORKER] Processando Lote de Performance (31 itens) para f2260425-929d-46b0-9e07-579d266a302f
[MLPriceService] 📊 Dados base: Category=MLB264880, TaxRate=7, Title=Kit Depeeling Racco + Aloe Vera Sos Vegano Para Pele
[MLPriceService] Final Shipping Cost for MLB6203060948: 17.65
[MLPriceService] ✅ Cálculo finalizado para MLB6203060948: Lucro=R$ 9.38, Frete=R$ 17.65, Imposto=R$ 9.16
[MLPriceService] [BATCH-1777314729142] [2/10] ✅ Sucesso: MLB6203060948 | Lucro: R$ 9.38 | Frete: R$ 17.65 | Taxa: R$ 9.16 (96ms)
[MLPriceService] [BATCH-1777314729142] [3/10] 🔄 Processando item: MLB5331242366
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5331242366, Preço=69.9, Custo=32, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB429549, TaxRate=7, Title=Kit 2 Gel Lubrificante Hidratante Beijável Phallebeauty 180g Morango Com Creme
[MLPriceService] Final Shipping Cost for MLB5331242366: 7.95
[MLPriceService] ✅ Cálculo finalizado para MLB5331242366: Lucro=R$ 16.32, Frete=R$ 7.95, Imposto=R$ 4.89
[MLPriceService] [BATCH-1777314729142] [3/10] ✅ Sucesso: MLB5331242366 | Lucro: R$ 16.32 | Frete: R$ 7.95 | Taxa: R$ 4.89 (96ms)
[MLPriceService] [BATCH-1777314729142] [4/10] 🔄 Processando item: MLB5331228810
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5331228810, Preço=69.9, Custo=32, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB429549, TaxRate=7, Title=Kit 2 Gel Hidratante Beijável Morango Com Creme Phallebeauty Morango Com Creme
[MLPriceService] Final Shipping Cost for MLB5331228810: 7.95
[MLPriceService] ✅ Cálculo finalizado para MLB5331228810: Lucro=R$ 16.32, Frete=R$ 7.95, Imposto=R$ 4.89
[MLPriceService] [BATCH-1777314729142] [4/10] ✅ Sucesso: MLB5331228810 | Lucro: R$ 16.32 | Frete: R$ 7.95 | Taxa: R$ 4.89 (92ms)
[MLPriceService] [BATCH-1777314729142] [5/10] 🔄 Processando item: MLB4014541001
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4014541001, Preço=69.9, Custo=32, Extra=0, ForcedTax=7
[RobotPerformance] 🔍 Processando lote de 31 itens para f2260425-929d-46b0-9e07-579d266a302f...
[MLPriceService] 📊 Dados base: Category=MLB429549, TaxRate=7, Title=Gel Hidratante Lubrificante Beijável Phallebeauty 2 Unidades Morango Com Creme
[MLPriceService] Final Shipping Cost for MLB4014541001: 7.95
[MLPriceService] ✅ Cálculo finalizado para MLB4014541001: Lucro=R$ 16.32, Frete=R$ 7.95, Imposto=R$ 4.89
[MLPriceService] [BATCH-1777314729142] [5/10] ✅ Sucesso: MLB4014541001 | Lucro: R$ 16.32 | Frete: R$ 7.95 | Taxa: R$ 4.89 (95ms)
[MLPriceService] [BATCH-1777314729142] [6/10] 🔄 Processando item: MLB4014556575
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4014556575, Preço=89.99, Custo=48, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB429549, TaxRate=7, Title=Gel Hidratante Íntimo Beijavel Phallebeauty - 3 Unidades Morango Com Creme
[MLPriceService] Final Shipping Cost for MLB4014556575: 14.15
[MLPriceService] ✅ Cálculo finalizado para MLB4014556575: Lucro=R$ 10.29, Frete=R$ 14.15, Imposto=R$ 6.3
[MLPriceService] [BATCH-1777314729142] [6/10] ✅ Sucesso: MLB4014556575 | Lucro: R$ 10.29 | Frete: R$ 14.15 | Taxa: R$ 6.3 (99ms)
[MLPriceService] [BATCH-1777314729142] [7/10] 🔄 Processando item: MLB4014627327
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4014627327, Preço=89.99, Custo=48, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB429549, TaxRate=7, Title=Kit 3 Gel Lubrificante Beijavel Hidratante Phallebeauty 180g Morango Com Creme
[MLPriceService] Final Shipping Cost for MLB4014627327: 13.85
[MLPriceService] ✅ Cálculo finalizado para MLB4014627327: Lucro=R$ 10.59, Frete=R$ 13.85, Imposto=R$ 6.3
[MLPriceService] [BATCH-1777314729142] [7/10] ✅ Sucesso: MLB4014627327 | Lucro: R$ 10.59 | Frete: R$ 13.85 | Taxa: R$ 6.3 (87ms)
[MLPriceService] [BATCH-1777314729142] [8/10] 🔄 Processando item: MLB6480917366
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6480917366, Preço=25.9, Custo=8.9, Extra=0, ForcedTax=7
❌ [WORKER] Falha no job de performance 1893: Request failed with status code 500
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Água Termal Antioleosidade Phállebeauty 190ml Pele Saudável Todo Tipo De Pele
[MLPriceService] Final Shipping Cost for MLB6480917366: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB6480917366: Lucro=R$ 5.53, Frete=R$ 6.55, Imposto=R$ 1.81
[MLPriceService] [BATCH-1777314729142] [8/10] ✅ Sucesso: MLB6480917366 | Lucro: R$ 5.53 | Frete: R$ 6.55 | Taxa: R$ 1.81 (93ms)
[MLPriceService] [BATCH-1777314729142] [9/10] 🔄 Processando item: MLB5330143770
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5330143770, Preço=380.75, Custo=220.8, Extra=0, ForcedTax=7
[WORKER] Processando Lote de Performance (31 itens) para f2260425-929d-46b0-9e07-579d266a302f
[MLPriceService] 📊 Dados base: Category=MLB456936, TaxRate=7, Title=Caixa 24 Unidade Rímel Incolor Ruby Rose Cílios Sombrancelha Incolor
[MLPriceService] Final Shipping Cost for MLB5330143770: 23.65
[MLPriceService] ✅ Cálculo finalizado para MLB5330143770: Lucro=R$ 60.15, Frete=R$ 23.65, Imposto=R$ 26.65
[MLPriceService] [BATCH-1777314729142] [9/10] ✅ Sucesso: MLB5330143770 | Lucro: R$ 60.15 | Frete: R$ 23.65 | Taxa: R$ 26.65 (93ms)
[MLPriceService] [BATCH-1777314729142] [10/10] 🔄 Processando item: MLB4198537193
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4198537193, Preço=59.9, Custo=32, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264880, TaxRate=7, Title=Kit Facial Phállebeauty Antiacne Vegano 4 Itens - Promoção
[MLPriceService] Final Shipping Cost for MLB4198537193: 7.95
[MLPriceService] ✅ Cálculo finalizado para MLB4198537193: Lucro=R$ 8.57, Frete=R$ 7.95, Imposto=R$ 4.19
[MLPriceService] [BATCH-1777314729142] [10/10] ✅ Sucesso: MLB4198537193 | Lucro: R$ 8.57 | Frete: R$ 7.95 | Taxa: R$ 4.19 (109ms)
[MLPriceService] [BATCH-1777314729142] 💾 Salvando resultados no banco de dados...
[RobotPerformance] 🔍 Processando lote de 31 itens para f2260425-929d-46b0-9e07-579d266a302f...
[MLPriceService] [BATCH-1777314729142] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314730225] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314730225] [1/10] 🔄 Processando item: MLB4132114531
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4132114531, Preço=25.9, Custo=11.31, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Antitranspirante Racco Creme Unissex 60g Para Pele Sensível Unissex
[MLPriceService] Final Shipping Cost for MLB4132114531: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4132114531: Lucro=R$ 2.6, Frete=R$ 6.55, Imposto=R$ 1.81
[MLPriceService] [BATCH-1777314730225] [1/10] ✅ Sucesso: MLB4132114531 | Lucro: R$ 2.6 | Frete: R$ 6.55 | Taxa: R$ 1.81 (109ms)
[MLPriceService] [BATCH-1777314730225] [2/10] 🔄 Processando item: MLB5383498988
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5383498988, Preço=189.9, Custo=92, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB32135, TaxRate=7, Title=Kit 2 Mousse Depilatório Racco 150ml Original Sem Odor -novo Todo Tipo De Pele
[MLPriceService] Final Shipping Cost for MLB5383498988: 6.5
[MLPriceService] ✅ Cálculo finalizado para MLB5383498988: Lucro=R$ 57.22, Frete=R$ 6.5, Imposto=R$ 13.29
[MLPriceService] [BATCH-1777314730225] [2/10] ✅ Sucesso: MLB5383498988 | Lucro: R$ 57.22 | Frete: R$ 6.5 | Taxa: R$ 13.29 (98ms)
[MLPriceService] [BATCH-1777314730225] [3/10] 🔄 Processando item: MLB4198434885
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4198434885, Preço=59.9, Custo=32, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264880, TaxRate=7, Title=Kit Skin Care Completo Limpeza Pele Oleosa Phallebeauty
[MLPriceService] Final Shipping Cost for MLB4198434885: 7.95
[MLPriceService] ✅ Cálculo finalizado para MLB4198434885: Lucro=R$ 8.57, Frete=R$ 7.95, Imposto=R$ 4.19
[MLPriceService] [BATCH-1777314730225] [3/10] ✅ Sucesso: MLB4198434885 | Lucro: R$ 8.57 | Frete: R$ 7.95 | Taxa: R$ 4.19 (88ms)
[MLPriceService] [BATCH-1777314730225] [4/10] 🔄 Processando item: MLB5709759018
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5709759018, Preço=22.9, Custo=8.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Spray Facial Remineralizante Phállebeauty 190ml Todo Tipo De Pele Dia/noite
[MLPriceService] Final Shipping Cost for MLB5709759018: 6.65
[MLPriceService] ✅ Cálculo finalizado para MLB5709759018: Lucro=R$ 3, Frete=R$ 6.65, Imposto=R$ 1.6
[MLPriceService] [BATCH-1777314730225] [4/10] ✅ Sucesso: MLB5709759018 | Lucro: R$ 3 | Frete: R$ 6.65 | Taxa: R$ 1.6 (95ms)
[MLPriceService] [BATCH-1777314730225] [5/10] 🔄 Processando item: MLB4128911423
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4128911423, Preço=66.4, Custo=20, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Perfume Íntimo Racco Masculino 100ml Jato Seco Desconto Suave Refrescante
[MLPriceService] Final Shipping Cost for MLB4128911423: 39.9
[MLPriceService] ✅ Cálculo finalizado para MLB4128911423: Lucro=R$ -7.45, Frete=R$ 39.9, Imposto=R$ 4.65
[MLPriceService] [BATCH-1777314730225] [5/10] ✅ Sucesso: MLB4128911423 | Lucro: R$ -7.45 | Frete: R$ 39.9 | Taxa: R$ 4.65 (88ms)
[MLPriceService] [BATCH-1777314730225] [6/10] 🔄 Processando item: MLB4028194963
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4028194963, Preço=19.9, Custo=7, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB4964, TaxRate=7, Title=Fita Adesiva Sustentação Seios Decote Sem Costura Boob Up Bege Liso Unico
[MLPriceService] Final Shipping Cost for MLB4028194963: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4028194963: Lucro=R$ 2.17, Frete=R$ 6.55, Imposto=R$ 1.39
[MLPriceService] [BATCH-1777314730225] [6/10] ✅ Sucesso: MLB4028194963 | Lucro: R$ 2.17 | Frete: R$ 6.55 | Taxa: R$ 1.39 (92ms)
[MLPriceService] [BATCH-1777314730225] [7/10] 🔄 Processando item: MLB5346760608
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5346760608, Preço=29.99, Custo=14, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB4964, TaxRate=7, Title=Kit 2 Fita Sutiã Levanta Seios Pele 5m Boob Up Antialérgico Bege Liso Unico
[MLPriceService] Final Shipping Cost for MLB5346760608: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5346760608: Lucro=R$ 3.14, Frete=R$ 6.55, Imposto=R$ 2.1
[MLPriceService] [BATCH-1777314730225] [7/10] ✅ Sucesso: MLB5346760608 | Lucro: R$ 3.14 | Frete: R$ 6.55 | Taxa: R$ 2.1 (92ms)
[MLPriceService] [BATCH-1777314730225] [8/10] 🔄 Processando item: MLB4028352195
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4028352195, Preço=29.99, Custo=14, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB4964, TaxRate=7, Title=Fita Adesiva Sutiã Invisível Kit 2 Rolos Boob Up 5m Promoção Bege Liso Unico
[MLPriceService] Final Shipping Cost for MLB4028352195: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4028352195: Lucro=R$ 3.14, Frete=R$ 6.55, Imposto=R$ 2.1
[MLPriceService] [BATCH-1777314730225] [8/10] ✅ Sucesso: MLB4028352195 | Lucro: R$ 3.14 | Frete: R$ 6.55 | Taxa: R$ 2.1 (102ms)
[MLPriceService] [BATCH-1777314730225] [9/10] 🔄 Processando item: MLB4028260321
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4028260321, Preço=29.99, Custo=14, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB4964, TaxRate=7, Title=Kit 2 Sutiã Adesivo Fita Boob Up Pele Invisível 5m Envio Já Bege Liso Unico
[MLPriceService] Final Shipping Cost for MLB4028260321: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4028260321: Lucro=R$ 3.14, Frete=R$ 6.55, Imposto=R$ 2.1
[MLPriceService] [BATCH-1777314730225] [9/10] ✅ Sucesso: MLB4028260321 | Lucro: R$ 3.14 | Frete: R$ 6.55 | Taxa: R$ 2.1 (95ms)
[MLPriceService] [BATCH-1777314730225] [10/10] 🔄 Processando item: MLB5784226920
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5784226920, Preço=19, Custo=6.7, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Gloss Big Mouth Phállebeauty Rosa Claro Volume Natural
[MLPriceService] Final Shipping Cost for MLB5784226920: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5784226920: Lucro=R$ 1.95, Frete=R$ 6.55, Imposto=R$ 1.33
[MLPriceService] [BATCH-1777314730225] [10/10] ✅ Sucesso: MLB5784226920 | Lucro: R$ 1.95 | Frete: R$ 6.55 | Taxa: R$ 1.33 (92ms)
[MLPriceService] [BATCH-1777314730225] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314730225] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314731296] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314731296] [1/10] 🔄 Processando item: MLB5784215992
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5784215992, Preço=19, Custo=6.7, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Brilho Labial Big Mouth Com Ácido Hialurônico Original
[MLPriceService] Final Shipping Cost for MLB5784215992: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5784215992: Lucro=R$ 1.95, Frete=R$ 6.55, Imposto=R$ 1.33
[MLPriceService] [BATCH-1777314731296] [1/10] ✅ Sucesso: MLB5784215992 | Lucro: R$ 1.95 | Frete: R$ 6.55 | Taxa: R$ 1.33 (99ms)
[MLPriceService] [BATCH-1777314731296] [2/10] 🔄 Processando item: MLB4245494225
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4245494225, Preço=19, Custo=6.7, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Gloss Labial Big Mouth Phállebeauty Hidratação Rosado Rosa-claro
[MLPriceService] Final Shipping Cost for MLB4245494225: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4245494225: Lucro=R$ 1.95, Frete=R$ 6.55, Imposto=R$ 1.33
[MLPriceService] [BATCH-1777314731296] [2/10] ✅ Sucesso: MLB4245494225 | Lucro: R$ 1.95 | Frete: R$ 6.55 | Taxa: R$ 1.33 (86ms)
[MLPriceService] [BATCH-1777314731296] [3/10] 🔄 Processando item: MLB5841050736
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5841050736, Preço=279.9, Custo=143.43, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB32135, TaxRate=7, Title=Mousse Para Depilar Racco Kit 3 Un. Promoção Black Friday Todo Tipo De Pele
[MLPriceService] Final Shipping Cost for MLB5841050736: 42.9
[MLPriceService] ✅ Cálculo finalizado para MLB5841050736: Lucro=R$ 43.19, Frete=R$ 42.9, Imposto=R$ 19.59
[MLPriceService] [BATCH-1777314731296] [3/10] ✅ Sucesso: MLB5841050736 | Lucro: R$ 43.19 | Frete: R$ 42.9 | Taxa: R$ 19.59 (89ms)
[MLPriceService] [BATCH-1777314731296] [4/10] 🔄 Processando item: MLB5324323336
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5324323336, Preço=44.9, Custo=24.6, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Sabonete Líquido Íntimos Procto Racco Cuidado Especial Anal
[MLPriceService] Final Shipping Cost for MLB5324323336: 6.65
[MLPriceService] ✅ Cálculo finalizado para MLB5324323336: Lucro=R$ 4.22, Frete=R$ 6.65, Imposto=R$ 3.14
[MLPriceService] [BATCH-1777314731296] [4/10] ✅ Sucesso: MLB5324323336 | Lucro: R$ 4.22 | Frete: R$ 6.65 | Taxa: R$ 3.14 (87ms)
[MLPriceService] [BATCH-1777314731296] [5/10] 🔄 Processando item: MLB4013013811
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013013811, Preço=74.9, Custo=45, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Gloss Labial Sarah Beauty - Kit 6 Cores + Frete Rápido Prata - Cereja-nude - Rosa - Rosa Claro- Rosa Escuro
[MLPriceService] Final Shipping Cost for MLB4013013811: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB4013013811: Lucro=R$ 7.17, Frete=R$ 7.75, Imposto=R$ 5.24
[MLPriceService] [BATCH-1777314731296] [5/10] ✅ Sucesso: MLB4013013811 | Lucro: R$ 7.17 | Frete: R$ 7.75 | Taxa: R$ 5.24 (90ms)
[MLPriceService] [BATCH-1777314731296] [6/10] 🔄 Processando item: MLB5331266404
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5331266404, Preço=19.99, Custo=8.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29871, TaxRate=7, Title=Pó Solto Facial Translúcido Phallebeauty Textura Ultrafina Translúcido
[MLPriceService] Final Shipping Cost for MLB5331266404: 6.75
[MLPriceService] ✅ Cálculo finalizado para MLB5331266404: Lucro=R$ 0.74, Frete=R$ 6.75, Imposto=R$ 1.4
[MLPriceService] [BATCH-1777314731296] [6/10] ✅ Sucesso: MLB5331266404 | Lucro: R$ 0.74 | Frete: R$ 6.75 | Taxa: R$ 1.4 (88ms)
[MLPriceService] [BATCH-1777314731296] [7/10] 🔄 Processando item: MLB5302008430
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5302008430, Preço=32.9, Custo=15, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Kit 2 Gloss Labial Sarah's Beauty - Rosa E Prata Gloss Labia Rosa Claro E Prata
[MLPriceService] Final Shipping Cost for MLB5302008430: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5302008430: Lucro=R$ 4.77, Frete=R$ 6.55, Imposto=R$ 2.3
[MLPriceService] [BATCH-1777314731296] [7/10] ✅ Sucesso: MLB5302008430 | Lucro: R$ 4.77 | Frete: R$ 6.55 | Taxa: R$ 2.3 (87ms)
[MLPriceService] [BATCH-1777314731296] [8/10] 🔄 Processando item: MLB5841038052
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5841038052, Preço=279.9, Custo=143.43, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB32135, TaxRate=7, Title=Black Friday Kit 3 Mousse Racco Depeeling Pele Lisinha Todo Tipo De Pele
[MLPriceService] Final Shipping Cost for MLB5841038052: 44.9
[MLPriceService] ✅ Cálculo finalizado para MLB5841038052: Lucro=R$ 41.19, Frete=R$ 44.9, Imposto=R$ 19.59
[MLPriceService] [BATCH-1777314731296] [8/10] ✅ Sucesso: MLB5841038052 | Lucro: R$ 41.19 | Frete: R$ 44.9 | Taxa: R$ 19.59 (85ms)
[MLPriceService] [BATCH-1777314731296] [9/10] 🔄 Processando item: MLB3383746401
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3383746401, Preço=78.9, Custo=47.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB32135, TaxRate=7, Title=Mousse Depilatório Racco Spray Para Tirar Pelos
[MLPriceService] Final Shipping Cost for MLB3383746401: 3
[MLPriceService] ✅ Cálculo finalizado para MLB3383746401: Lucro=R$ 11.43, Frete=R$ 3, Imposto=R$ 5.52
[MLPriceService] [BATCH-1777314731296] [9/10] ✅ Sucesso: MLB3383746401 | Lucro: R$ 11.43 | Frete: R$ 3 | Taxa: R$ 5.52 (105ms)
[MLPriceService] [BATCH-1777314731296] [10/10] 🔄 Processando item: MLB5266597504
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5266597504, Preço=47.9, Custo=26, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Clareador De Virilha Desodorante Íntimos Tec Redutor De Pelo Suave E Refrescante
[MLPriceService] Final Shipping Cost for MLB5266597504: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5266597504: Lucro=R$ 5.29, Frete=R$ 6.55, Imposto=R$ 3.35
[MLPriceService] [BATCH-1777314731296] [10/10] ✅ Sucesso: MLB5266597504 | Lucro: R$ 5.29 | Frete: R$ 6.55 | Taxa: R$ 3.35 (94ms)
[MLPriceService] [BATCH-1777314731296] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314731296] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314732317] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314732317] [1/10] 🔄 Processando item: MLB5258778402
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5258778402, Preço=120.6, Custo=58, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB6284, TaxRate=7, Title=Perfume Amadeirado Masculino Racco Emoções Roberto Carlos 50ml
[MLPriceService] Final Shipping Cost for MLB5258778402: 16.45
[MLPriceService] ✅ Cálculo finalizado para MLB5258778402: Lucro=R$ 23.24, Frete=R$ 16.45, Imposto=R$ 8.44
[MLPriceService] [BATCH-1777314732317] [1/10] ✅ Sucesso: MLB5258778402 | Lucro: R$ 23.24 | Frete: R$ 16.45 | Taxa: R$ 8.44 (85ms)
[MLPriceService] [BATCH-1777314732317] [2/10] 🔄 Processando item: MLB5373627884
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5373627884, Preço=32.9, Custo=15, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Kit 2 Gloss Labial Sarahs Beauty Glos Nude Com Rosa Rosê Nude E Rosa Natural
[MLPriceService] Final Shipping Cost for MLB5373627884: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5373627884: Lucro=R$ 4.77, Frete=R$ 6.55, Imposto=R$ 2.3
[MLPriceService] [BATCH-1777314732317] [2/10] ✅ Sucesso: MLB5373627884 | Lucro: R$ 4.77 | Frete: R$ 6.55 | Taxa: R$ 2.3 (97ms)
[MLPriceService] [BATCH-1777314732317] [3/10] 🔄 Processando item: MLB3962324547
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3962324547, Preço=83.23, Custo=48, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Kit 4 Und Desodorante Anti Odor Regulateur Racco Bisnaga 60g Neutra
[MLPriceService] Final Shipping Cost for MLB3962324547: 12.35
[MLPriceService] ✅ Cálculo finalizado para MLB3962324547: Lucro=R$ 5.4, Frete=R$ 12.35, Imposto=R$ 5.83
[MLPriceService] [BATCH-1777314732317] [3/10] ✅ Sucesso: MLB3962324547 | Lucro: R$ 5.4 | Frete: R$ 12.35 | Taxa: R$ 5.83 (88ms)
[MLPriceService] [BATCH-1777314732317] [4/10] 🔄 Processando item: MLB5855841088
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5855841088, Preço=117.9, Custo=64.31, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Kit Íntimo Racco Black Friday Higiene E Hidratação 3 Itens
[MLPriceService] Final Shipping Cost for MLB5855841088: 15.45
[MLPriceService] ✅ Cálculo finalizado para MLB5855841088: Lucro=R$ 13.38, Frete=R$ 15.45, Imposto=R$ 8.25
[MLPriceService] [BATCH-1777314732317] [4/10] ✅ Sucesso: MLB5855841088 | Lucro: R$ 13.38 | Frete: R$ 15.45 | Taxa: R$ 8.25 (99ms)
[MLPriceService] [BATCH-1777314732317] [5/10] 🔄 Processando item: MLB5263878818
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5263878818, Preço=39.9, Custo=20.95, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Pomada Creme Relax Massagem Muscular I9life 150g Oferta Arnica
[MLPriceService] Final Shipping Cost for MLB5263878818: 6.65
[MLPriceService] ✅ Cálculo finalizado para MLB5263878818: Lucro=R$ 4.72, Frete=R$ 6.65, Imposto=R$ 2.79
[MLPriceService] [BATCH-1777314732317] [5/10] ✅ Sucesso: MLB5263878818 | Lucro: R$ 4.72 | Frete: R$ 6.65 | Taxa: R$ 2.79 (98ms)
[MLPriceService] [BATCH-1777314732317] [6/10] 🔄 Processando item: MLB4028208399
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4028208399, Preço=19.9, Custo=7, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB4964, TaxRate=7, Title=Sutiã Invisível Adesivo Fita Boob Up 5m Antialérgico Oferta Bege Liso Unico
[MLPriceService] Final Shipping Cost for MLB4028208399: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4028208399: Lucro=R$ 2.17, Frete=R$ 6.55, Imposto=R$ 1.39
[MLPriceService] [BATCH-1777314732317] [6/10] ✅ Sucesso: MLB4028208399 | Lucro: R$ 2.17 | Frete: R$ 6.55 | Taxa: R$ 1.39 (88ms)
[MLPriceService] [BATCH-1777314732317] [7/10] 🔄 Processando item: MLB5351040928
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5351040928, Preço=19.9, Custo=7.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Gloss Labial Rose Sarah's Beauty Alta Brilho E Cor Promoção Rosa-natural
[MLPriceService] Final Shipping Cost for MLB5351040928: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5351040928: Lucro=R$ 1.87, Frete=R$ 6.55, Imposto=R$ 1.39
[MLPriceService] [BATCH-1777314732317] [7/10] ✅ Sucesso: MLB5351040928 | Lucro: R$ 1.87 | Frete: R$ 6.55 | Taxa: R$ 1.39 (87ms)
[MLPriceService] [BATCH-1777314732317] [8/10] 🔄 Processando item: MLB5709789472
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5709789472, Preço=26.09, Custo=8.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Mousse Detox Phállebeauty Rosto Oleoso 150ml Todo Tipo De Pele Dia/noite
[MLPriceService] Final Shipping Cost for MLB5709789472: 6.75
[MLPriceService] ✅ Cálculo finalizado para MLB5709789472: Lucro=R$ 5.48, Frete=R$ 6.75, Imposto=R$ 1.83
[MLPriceService] [BATCH-1777314732317] [8/10] ✅ Sucesso: MLB5709789472 | Lucro: R$ 5.48 | Frete: R$ 6.75 | Taxa: R$ 1.83 (87ms)
[MLPriceService] [BATCH-1777314732317] [9/10] 🔄 Processando item: MLB5715923804
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5715923804, Preço=19, Custo=6.8, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Sérum Facial Antioleosidade Skin Perfect 30ml Phállebeauty Oleosa Dia/noite
[MLPriceService] Final Shipping Cost for MLB5715923804: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5715923804: Lucro=R$ 2.04, Frete=R$ 6.55, Imposto=R$ 1.33
[MLPriceService] [BATCH-1777314732317] [9/10] ✅ Sucesso: MLB5715923804 | Lucro: R$ 2.04 | Frete: R$ 6.55 | Taxa: R$ 1.33 (90ms)
[MLPriceService] [BATCH-1777314732317] [10/10] 🔄 Processando item: MLB2150298696
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB2150298696, Preço=78.99, Custo=46.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Desodorante Intimo Feminino Racco Spray Jato Seco, Kit 2 Uni Talco
[MLPriceService] Final Shipping Cost for MLB2150298696: 3
[MLPriceService] ✅ Cálculo finalizado para MLB2150298696: Lucro=R$ 12.5, Frete=R$ 3, Imposto=R$ 5.53
[MLPriceService] [BATCH-1777314732317] [10/10] ✅ Sucesso: MLB2150298696 | Lucro: R$ 12.5 | Frete: R$ 3 | Taxa: R$ 5.53 (92ms)
[MLPriceService] [BATCH-1777314732317] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314732317] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314733369] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314733369] [1/10] 🔄 Processando item: MLB2150234596
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB2150234596, Preço=44.45, Custo=23.35, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Desodorante Spray Jato Seco Intimos Racco (1015) Perfume
[MLPriceService] Final Shipping Cost for MLB2150234596: 2
[MLPriceService] ✅ Cálculo finalizado para MLB2150234596: Lucro=R$ 9.77, Frete=R$ 2, Imposto=R$ 3.11
[MLPriceService] [BATCH-1777314733369] [1/10] ✅ Sucesso: MLB2150234596 | Lucro: R$ 9.77 | Frete: R$ 2 | Taxa: R$ 3.11 (105ms)
[MLPriceService] [BATCH-1777314733369] [2/10] 🔄 Processando item: MLB3387212027
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3387212027, Preço=78.9, Custo=47.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB32135, TaxRate=7, Title=Mousse Spray Depilatório Racco Depeeling 150ml Corpo Fácil Aplicação
[MLPriceService] Final Shipping Cost for MLB3387212027: 3
[MLPriceService] ✅ Cálculo finalizado para MLB3387212027: Lucro=R$ 11.43, Frete=R$ 3, Imposto=R$ 5.52
[MLPriceService] [BATCH-1777314733369] [2/10] ✅ Sucesso: MLB3387212027 | Lucro: R$ 11.43 | Frete: R$ 3 | Taxa: R$ 5.52 (92ms)
[MLPriceService] [BATCH-1777314733369] [3/10] 🔄 Processando item: MLB2893270395
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB2893270395, Preço=74.58, Custo=46.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Kit 2 Perfume Intimo Racco Spray Jato Seco Super Promoção Parfum
[MLPriceService] Final Shipping Cost for MLB2893270395: 3
[MLPriceService] ✅ Cálculo finalizado para MLB2893270395: Lucro=R$ 9.02, Frete=R$ 3, Imposto=R$ 5.22
[MLPriceService] [BATCH-1777314733369] [3/10] ✅ Sucesso: MLB2893270395 | Lucro: R$ 9.02 | Frete: R$ 3 | Taxa: R$ 5.22 (88ms)
[MLPriceService] [BATCH-1777314733369] [4/10] 🔄 Processando item: MLB5324337160
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5324337160, Preço=44.9, Custo=24.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Sabonete Líquido Íntimos Procto Racco  Limpeza, Hidratação
[MLPriceService] Final Shipping Cost for MLB5324337160: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5324337160: Lucro=R$ 4.02, Frete=R$ 6.55, Imposto=R$ 3.14
[MLPriceService] [BATCH-1777314733369] [4/10] ✅ Sucesso: MLB5324337160 | Lucro: R$ 4.02 | Frete: R$ 6.55 | Taxa: R$ 3.14 (90ms)
[MLPriceService] [BATCH-1777314733369] [5/10] 🔄 Processando item: MLB4506932561
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4506932561, Preço=24.99, Custo=9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB200339, TaxRate=7, Title=Mousse Micelar Antioleosidade Phállebeauty Rosa Mosqueta
[MLPriceService] Final Shipping Cost for MLB4506932561: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4506932561: Lucro=R$ 4.69, Frete=R$ 6.55, Imposto=R$ 1.75
[MLPriceService] [BATCH-1777314733369] [5/10] ✅ Sucesso: MLB4506932561 | Lucro: R$ 4.69 | Frete: R$ 6.55 | Taxa: R$ 1.75 (89ms)
[MLPriceService] [BATCH-1777314733369] [6/10] 🔄 Processando item: MLB4637237807
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4637237807, Preço=59.9, Custo=34.52, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Óleo Relaxante Pernas Multi Aloe Racco 100ml Mentolada
[MLPriceService] Final Shipping Cost for MLB4637237807: 7.95
[MLPriceService] ✅ Cálculo finalizado para MLB4637237807: Lucro=R$ 6.05, Frete=R$ 7.95, Imposto=R$ 4.19
[MLPriceService] [BATCH-1777314733369] [6/10] ✅ Sucesso: MLB4637237807 | Lucro: R$ 6.05 | Frete: R$ 7.95 | Taxa: R$ 4.19 (88ms)
[MLPriceService] [BATCH-1777314733369] [7/10] 🔄 Processando item: MLB4637213459
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4637213459, Preço=59.9, Custo=34.52, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Óleo Para Pernas Cansadas Racco Defatigant 100ml Mentolada
[MLPriceService] Final Shipping Cost for MLB4637213459: 7.95
[MLPriceService] ✅ Cálculo finalizado para MLB4637213459: Lucro=R$ 6.05, Frete=R$ 7.95, Imposto=R$ 4.19
[MLPriceService] [BATCH-1777314733369] [7/10] ✅ Sucesso: MLB4637213459 | Lucro: R$ 6.05 | Frete: R$ 7.95 | Taxa: R$ 4.19 (87ms)
[MLPriceService] [BATCH-1777314733369] [8/10] 🔄 Processando item: MLB4637213521
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4637213521, Preço=59.9, Custo=34.52, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Óleo Hidratação Refrescante Relaxante Pés Pernas Racco Mentolada
[MLPriceService] Final Shipping Cost for MLB4637213521: 44.9
[MLPriceService] ✅ Cálculo finalizado para MLB4637213521: Lucro=R$ -30.9, Frete=R$ 44.9, Imposto=R$ 4.19
[MLPriceService] [BATCH-1777314733369] [8/10] ✅ Sucesso: MLB4637213521 | Lucro: R$ -30.9 | Frete: R$ 44.9 | Taxa: R$ 4.19 (112ms)
[MLPriceService] [BATCH-1777314733369] [9/10] 🔄 Processando item: MLB4128810607
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4128810607, Preço=78.9, Custo=40, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Kit 2 Desodorantes Íntimos Racco For Men 100ml Sem Álcool Suave Refrescante
[MLPriceService] Final Shipping Cost for MLB4128810607: 3
[MLPriceService] ✅ Cálculo finalizado para MLB4128810607: Lucro=R$ 19.33, Frete=R$ 3, Imposto=R$ 5.52
[MLPriceService] [BATCH-1777314733369] [9/10] ✅ Sucesso: MLB4128810607 | Lucro: R$ 19.33 | Frete: R$ 3 | Taxa: R$ 5.52 (96ms)
[MLPriceService] [BATCH-1777314733369] [10/10] 🔄 Processando item: MLB3989077883
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3989077883, Preço=32.9, Custo=15, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Kit Gloss Labial Hidratante  Longa Duração E À Prova D'água Rosa Claro E Prata
[MLPriceService] Final Shipping Cost for MLB3989077883: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB3989077883: Lucro=R$ 4.77, Frete=R$ 6.55, Imposto=R$ 2.3
[MLPriceService] [BATCH-1777314733369] [10/10] ✅ Sucesso: MLB3989077883 | Lucro: R$ 4.77 | Frete: R$ 6.55 | Taxa: R$ 2.3 (86ms)
[MLPriceService] [BATCH-1777314733369] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314733369] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314734424] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314734424] [1/10] 🔄 Processando item: MLB4013776509
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013776509, Preço=58.01, Custo=36, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB456936, TaxRate=7, Title=Kit 3 Rímel Incolor Ruby Rose Fortalece Cílios Sobrancelhas Incolor
[MLPriceService] Final Shipping Cost for MLB4013776509: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB4013776509: Lucro=R$ 2.66, Frete=R$ 7.75, Imposto=R$ 4.06
[MLPriceService] [BATCH-1777314734424] [1/10] ✅ Sucesso: MLB4013776509 | Lucro: R$ 2.66 | Frete: R$ 7.75 | Taxa: R$ 4.06 (158ms)
[MLPriceService] [BATCH-1777314734424] [2/10] 🔄 Processando item: MLB5266679450
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5266679450, Preço=47.9, Custo=26, Extra=0, ForcedTax=7
[WORKER] Processando Lote de Performance (31 itens) para f2260425-929d-46b0-9e07-579d266a302f
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Perfume Íntimo Clareador Spray 50ml Racco Feminino Suave E Refrescante
[MLPriceService] Final Shipping Cost for MLB5266679450: 39.9
[MLPriceService] ✅ Cálculo finalizado para MLB5266679450: Lucro=R$ -28.06, Frete=R$ 39.9, Imposto=R$ 3.35
[MLPriceService] [BATCH-1777314734424] [2/10] ✅ Sucesso: MLB5266679450 | Lucro: R$ -28.06 | Frete: R$ 39.9 | Taxa: R$ 3.35 (90ms)
[MLPriceService] [BATCH-1777314734424] [3/10] 🔄 Processando item: MLB5333653924
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5333653924, Preço=28.03, Custo=13, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Gel Hidratante Beijavel Termoativo Babasoul Sexy - 280ml Frutas Vermelhas
[MLPriceService] Final Shipping Cost for MLB5333653924: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5333653924: Lucro=R$ 3.16, Frete=R$ 6.55, Imposto=R$ 1.96
[MLPriceService] [BATCH-1777314734424] [3/10] ✅ Sucesso: MLB5333653924 | Lucro: R$ 3.16 | Frete: R$ 6.55 | Taxa: R$ 1.96 (100ms)
[MLPriceService] [BATCH-1777314734424] [4/10] 🔄 Processando item: MLB5333602710
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5333602710, Preço=28.03, Custo=13, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Gel Beijavel Babasoul Sexy Hidratante E Lubrificante - 280ml Frutas Vermelhas
[MLPriceService] Final Shipping Cost for MLB5333602710: 6.65
[MLPriceService] ✅ Cálculo finalizado para MLB5333602710: Lucro=R$ 3.06, Frete=R$ 6.65, Imposto=R$ 1.96
[MLPriceService] [BATCH-1777314734424] [4/10] ✅ Sucesso: MLB5333602710 | Lucro: R$ 3.06 | Frete: R$ 6.65 | Taxa: R$ 1.96 (89ms)
[MLPriceService] [BATCH-1777314734424] [5/10] 🔄 Processando item: MLB5305097260
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5305097260, Preço=32.9, Custo=15, Extra=0, ForcedTax=7
[RobotPerformance] 🔍 Processando lote de 31 itens para f2260425-929d-46b0-9e07-579d266a302f...
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Gloss Labial Hidratante - Escolha 2 Cores - Sarah's Beauty
[MLPriceService] Final Shipping Cost for MLB5305097260: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5305097260: Lucro=R$ 4.77, Frete=R$ 6.55, Imposto=R$ 2.3
[MLPriceService] [BATCH-1777314734424] [5/10] ✅ Sucesso: MLB5305097260 | Lucro: R$ 4.77 | Frete: R$ 6.55 | Taxa: R$ 2.3 (88ms)
[MLPriceService] [BATCH-1777314734424] [6/10] 🔄 Processando item: MLB1983092763
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB1983092763, Preço=417.9, Custo=239.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB32135, TaxRate=7, Title=Kit 5 Mousse Depilatório Racco, Cai Sem Dor, Espuma 
[MLPriceService] Final Shipping Cost for MLB1983092763: 46.9
[MLPriceService] ✅ Cálculo finalizado para MLB1983092763: Lucro=R$ 55.88, Frete=R$ 46.9, Imposto=R$ 29.25
[MLPriceService] [BATCH-1777314734424] [6/10] ✅ Sucesso: MLB1983092763 | Lucro: R$ 55.88 | Frete: R$ 46.9 | Taxa: R$ 29.25 (104ms)
[MLPriceService] [BATCH-1777314734424] [7/10] 🔄 Processando item: MLB5259428952
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5259428952, Preço=119.9, Custo=58, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB6284, TaxRate=7, Title=Perfume Emoções Racco Masculino Roberto Carlos 50ml, Deo Colônia Perfeita Para Homens Sofisticados
[MLPriceService] Final Shipping Cost for MLB5259428952: 14.35
[MLPriceService] ✅ Cálculo finalizado para MLB5259428952: Lucro=R$ 24.77, Frete=R$ 14.35, Imposto=R$ 8.39
[MLPriceService] [BATCH-1777314734424] [7/10] ✅ Sucesso: MLB5259428952 | Lucro: R$ 24.77 | Frete: R$ 14.35 | Taxa: R$ 8.39 (90ms)
[MLPriceService] [BATCH-1777314734424] [8/10] 🔄 Processando item: MLB5715937246
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5715937246, Preço=19, Custo=6.8, Extra=0, ForcedTax=7
❌ [WORKER] Falha no job de performance 1895: Request failed with status code 500
[WORKER] Processando Lote de Performance (31 itens) para f2260425-929d-46b0-9e07-579d266a302f
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Sérum Phállebeauty Antioleosidade Pele Oleosa 30ml Oleosa Dia/noite
[MLPriceService] Final Shipping Cost for MLB5715937246: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5715937246: Lucro=R$ 2.04, Frete=R$ 6.55, Imposto=R$ 1.33
[MLPriceService] [BATCH-1777314734424] [8/10] ✅ Sucesso: MLB5715937246 | Lucro: R$ 2.04 | Frete: R$ 6.55 | Taxa: R$ 1.33 (97ms)
[MLPriceService] [BATCH-1777314734424] [9/10] 🔄 Processando item: MLB4013811041
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013811041, Preço=449.9, Custo=296.52, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB456936, TaxRate=7, Title=Rímel Gel Incolor P/ Cílios E Sombrancelha Caixa 24 Unidades Incolor
[MLPriceService] Final Shipping Cost for MLB4013811041: 23.65
[MLPriceService] ✅ Cálculo finalizado para MLB4013811041: Lucro=R$ 39.75, Frete=R$ 23.65, Imposto=R$ 31.49
[MLPriceService] [BATCH-1777314734424] [9/10] ✅ Sucesso: MLB4013811041 | Lucro: R$ 39.75 | Frete: R$ 23.65 | Taxa: R$ 31.49 (84ms)
[MLPriceService] [BATCH-1777314734424] [10/10] 🔄 Processando item: MLB4013921937
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013921937, Preço=69.9, Custo=26, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Kit 2 Babasoul Sexy Gel Hidratante Beijavel Frutas Vermelhas Frutas Vermelhas
[MLPriceService] Final Shipping Cost for MLB4013921937: 7.95
[MLPriceService] ✅ Cálculo finalizado para MLB4013921937: Lucro=R$ 22.67, Frete=R$ 7.95, Imposto=R$ 4.89
[MLPriceService] [BATCH-1777314734424] [10/10] ✅ Sucesso: MLB4013921937 | Lucro: R$ 22.67 | Frete: R$ 7.95 | Taxa: R$ 4.89 (111ms)
[MLPriceService] [BATCH-1777314734424] 💾 Salvando resultados no banco de dados...
[RobotPerformance] 🔍 Processando lote de 31 itens para f2260425-929d-46b0-9e07-579d266a302f...
[MLPriceService] [BATCH-1777314734424] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314735544] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314735544] [1/10] 🔄 Processando item: MLB5305084156
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5305084156, Preço=32.9, Custo=15, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Kit 2 Gloss Labial - Escolha Suas Cores - Sarah's Beauty
[MLPriceService] Final Shipping Cost for MLB5305084156: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5305084156: Lucro=R$ 4.77, Frete=R$ 6.55, Imposto=R$ 2.3
[MLPriceService] [BATCH-1777314735544] [1/10] ✅ Sucesso: MLB5305084156 | Lucro: R$ 4.77 | Frete: R$ 6.55 | Taxa: R$ 2.3 (93ms)
[MLPriceService] [BATCH-1777314735544] [2/10] 🔄 Processando item: MLB5328942088
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5328942088, Preço=74.9, Custo=45, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Kit 6 Gloss Sarah Beauty - Aumenta Lábio - Promoção Prata - Marron -nude - Rosa - Rosa Claro- Rosa Escuro
[MLPriceService] Final Shipping Cost for MLB5328942088: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB5328942088: Lucro=R$ 7.17, Frete=R$ 7.75, Imposto=R$ 5.24
[MLPriceService] [BATCH-1777314735544] [2/10] ✅ Sucesso: MLB5328942088 | Lucro: R$ 7.17 | Frete: R$ 7.75 | Taxa: R$ 5.24 (95ms)
[MLPriceService] [BATCH-1777314735544] [3/10] 🔄 Processando item: MLB5305023154
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5305023154, Preço=32.9, Custo=15, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Lábios Deslumbrantes Com Kit 2 Gloss Labial - Sarah's Beaut
[MLPriceService] Final Shipping Cost for MLB5305023154: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5305023154: Lucro=R$ 4.77, Frete=R$ 6.55, Imposto=R$ 2.3
[MLPriceService] [BATCH-1777314735544] [3/10] ✅ Sucesso: MLB5305023154 | Lucro: R$ 4.77 | Frete: R$ 6.55 | Taxa: R$ 2.3 (92ms)
[MLPriceService] [BATCH-1777314735544] [4/10] 🔄 Processando item: MLB5331355270
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5331355270, Preço=42.9, Custo=25.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29871, TaxRate=7, Title=Kit 3 Pó Solto Translúcido Phallebeauty Minimiza Poros - 10g Translúcido
[MLPriceService] Final Shipping Cost for MLB5331355270: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5331355270: Lucro=R$ 2.27, Frete=R$ 6.55, Imposto=R$ 3
[MLPriceService] [BATCH-1777314735544] [4/10] ✅ Sucesso: MLB5331355270 | Lucro: R$ 2.27 | Frete: R$ 6.55 | Taxa: R$ 3 (90ms)
[MLPriceService] [BATCH-1777314735544] [5/10] 🔄 Processando item: MLB4908967238
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4908967238, Preço=103.9, Custo=58, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB6284, TaxRate=7, Title=Perfume Amadeirado Masculino Racco Emoções Roberto Carlos 50ml
[MLPriceService] Final Shipping Cost for MLB4908967238: 15.45
[MLPriceService] ✅ Cálculo finalizado para MLB4908967238: Lucro=R$ 10.71, Frete=R$ 15.45, Imposto=R$ 7.27
[MLPriceService] [BATCH-1777314735544] [5/10] ✅ Sucesso: MLB4908967238 | Lucro: R$ 10.71 | Frete: R$ 15.45 | Taxa: R$ 7.27 (114ms)
[MLPriceService] [BATCH-1777314735544] [6/10] 🔄 Processando item: MLB5259398530
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5259398530, Preço=103.9, Custo=58, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB6284, TaxRate=7, Title=Perfume Emoções Masculino Roberto Carlos 50ml Racco Super Promoção Envio Já Produto Full Oferta Relâmpago Mais Vendido
[MLPriceService] Final Shipping Cost for MLB5259398530: 14.35
[MLPriceService] ✅ Cálculo finalizado para MLB5259398530: Lucro=R$ 11.81, Frete=R$ 14.35, Imposto=R$ 7.27
[MLPriceService] [BATCH-1777314735544] [6/10] ✅ Sucesso: MLB5259398530 | Lucro: R$ 11.81 | Frete: R$ 14.35 | Taxa: R$ 7.27 (92ms)
[MLPriceService] [BATCH-1777314735544] [7/10] 🔄 Processando item: MLB3959015541
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3959015541, Preço=47.9, Custo=26, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Desodorante Íntimo Spray Racco Intimos Tec 50ml Anti Odor Refrescante Suave E Refrescante
[MLPriceService] Final Shipping Cost for MLB3959015541: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB3959015541: Lucro=R$ 5.29, Frete=R$ 6.55, Imposto=R$ 3.35
[MLPriceService] [BATCH-1777314735544] [7/10] ✅ Sucesso: MLB3959015541 | Lucro: R$ 5.29 | Frete: R$ 6.55 | Taxa: R$ 3.35 (93ms)
[MLPriceService] [BATCH-1777314735544] [8/10] 🔄 Processando item: MLB4008964909
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4008964909, Preço=41.9, Custo=22.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Kit 3 Gloss Com Glitter E Ácido Hialurônico  Lábios Volume
[MLPriceService] Final Shipping Cost for MLB4008964909: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4008964909: Lucro=R$ 4.47, Frete=R$ 6.55, Imposto=R$ 2.93
[MLPriceService] [BATCH-1777314735544] [8/10] ✅ Sucesso: MLB4008964909 | Lucro: R$ 4.47 | Frete: R$ 6.55 | Taxa: R$ 2.93 (88ms)
[MLPriceService] [BATCH-1777314735544] [9/10] 🔄 Processando item: MLB5331367736
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5331367736, Preço=42.9, Custo=25.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29871, TaxRate=7, Title=Pó Facial Translúcido Phallebeauty Aveluadado Kit 3 Unidades Translúcido
[MLPriceService] Final Shipping Cost for MLB5331367736: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5331367736: Lucro=R$ 2.27, Frete=R$ 6.55, Imposto=R$ 3
[MLPriceService] [BATCH-1777314735544] [9/10] ✅ Sucesso: MLB5331367736 | Lucro: R$ 2.27 | Frete: R$ 6.55 | Taxa: R$ 3 (89ms)
[MLPriceService] [BATCH-1777314735544] [10/10] 🔄 Processando item: MLB3953460003
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3953460003, Preço=103.9, Custo=58, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB6284, TaxRate=7, Title=Perfume Emoções Masculino Racco 50ml Roberto Carlos Mais Vendido Oferta Relâmpago Full Super Promoção Envio Já
[MLPriceService] Final Shipping Cost for MLB3953460003: 15.45
[MLPriceService] ✅ Cálculo finalizado para MLB3953460003: Lucro=R$ 10.71, Frete=R$ 15.45, Imposto=R$ 7.27
[MLPriceService] [BATCH-1777314735544] [10/10] ✅ Sucesso: MLB3953460003 | Lucro: R$ 10.71 | Frete: R$ 15.45 | Taxa: R$ 7.27 (90ms)
[MLPriceService] [BATCH-1777314735544] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314735544] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314736587] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314736587] [1/10] 🔄 Processando item: MLB3953431511
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3953431511, Preço=103.9, Custo=58, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB6284, TaxRate=7, Title=Perfume Emoções Racco Masculino Roberto Carlos 50ml Oferta Relâmpago Super Promoção Full Envio Já Presente Mais Vendido
[MLPriceService] Final Shipping Cost for MLB3953431511: 14.35
[MLPriceService] ✅ Cálculo finalizado para MLB3953431511: Lucro=R$ 11.81, Frete=R$ 14.35, Imposto=R$ 7.27
[MLPriceService] [BATCH-1777314736587] [1/10] ✅ Sucesso: MLB3953431511 | Lucro: R$ 11.81 | Frete: R$ 14.35 | Taxa: R$ 7.27 (86ms)
[MLPriceService] [BATCH-1777314736587] [2/10] 🔄 Processando item: MLB4270228903
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4270228903, Preço=78.9, Custo=45.8, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Black Friday Kit Higiene Íntima Racco Com Garantia 30 Dias
[MLPriceService] Final Shipping Cost for MLB4270228903: 7.85
[MLPriceService] ✅ Cálculo finalizado para MLB4270228903: Lucro=R$ 8.68, Frete=R$ 7.85, Imposto=R$ 5.52
[MLPriceService] [BATCH-1777314736587] [2/10] ✅ Sucesso: MLB4270228903 | Lucro: R$ 8.68 | Frete: R$ 7.85 | Taxa: R$ 5.52 (83ms)
[MLPriceService] [BATCH-1777314736587] [3/10] 🔄 Processando item: MLB5299691358
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5299691358, Preço=39.9, Custo=22, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB429549, TaxRate=7, Title=Gel Lubrificante Íntimo Racco 65ml Conforto Longa Duração Sem Sabor
[MLPriceService] Final Shipping Cost for MLB5299691358: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5299691358: Lucro=R$ 3.57, Frete=R$ 6.55, Imposto=R$ 2.79
[MLPriceService] [BATCH-1777314736587] [3/10] ✅ Sucesso: MLB5299691358 | Lucro: R$ 3.57 | Frete: R$ 6.55 | Taxa: R$ 2.79 (86ms)
[MLPriceService] [BATCH-1777314736587] [4/10] 🔄 Processando item: MLB5299589614
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5299589614, Preço=39.9, Custo=22, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB429549, TaxRate=7, Title=Gel Lubrificante Íntimo Racco 65ml Promoção Envio Full Sem Sabor
[MLPriceService] Final Shipping Cost for MLB5299589614: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5299589614: Lucro=R$ 3.57, Frete=R$ 6.55, Imposto=R$ 2.79
[MLPriceService] [BATCH-1777314736587] [4/10] ✅ Sucesso: MLB5299589614 | Lucro: R$ 3.57 | Frete: R$ 6.55 | Taxa: R$ 2.79 (86ms)
[MLPriceService] [BATCH-1777314736587] [5/10] 🔄 Processando item: MLB4013569457
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013569457, Preço=43.9, Custo=24, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB456936, TaxRate=7, Title=Kit 2 Rímel Incolor Ruby Rose Cílios E Sobrancelhas - 3,8ml Incolor
[MLPriceService] Final Shipping Cost for MLB4013569457: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4013569457: Lucro=R$ 4.57, Frete=R$ 6.55, Imposto=R$ 3.07
[MLPriceService] [BATCH-1777314736587] [5/10] ✅ Sucesso: MLB4013569457 | Lucro: R$ 4.57 | Frete: R$ 6.55 | Taxa: R$ 3.07 (86ms)
[MLPriceService] [BATCH-1777314736587] [6/10] 🔄 Processando item: MLB3986904817
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3986904817, Preço=43.9, Custo=24.35, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Sabonete Íntimo De Morango Com Ingredientes Naturais Oferta
[MLPriceService] Final Shipping Cost for MLB3986904817: 6.75
[MLPriceService] ✅ Cálculo finalizado para MLB3986904817: Lucro=R$ 3.58, Frete=R$ 6.75, Imposto=R$ 3.07
[MLPriceService] [BATCH-1777314736587] [6/10] ✅ Sucesso: MLB3986904817 | Lucro: R$ 3.58 | Frete: R$ 6.75 | Taxa: R$ 3.07 (106ms)
[MLPriceService] [BATCH-1777314736587] [7/10] 🔄 Processando item: MLB3986956733
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3986956733, Preço=43.9, Custo=23.35, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Sabonete Íntimo Higiene Segura E Eficaz - Oferta Envio Full
[MLPriceService] Final Shipping Cost for MLB3986956733: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB3986956733: Lucro=R$ 4.78, Frete=R$ 6.55, Imposto=R$ 3.07
[MLPriceService] [BATCH-1777314736587] [7/10] ✅ Sucesso: MLB3986956733 | Lucro: R$ 4.78 | Frete: R$ 6.55 | Taxa: R$ 3.07 (95ms)
[MLPriceService] [BATCH-1777314736587] [8/10] 🔄 Processando item: MLB5373793848
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5373793848, Preço=32.9, Custo=15, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Kit Com 2 Gloss Labial Sarahs Beauty Lip Glos Nude Com Rosa Nude E Rosa Natural
[MLPriceService] Final Shipping Cost for MLB5373793848: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5373793848: Lucro=R$ 4.77, Frete=R$ 6.55, Imposto=R$ 2.3
[MLPriceService] [BATCH-1777314736587] [8/10] ✅ Sucesso: MLB5373793848 | Lucro: R$ 4.77 | Frete: R$ 6.55 | Taxa: R$ 2.3 (94ms)
[MLPriceService] [BATCH-1777314736587] [9/10] 🔄 Processando item: MLB5330379290
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5330379290, Preço=101.25, Custo=39, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Kit 3 Gel Hidratante Babasoul Sexy 280ml Para Massagens Frutas Vermelhas
[MLPriceService] Final Shipping Cost for MLB5330379290: 18.35
[MLPriceService] ✅ Cálculo finalizado para MLB5330379290: Lucro=R$ 24.66, Frete=R$ 18.35, Imposto=R$ 7.09
[MLPriceService] [BATCH-1777314736587] [9/10] ✅ Sucesso: MLB5330379290 | Lucro: R$ 24.66 | Frete: R$ 18.35 | Taxa: R$ 7.09 (94ms)
[MLPriceService] [BATCH-1777314736587] [10/10] 🔄 Processando item: MLB5324349386
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5324349386, Preço=44.9, Custo=24.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Sabonete Líquido Íntimo Procto Racco. Trat. Fisuras
[MLPriceService] Final Shipping Cost for MLB5324349386: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5324349386: Lucro=R$ 4.02, Frete=R$ 6.55, Imposto=R$ 3.14
[MLPriceService] [BATCH-1777314736587] [10/10] ✅ Sucesso: MLB5324349386 | Lucro: R$ 4.02 | Frete: R$ 6.55 | Taxa: R$ 3.14 (86ms)
[MLPriceService] [BATCH-1777314736587] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314736587] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314737595] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314737595] [1/10] 🔄 Processando item: MLB3986906105
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3986906105, Preço=43.9, Custo=23.35, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Sabonete Íntimo - Proteção E Conforto Para Mulheres - Racco
[MLPriceService] Final Shipping Cost for MLB3986906105: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB3986906105: Lucro=R$ 4.78, Frete=R$ 6.55, Imposto=R$ 3.07
[MLPriceService] [BATCH-1777314737595] [1/10] ✅ Sucesso: MLB3986906105 | Lucro: R$ 4.78 | Frete: R$ 6.55 | Taxa: R$ 3.07 (88ms)
[MLPriceService] [BATCH-1777314737595] [2/10] 🔄 Processando item: MLB5299704926
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5299704926, Preço=39.9, Custo=18, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Gel Lubrificante Íntimos Morango Racco 74 Ml Envio Full
[MLPriceService] Final Shipping Cost for MLB5299704926: 2
[MLPriceService] ✅ Cálculo finalizado para MLB5299704926: Lucro=R$ 12.32, Frete=R$ 2, Imposto=R$ 2.79
[MLPriceService] [BATCH-1777314737595] [2/10] ✅ Sucesso: MLB5299704926 | Lucro: R$ 12.32 | Frete: R$ 2 | Taxa: R$ 2.79 (86ms)
[MLPriceService] [BATCH-1777314737595] [3/10] 🔄 Processando item: MLB3986940519
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3986940519, Preço=43.9, Custo=24.35, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Sabonete Líquido Íntimo Morango Racco 210 Ml Pronta Entrega
[MLPriceService] Final Shipping Cost for MLB3986940519: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB3986940519: Lucro=R$ 3.78, Frete=R$ 6.55, Imposto=R$ 3.07
[MLPriceService] [BATCH-1777314737595] [3/10] ✅ Sucesso: MLB3986940519 | Lucro: R$ 3.78 | Frete: R$ 6.55 | Taxa: R$ 3.07 (82ms)
[MLPriceService] [BATCH-1777314737595] [4/10] 🔄 Processando item: MLB5324392232
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5324392232, Preço=46.9, Custo=26, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Creme Pernas Leves E Descansada Racco Multi Aloe Preço Baixo Aloe Vera
[MLPriceService] Final Shipping Cost for MLB5324392232: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5324392232: Lucro=R$ 5.44, Frete=R$ 6.55, Imposto=R$ 3.28
[MLPriceService] [BATCH-1777314737595] [4/10] ✅ Sucesso: MLB5324392232 | Lucro: R$ 5.44 | Frete: R$ 6.55 | Taxa: R$ 3.28 (105ms)
[MLPriceService] [BATCH-1777314737595] [5/10] 🔄 Processando item: MLB5299717566
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5299717566, Preço=39.9, Custo=22, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB429549, TaxRate=7, Title=Gel Lubrificante Íntimo Racco Hidratação Conforto Envio Já Sem Sabor
[MLPriceService] Final Shipping Cost for MLB5299717566: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5299717566: Lucro=R$ 3.57, Frete=R$ 6.55, Imposto=R$ 2.79
[MLPriceService] [BATCH-1777314737595] [5/10] ✅ Sucesso: MLB5299717566 | Lucro: R$ 3.57 | Frete: R$ 6.55 | Taxa: R$ 2.79 (104ms)
[MLPriceService] [BATCH-1777314737595] [6/10] 🔄 Processando item: MLB5330218920
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5330218920, Preço=449.9, Custo=296.52, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB456936, TaxRate=7, Title=Kit 24 Máscaras Incolor Para Cílios Sobrancelhas Ruby Rose Incolor
[MLPriceService] Final Shipping Cost for MLB5330218920: 23.65
[MLPriceService] ✅ Cálculo finalizado para MLB5330218920: Lucro=R$ 39.75, Frete=R$ 23.65, Imposto=R$ 31.49
[MLPriceService] [BATCH-1777314737595] [6/10] ✅ Sucesso: MLB5330218920 | Lucro: R$ 39.75 | Frete: R$ 23.65 | Taxa: R$ 31.49 (84ms)
[MLPriceService] [BATCH-1777314737595] [7/10] 🔄 Processando item: MLB5332370912
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5332370912, Preço=46.9, Custo=26, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Creme Relaxante Para As Pernas Defatigant Racco 120g
[MLPriceService] Final Shipping Cost for MLB5332370912: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5332370912: Lucro=R$ 5.44, Frete=R$ 6.55, Imposto=R$ 3.28
[MLPriceService] [BATCH-1777314737595] [7/10] ✅ Sucesso: MLB5332370912 | Lucro: R$ 5.44 | Frete: R$ 6.55 | Taxa: R$ 3.28 (89ms)
[MLPriceService] [BATCH-1777314737595] [8/10] 🔄 Processando item: MLB5333731670
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5333731670, Preço=28.03, Custo=13, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Gel Babasoul Sexy 280ml Hidratante Beijável Para Massagem Frutas Vermelhas
[MLPriceService] Final Shipping Cost for MLB5333731670: 6.65
[MLPriceService] ✅ Cálculo finalizado para MLB5333731670: Lucro=R$ 3.06, Frete=R$ 6.65, Imposto=R$ 1.96
[MLPriceService] [BATCH-1777314737595] [8/10] ✅ Sucesso: MLB5333731670 | Lucro: R$ 3.06 | Frete: R$ 6.65 | Taxa: R$ 1.96 (83ms)
[MLPriceService] [BATCH-1777314737595] [9/10] 🔄 Processando item: MLB5266837002
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5266837002, Preço=26.9, Custo=11.65, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Desodorante Creme Racco Econômico Original 60g Envio Já Neutra
[MLPriceService] Final Shipping Cost for MLB5266837002: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5266837002: Lucro=R$ 3.05, Frete=R$ 6.55, Imposto=R$ 1.88
[MLPriceService] [BATCH-1777314737595] [9/10] ✅ Sucesso: MLB5266837002 | Lucro: R$ 3.05 | Frete: R$ 6.55 | Taxa: R$ 1.88 (87ms)
[MLPriceService] [BATCH-1777314737595] [10/10] 🔄 Processando item: MLB4013897719
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013897719, Preço=65.5, Custo=39, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Kit 3 Babasoul Sexy Gel Hidratante 280ml Para Todo O Corpo Frutas Vermelhas
[MLPriceService] Final Shipping Cost for MLB4013897719: 7.95
[MLPriceService] ✅ Cálculo finalizado para MLB4013897719: Lucro=R$ 6.1, Frete=R$ 7.95, Imposto=R$ 4.58
[MLPriceService] [BATCH-1777314737595] [10/10] ✅ Sucesso: MLB4013897719 | Lucro: R$ 6.1 | Frete: R$ 7.95 | Taxa: R$ 4.58 (85ms)
[MLPriceService] [BATCH-1777314737595] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314737595] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314738594] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314738594] [1/10] 🔄 Processando item: MLB4014607261
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4014607261, Preço=19.99, Custo=8.5, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29871, TaxRate=7, Title=Pó Translúcido Phallebeauty Tom Mineral Duração Prolongada Translúcido
[MLPriceService] Final Shipping Cost for MLB4014607261: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4014607261: Lucro=R$ 0.94, Frete=R$ 6.55, Imposto=R$ 1.4
[MLPriceService] [BATCH-1777314738594] [1/10] ✅ Sucesso: MLB4014607261 | Lucro: R$ 0.94 | Frete: R$ 6.55 | Taxa: R$ 1.4 (93ms)
[MLPriceService] [BATCH-1777314738594] [2/10] 🔄 Processando item: MLB5311295482
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5311295482, Preço=109.9, Custo=58, Extra=0, ForcedTax=7
❌ [WORKER] Falha no job de performance 1896: Request failed with status code 500
[WORKER] Processando Lote de Performance (31 itens) para f2260425-929d-46b0-9e07-579d266a302f
[MLPriceService] 📊 Dados base: Category=MLB6284, TaxRate=7, Title=Deo Colônia Feminina Racco Allumage 100ml Perfume Floral Frutado
[MLPriceService] Final Shipping Cost for MLB5311295482: 15.45
[MLPriceService] ✅ Cálculo finalizado para MLB5311295482: Lucro=R$ 15.57, Frete=R$ 15.45, Imposto=R$ 7.69
[MLPriceService] [BATCH-1777314738594] [2/10] ✅ Sucesso: MLB5311295482 | Lucro: R$ 15.57 | Frete: R$ 15.45 | Taxa: R$ 7.69 (87ms)
[MLPriceService] [BATCH-1777314738594] [3/10] 🔄 Processando item: MLB3670270198
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3670270198, Preço=43.55, Custo=23.35, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264757, TaxRate=7, Title=Perfume Íntimo Racco 1015
[MLPriceService] Final Shipping Cost for MLB3670270198: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB3670270198: Lucro=R$ 4.94, Frete=R$ 6.55, Imposto=R$ 3.05
[MLPriceService] [BATCH-1777314738594] [3/10] ✅ Sucesso: MLB3670270198 | Lucro: R$ 4.94 | Frete: R$ 6.55 | Taxa: R$ 3.05 (102ms)
[MLPriceService] [BATCH-1777314738594] [4/10] 🔄 Processando item: MLB3775096425
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3775096425, Preço=103.9, Custo=58, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB6284, TaxRate=7, Title=Perfume Emoções Roberto Carlos Racco
[MLPriceService] Final Shipping Cost for MLB3775096425: 15.45
[MLPriceService] ✅ Cálculo finalizado para MLB3775096425: Lucro=R$ 10.71, Frete=R$ 15.45, Imposto=R$ 7.27
[MLPriceService] [BATCH-1777314738594] [4/10] ✅ Sucesso: MLB3775096425 | Lucro: R$ 10.71 | Frete: R$ 15.45 | Taxa: R$ 7.27 (94ms)
[MLPriceService] [BATCH-1777314738594] [5/10] 🔄 Processando item: MLB5715898850
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5715898850, Preço=19.09, Custo=6.8, Extra=0, ForcedTax=7
[RobotPerformance] 🔍 Processando lote de 31 itens para f2260425-929d-46b0-9e07-579d266a302f...
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Skin Perfect Sérum Antioleosidade Phállebeauty Toque Seco Oleosa Dia/noite
[MLPriceService] Final Shipping Cost for MLB5715898850: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5715898850: Lucro=R$ 2.11, Frete=R$ 6.55, Imposto=R$ 1.34
[MLPriceService] [BATCH-1777314738594] [5/10] ✅ Sucesso: MLB5715898850 | Lucro: R$ 2.11 | Frete: R$ 6.55 | Taxa: R$ 1.34 (101ms)
[MLPriceService] [BATCH-1777314738594] [6/10] 🔄 Processando item: MLB5383588764
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5383588764, Preço=189.9, Custo=92, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB32135, TaxRate=7, Title=Kit 2 Uni Mousse Racco Depeeling Soft Depilação Rápida 150ml Todo Tipo De Pele
[MLPriceService] Final Shipping Cost for MLB5383588764: 6
[MLPriceService] ✅ Cálculo finalizado para MLB5383588764: Lucro=R$ 57.72, Frete=R$ 6, Imposto=R$ 13.29
[MLPriceService] [BATCH-1777314738594] [6/10] ✅ Sucesso: MLB5383588764 | Lucro: R$ 57.72 | Frete: R$ 6 | Taxa: R$ 13.29 (86ms)
[MLPriceService] [BATCH-1777314738594] [7/10] 🔄 Processando item: MLB4447662539
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4447662539, Preço=23, Custo=9.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29901, TaxRate=7, Title=Rímel Sarahs Beauty 2 Em 1 Longa Duração Não Borra Preto
[MLPriceService] Final Shipping Cost for MLB4447662539: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4447662539: Lucro=R$ 1.95, Frete=R$ 6.55, Imposto=R$ 1.61
[MLPriceService] [BATCH-1777314738594] [7/10] ✅ Sucesso: MLB4447662539 | Lucro: R$ 1.95 | Frete: R$ 6.55 | Taxa: R$ 1.61 (85ms)
[MLPriceService] [BATCH-1777314738594] [8/10] 🔄 Processando item: MLB4313818495
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4313818495, Preço=257, Custo=69.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB122102, TaxRate=7, Title=Natuzí Ômega 3 Ultraomg3 Vegano Importado Alta Concentração Ômega 3
[MLPriceService] Final Shipping Cost for MLB4313818495: 20.95
[MLPriceService] ✅ Cálculo finalizado para MLB4313818495: Lucro=R$ 117.32, Frete=R$ 20.95, Imposto=R$ 17.99
[MLPriceService] [BATCH-1777314738594] [8/10] ✅ Sucesso: MLB4313818495 | Lucro: R$ 117.32 | Frete: R$ 20.95 | Taxa: R$ 17.99 (83ms)
[MLPriceService] [BATCH-1777314738594] [9/10] 🔄 Processando item: MLB4447622043
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4447622043, Preço=23, Custo=9.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29901, TaxRate=7, Title=Máscara Cílios 2 Em 1 Sarahs Beauty Volume E Alongamento Preto
[MLPriceService] Final Shipping Cost for MLB4447622043: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4447622043: Lucro=R$ 1.95, Frete=R$ 6.55, Imposto=R$ 1.61
[MLPriceService] [BATCH-1777314738594] [9/10] ✅ Sucesso: MLB4447622043 | Lucro: R$ 1.95 | Frete: R$ 6.55 | Taxa: R$ 1.61 (83ms)
[MLPriceService] [BATCH-1777314738594] [10/10] 🔄 Processando item: MLB6203784770
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6203784770, Preço=86.9, Custo=49.8, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Sabonete Íntimo Racco Duo 180ml + 200ml Cuidado Diário
[MLPriceService] Final Shipping Cost for MLB6203784770: 12.35
[MLPriceService] ✅ Cálculo finalizado para MLB6203784770: Lucro=R$ 6.5, Frete=R$ 12.35, Imposto=R$ 6.08
[MLPriceService] [BATCH-1777314738594] [10/10] ✅ Sucesso: MLB6203784770 | Lucro: R$ 6.5 | Frete: R$ 12.35 | Taxa: R$ 6.08 (84ms)
[MLPriceService] [BATCH-1777314738594] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314738594] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314739599] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314739599] [1/10] 🔄 Processando item: MLB6203359230
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6203359230, Preço=130.9, Custo=79, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264880, TaxRate=7, Title=Kit Racco Vegano Depeeling + Sos Aloe Vera Promoção
[MLPriceService] Final Shipping Cost for MLB6203359230: 17.65
[MLPriceService] ✅ Cálculo finalizado para MLB6203359230: Lucro=R$ 9.38, Frete=R$ 17.65, Imposto=R$ 9.16
[MLPriceService] [BATCH-1777314739599] [1/10] ✅ Sucesso: MLB6203359230 | Lucro: R$ 9.38 | Frete: R$ 17.65 | Taxa: R$ 9.16 (115ms)
[MLPriceService] [BATCH-1777314739599] [2/10] 🔄 Processando item: MLB6207668854
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6207668854, Preço=69.9, Custo=43.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB70617, TaxRate=7, Title=Kit Maquiagem Completo Com Gloss Prata E Máscara Cílios
[MLPriceService] Final Shipping Cost for MLB6207668854: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB6207668854: Lucro=R$ 4.27, Frete=R$ 7.75, Imposto=R$ 4.89
[MLPriceService] [BATCH-1777314739599] [2/10] ✅ Sucesso: MLB6207668854 | Lucro: R$ 4.27 | Frete: R$ 7.75 | Taxa: R$ 4.89 (88ms)
[MLPriceService] [BATCH-1777314739599] [3/10] 🔄 Processando item: MLB5831731792
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5831731792, Preço=39.9, Custo=19.61, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1265, TaxRate=7, Title=Kit Shampoo Condicionador Máscara E Finalizador Bababell
[MLPriceService] Final Shipping Cost for MLB5831731792: 6.95
[MLPriceService] ✅ Cálculo finalizado para MLB5831731792: Lucro=R$ 4.96, Frete=R$ 6.95, Imposto=R$ 2.79
[MLPriceService] [BATCH-1777314739599] [3/10] ✅ Sucesso: MLB5831731792 | Lucro: R$ 4.96 | Frete: R$ 6.95 | Taxa: R$ 2.79 (90ms)
[MLPriceService] [BATCH-1777314739599] [4/10] 🔄 Processando item: MLB4132153353
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4132153353, Preço=25.9, Custo=11.31, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Desodorante Creme Racco Antimanchas 60g Proteção Prolongada Unissex
[MLPriceService] Final Shipping Cost for MLB4132153353: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4132153353: Lucro=R$ 2.6, Frete=R$ 6.55, Imposto=R$ 1.81
[MLPriceService] [BATCH-1777314739599] [4/10] ✅ Sucesso: MLB4132153353 | Lucro: R$ 2.6 | Frete: R$ 6.55 | Taxa: R$ 1.81 (84ms)
[MLPriceService] [BATCH-1777314739599] [5/10] 🔄 Processando item: MLB4313817333
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4313817333, Preço=257, Custo=69.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB122102, TaxRate=7, Title=Ômega 3 Natuzí Ultraomg3 Cápsulas Puras Epa Dha Sem Glúten Ômega 3
[MLPriceService] Final Shipping Cost for MLB4313817333: 20.95
[MLPriceService] ✅ Cálculo finalizado para MLB4313817333: Lucro=R$ 117.32, Frete=R$ 20.95, Imposto=R$ 17.99
[MLPriceService] [BATCH-1777314739599] [5/10] ✅ Sucesso: MLB4313817333 | Lucro: R$ 117.32 | Frete: R$ 20.95 | Taxa: R$ 17.99 (106ms)
[MLPriceService] [BATCH-1777314739599] [6/10] 🔄 Processando item: MLB4208569825
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4208569825, Preço=22.9, Custo=8.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Água Termal Phállebeauty Antioleosidade 190ml Todo Tipo De Pele Dia/noite
[MLPriceService] Final Shipping Cost for MLB4208569825: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4208569825: Lucro=R$ 3.1, Frete=R$ 6.55, Imposto=R$ 1.6
[MLPriceService] [BATCH-1777314739599] [6/10] ✅ Sucesso: MLB4208569825 | Lucro: R$ 3.1 | Frete: R$ 6.55 | Taxa: R$ 1.6 (108ms)
[MLPriceService] [BATCH-1777314739599] [7/10] 🔄 Processando item: MLB4208616861
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4208616861, Preço=26.09, Custo=8.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Limpeza Facial Phállebeauty Acne Control 150ml Todo Tipo De Pele Dia/noite
[MLPriceService] Final Shipping Cost for MLB4208616861: 1.5
[MLPriceService] ✅ Cálculo finalizado para MLB4208616861: Lucro=R$ 10.73, Frete=R$ 1.5, Imposto=R$ 1.83
[MLPriceService] [BATCH-1777314739599] [7/10] ✅ Sucesso: MLB4208616861 | Lucro: R$ 10.73 | Frete: R$ 1.5 | Taxa: R$ 1.83 (88ms)
[MLPriceService] [BATCH-1777314739599] [8/10] 🔄 Processando item: MLB4209831779
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4209831779, Preço=21.4, Custo=8.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Gel Hidratante Facial Detox Antioleosidade 35g Phállebeauty Oleosa Dia/noite
[MLPriceService] Final Shipping Cost for MLB4209831779: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4209831779: Lucro=R$ 1.88, Frete=R$ 6.55, Imposto=R$ 1.5
[MLPriceService] [BATCH-1777314739599] [8/10] ✅ Sucesso: MLB4209831779 | Lucro: R$ 1.88 | Frete: R$ 6.55 | Taxa: R$ 1.5 (119ms)
[MLPriceService] [BATCH-1777314739599] [9/10] 🔄 Processando item: MLB4209728451
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4209728451, Preço=21.4, Custo=8.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Gel Facial Phállebeauty Chá Verde Efeito Primer 35g Oleosa Dia/noite
[MLPriceService] Final Shipping Cost for MLB4209728451: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4209728451: Lucro=R$ 1.88, Frete=R$ 6.55, Imposto=R$ 1.5
[MLPriceService] [BATCH-1777314739599] [9/10] ✅ Sucesso: MLB4209728451 | Lucro: R$ 1.88 | Frete: R$ 6.55 | Taxa: R$ 1.5 (90ms)
[MLPriceService] [BATCH-1777314739599] [10/10] 🔄 Processando item: MLB5721448614
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5721448614, Preço=39.9, Custo=19.61, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1265, TaxRate=7, Title=Kit Capilar Bababell Cheiro De Babalu Bell Corpus
[MLPriceService] Final Shipping Cost for MLB5721448614: 6.95
[MLPriceService] ✅ Cálculo finalizado para MLB5721448614: Lucro=R$ 4.96, Frete=R$ 6.95, Imposto=R$ 2.79
[MLPriceService] [BATCH-1777314739599] [10/10] ✅ Sucesso: MLB5721448614 | Lucro: R$ 4.96 | Frete: R$ 6.95 | Taxa: R$ 2.79 (106ms)
[MLPriceService] [BATCH-1777314739599] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314739599] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314740706] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314740706] [1/10] 🔄 Processando item: MLB5721398026
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5721398026, Preço=59.9, Custo=19.61, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1265, TaxRate=7, Title=Kit Bababell Tuti Frutti Brilho E Hidratação Total
[MLPriceService] Final Shipping Cost for MLB5721398026: 8.15
[MLPriceService] ✅ Cálculo finalizado para MLB5721398026: Lucro=R$ 19.56, Frete=R$ 8.15, Imposto=R$ 4.19
[MLPriceService] [BATCH-1777314740706] [1/10] ✅ Sucesso: MLB5721398026 | Lucro: R$ 19.56 | Frete: R$ 8.15 | Taxa: R$ 4.19 (99ms)
[MLPriceService] [BATCH-1777314740706] [2/10] 🔄 Processando item: MLB5856042880
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5856042880, Preço=117.9, Custo=64.31, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Kit Racco Intimos Black Friday Perfume Hidratação Ph
[MLPriceService] Final Shipping Cost for MLB5856042880: 15.45
[MLPriceService] ✅ Cálculo finalizado para MLB5856042880: Lucro=R$ 13.38, Frete=R$ 15.45, Imposto=R$ 8.25
[MLPriceService] [BATCH-1777314740706] [2/10] ✅ Sucesso: MLB5856042880 | Lucro: R$ 13.38 | Frete: R$ 15.45 | Taxa: R$ 8.25 (90ms)
[MLPriceService] [BATCH-1777314740706] [3/10] 🔄 Processando item: MLB6544009748
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6544009748, Preço=94.9, Custo=51.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB32135, TaxRate=7, Title=Creme Mousse Depilatório Racco Prático + Brinde Espátula Normal
[MLPriceService] Final Shipping Cost for MLB6544009748: 39.9
[MLPriceService] ✅ Cálculo finalizado para MLB6544009748: Lucro=R$ -16.83, Frete=R$ 39.9, Imposto=R$ 6.64
[MLPriceService] [BATCH-1777314740706] [3/10] ✅ Sucesso: MLB6544009748 | Lucro: R$ -16.83 | Frete: R$ 39.9 | Taxa: R$ 6.64 (92ms)
[MLPriceService] [BATCH-1777314740706] [4/10] 🔄 Processando item: MLB4013671793
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4013671793, Preço=42.6, Custo=24, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB456936, TaxRate=7, Title=Kit 2 Máscara De Cílios E Sobrancelhas Incolor Ruby Rose Incolor
[MLPriceService] Final Shipping Cost for MLB4013671793: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4013671793: Lucro=R$ 3.53, Frete=R$ 6.55, Imposto=R$ 2.98
[MLPriceService] [BATCH-1777314740706] [4/10] ✅ Sucesso: MLB4013671793 | Lucro: R$ 3.53 | Frete: R$ 6.55 | Taxa: R$ 2.98 (106ms)
[MLPriceService] [BATCH-1777314740706] [5/10] 🔄 Processando item: MLB4447584409
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4447584409, Preço=23, Custo=9.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29901, TaxRate=7, Title=Máscara De Cílios Sarahs Beauty Dupla Ação 10g Preto
[MLPriceService] Final Shipping Cost for MLB4447584409: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4447584409: Lucro=R$ 1.95, Frete=R$ 6.55, Imposto=R$ 1.61
[MLPriceService] [BATCH-1777314740706] [5/10] ✅ Sucesso: MLB4447584409 | Lucro: R$ 1.95 | Frete: R$ 6.55 | Taxa: R$ 1.61 (112ms)
[MLPriceService] [BATCH-1777314740706] [6/10] 🔄 Processando item: MLB5709758778
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5709758778, Preço=25.12, Custo=8.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Água Termal Antioleosidade Acne Control Phállebeauty Todo Tipo De Pele Dia/noite
[MLPriceService] Final Shipping Cost for MLB5709758778: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5709758778: Lucro=R$ 4.9, Frete=R$ 6.55, Imposto=R$ 1.76
[MLPriceService] [BATCH-1777314740706] [6/10] ✅ Sucesso: MLB5709758778 | Lucro: R$ 4.9 | Frete: R$ 6.55 | Taxa: R$ 1.76 (92ms)
[MLPriceService] [BATCH-1777314740706] [7/10] 🔄 Processando item: MLB4072043939
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4072043939, Preço=47.9, Custo=26.54, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Sabonete Liquido Intimo Procto Racco 120ml Imediato!
[MLPriceService] Final Shipping Cost for MLB4072043939: 6.65
[MLPriceService] ✅ Cálculo finalizado para MLB4072043939: Lucro=R$ 4.65, Frete=R$ 6.65, Imposto=R$ 3.35
[MLPriceService] [BATCH-1777314740706] [7/10] ✅ Sucesso: MLB4072043939 | Lucro: R$ 4.65 | Frete: R$ 6.65 | Taxa: R$ 3.35 (90ms)
[MLPriceService] [BATCH-1777314740706] [8/10] 🔄 Processando item: MLB4447604989
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4447604989, Preço=119.9, Custo=72, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Kit 3 Sabonetes Íntimos Racco Tradicional 210ml Original
[MLPriceService] Final Shipping Cost for MLB4447604989: 14.35
[MLPriceService] ✅ Cálculo finalizado para MLB4447604989: Lucro=R$ 8.37, Frete=R$ 14.35, Imposto=R$ 8.39
[MLPriceService] [BATCH-1777314740706] [8/10] ✅ Sucesso: MLB4447604989 | Lucro: R$ 8.37 | Frete: R$ 14.35 | Taxa: R$ 8.39 (124ms)
[MLPriceService] [BATCH-1777314740706] [9/10] 🔄 Processando item: MLB4008957421
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4008957421, Preço=46.9, Custo=26, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Creme Relaxante Pernas Racco Multi Aloe 120g Alívio Fadiga Aloe Vera
[MLPriceService] Final Shipping Cost for MLB4008957421: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4008957421: Lucro=R$ 5.44, Frete=R$ 6.55, Imposto=R$ 3.28
[MLPriceService] [BATCH-1777314740706] [9/10] ✅ Sucesso: MLB4008957421 | Lucro: R$ 5.44 | Frete: R$ 6.55 | Taxa: R$ 3.28 (104ms)
[MLPriceService] [BATCH-1777314740706] [10/10] 🔄 Processando item: MLB4008918591
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4008918591, Preço=46.9, Custo=26, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1262, TaxRate=7, Title=Gel Creme Relaxante Racco Multi Aloe 120g Envio Rápido Aloe Vera
[MLPriceService] Final Shipping Cost for MLB4008918591: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4008918591: Lucro=R$ 5.44, Frete=R$ 6.55, Imposto=R$ 3.28
[MLPriceService] [BATCH-1777314740706] [10/10] ✅ Sucesso: MLB4008918591 | Lucro: R$ 5.44 | Frete: R$ 6.55 | Taxa: R$ 3.28 (101ms)
[MLPriceService] [BATCH-1777314740706] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314740706] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314741827] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314741827] [1/10] 🔄 Processando item: MLB4447541491
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4447541491, Preço=119.9, Custo=72, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Sabonete Íntimo Racco Neutro Kit 3 Unidades Refrescante
[MLPriceService] Final Shipping Cost for MLB4447541491: 14.35
[MLPriceService] ✅ Cálculo finalizado para MLB4447541491: Lucro=R$ 8.37, Frete=R$ 14.35, Imposto=R$ 8.39
[MLPriceService] [BATCH-1777314741827] [1/10] ✅ Sucesso: MLB4447541491 | Lucro: R$ 8.37 | Frete: R$ 14.35 | Taxa: R$ 8.39 (96ms)
[MLPriceService] [BATCH-1777314741827] [2/10] 🔄 Processando item: MLB4573552311
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4573552311, Preço=94.9, Custo=51.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB32135, TaxRate=7, Title=Creme Depilatório Racco Depeeling + Brinde Espátula Normal
[MLPriceService] Final Shipping Cost for MLB4573552311: 39.9
[MLPriceService] ✅ Cálculo finalizado para MLB4573552311: Lucro=R$ -16.83, Frete=R$ 39.9, Imposto=R$ 6.64
[MLPriceService] [BATCH-1777314741827] [2/10] ✅ Sucesso: MLB4573552311 | Lucro: R$ -16.83 | Frete: R$ 39.9 | Taxa: R$ 6.64 (96ms)
[MLPriceService] [BATCH-1777314741827] [3/10] 🔄 Processando item: MLB4014621079
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4014621079, Preço=32.9, Custo=17, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29871, TaxRate=7, Title=Kit 2 Pó Solto Translúcido Phallebeauty Woman S Be You - 10g Translúcido
[MLPriceService] Final Shipping Cost for MLB4014621079: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4014621079: Lucro=R$ 2.77, Frete=R$ 6.55, Imposto=R$ 2.3
[MLPriceService] [BATCH-1777314741827] [3/10] ✅ Sucesso: MLB4014621079 | Lucro: R$ 2.77 | Frete: R$ 6.55 | Taxa: R$ 2.3 (90ms)
[MLPriceService] [BATCH-1777314741827] [4/10] 🔄 Processando item: MLB5328891778
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5328891778, Preço=74.9, Custo=45, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Kit 6 Gloss Sarah Beauty - Nude, Rosa E Mais - Preço Baixo Prata - Cereja-nude - Rosa - Rosa Claro- Rosa Escuro
[MLPriceService] Final Shipping Cost for MLB5328891778: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB5328891778: Lucro=R$ 7.17, Frete=R$ 7.75, Imposto=R$ 5.24
[MLPriceService] [BATCH-1777314741827] [4/10] ✅ Sucesso: MLB5328891778 | Lucro: R$ 7.17 | Frete: R$ 7.75 | Taxa: R$ 5.24 (92ms)
[MLPriceService] [BATCH-1777314741827] [5/10] 🔄 Processando item: MLB4209871341
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4209871341, Preço=21.4, Custo=8.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Hidratante Anti-poluição Antioleosidade Com Niacinamida Oleosa Dia/noite
[MLPriceService] Final Shipping Cost for MLB4209871341: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB4209871341: Lucro=R$ 1.88, Frete=R$ 6.55, Imposto=R$ 1.5
[MLPriceService] [BATCH-1777314741827] [5/10] ✅ Sucesso: MLB4209871341 | Lucro: R$ 1.88 | Frete: R$ 6.55 | Taxa: R$ 1.5 (90ms)
[MLPriceService] [BATCH-1777314741827] [6/10] 🔄 Processando item: MLB5709763148
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5709763148, Preço=26.09, Custo=8.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB264874, TaxRate=7, Title=Mousse Micelar Phállebeauty Antioleosidade 150ml Todo Tipo De Pele Dia/noite
[MLPriceService] Final Shipping Cost for MLB5709763148: 1.5
[MLPriceService] ✅ Cálculo finalizado para MLB5709763148: Lucro=R$ 10.73, Frete=R$ 1.5, Imposto=R$ 1.83
[MLPriceService] [BATCH-1777314741827] [6/10] ✅ Sucesso: MLB5709763148 | Lucro: R$ 10.73 | Frete: R$ 1.5 | Taxa: R$ 1.83 (87ms)
[MLPriceService] [BATCH-1777314741827] [7/10] 🔄 Processando item: MLB5855796852
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5855796852, Preço=117.9, Custo=64.31, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Kit Higiene Íntima Racco Black Friday Refresca E Cuida
[MLPriceService] Final Shipping Cost for MLB5855796852: 15.45
[MLPriceService] ✅ Cálculo finalizado para MLB5855796852: Lucro=R$ 13.38, Frete=R$ 15.45, Imposto=R$ 8.25
[MLPriceService] [BATCH-1777314741827] [7/10] ✅ Sucesso: MLB5855796852 | Lucro: R$ 13.38 | Frete: R$ 15.45 | Taxa: R$ 8.25 (93ms)
[MLPriceService] [BATCH-1777314741827] [8/10] 🔄 Processando item: MLB4313938039
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4313938039, Preço=257, Custo=69.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB122102, TaxRate=7, Title=Suplemento Ômega 3 Ultraomg3 Natuzí 90 Cápsulas Vegano Ômega 3
[MLPriceService] Final Shipping Cost for MLB4313938039: 20.95
[MLPriceService] ✅ Cálculo finalizado para MLB4313938039: Lucro=R$ 117.32, Frete=R$ 20.95, Imposto=R$ 17.99
[MLPriceService] [BATCH-1777314741827] [8/10] ✅ Sucesso: MLB4313938039 | Lucro: R$ 117.32 | Frete: R$ 20.95 | Taxa: R$ 17.99 (111ms)
[MLPriceService] [BATCH-1777314741827] [9/10] 🔄 Processando item: MLB6203771826
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6203771826, Preço=86.9, Custo=49.8, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Racco Kit Sabonete Íntimo Unissex Frescor E Proteção
[MLPriceService] Final Shipping Cost for MLB6203771826: 12.35
[MLPriceService] ✅ Cálculo finalizado para MLB6203771826: Lucro=R$ 6.5, Frete=R$ 12.35, Imposto=R$ 6.08
[MLPriceService] [BATCH-1777314741827] [9/10] ✅ Sucesso: MLB6203771826 | Lucro: R$ 6.5 | Frete: R$ 12.35 | Taxa: R$ 6.08 (89ms)
[MLPriceService] [BATCH-1777314741827] [10/10] 🔄 Processando item: MLB4447679445
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4447679445, Preço=86.9, Custo=49.8, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB453571, TaxRate=7, Title=Kit Sabonete Íntimo Racco Masculino E Feminino Original
[MLPriceService] Final Shipping Cost for MLB4447679445: 12.35
[MLPriceService] ✅ Cálculo finalizado para MLB4447679445: Lucro=R$ 6.5, Frete=R$ 12.35, Imposto=R$ 6.08
[MLPriceService] [BATCH-1777314741827] [10/10] ✅ Sucesso: MLB4447679445 | Lucro: R$ 6.5 | Frete: R$ 12.35 | Taxa: R$ 6.08 (90ms)
[MLPriceService] [BATCH-1777314741827] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314741827] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (10 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314742871] 🚀 Iniciando lote de recalculo (10 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314742871] [1/10] 🔄 Processando item: MLB5512266166
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5512266166, Preço=25.9, Custo=11.31, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Creme Antitranspirante Racco 60g Hidratação Axilas Suave Unissex
[MLPriceService] Final Shipping Cost for MLB5512266166: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5512266166: Lucro=R$ 2.6, Frete=R$ 6.55, Imposto=R$ 1.81
[MLPriceService] [BATCH-1777314742871] [1/10] ✅ Sucesso: MLB5512266166 | Lucro: R$ 2.6 | Frete: R$ 6.55 | Taxa: R$ 1.81 (86ms)
[MLPriceService] [BATCH-1777314742871] [2/10] 🔄 Processando item: MLB5721449290
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5721449290, Preço=39.9, Custo=19.61, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB1265, TaxRate=7, Title=Bababell Bell Corpus Resistente Cheiro Intenso Babalu
[MLPriceService] Final Shipping Cost for MLB5721449290: 6.95
[MLPriceService] ✅ Cálculo finalizado para MLB5721449290: Lucro=R$ 4.96, Frete=R$ 6.95, Imposto=R$ 2.79
[MLPriceService] [BATCH-1777314742871] [2/10] ✅ Sucesso: MLB5721449290 | Lucro: R$ 4.96 | Frete: R$ 6.95 | Taxa: R$ 2.79 (89ms)
[MLPriceService] [BATCH-1777314742871] [3/10] 🔄 Processando item: MLB4573518157
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4573518157, Preço=94.9, Custo=51.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB32135, TaxRate=7, Title=Racco Depeeling Creme Depilatório + Brinde Aplicador Normal
[MLPriceService] Final Shipping Cost for MLB4573518157: 39.9
[MLPriceService] ✅ Cálculo finalizado para MLB4573518157: Lucro=R$ -16.83, Frete=R$ 39.9, Imposto=R$ 6.64
[MLPriceService] [BATCH-1777314742871] [3/10] ✅ Sucesso: MLB4573518157 | Lucro: R$ -16.83 | Frete: R$ 39.9 | Taxa: R$ 6.64 (87ms)
[MLPriceService] [BATCH-1777314742871] [4/10] 🔄 Processando item: MLB5780374878
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5780374878, Preço=21.21, Custo=6.7, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Brilho Labial Rosé Phallebeauty Hidrata E Aumenta Lábios Rose
[MLPriceService] Final Shipping Cost for MLB5780374878: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5780374878: Lucro=R$ 3.72, Frete=R$ 6.55, Imposto=R$ 1.48
[MLPriceService] [BATCH-1777314742871] [4/10] ✅ Sucesso: MLB5780374878 | Lucro: R$ 3.72 | Frete: R$ 6.55 | Taxa: R$ 1.48 (89ms)
[MLPriceService] [BATCH-1777314742871] [5/10] 🔄 Processando item: MLB5780096978
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB5780096978, Preço=21.21, Custo=6.7, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB29888, TaxRate=7, Title=Lip Gloss Big Mouth Phallebeauty Vegano Efeito Volume Rose
[MLPriceService] Final Shipping Cost for MLB5780096978: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB5780096978: Lucro=R$ 3.72, Frete=R$ 6.55, Imposto=R$ 1.48
[MLPriceService] [BATCH-1777314742871] [5/10] ✅ Sucesso: MLB5780096978 | Lucro: R$ 3.72 | Frete: R$ 6.55 | Taxa: R$ 1.48 (91ms)
[MLPriceService] [BATCH-1777314742871] [6/10] 🔄 Processando item: MLB2893331882
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB2893331882, Preço=78.9, Custo=48, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Kit 2 Desodorante Spray Jato Seco Intimos Racco M/f (1015) Perfume
[MLPriceService] Final Shipping Cost for MLB2893331882: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB2893331882: Lucro=R$ 6.58, Frete=R$ 7.75, Imposto=R$ 5.52
[MLPriceService] [BATCH-1777314742871] [6/10] ✅ Sucesso: MLB2893331882 | Lucro: R$ 6.58 | Frete: R$ 7.75 | Taxa: R$ 5.52 (88ms)
[MLPriceService] [BATCH-1777314742871] [7/10] 🔄 Processando item: MLB6031539702
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6031539702, Preço=229, Custo=140, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB199648, TaxRate=7, Title=Protetor Facial 70 Com Regenerador E Clareador Facial + Pós
[MLPriceService] Final Shipping Cost for MLB6031539702: 20.95
[MLPriceService] ✅ Cálculo finalizado para MLB6031539702: Lucro=R$ 19.96, Frete=R$ 20.95, Imposto=R$ 16.03
[MLPriceService] [BATCH-1777314742871] [7/10] ✅ Sucesso: MLB6031539702 | Lucro: R$ 19.96 | Frete: R$ 20.95 | Taxa: R$ 16.03 (84ms)
[MLPriceService] [BATCH-1777314742871] [8/10] 🔄 Processando item: MLB6031539828
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6031539828, Preço=229.2, Custo=140, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB199648, TaxRate=7, Title=Racco Kit Spray Aloe E Protetores Solar Rosto Corpo
[MLPriceService] Final Shipping Cost for MLB6031539828: 20.95
[MLPriceService] ✅ Cálculo finalizado para MLB6031539828: Lucro=R$ 20.12, Frete=R$ 20.95, Imposto=R$ 16.04
[MLPriceService] [BATCH-1777314742871] [8/10] ✅ Sucesso: MLB6031539828 | Lucro: R$ 20.12 | Frete: R$ 20.95 | Taxa: R$ 16.04 (88ms)
[MLPriceService] [BATCH-1777314742871] [9/10] 🔄 Processando item: MLB4357204405
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB4357204405, Preço=229.2, Custo=140, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB199648, TaxRate=7, Title=Kit Racco - Protetor Solar Fps70 + Sos Aloe + Fps30 Oferta
[MLPriceService] Final Shipping Cost for MLB4357204405: 20.95
[MLPriceService] ✅ Cálculo finalizado para MLB4357204405: Lucro=R$ 20.12, Frete=R$ 20.95, Imposto=R$ 16.04
[MLPriceService] [BATCH-1777314742871] [9/10] ✅ Sucesso: MLB4357204405 | Lucro: R$ 20.12 | Frete: R$ 20.95 | Taxa: R$ 16.04 (86ms)
[MLPriceService] [BATCH-1777314742871] [10/10] 🔄 Processando item: MLB3972046951
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB3972046951, Preço=25.99, Custo=11.65, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB44379, TaxRate=7, Title=Creme Desodorante Antitranspirante Protect Antiperspirante Fragrância Suave
[MLPriceService] Final Shipping Cost for MLB3972046951: 6.55
[MLPriceService] ✅ Cálculo finalizado para MLB3972046951: Lucro=R$ 2.33, Frete=R$ 6.55, Imposto=R$ 1.82
[MLPriceService] [BATCH-1777314742871] [10/10] ✅ Sucesso: MLB3972046951 | Lucro: R$ 2.33 | Frete: R$ 6.55 | Taxa: R$ 1.82 (98ms)
[MLPriceService] [BATCH-1777314742871] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314742871] ✨ Lote finalizado com sucesso. 10 itens atualizados.
[WORKER] Processando Lote de Precificação (2 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[MLPriceService] [BATCH-1777314743868] 🚀 Iniciando lote de recalculo (2 itens) para owner: f6c49f47-8654-4ca2-adda-5bb46606689a (Taxa: 7%)
[MLPriceService] [BATCH-1777314743868] [1/2] 🔄 Processando item: MLB6207617698
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6207617698, Preço=69.9, Custo=43.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB70617, TaxRate=7, Title=Kit Make Com Necessaire E Itens Essenciais Sarahs Gloss Nude
[MLPriceService] Final Shipping Cost for MLB6207617698: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB6207617698: Lucro=R$ 4.27, Frete=R$ 7.75, Imposto=R$ 4.89
[MLPriceService] [BATCH-1777314743868] [1/2] ✅ Sucesso: MLB6207617698 | Lucro: R$ 4.27 | Frete: R$ 7.75 | Taxa: R$ 4.89 (89ms)
[MLPriceService] [BATCH-1777314743868] [2/2] 🔄 Processando item: MLB6207564970
[MLPriceService] 🔍 Iniciando cálculo: Item=MLB6207564970, Preço=69.9, Custo=43.9, Extra=0, ForcedTax=7
[MLPriceService] 📊 Dados base: Category=MLB70617, TaxRate=7, Title=Kit Make Sarahs Beauty Cílios Gloss Cereja Necessaire
[MLPriceService] Final Shipping Cost for MLB6207564970: 7.75
[MLPriceService] ✅ Cálculo finalizado para MLB6207564970: Lucro=R$ 4.27, Frete=R$ 7.75, Imposto=R$ 4.89
[MLPriceService] [BATCH-1777314743868] [2/2] ✅ Sucesso: MLB6207564970 | Lucro: R$ 4.27 | Frete: R$ 7.75 | Taxa: R$ 4.89 (139ms)
[MLPriceService] [BATCH-1777314743868] 💾 Salvando resultados no banco de dados...
[MLPriceService] [BATCH-1777314743868] ✨ Lote finalizado com sucesso. 2 itens atualizados.
[WORKER] Processando Lote de Performance (31 itens) para f2260425-929d-46b0-9e07-579d266a302f
[RobotPerformance] 🔍 Processando lote de 31 itens para f2260425-929d-46b0-9e07-579d266a302f...
❌ [WORKER] Falha no job de performance 1898: Request failed with status code 500
[WORKER] Processando Lote de Performance (20 itens) para 0ea3b1ab-5663-4863-9a37-628871757988
❌ [WORKER] Falha no job de performance 1899: Nenhuma conta do Mercado Livre vinculada encontrada.
[WORKER] Processando Lote de Performance (20 itens) para 0ea3b1ab-5663-4863-9a37-628871757988
❌ [WORKER] Falha no job de performance 1900: Nenhuma conta do Mercado Livre vinculada encontrada.
[WORKER] Processando Lote de Performance (31 itens) para f2260425-929d-46b0-9e07-579d266a302f
[RobotPerformance] 🔍 Processando lote de 31 itens para f2260425-929d-46b0-9e07-579d266a302f...
❌ [WORKER] Falha no job de performance 1901: Request failed with status code 500
[WORKER] Processando Lote de Performance (20 itens) para 0ea3b1ab-5663-4863-9a37-628871757988
❌ [WORKER] Falha no job de performance 1902: Nenhuma conta do Mercado Livre vinculada encontrada.
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1903: Request failed with status code 500
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1904: Request failed with status code 500
[WORKER] Processando Lote de Performance (48 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 48 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
[Robot] 🔔 Alerta registrado para MLB MLB4506880907 (Tentativa 1).
[Robot] 🔔 Alerta registrado para MLB MLB4508024185 (Tentativa 1).
[Robot] 🔔 Alerta registrado para MLB MLB4507998723 (Tentativa 1).
[Robot] 🔔 Alerta registrado para MLB MLB6419296422 (Tentativa 1).
[Robot] 🔔 Alerta registrado para MLB MLB6419141250 (Tentativa 1).
[Robot] 🔔 Alerta registrado para MLB MLB6419128042 (Tentativa 1).
[Robot] 🔔 Alerta registrado para MLB MLB4506880907 (Tentativa 1).
[Robot] 🔔 Alerta registrado para MLB MLB4510343697 (Tentativa 1).
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1906: Request failed with status code 500
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1907: Request failed with status code 500
[WORKER] Processando Lote de Performance (48 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 48 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
[Robot] Alerta Recente: MLB MLB4506880907 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB4508024185 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB4507998723 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB6419296422 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB6419141250 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB6419128042 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB4506880907 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB4510343697 já notificado nos últimos 7 dias. Pulando.
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
[Robot] 🔔 Alerta registrado para MLB MLB3775096425 (Tentativa 1).
[Robot] 🔔 Alerta registrado para MLB MLB3670270198 (Tentativa 1).
[Robot] 🔔 Alerta registrado para MLB MLB5311295482 (Tentativa 1).
[Robot] 🔔 Alerta registrado para MLB MLB4013629857 (Tentativa 1).
[Robot] 🔔 Alerta registrado para MLB MLB3953431511 (Tentativa 1).
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1910: Request failed with status code 500
[WORKER] Processando Lote de Performance (48 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 48 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1911: Request failed with status code 500
[WORKER] Processando Lote de Performance (20 itens) para 0ea3b1ab-5663-4863-9a37-628871757988
❌ [WORKER] Falha no job de performance 1912: Nenhuma conta do Mercado Livre vinculada encontrada.
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1913: Request failed with status code 500
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1914: Request failed with status code 500
[WORKER] Processando Lote de Performance (22 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 22 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1916: Request failed with status code 500
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1917: Request failed with status code 500
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1918: Request failed with status code 500
[WORKER] Processando Lote de Performance (1 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 1 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1920: Request failed with status code 500
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1921: Request failed with status code 500
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
[Robot] Alerta Recente: MLB MLB4506880907 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB4508024185 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB4507998723 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB6419296422 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB6419141250 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB6419128042 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB4506880907 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB4510343697 já notificado nos últimos 7 dias. Pulando.
[WORKER] Processando Lote de Performance (1 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 1 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1924: Request failed with status code 500
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1925: Request failed with status code 500
[WORKER] Processando Lote de Performance (22 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 22 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1927: Request failed with status code 500
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
❌ [WORKER] Falha no job de performance 1928: Request failed with status code 500
[WORKER] Processando Lote de Performance (22 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 22 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...
[Robot] Alerta Recente: MLB MLB3775096425 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB3670270198 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB5311295482 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB4013629857 já notificado nos últimos 7 dias. Pulando.
[Robot] Alerta Recente: MLB MLB3953431511 já notificado nos últimos 7 dias. Pulando.
[WORKER] Processando Lote de Performance (50 itens) para f6c49f47-8654-4ca2-adda-5bb46606689a
[RobotPerformance] 🔍 Processando lote de 50 itens para f6c49f47-8654-4ca2-adda-5bb46606689a...