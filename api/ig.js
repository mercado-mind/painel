// Automação própria de comentários → direct do @kaue.fontana (Instagram API com Instagram Login).
// Código do post: resposta privada com o botão do material → toque → botão para a página curta → 30 min depois, convite (api/convite).
// Qualquer outro comentário: direct de abertura; só depois de o direct dar certo sai a resposta pública.
// Funil por botões: vende? → faturamento → R$ 30 mil ou mais vai para o formulário de diagnóstico; os demais ganham um material
// pela página curta (deixam o WhatsApp e entram na trilha de venda).
// MODO_TODOS=ativo liga a resposta a todo comentário; o padrão é sombra (só conta o que faria). IG_DESLIGADO=1 para tudo.
const crypto = require("crypto");
const { BASE, ig, enviar, botaoLink, botaoResposta, botoesResposta, lerCorpo, agendarConvite } = require("../lib/ig");
const travas = require("../lib/travas");
const TEXTOS = require("../textos.json");

// Cadastro de materiais (materiais.json): cada palavra-chave tem nome, título da página e PDF. A rotina de pauta acrescenta palavras novas e publica.
const CADASTRO = require("../materiais.json");
const MATERIAL = Object.fromEntries(Object.entries(CADASTRO).map(([k, v]) => [k, { nome: v.nome, botao: v.botao || "Quero o material", lp: `${BASE}/${k.toLowerCase()}` }]));
const DIAGNOSTICO = "Show! Pra gente olhar a sua conta: você já vende no Mercado Livre? Quanto ela fatura por mês, mais ou menos? Minha equipe vai te chamar por aqui.";
const PALAVRAS = [...Object.keys(MATERIAL), "DIAGNOSTICO"];
const PARAR = new Set(["PARAR", "PARE", "SAIR", "NAO QUERO", "NAO QUERO MAIS"]);
// Sem resposta automática: quem está reclamando ou falando de assunto jurídico fica para o time.
const SILENCIO = /\b(GOLP\w*|FRAUD\w*|PROCON|RECLAME AQUI|ADVOGAD\w*|PROCESS(O|OS|AR|ANDO)|DENUNCI\w*|CALOT\w*|PICARET\w*|ENGANA\w*)\b/;
const PEDIDO = /\b(QUERO|ME MANDA|MANDA|MATERIAL|LINK|PDF|CHECKLIST|COMO FACO|ONDE)\b/;

const norm = (t) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const limpo = (t) => norm(t).replace(/[^A-Z0-9]+/g, " ").trim();
// BLACK01 também vale escrito BLACK 01.
function palavra(texto) {
  const base = limpo(texto);
  const t = ` ${base} ${base.replace(/([A-Z]) (\d)/g, "$1$2")} `;
  return PALAVRAS.find((k) => t.includes(` ${k} `)) || null;
}
const ligado = () => (process.env.IG_DESLIGADO || "").trim() !== "1";
const ativo = () => process.env.MODO_TODOS === "ativo";
const excluido = (usuario) => (process.env.EXCLUIR_USUARIOS || "").toLowerCase().split(",").map((u) => u.trim()).filter(Boolean).includes(String(usuario || "").toLowerCase());
const sorteia = (lista) => lista[Math.floor(Math.random() * lista.length)];

// 1ª mensagem (resposta privada ao comentário): pede um toque para abrir a conversa.
function primeira(k) {
  if (k === "DIAGNOSTICO") return [{ text: DIAGNOSTICO }];
  const m = MATERIAL[k];
  return [
    botaoResposta(`Fala! Separei ${m.nome} que a gente usa nas contas da Mercado Mind. Toca no botão que eu te mando agora 👇`, m.botao, `MATERIAL:${k}`),
    botaoLink(`Fala! Aqui está ${m.nome} que a gente usa nas contas da Mercado Mind. Preenche rapidinho seus dados e ele abre na hora 👇`, "Liberar material", m.lp),
  ];
}
// Entrega: botão para a página curta que libera o material.
function entrega(k) {
  const m = MATERIAL[k];
  const texto = `Aqui está 👇 Preenche rapidinho seus dados (leva 10 segundos) e ${m.nome} abre na hora.`;
  return [botaoLink(texto, "Liberar material", m.lp), { text: `${texto}\n${m.lp}` }];
}
function abertura() {
  const texto = sorteia(TEXTOS.direct_abertura);
  return [botoesResposta(texto, [["Já vendo", "VENDE:SIM"], ["Ainda não", "VENDE:NAO"]]), { text: texto }];
}

// 02/12: sem link de grupo grátis no direct. Quem não chega ao diagnóstico ganha um material pela página curta:
// assim deixa o WhatsApp e entra na trilha, que vende o curso ou a comunidade.
function material(texto, chave) {
  const m = MATERIAL[chave];
  if (!m) return diagnostico();
  return [botaoLink(texto, "Liberar material", m.lp), { text: `${texto}\n${m.lp}` }];
}
function diagnostico() {
  const texto = TEXTOS.direct_diagnostico, lp = `${BASE}/diagnostico`;
  return [botaoLink(texto, "Quero o diagnóstico", lp), { text: `${texto}\n${lp}` }];
}
// Cada toque leva ao próximo passo do funil; o contador mede onde a pessoa para.
const FUNIL = {
  "VENDE:SIM": ["botao_vendo", () => [botoesResposta(TEXTOS.direct_faturamento, [["Até R$ 30 mil", "FAT:BAIXO"], ["R$ 30 a 100 mil", "FAT:MEDIO"], ["Acima de R$ 100 mil", "FAT:ALTO"]]), { text: TEXTOS.direct_faturamento }]],
  "VENDE:NAO": ["botao_ainda_nao", () => material(TEXTOS.direct_material_nao_vende, "IMAGENS")],
  "FAT:BAIXO": ["fat_baixo", () => material(TEXTOS.direct_material_vende, "VILAO")],
  // 02/12: R$ 30 a 100 mil já é perfil da gestão (antes ia para o grupo grátis).
  "FAT:MEDIO": ["fat_medio", diagnostico],
  "FAT:ALTO": ["fat_alto", diagnostico],
};

function assinaturaOk(raw, header) {
  if (!process.env.IG_APP_SECRET) return false;
  const esperado = "sha256=" + crypto.createHmac("sha256", process.env.IG_APP_SECRET).update(raw).digest("hex");
  return header && header.length === esperado.length && crypto.timingSafeEqual(Buffer.from(header), Buffer.from(esperado));
}

async function entregar(igsid, k) {
  if (k === "DIAGNOSTICO") return enviar({ id: igsid }, [{ text: DIAGNOSTICO }]);
  const ok = await enviar({ id: igsid }, entrega(k));
  if (ok) await agendarConvite(igsid);
  return ok;
}

// Comentário com código: é um pedido explícito, então segue mesmo sem Redis (a resposta privada só é aceita uma vez por comentário).
async function comentarioComCodigo(v, k) {
  let liberado = true;
  try {
    liberado = !(await travas.disjuntorAberto()) && (await travas.primeiraVezComentario(v.id)) && (await travas.tetoMaterialHora());
  } catch (e) { console.log("travas_indisponiveis", String(e.message)); }
  if (!liberado) { await travas.contar("codigo_barrado"); return; }
  const enviado = await enviar({ comment_id: v.id }, primeira(k));
  // a resposta privada só é aceita uma vez por comentário: se falhar (já respondido ou fora do prazo), não comenta em público
  if (enviado) await ig(`/${v.id}/replies`, { message: await travas.escolherFrase(TEXTOS.publico_material, "material") });
  await travas.contar(enviado ? "codigo_enviado" : "codigo_falhou");
  console.log("comentario", k, v.id, enviado ? "ok" : "falhou");
}

// Qualquer outro comentário: sem Redis não responde (as travas são condição do parecer de segurança).
async function comentarioGeral(v) {
  const media = (v.media && v.media.id) || "sem-post";
  if (excluido(v.from.username)) return travas.contar("geral_excluido");
  // 04/12: resposta a outro comentário não aceita resposta privada (a Meta devolve "invalid for a private reply").
  if (v.parent_id) { console.log("comentario_geral_resposta", v.id); return travas.contar("geral_resposta_ignorada"); }
  try {
    if (await travas.disjuntorAberto()) return travas.contar("geral_disjuntor");
    if (await travas.suprimido(v.from.id)) return travas.contar("geral_parou");
    if (!(await travas.primeiraVezComentario(v.id))) return travas.contar("geral_repetido");
    if (!(await travas.primeiraVezPessoa(v.from.id))) return travas.contar("geral_pessoa_24h");
    if (!(await travas.tetoGeralHora()) || !(await travas.tetoPostHora(media))) {
      await travas.liberarPessoa(v.from.id);
      return travas.contar("geral_teto");
    }
  } catch (e) {
    console.log("travas_indisponiveis", String(e.message));
    return travas.contar("geral_sem_travas");
  }
  if (!ativo()) { console.log("sombra_geral", v.id); return travas.contar("geral_sombra"); }
  const enviado = await enviar({ comment_id: v.id }, abertura());
  if (enviado) await ig(`/${v.id}/replies`, { message: await travas.escolherFrase(TEXTOS.publico_geral, "geral") });
  // Falhou: libera a pessoa (senão ela fica 24 h travada e um próximo comentário válido também não recebe nada).
  else await travas.liberarPessoa(v.from.id).catch(() => {});
  await travas.contar(enviado ? "geral_enviado" : "geral_falhou");
  // Para diagnosticar as falhas: produto da mídia (anúncio, reels, feed) e se é resposta.
  console.log("comentario_geral", v.id, enviado ? "ok" : "falhou", (v.media && v.media.media_product_type) || "-", v.parent_id ? "resposta" : "raiz");
}

async function tratarComentario(v, meuId) {
  // sem autor não dá para saber se é o próprio perfil: não responde
  if (!v.id || !v.from || !v.from.id || v.from.id === meuId) return;
  const k = palavra(v.text);
  await travas.contar("comentario");
  await travas.contar(k ? "tipo_codigo" : !limpo(v.text) ? "tipo_so_emoji" : PEDIDO.test(limpo(v.text)) ? "tipo_pedido_sem_codigo" : "tipo_texto");
  if (!ligado()) return;
  if (SILENCIO.test(limpo(v.text))) return travas.contar("silencio");
  if (k) return comentarioComCodigo(v, k);
  // resposta em cadeia sem código nunca é automática: evita conversa do robô com quem respondeu a ele
  if (v.parent_id) return travas.contar("cadeia");
  return comentarioGeral(v);
}

async function tratarDirect(m, meuId) {
  if (!m.sender || m.sender.id === meuId || !ligado()) return;
  try { if (await travas.disjuntorAberto()) return travas.contar("direct_disjuntor"); } catch (e) { console.log("travas_indisponiveis", String(e.message)); }
  const payload = (m.postback && m.postback.payload) || "";
  const mid = (m.postback && m.postback.mid) || (m.message && m.message.mid);
  if (payload || (m.message && !m.message.is_echo)) {
    // entrega repetida do webhook não pode repetir mensagem
    try { if (mid && !(await travas.primeiroEvento(mid))) return; } catch (e) { console.log("travas_indisponiveis", String(e.message)); }
  }
  if (payload.startsWith("MATERIAL:")) {
    const k = payload.slice(9);
    if (!MATERIAL[k]) return;
    console.log("toque", k, (await entregar(m.sender.id, k)) ? "ok" : "falhou");
    return;
  }
  if (FUNIL[payload]) {
    const [contador, passo] = FUNIL[payload];
    const ok = await enviar({ id: m.sender.id }, passo());
    return travas.contar(ok ? contador : `${contador}_falhou`);
  }
  if (!m.message || m.message.is_echo) return;
  const texto = limpo(m.message.text);
  if (PARAR.has(texto)) {
    // só confirma se ficou gravado; sem gravar, a equipe vê a mensagem na conversa e o log avisa
    try { await travas.suprimir(m.sender.id); } catch (e) { console.log("suprimir_falhou", String(e.message)); return; }
    await enviar({ id: m.sender.id }, [{ text: TEXTOS.direct_parou }]);
    return travas.contar("pediu_parar");
  }
  // no direct, só a mensagem que é exatamente o código: palavra comum no meio da conversa não dispara material
  const k = palavra(texto);
  if (!k || limpo(k) !== texto.replace(/([A-Z]) (\d)/g, "$1$2")) return;
  console.log("direct", k, (await entregar(m.sender.id, k)) ? "ok" : "falhou");
}

module.exports = async (req, res) => {
  if (req.method === "GET") {
    const q = req.query || {};
    if (process.env.VERIFY_TOKEN && q["hub.mode"] === "subscribe" && q["hub.verify_token"] === process.env.VERIFY_TOKEN) return res.status(200).send(q["hub.challenge"]);
    return res.status(403).send("forbidden");
  }
  if (req.method !== "POST") return res.status(405).end();
  const raw = await lerCorpo(req);
  if (!assinaturaOk(raw, req.headers["x-hub-signature-256"])) return res.status(401).send("assinatura");
  let dados = {};
  try { dados = JSON.parse(raw.toString("utf8")); } catch { return res.status(200).end(); }

  for (const entry of dados.entry || []) {
    for (const ch of entry.changes || []) {
      if (ch.field === "comments") await tratarComentario(ch.value || {}, entry.id);
    }
    for (const m of entry.messaging || []) await tratarDirect(m, entry.id);
  }
  return res.status(200).send("ok");
};
module.exports.config = { api: { bodyParser: false } };
module.exports.palavra = palavra;
