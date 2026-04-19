First Contentful Paint
2,7 s
"First Contentful Paint" marca o momento em que o primeiro texto ou imagem é disponibilizado. Saiba mais sobre a métrica "First Contentful Paint".
Largest Contentful Paint
2,9 s
"Maior exibição de conteúdo" marca o momento em que o maior texto ou imagem é exibido. Saiba mais sobre a métrica "Maior exibição de conteúdo"
Total Blocking Time
0 ms
Soma de todos os períodos entre "FCP" e "Tempo para interação da página", quando a duração da tarefa ultrapassa 50 ms, expressa em milésimos de segundo. Saiba mais sobre a métrica "Tempo total de bloqueio".
Cumulative Layout Shift
0
"Cumulative Layout Shift" mede o movimento de elementos visíveis na janela de visualização. Saiba mais sobre a métrica "Cumulative Layout Shift".
Speed Index
4,7 s
A métrica "Speed Index" mostra a rapidez com que o conteúdo de uma página é preenchido visivelmente. Saiba mais sobre o Speed Index.
Captured at 19 de abr. de 2026, 02:27 BRT
Moto G Power emulado with Lighthouse 13.0.1
Sessão de uma única página
Carregamento inicial da página
Limitação lenta de 4G
Using HeadlessChromium 146.0.7680.177 with lr
Ver Treemap
Screenshot
Screenshot
Screenshot
Screenshot
Screenshot
Screenshot
Screenshot
Screenshot
Mostrar auditorias relevantes para:

All

FCP

LCP

TBT

CLS
Insights
Renderizar solicitações de bloqueio Economia estimada de 480 ms
As solicitações estão bloqueando a renderização inicial da página, o que pode atrasar a LCP. Essas solicitações de rede podem ser deferidas ou colocadas inline para que fiquem fora do caminho crítico.LCPFCPFora da pontuação
URL
Tamanho da transferência
Duração
mercadomind.com.br Própria
20,9 KiB	380 ms
/assets/index-BlVJN7Yh.css(painel.mercadomind.com.br)
20,9 KiB
380 ms
Google Fonts cdn 
2,8 KiB	1.200 ms
/css2?family=Manrope:wght@400;500;600;700;800&display=swap(fonts.googleapis.com)
1,5 KiB
450 ms
/css2?family=Manrope:wght@200..800&display=swap(fonts.googleapis.com)
1,3 KiB
750 ms
Melhorar a entrega de imagens Economia estimada de 16 KiB
Reduzir o tempo de download das imagens pode melhorar o tempo de carregamento percebido da página e a LCP. Saiba mais sobre como otimizar o tamanho da imagemLCPFCPFora da pontuação
URL
Tamanho do recurso
Economia estimada
mercadomind.com.br Própria
16,8 KiB	16,5 KiB
M
<img src="/favicon.png" alt="M" class="h-6 w-6 md:h-8 rounded-full md:w-8 object-contain" loading="lazy">
/favicon.png(painel.mercadomind.com.br)
16,8 KiB
16,5 KiB
Usar um formato de imagem moderno (WebP, AVIF) ou aumentar a compactação da imagem pode aprimorar o tamanho do download da imagem.
14,1 KiB
Este arquivo de imagem é maior do que precisa ser (128x128) para as dimensões exibidas (42x42). Use imagens responsivas para reduzir o tamanho do download da imagem.
15,0 KiB
Árvore de dependência da rede
Evite encadear solicitações críticas reduzindo o tamanho das cadeias, o tamanho do download de recursos ou adiando o download de recursos desnecessários para melhorar o carregamento da página.LCPFora da pontuação
Latência máxima do caminho crítico: 757 ms
Navegação inicial
https://painel.mercadomind.com.br - 295 ms, 1,27 KiB
/css2?family=Manrope:wght@200..800&display=swap(fonts.googleapis.com) - 301 ms, 1,30 KiB
…v20/xn7gYHE41….woff2(fonts.gstatic.com) - 757 ms, 24,79 KiB
/assets/index-BShq_dNU.js(painel.mercadomind.com.br) - 616 ms, 59,76 KiB
/assets/index-BlVJN7Yh.css(painel.mercadomind.com.br) - 581 ms, 20,89 KiB
/css2?family=Manrope:wght@400;500;600;700;800&display=swap(fonts.googleapis.com) - 591 ms, 1,45 KiB
Origens pré-conectadas
As dicas de pré-conexão ajudam o navegador a estabelecer uma conexão mais cedo durante o carregamento da página, poupando tempo quando a primeira solicitação para essa origem é feita. A página fez a pré-conexão com as seguintes origens:
Origem
Fonte
https://fonts.googleapis.com/
head > link
<link rel="preconnect" href="https://fonts.googleapis.com">
https://fonts.gstatic.com/
head > link
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="">
https://mercadomind.com.br/
head > link
<link rel="preconnect" href="https://mercadomind.com.br">
Candidatos à pré-conexão
Adicione dicas de pré-conexão às suas origens mais importantes, mas tente não usar mais que 4.
Nenhuma outra origem é uma boa candidata para a pré-conexão
Use ciclos de vida eficientes de cache Economia estimada de 1.369 KiB
Um cache com ciclo de vida longo pode acelerar visitas repetidas à sua página. Saiba mais.LCPFCPFora da pontuação
Solicitação
Cache TTL
Tamanho da transferência
mercadomind.com.br Própria
2.013 KiB
/anuncio-lp/video-principal-mob-lp.mp4(mercadomind.com.br)
4 h
1.522 KiB
/anuncio-lp/precificar-lp-Mob.mp4(mercadomind.com.br)
4 h
491 KiB
Detalhamento da LCP
Terceiros
Esses insights também estão disponíveis no painel de desempenho do Chrome DevTools. Grave um rastro para ver informações mais detalhadas.
Diagnóstico
Reduza o JavaScript Economia estimada de 6 KiB
A redução de arquivos JavaScript pode diminuir o tamanho de payloads e o tempo de análise de scripts. Aprenda a diminuir o JavaScript.LCPFCPFora da pontuação
URL
Tamanho da transferência
Economia estimada
mercadomind.com.br Própria
27,4 KiB	5,6 KiB
/assets/ui-BaTEuSW9.js(painel.mercadomind.com.br)
27,4 KiB
5,6 KiB
Reduza o CSS não usado Economia estimada de 17 KiB
Para diminuir o consumo de bytes da atividade da rede, reduza as regras não usadas nas folhas de estilo e adie o CSS não usado para conteúdo acima da dobra. Aprenda a reduzir o CSS não usado.LCPFCPFora da pontuação
URL
Tamanho da transferência
Economia estimada
mercadomind.com.br Própria
20,3 KiB	17,0 KiB
/assets/index-BlVJN7Yh.css(painel.mercadomind.com.br)
20,3 KiB
17,0 KiB
Reduza o JavaScript não usado Economia estimada de 30 KiB
Para diminuir o consumo de bytes da atividade da rede, reduza o JavaScript não usado e adie o carregamento de scripts até que eles sejam necessários. Aprenda a reduzir o JavaScript não usado.LCPFCPFora da pontuação
URL
Tamanho da transferência
Economia estimada
mercadomind.com.br Própria
59,1 KiB	30,4 KiB
/assets/index-BShq_dNU.js(painel.mercadomind.com.br)
59,1 KiB
30,4 KiB
Evitar animações não compostas 4 elementos animados encontrados
Evitar tarefas longas da linha de execução principal 1 tarefa longa encontrada
Mais informações sobre o desempenho do seu aplicativo. Esses números não afetam diretamente o índice de desempenho.
Auditorias aprovadas (16)
Mostrar
93
Acessibilidade
Essas verificações destacam oportunidades para melhorar a acessibilidade do seu app da Web. A detecção automática só detecta um subconjunto de problemas e não garante a acessibilidade do seu app da Web. Portanto, também recomendamos o teste manual.
Contraste
As cores de primeiro e segundo plano não têm uma taxa de contraste suficiente.
Para muitos usuários, é difícil ou impossível ler textos com baixo contraste. Aprenda a fornecer contraste de cor suficiente.
Elementos com falha
na palma da mão.
<span class="text-slate-400 italic font-medium">
INCLUSO NO SEU PAINEL O controle total da sua conta na palma da mão. Métricas d…
<section class="py-12 md:py-20 bg-white relative">
Verifica se seu produto está na categoria certa.
<p class="text-slate-500 text-[10px] mt-0.5">
ASSISTENTE DE AUDITORIA Um robô cuidando da sua conta enquanto você dorme. Nos…
<section class="py-16 md:py-24 bg-[#0F172A] text-white relative overflow-hidden">
Analisa ficha técnica, GTIN e fotos.
<p class="text-slate-500 text-[10px] mt-0.5">
ASSISTENTE DE AUDITORIA Um robô cuidando da sua conta enquanto você dorme. Nos…
<section class="py-16 md:py-24 bg-[#0F172A] text-white relative overflow-hidden">
Alerta imediato sobre moderações do ML.
<p class="text-slate-500 text-[10px] mt-0.5">
ASSISTENTE DE AUDITORIA Um robô cuidando da sua conta enquanto você dorme. Nos…
<section class="py-16 md:py-24 bg-[#0F172A] text-white relative overflow-hidden">
Avisa sobre problemas na experiência de compra.
<p class="text-slate-500 text-[10px] mt-0.5">
ASSISTENTE DE AUDITORIA Um robô cuidando da sua conta enquanto você dorme. Nos…
<section class="py-16 md:py-24 bg-[#0F172A] text-white relative overflow-hidden">
ENCONTRANDO PERDAS DE CAIXA
<p class="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
Central de Alertas ENCONTRANDO PERDAS DE CAIXA Rodar Diagnóstico
<div class="p-4 md:p-6 lg:px-8 border-b border-slate-100 flex flex-col md:flex-row jus…">
MLB
<th class="h-12 text-left align-middle [&amp;:has([role=checkbox])]:pr-0 font-black text-…">
MLB MOTIVO DO ALERTA DESCRIÇÃO E IMPACTO Aguardando início do diagnóstico...
<div class="p-0 overflow-x-auto bg-slate-50/30">
Central de Alertas ENCONTRANDO PERDAS DE CAIXA Rodar Diagnóstico MLB MOTIVO D…
<div class="bg-white rounded-[2rem] border border-slate-200 shadow-2xl shadow-[#12385C…">
MOTIVO DO ALERTA
<th class="h-12 px-4 text-left align-middle [&amp;:has([role=checkbox])]:pr-0 font-black …">
MLB MOTIVO DO ALERTA DESCRIÇÃO E IMPACTO Aguardando início do diagnóstico...
<div class="p-0 overflow-x-auto bg-slate-50/30">
Central de Alertas ENCONTRANDO PERDAS DE CAIXA Rodar Diagnóstico MLB MOTIVO D…
<div class="bg-white rounded-[2rem] border border-slate-200 shadow-2xl shadow-[#12385C…">
Veja aqui oportunidades de melhorar a legibilidade do seu conteúdo.
Navegação
Os elementos de título não aparecem em uma ordem sequencial descendente
Títulos propriamente ordenados que não pulam níveis comunicam a estrutura semântica da página, facilitando a navegação e compreensão ao usar tecnologias adaptativas. Saiba mais sobre ordem de títulos.
Elementos com falha
Categorização
<h5 class="font-bold text-white text-xs tracking-tight">
Veja aqui oportunidades de melhorar a navegação por teclado no seu aplicativo.
Práticas recomendadas
O documento não tem um ponto de referência principal.
Um ponto de referência principal ajuda os usuários de leitores de tela a navegar em uma página da Web. Saiba mais sobre pontos de referência.
Elementos com falha
html
<html lang="en">