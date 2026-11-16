import { Router } from "express";
import { comUsuarioCentral, fonteCentral } from "../services/centralSupabaseFonte";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireSection } from "../middlewares/requireAdmin";
import { aprender, alertas, horariosLivres, diretrizes, ajustarDiretriz, sugestoesV3d, marcarSugestaoV3d, nivelDia, coberturaDia, ultimoPlano, planejar, horasFeed, rascunhoPlano, corrigirPlano, produzirPlano, calendarioDoPeriodo, editarPostPlano, removerPostPlano, aprovarPostsPlano, FORMATOS_PLANO, avisosDatas, aprovarCard, estoqueAprovado, candidatosPago, cardDetalhe, vouGravar, idCardValido, decidirRadar, definirHorarios, listRadar, pedirRodada, ultimaRodada, estadoCorrecoes, editarLegenda, jaGravei, desfazerGravei, painelVideos3d, pedirVideo3d, detalheVideo3d, aprovarPautaV3d, corrigirV3d, aprovarVideoV3d, tentarDeNovoV3d, excluirVideo3d, resolverPedido, pedirRefazerArte, enviarCapa, instagramHoje, planoDoCard, publicadorReal, listCards, localDay, mediana, METAS, metricas, pedirCorrecao, porFormato, selo, trocarHorario, semaforoHoje, proximoPost, indicadoresDias, indicadoresSemanas, storiesHistorico, segundaDe, diasDesde, storiesDoDia, historicoCard, bancoFotos, filaAprovacao, caixinhaDoDia, salvarCaixinha, classificarProblema, thumbDoCard, pedirSugestao, ultimaSugestao, carregarConfig, salvarConfig, filaCaixinhas, moverCaixinha, pedirGerarCaixinhas, descartarPost, aprovarCapa, corrigirCapa, enquadrarCapa, ultimaReorganizacao, pedirReorganizacao, aplicarReorganizacao, ultimaPauta, listaDescartes, gerarPostAgora, pautasRecentes, aprovarRoteiros, refazerRoteiro, descartarRoteiro, melhoresHorarios, audiosEmAltaCentral, buscarAudiosCentral, audioPorLinkCentral, salvarAudioCard } from "../services/centralMarketingService";

const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireSection("marketing")(req as AuthenticatedRequest, res, next)); // admin ou acesso extra "marketing"
router.use((req, _res, next) => comUsuarioCentral((req as AuthenticatedRequest).user?.email, next)); // auditoria com o e-mail de quem agiu
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); res.setHeader("X-Central-Fonte", fonteCentral()); next(); });

const isTaskId = idCardValido;
router.param("id", (_req, res, next, id) => (isTaskId(id) ? next() : res.status(400).json({ error: "Card inválido." })));
router.use(async (_req, _res, next) => { await carregarConfig().catch(() => null); next(); }); // metas editáveis valem em toda rota

const quemE = (req: any) => (req as AuthenticatedRequest).user?.email || "admin";
const acao = (fn: (req: any) => Promise<unknown>, erro: string) => async (req: any, res: any) => {
  try { res.json((await fn(req)) ?? { ok: true }); } catch (e: any) { res.status(e?.status === 409 ? 409 : 400).json({ error: e.message || erro }); }
};
router.get("/config", acao(() => carregarConfig(undefined, true), "Não foi possível ler as configurações."));
router.post("/config", acao((r) => salvarConfig(r.body), "Não foi possível salvar."));
// Áudio em alta (card 17tqamf70zv): lista do cache (6 h), busca com limite por minuto; 429 volta como 429 para a tela esperar.
const acaoAudio = (fn: (req: any) => Promise<unknown>, erro: string) => async (req: any, res: any) => {
  try { res.json(await fn(req)); } catch (e: any) { res.status(e?.status === 429 ? 429 : e?.status === 409 ? 409 : 400).json({ error: e.message || erro }); }
};
router.get("/audios", acaoAudio((r) => audiosEmAltaCentral(r.query.tipo, r.query.forcar === "1"), "Não foi possível ler os áudios em alta."));
const buscasPorPessoa = new Map<string, number[]>(); // 6 pedidos de busca por minuto por pessoa (além da trava global)
const limitarPessoa = (quem: string, agora = Date.now()) => {
  const m = (buscasPorPessoa.get(quem) || []).filter((t) => t > agora - 60_000);
  if (m.length >= 6) throw Object.assign(new Error("Muitas buscas seguidas. Espere um minuto."), { status: 429 });
  buscasPorPessoa.set(quem, [...m, agora]);
  if (buscasPorPessoa.size > 200) buscasPorPessoa.delete(buscasPorPessoa.keys().next().value as string);
};
router.get("/audios/busca", acaoAudio(async (r) => { limitarPessoa(quemE(r)); return buscarAudiosCentral(r.query.q, r.query.tipo); }, "Não foi possível buscar os áudios."));
router.get("/audios/link", acaoAudio(async (r) => { limitarPessoa(quemE(r)); return audioPorLinkCentral(r.query.u); }, "Não foi possível ler esse link de áudio."));
router.post("/audio/:id", acaoAudio((r) => salvarAudioCard(r.params.id, r.body, quemE(r)), "Não foi possível salvar o áudio."));
router.get("/melhores-horarios", acao(async (r) => { await carregarConfig(); return melhoresHorarios(r.query.n); }, "Não foi possível ler os horários do Instagram."));
router.get("/caixinhas/fila", acao(() => filaCaixinhas(), "Não foi possível ler a fila de caixinhas."));
router.post("/caixinhas/gerar", acao(async (r) => { await pedirGerarCaixinhas(r.body?.tema, r.body?.quantidade, quemE(r), undefined, undefined, { texto: r.body?.texto, destino: r.body?.destino, modo: r.body?.modo, visual: r.body?.visual, abertura: r.body?.abertura }); }, "Não foi possível pedir."));
router.post("/caixinhas/:id/mover", acao(async (r) => { await moverCaixinha(r.params.id, String(r.body?.dia || "")); }, "Não foi possível mover."));
router.post("/gravei/:id", acao(async (r) => { await jaGravei(r.params.id); }, "Não foi possível marcar."));
router.post("/gravei/:id/desfazer", acao(async (r) => { await desfazerGravei(r.params.id); }, "Não foi possível desfazer."));
router.get("/videos3d", acao(() => painelVideos3d(), "Não foi possível ler os vídeos."));
router.post("/videos3d", acao((r) => pedirVideo3d(r.body?.texto, quemE(r)), "Não foi possível pedir o vídeo."));
router.get("/videos3d/:id", acao((r) => detalheVideo3d(r.params.id), "Não foi possível abrir o vídeo."));
router.post("/videos3d/:id/aprovar-pauta", acao(async (r) => { await aprovarPautaV3d(r.params.id, r.body?.hash, quemE(r)); }, "Não foi possível aprovar a pauta."));
router.post("/videos3d/:id/corrigir", acao(async (r) => { await corrigirV3d(r.params.id, r.body?.texto, quemE(r)); }, "Não foi possível pedir a correção."));
router.post("/videos3d/:id/aprovar-video", acao(async (r) => { await aprovarVideoV3d(r.params.id, quemE(r)); }, "Não foi possível aprovar o vídeo."));
router.post("/videos3d/:id/excluir", acao(async (r) => { await excluirVideo3d(r.params.id, quemE(r)); }, "Não foi possível excluir o vídeo."));
router.post("/videos3d/:id/tentar", acao((r) => tentarDeNovoV3d(r.params.id, quemE(r)), "Não foi possível tentar de novo."));
router.post("/descartar/:id", acao(async (r) => { await descartarPost(r.params.id, r.body?.motivo, quemE(r)); }, "Não foi possível descartar."));
router.post("/capa/:id/aprovar", acao(async (r) => { await aprovarCapa(r.params.id); }, "Não foi possível aprovar a capa."));
router.post("/capa/:id/corrigir", acao(async (r) => { await corrigirCapa(r.params.id, String(r.body?.texto || ""), quemE(r)); }, "Não foi possível pedir a correção."));
router.post("/capa/:id/enviar", acao(async (r) => { await enviarCapa(r.params.id, r.body?.imagem, quemE(r)); }, "Não foi possível enviar a capa."));
router.post("/arte/:id/refazer", acao(async (r) => { await pedirRefazerArte(r.params.id); }, "Não foi possível pedir a arte."));
router.post("/capa/:id/enquadrar", acao(async (r) => { await enquadrarCapa(r.params.id, r.body?.imagem); }, "Não foi possível salvar a capa."));
router.get("/reorganizar", acao(async () => ({ reorganizacao: await ultimaReorganizacao() }), "Não foi possível ler a proposta."));
router.post("/reorganizar", acao((r) => pedirReorganizacao(r.body?.instrucao, r.body?.incluirAprovados, quemE(r), undefined, undefined, r.body?.dias), "Não foi possível pedir."));
router.post("/reorganizar/:id/aplicar", acao((r) => aplicarReorganizacao(r.params.id, r.body?.confirmaAprovados === true), "Não foi possível aplicar."));

router.get("/pauta", acao(async () => ({ pauta: await ultimaPauta() }), "Não foi possível ler a pauta."));
router.get("/planejar", acao(async (r) => {
  await carregarConfig();
  const dia = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const de = dia(r.query.de) || localDay(Date.now()), ate = dia(r.query.ate) || de;
  const producoes = await pautasRecentes();
  return { plano: await ultimoPlano(), producao: producoes[0] || await ultimaPauta(), producoes, calendario: await calendarioDoPeriodo(de, ate).catch(() => []), formatos: FORMATOS_PLANO, horas: horasFeed(), feed: METAS.feed };
}, "Não foi possível ler o plano."));
router.post("/planejar", acao((r) => planejar(r.body?.de, r.body?.ate, r.body?.instrucao, quemE(r)), "Não foi possível pedir as ideias."));
router.post("/planejar/:id/corrigir", acao(async (r) => { await corrigirPlano(r.params.id === "novo" ? await rascunhoPlano() : r.params.id, r.body?.texto, r.body?.travados, r.body?.riscados, quemE(r), undefined, undefined, r.body?.dia ?? null); }, "Não foi possível enviar a correção."));
router.post("/planejar/:id/post", acao(async (r) => { await carregarConfig(); await editarPostPlano(r.params.id === "novo" ? await rascunhoPlano() : r.params.id, r.body); }, "Não foi possível salvar a ideia."));
router.post("/planejar/:id/remover", acao(async (r) => { await removerPostPlano(r.params.id, r.body?.post); }, "Não foi possível tirar o post."));
router.post("/planejar/:id/aprovar", acao(async (r) => { await aprovarPostsPlano(r.params.id, r.body?.ids, r.body?.aprovado !== false); }, "Não foi possível aprovar."));
router.post("/planejar/gerar-agora", acao(async (r) => { await carregarConfig(); return gerarPostAgora(r.body, quemE(r)); }, "Não foi possível mandar gerar."));
router.post("/planejar/roteiro/:id/aprovar", acao((r) => aprovarRoteiros(r.params.id, r.body?.itens, quemE(r)), "Não foi possível aprovar o roteiro."));
router.post("/planejar/roteiro/:id/refazer", acao(async (r) => { await refazerRoteiro(r.params.id, r.body?.dia, r.body?.hora, r.body?.pedido, quemE(r)); }, "Não foi possível pedir o roteiro de novo."));
router.post("/planejar/roteiro/:id/descartar", acao(async (r) => { await descartarRoteiro(r.params.id, r.body?.dia, r.body?.hora); }, "Não foi possível descartar o roteiro."));
router.post("/planejar/:id/produzir", acao((r) => produzirPlano(r.params.id, quemE(r), undefined, undefined, r.body?.ids ?? null), "Não foi possível mandar gerar."));
router.get("/videos3d-sugestoes", acao(() => sugestoesV3d(), "Não foi possível ler as sugestões."));
router.post("/videos3d-sugestoes/:id/tirar", acao(async (r) => { await marcarSugestaoV3d(r.params.id); }, "Não foi possível tirar a sugestão."));
router.get("/diretrizes", acao(() => diretrizes(), "Não foi possível ler as diretrizes."));
router.post("/diretrizes", acao(async (r) => { await ajustarDiretriz(r.body?.acao, r.body?.id, r.body?.texto); }, "Não foi possível salvar a diretriz."));
router.get("/descartes", acao(async () => ({ descartes: await listaDescartes() }), "Não foi possível ler os descartes."));

const isDay = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

router.get("/hoje", async (_req, res) => {
  try {
    const hoje = localDay(Date.now()), ontem = localDay(Date.now() - 86_400_000);
    const seg = segundaDe(hoje);
    const [cards, proximos, ig, m, daSemana, hist] = await Promise.all([listCards(hoje, 1), listCards(hoje, 14), instagramHoje(hoje), metricas().catch(() => null),
      listCards(seg, 7).catch(() => [] as Awaited<ReturnType<typeof listCards>>), storiesHistorico().catch(() => ({} as Record<string, number>))]);
    const posts = m?.posts || [];
    const med = mediana(posts.map((p) => p.alcance));
    const doOntem = posts.filter((p) => localDay(Date.parse(p.data)) === ontem).sort((a, b) => b.alcance - a.alcance)[0] || null;
    const melhorOntem = doOntem ? { ...doOntem, mediana: med, selo: selo(doOntem.alcance, med) } : null;
    const esperando = proximos.filter((c) => c.state === "revisao" && !c.gravar);
    const aguardando = esperando.filter((c) => (c.day || "") < localDay(Date.now() + 7 * 86_400_000)).sort((a, b) => (a.due || 0) - (b.due || 0));
    const semaforo = semaforoHoje(ig, cards);
    const semana = indicadoresDias(diasDesde(seg, 7), daSemana, posts, hist).map((d) => d.dia > hoje ? { ...d, cumprido: null, nivel: null, cobertura: coberturaDia(d.dia, daSemana) }
      : d.dia === hoje ? { ...d, cumprido: d.cumprido ? true : null, nivel: d.cumprido ? "verde" : null } : { ...d, nivel: nivelDia(d) });
    const al = alertas(cards, ig);
    for (const p of posts.filter((p) => Date.parse(p.data) > Date.now() - 3 * 86_400_000 && med && p.alcance >= med * 1.3).slice(0, 2))
      al.push({ nivel: "atencao", texto: `Oportunidade: post ${Math.round((p.alcance / med - 1) * 100)}% acima da mediana`, detalhe: `"${p.legenda.slice(0, 60)}" — replicar o formato ou avaliar impulsionar.`, url: p.link });
    res.json({ dia: hoje, metas: METAS, esperandoPorTipo: { stories: esperando.filter((c) => c.formato === "story"), reels: esperando.filter((c) => c.formato === "reel"), feed: esperando.filter((c) => c.formato !== "story" && c.formato !== "reel") }, cards, aguardando, esperando: esperando.length, semaforo, proximo: proximoPost(proximos), semana, instagram: ig, alertas: al, melhorOntem });
  } catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler a Central agora." }); }
});

// Metas por mês (Kaue, 06/11): passado com a cor do dia, futuro com quanto já está aprovado para a data.
router.get("/metas", acao(async (r) => {
  const hoje = localDay(Date.now());
  const mes = /^\d{4}-\d{2}$/.test(String(r.query.mes || "")) ? String(r.query.mes) : hoje.slice(0, 7);
  const [a, mm] = mes.split("-").map(Number), n = new Date(Date.UTC(a, mm, 0)).getUTCDate();
  const dias = diasDesde(`${mes}-01`, n);
  const [cards, m, hist] = await Promise.all([listCards(`${mes}-01`, n), metricas().catch(() => null), storiesHistorico().catch(() => ({} as Record<string, number>))]);
  const limite28 = localDay(Date.now() - 27 * 86_400_000);
  const linhas = indicadoresDias(dias, cards, m?.posts || [], hist).map((d) => d.dia > hoje ? { ...d, tempo: "futuro", nivel: null, cobertura: coberturaDia(d.dia, cards) }
    : d.dia < limite28 ? { ...d, tempo: "sem-dado", nivel: null, cobertura: null }
    : { ...d, tempo: d.dia === hoje ? "hoje" : "passado", nivel: d.dia === hoje && !d.cumprido ? null : nivelDia(d), cobertura: d.dia === hoje ? coberturaDia(d.dia, cards) : null });
  return { mes, metas: METAS, linhas, erroInstagram: m?.erro || null };
}, "Não foi possível ler as metas."));
router.get("/semana", async (req, res) => {
  try {
    const de = isDay(req.query.de) ? String(req.query.de) : localDay(Date.now());
    const dias = Math.min(31, Math.max(1, Number(req.query.dias) || 7));
    res.json({ de, dias, cards: await listCards(de, dias) });
  } catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler o calendário agora." }); }
});

router.get("/stories", async (req, res) => {
  try {
    const dia = isDay(req.query.dia) ? String(req.query.dia) : localDay(Date.now());
    res.json({ dia, ...storiesDoDia(await listCards(dia, 1)) });
  } catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler os stories agora." }); }
});

router.get("/aprovar", async (_req, res) => {
  try {
    const hoje = localDay(Date.now());
    const cards = await listCards(hoje, 14);
    const agora = Date.now();
    const revisao = cards.filter((c) => c.state === "revisao" && !c.gravar);
    const aprovados = cards.filter((c) => (c.state === "aprovado" || c.state === "programado") && (c.due || 0) > agora && (c.due || 0) < agora + 7 * 86_400_000);
    res.json({ revisao, aprovados, cards: [...revisao, ...aprovados] });
  } catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler a fila de aprovação." }); }
});

// Fila de trabalho da aba Aprovar: classificação + contagem de correções por card, em lote e com cache curto.
router.get("/avisos-datas", async (_req, res) => {
  try { res.json({ avisos: await avisosDatas() }); }
  catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível conferir as datas agora." }); }
});

router.get("/fila", async (_req, res) => {
  try { res.json(await filaAprovacao()); }
  catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler a fila." }); }
});

router.post("/aprovar-lote", async (req, res) => {
  const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids.map(String).filter(isTaskId).slice(0, 30) : [];
  if (!ids.length) return res.status(400).json({ error: "Nenhum card selecionado." });
  const ok: string[] = [], falhas: Array<{ id: string; erro: string }> = [];
  for (const id of ids) {
    try { await aprovarCard(id); ok.push(id); } catch (e: any) { falhas.push({ id, erro: e.message || "falhou" }); }
  }
  res.json({ ok, falhas });
});

router.post("/aprovar/:id", async (req, res) => {
  try { await aprovarCard(req.params.id, undefined, { paraHoje: req.body?.paraHoje === true }); res.json({ ok: true }); }
  catch (e: any) { res.status(400).json({ error: e.message || "Não foi possível aprovar." }); }
});

// Caixinha para gravar: não vira aprovado e nunca é publicada.
router.post("/gravar/:id", async (req, res) => {
  try { await vouGravar(req.params.id); res.json({ ok: true }); }
  catch (e: any) { res.status(400).json({ error: e.message || "Não foi possível marcar." }); }
});

// Indicadores das últimas 4 semanas (seg a dom), só dias já fechados (até ontem).
router.get("/estoque", async (_req, res) => {
  try {
    const hoje = localDay(Date.now()), seg = segundaDe(hoje);
    res.json({ hoje, linhas: estoqueAprovado(await listCards(seg, 38), hoje, METAS) });
  } catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler o estoque." }); }
});

router.get("/indicadores", async (_req, res) => {
  try {
    const hoje = localDay(Date.now()), de = localDay(Date.parse(`${segundaDe(hoje)}T15:00:00Z`) - 21 * 86_400_000);
    const [cards, m, hist] = await Promise.all([listCards(de, 28), metricas(), storiesHistorico().catch(() => ({} as Record<string, number>))]);
    const dias = indicadoresDias(diasDesde(de, 28).filter((d) => d < hoje), cards, m.posts, hist);
    const todos = indicadoresDias(diasDesde(de, 28), cards, m.posts, hist);
    res.json({ de, hoje, metas: METAS, todos, dias, semanas: indicadoresSemanas(dias), storiesComHistorico: dias.some((d) => d.stories !== null), erroInstagram: m.erro });
  } catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler os indicadores." }); }
});

router.get("/aprender", acao(() => aprender(), "Não foi possível ler os aprendizados."));
router.get("/metricas", async (_req, res) => {
  try {
    const m = await metricas();
    const med = mediana(m.posts.map((p) => p.alcance));
    const desde = localDay(Date.now() - 7 * 86_400_000), hoje = localDay(Date.now());
    const previstos = (await listCards(desde, 7).catch(() => [])).filter((c) => c.day && c.day < hoje && c.state !== "standby").length;
    const publicados = m.posts.filter((p) => Date.parse(p.data) > Date.now() - 7 * 86_400_000).length;
    const alc = m.posts.reduce((s, p) => s + p.alcance, 0), interacoes = m.posts.reduce((s, p) => s + p.salvos + p.compart, 0);
    res.json({ ...m, mediana: med, posts: m.posts.map((p) => ({ ...p, selo: selo(p.alcance, med) })), formatos: porFormato(m.posts), candidatos: candidatosPago(m.posts),
      execucao: { publicados, previstos }, meioPorMil: alc ? Math.round((interacoes / alc) * 10000) / 10 : 0 });
  }
  catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler as métricas." }); }
});

router.get("/card/:id", async (req, res) => {
  try { res.json(await cardDetalhe(req.params.id)); }
  catch (e: any) { res.status(400).json({ error: e.message || "Não foi possível abrir o card." }); }
});

router.get("/card/:id/historico", async (req, res) => {
  try { res.json(await historicoCard(req.params.id)); }
  catch (e: any) { res.status(400).json({ error: e.message || "Não foi possível ler o histórico." }); }
});

router.get("/fotos", async (_req, res) => {
  try { res.json({ banco: await bancoFotos() }); }
  catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler o banco de fotos." }); }
});

router.post("/corrigir/:id", async (req, res) => {
  try {
    const user = (req as AuthenticatedRequest).user as any;
    await pedirCorrecao(req.params.id, String(req.body?.texto || ""), user?.email || "admin");
    res.json({ ok: true });
  } catch (e: any) { res.status(400).json({ error: e.message || "Não foi possível pedir a correção." }); }
});

const FORMATOS = ["reel", "story", "carrossel", "estatico"] as const;
router.get("/horarios-livres/:id", acao(async (r) => {
  const f = FORMATOS.find((x) => x === r.query.formato);
  if (!f) throw new Error("Formato inválido.");
  return horariosLivres(r.params.id, f);
}, "Não foi possível ler a agenda."));
router.post("/horario/:id", async (req, res) => {
  try { await trocarHorario(req.params.id, String(req.body?.dia || ""), Number(req.body?.hora), undefined, Number(req.body?.minuto) || 0); res.json({ ok: true }); }
  catch (e: any) { res.status(400).json({ error: e.message || "Não foi possível trocar o horário." }); }
});

router.get("/publicador", async (_req, res) => {
  try {
    const hoje = localDay(Date.now());
    const cards = (await listCards(hoje, 2)).filter((c) => (c.state === "aprovado" || c.state === "programado") && (c.due || 0) > Date.now() && !c.gravar);
    const planos = [];
    for (const c of cards.slice(0, 8)) {
      // ClickUp ocupado é da leitura, não do card: sobe o erro para a tela tentar de novo (não vira "problema do card").
      const p = await planoDoCard(c.id).catch((e) => { if (e?.status === 503) throw e; return { cardId: c.id, titulo: c.title, problemas: [e.message], midias: [] as Array<{ url: string; ok: boolean }>, tipo: "IMAGE", legenda: "", modo: "real" }; });
      planos.push({ ...p, day: c.day, hour: c.hour, formato: c.formato, acoes: p.problemas.map(classificarProblema) });
    }
    const ig = await instagramHoje(hoje);
    res.json({ modo: publicadorReal() ? "real" : "simulação", limite: ig.limite, planos, total: cards.length });
  } catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler o publicador." }); }
});

// Miniatura do card (1ª imagem anexada). A listagem do ClickUp não traz anexos; o painel pede uma a uma, sob demanda.
router.get("/thumb/:id", async (req, res) => {
  try { const thumb = await thumbDoCard(req.params.id, undefined, Number(req.query.v) || 0); res.setHeader("Cache-Control", "private, max-age=600"); res.json({ thumb }); }
  catch (e: any) { res.status(e?.status === 503 ? 503 : 400).json({ error: e.message || "Sem miniatura." }); }
});

// Sugestão de correção com IA (via vigia do Mac). Limite: 1 pedido a cada 30 s e 20 por hora por usuário.
const sugestoesUser = new Map<string, number[]>();
router.get("/sugestao/:id", async (req, res) => {
  try { res.json({ sugestao: await ultimaSugestao(req.params.id) }); }
  catch (e: any) { res.status(400).json({ error: e.message || "Não foi possível ler a sugestão." }); }
});
router.post("/sugestao/:id", async (req, res) => {
  try {
    const user = (req as AuthenticatedRequest).user as any;
    const quem = user?.email || "admin";
    const agora = Date.now(), hist = (sugestoesUser.get(quem) || []).filter((t) => agora - t < 3600_000);
    if (hist.length && agora - hist[hist.length - 1] < 30_000) return res.status(429).json({ error: "Aguarde 30 segundos entre um pedido e outro." });
    if (hist.length >= 20) return res.status(429).json({ error: "Limite de 20 sugestões por hora atingido." });
    const r = await pedirSugestao(req.params.id, req.body?.pontos, quem);
    if (r.nova) sugestoesUser.set(quem, [...hist, agora]);
    res.json(r);
  } catch (e: any) { res.status(400).json({ error: e.message || "Não foi possível pedir a sugestão." }); }
});

router.get("/radar", async (_req, res) => {
  try { res.json({ itens: await listRadar() }); }
  catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler o Radar." }); }
});

router.post("/radar/:id", async (req, res) => {
  try { await decidirRadar(req.params.id, String(req.body?.decisao || "")); res.json({ ok: true }); }
  catch (e: any) { res.status(400).json({ error: e.message || "Não foi possível salvar a decisão." }); }
});

const ultimoPedido = new Map<string, number>();
router.get("/rodada", async (_req, res) => {
  try { res.json({ rodada: await ultimaRodada() }); }
  catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler a rodada." }); }
});

router.get("/corrigir-agora", acao(async () => ({ cards: await estadoCorrecoes() }), "Não foi possível ler as correções."));
router.post("/legenda/:id", acao((r) => editarLegenda(r.params.id, r.body?.texto, r.body?.base, quemE(r)), "Não foi possível salvar a legenda."));
router.post("/resolver/:id", acao(async (r) => { await resolverPedido(r.params.id, quemE(r)); }, "Não foi possível marcar como resolvido."));

router.post("/rodada", async (req, res) => {
  try {
    const user = (req as AuthenticatedRequest).user as any;
    const quem = user?.email || "admin";
    // Corrigir agora: só os cards pedidos. Sem o limite de 1 por minuto (ele clica em vários seguidos); quem barra duplicidade é o pedido.
    if (req.body?.cards !== undefined) return res.json(await pedirRodada(quem, undefined, undefined, req.body.cards));
    if (Date.now() - (ultimoPedido.get(quem) || 0) < 60_000) return res.status(429).json({ error: "Aguarde um minuto entre um clique e outro." });
    ultimoPedido.set(quem, Date.now());
    const horarios = await definirHorarios();
    const r = await pedirRodada(quem);
    res.json({ horarios, ...r });
  } catch (e: any) { res.status(400).json({ error: e.message || "Não foi possível pedir a rodada." }); }
});

// Caixinha do dia: frase aberta no story, abertura e encerramento (a postagem fracionada é do vigia do Mac).
router.get("/caixinha", async (req, res) => {
  try { res.json(await caixinhaDoDia(isDay(req.query.dia) ? String(req.query.dia) : localDay(Date.now()))); }
  catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler a caixinha do dia." }); }
});

const ultimaCaixinha = new Map<string, number>();
router.post("/caixinha", async (req, res) => {
  try {
    const user = (req as AuthenticatedRequest).user as any;
    const quem = user?.email || "admin";
    if (Date.now() - (ultimaCaixinha.get(quem) || 0) < 10_000) return res.status(429).json({ error: "Aguarde alguns segundos entre um clique e outro." });
    ultimaCaixinha.set(quem, Date.now());
    const dia = isDay(req.body?.dia) ? String(req.body.dia) : localDay(Date.now());
    await salvarCaixinha(String(req.body?.acao || ""), req.body?.frase, quem, undefined, Date.now(), dia);
    res.json(await caixinhaDoDia(dia));
  } catch (e: any) { res.status(400).json({ error: e.message || "Não foi possível salvar a caixinha." }); }
});

export default router;
