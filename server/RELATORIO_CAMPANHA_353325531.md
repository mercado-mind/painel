# Relatório de Análise - Campanha 353325531

## Período Analisado
- **Data Início:** 03/02/2026
- **Data Fim:** 10/02/2026
- **Duração:** 7 dias

## Resultados da Requisição

### 📊 Estatísticas de Paginação

A API do Mercado Livre retornou os dados através de paginação com os seguintes parâmetros:
- **Limite por página:** 100 anúncios
- **Total de páginas consultadas:** 2 páginas
- **Total de anúncios retornados pela API:** 138 anúncios

### 🎯 Filtragem por Campanha

Dos 138 anúncios retornados pela API no período:
- **Anúncios da campanha 353325531:** 41 anúncios
- **Percentual:** 29.71% do total

### ✅ Filtragem por Status

Dos 41 anúncios da campanha 353325531, a distribuição por status é:

| Status  | Quantidade | Percentual |
|---------|-----------|------------|
| Active  | 25        | 60.98%     |
| Paused  | 6         | 14.63%     |
| Hold    | 10        | 24.39%     |
| **TOTAL** | **41**  | **100%**   |

## 🎯 RESPOSTA FINAL

**De acordo com o sistema, seriam exibidos: 25 anúncios**

### Justificativa:
O sistema aplica dois filtros principais:
1. **Filtro por Campanha:** Seleciona apenas anúncios da campanha 353325531 (41 anúncios)
2. **Filtro por Status:** Seleciona apenas anúncios com status "active" (25 anúncios)

## 📁 Arquivos Gerados

1. **campaign_353325531_all_ads.json** (249 KB)
   - Contém todos os 138 anúncios retornados pela API
   - Dados brutos sem filtros

2. **campaign_353325531_filtered.json** (73 KB)
   - Contém os 41 anúncios filtrados por campanha
   - Inclui todos os status (active, paused, hold)

3. **campaign_353325531_active.json** (46 KB)
   - Contém os 25 anúncios ativos
   - **Este é o conjunto final exibido pelo sistema**

## 🔍 Observações Técnicas

### Comportamento da API
- A API do Mercado Livre retorna anúncios de todas as campanhas quando não se especifica o filtro `campaign_ids` nos parâmetros
- O sistema implementa filtragem manual (client-side) para garantir precisão
- A paginação funciona corretamente com offset incremental de 100

### Lógica de Filtragem do Sistema
Conforme implementado em `mlMetricsService.ts` (linhas 144-156):

```typescript
// 1. Filtrar por Campanha se solicitado
if (campaignId) {
    const targetCampaignId = campaignId.toString();
    filteredAds = filteredAds.filter((ad: any) => ad.campaign_id?.toString() === targetCampaignId);
}

// 2. Filtrar apenas pelos ATIVOS
filteredAds = filteredAds.filter((ad: any) => ad.status === 'active');
```

## 📈 Métricas Adicionais

- **Taxa de anúncios ativos:** 60.98% dos anúncios da campanha estão ativos
- **Taxa de anúncios pausados:** 14.63% estão pausados
- **Taxa de anúncios em hold:** 24.39% estão em espera

---

**Data do Relatório:** 11/02/2026
**Gerado por:** Sistema de Análise de Métricas ML


03-fev-2026	10-fev-2026	Visibilidade (Curva C)	1 Água Destilada 5 Litros P/autoclave E Limpeza Cpap Destill	MLB4422426167	Ativo	24
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	4 Água Destilada 5 Litros P/autoclave E Limpeza Cpap Destill	MLB4422311737	Ativo	115
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	5 Adaptadores De Tomada Universal Espanha Portugal França Alemanha - Shaolong	MLB3938645063	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	6 Corante Tupy Tingir Tecido Roupas Artesanato Tintura Preto	MLB6207921724	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	6 Corante Tupy Tingir Tecido Roupas Artesanato Tintura Preto	MLB6207552140	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	6 Corante Tupy Tingir Tecido Roupas Artesanato Tintura Preto	MLB4450210535	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Adaptador Universal Viagem Mundial 2 Unid Black Friday	MLB5830349334	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Auxiliar Partida Bateria Portátil + Compressor Ar Carro Moto	MLB4050229293	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Cabo Chupeta Resistente Picape Moto Carro 800a 12v 2,5m	MLB4251505537	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Cabo Chupeta Resistente Picape Moto Carro 800a 12v 2,5m	MLB4251505537	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Cabo Chupeta Transmissão Carga 1200a Carro Caminhão Bateria Idea Vermelho/preto	MLB5660953218	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Cabo Chupeta Transmissão Carga 1200a Carro Caminhão Bateria Idea Vermelho/preto	MLB5660953218	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Cabo De Carga Bateria Chupeta 1200a Caminhão Carro Moto 2,5m	MLB3965142431	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Cabo De Carga Bateria Chupeta 1200a Caminhão Carro Moto 2,5m	MLB3965142431	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Cabo Para Chupeta Auxiliar De Partida Automotivo 800a 2,5mts	MLB4251634665	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Cabo Para Chupeta Auxiliar De Partida Automotivo 800a 2,5mts	MLB4251634665	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Cabo Resistente 800a Fazer Chupeta Carro Picape Caminhão 2,5	MLB4251505497	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Cabo Resistente 800a Fazer Chupeta Carro Picape Caminhão 2,5	MLB4251505497	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Capa Anti Shock + 2 Películas Curvada P/ Motorola Edge 60	MLB5771948140	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Capa Anti Shock + Película Cerâmica iPhone 11 Ao 17 Pro Max	MLB5378181564	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Capa Anti Shock + Película Cerâmica iPhone 11 Ao 17 Pro Max	MLB5378181564	Desativada	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Capa Anti Shock Moto Edge 60 Fusion + 2 Películas Curvada 3d	MLB5772036086	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Capa Capinha + Película P/ Samsung Galaxy S25 Plus Ultra	MLB5402836602	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Capa Magnética Película Anti-spy iPhone 12 Ao 17 Pro Max	MLB5606425272	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Capa iPhone 17 Magnética + Película Privacidade 9d + Kit	MLB5806665982	Pausado	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Capa iPhone 17 Magsafe + Película Privacidade 9d + Kit	MLB5784022236	Desativada	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Capinha + Película Flexível iPhone 17 Anti Impacto	MLB5813010958	Desativada	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Capinha Anti Impacto + Película Para Redmi 14c / Poco C75	MLB5627261094	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Capinha Anti Shock + Película 9d iPhone 17 Air/pro/pro Max	MLB5813089496	Desativada	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Capinha Magsafe Iphone17 Película 3d Privada Kit De Limpeza	MLB5782867954	Pausado	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Capinha iPhone 17 Magsafe + Película Privacidade 9d	MLB5806665720	Pausado	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Case iPhone 17 Pro Max Anti Shock + Película 9d	MLB5812973026	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Case iPhone 17 Pro Max Anti Shock + Película 9d	MLB5812973026	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Corante Para Tecido Kit 6 Cores Com Fixador Tupy	MLB4458451995	Ativo	28
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Corante Tecido Tingir Roupa Cores Kit C/ 6un + Fixador Tupy	MLB4458257429	Ativo	31
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Corante Tecido Tingir Roupa Verde Kit C/ 2un + Fixador Tupy	MLB6190361926	Ativo	17494
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Corante Tupy Azul Índigo + Fixador Tupyfix Tingir Roupa	MLB6207520300	Ativo	2381
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Corante Tupy Azul Índigo 2 Un + Fixador Tupyfix Tingidor	MLB4450194287	Ativo	53
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Corante Tupy Kit 2 Tubos Para Tingir Tecidos E Roupas Preto	MLB6190383588	Ativo	4137
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Corante Tupy Kit 6 Tubos Para Tingir Roupas E Tecidos Preto	MLB6187723436	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Corante Tupy Kit 6 Tubos Preto Para Tecidos + Tupyfix	MLB4432622899	Ativo	2460
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Corante Tupy Para Tecidos Kit 2 Un Para Tingir Pintar Roupas	MLB6190474504	Ativo	23529
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Corante Tupy Tingir Roupa Cores 2 Un + 1 Fixador Tupyfix	MLB5930708768	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Corante Tupy Tingir Roupa Cores 2 Un + 1 Fixador Tupyfix	MLB5930708768	Desativada	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Corante Tupy Vermelho 2 Un + Fixador Tupyfix Tingidor	MLB6207608290	Ativo	33
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Corantes Tupy 2 Un + 1 Fixador Tupyfix Tingir Cores Roupa	MLB5930647224	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Corrente Cordão Smartphone Pendurado Ajustável	MLB5996544256	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Difusor Aromatizador De Óleos Essenciais Ultrassônico 500ml Madeira 110v/220v	MLB5810620668	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Difusor Aromático 500ml Controle Remoto Bivolt Led Madeira 110v/220v	MLB5810672178	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Difusor Aromático 500ml Controle Remoto Bivolt Led Madeira 110v/220v	MLB5810672178	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Difusor Ultrassônico 500ml Com Luz Led E Timer Madeira 110v/220v	MLB5810672278	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Difusor Ultrassônico 500ml Com Luz Led E Timer Madeira 110v/220v	MLB5810672278	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Estojo 36 Canetinhas Touch Ponta Dupla Colorir E Desenhar	MLB5507600936	Desativada	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Kit 2 Adaptador Universal Tomada Promoção Black Friday	MLB4265197997	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit 2 Adaptador Universal Tomada Promoção Black Friday	MLB4265197997	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit 2 Corantes Tupy Azul Índigo + Fixador Tupyfix Tingidor	MLB6207482650	Ativo	26
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit 2 Corantes Tupy Marrom + Fixador Tupyfix Tingidor 	MLB6207648204	Ativo	7856
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit 2 Corantes Tupy Marrom + Fixador Tupyfix Tingir Roupa	MLB6207441352	Ativo	6972
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit 2 Corantes Tupy Verde + Fixador Tupyfix Tingidor 	MLB6194756292	Ativo	2742
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit 2 Corantes Tupy Vermelho + Fixador Tupyfix Tingidor	MLB6207659408	Ativo	17
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit 2 Películas Curvada + Capinha Moto Edge 50 Pro/fusion	MLB5774449454	Desativada	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit 4 Água Destilada 5 Litros P/autoclave E Cpap Destill	MLB4422361519	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit 5 Adaptador Tomada Universal Para Viagem Internacional 127/220v	MLB3931427493	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit 6 Corante Tupy Preto Para Tingir Roupas E Tecidos	MLB6187800782	Ativo	13076
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit 6 Corantes Para Tecido Com Fixador Tupy Tingir Roupas	MLB4458477675	Ativo	72
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit 6 Corantes Tupy Preto Tingir Tecidos + Fixador Tupyfix	MLB4432519287	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit Capa Anti Shock + 2 Películas Curvada Edge 50 Pro	MLB4241011049	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit Capa Magsafe iPhone 17 + Película Privacidade 9d + Kit	MLB5783974940	Pausado	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit Capa Magsafe iPhone 17 Pro Max Air+película Privacidade	MLB5806626996	Desativada	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit Capa Moto Edge 60 Fusion+2 Películas Vidro Curvada	MLB4239432975	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit Capinha + 2 Películas Curvada Motorola Edge 50 Fusion	MLB4240836341	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit Case Capinha + Película 9d Flexível P/ iPhone 16e	MLB4058936011	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit Corante Para Roupa E Tecido Preto 2 Un	MLB6190524518	Ativo	35
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit Corante Tupy Marrom 2 Un + Fixador Tupyfix Tingir Roupa	MLB6207584258	Ativo	10379
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit Corante Tupy Preto 6 Unidades Com Fixador Tupyfix	MLB4432571579	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit Corante Tupy Vermelho 2 Un + Fixador Tupyfix Tingidor 	MLB6207465930	Ativo	37
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Kit Tupy Corante Para Tecidos E Roupas Preto Com 6 Tubos	MLB6187699458	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Marcadores De Ponta De Pincel Duplo Touch De 36 Cores	MLB5661438394	Desativada	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Película Curvada Edge 60 Pro Fusion Vidro Temperado 3d 9h	MLB5745242514	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Película Curvada Moto Edge 60 Pro Fusion 3d Proteção Total	MLB5745242592	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Película Curvada Moto Edge 60 Pro Fusion 3d Proteção Total	MLB5745242592	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Película Curvada Redmi Note 13/14 Pro Plus E Pocox7 9h	MLB5835728670	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Película Curvada Redmi Note 13/14 Pro Plus E Pocox7 9h	MLB5613396464	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Película De Vidro Cuvada 3d Para Motorola Edge 60 Motorola Edge 60 Pro Motorola Edge 60 Fusion Tela 6.7 	MLB5980070712	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Película Motorola Edge 50 Fusion Pro Ultra G85 Vidro Curvado	MLB4223638411	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Película Vidro 3d 9h Moto Edge 50 Fusion Pro Ultra G85	MLB4223650931	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Película Vidro Curvada Motorola Edge 60 Pro Fusion 9h 3d	MLB4224892517	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Película Vidro Curvada Motorola Edge 60 Pro Fusion 9h 3d	MLB4224892517	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Película Vidro Curvada Para Redmi Note 13 14 Pro Plus 5g	MLB4267321213	Movido	0
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Película Vidro Curvada Para Redmi Note 13 Pro Plus 5g	MLB4267334479	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Película Vidro Curvada Proteção Total Para Xiaomi Poco X7 5g	MLB5992711078	Pausado	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Película Vidro Curvado 9h Moto Edge 50 Fusion Pro Ultra G85	MLB4223574513	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Película iPhone Privacidade Cerâmica 9d Premium	MLB4345884471	Ativo	4102
03-fev-2026	10-fev-2026	visibilidade (Curva C)	Quebra Sol Para Brisa Carro Guarda Chuva Protetor Uv	MLB5691656064	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Quebra Sol Para Brisa Carro Guarda Chuva Protetor Uv	MLB5691656064	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Tingidor Corante Tupy Verde + Fixador Para Tecidos E Roupas	MLB6194781958	Ativo	72
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Umidificador De Ar Grande 5l Bivolt Bmax 2 Em 1 Premium Branco 127/220v	MLB4224552523	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Umidificador Torre 5l Bmax 2 Em 1 Silencioso Super Potente Branco 127/220v	MLB4224475551	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Umidificador Ultrassônico 2 Em 1 Bmax 5l Bivolt Silencioso Branco 127/220v	MLB4224590893	Movido	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Vestido Midi Feminino Canelado Elegante Gola Alta Colado	MLB4046212211	Desativada	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Vestido Tubinho Manga Longa Bufante Princesa Canelado	MLB5369175382	Desativada	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Água Destilada 5 Litros P/autoclave E Limpeza Cpap Destill	MLB4422515303	Pausado	0
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Água Destilada 5 Litros P/autoclave Limpeza Cpap 4 Unidades	MLB4422529191	Ativo	53
03-fev-2026	10-fev-2026	Visibilidade (Curva C)	Água Destilada 5 Litros P/autoclave Limpeza Cpap Destill 1un	MLB4422451799	Ativo	39
