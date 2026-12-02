import test from "node:test";
import assert from "node:assert/strict";
import { periodoDoTexto, textoRelatorio, type Relatorio } from "../src/services/sdrRelatorioDono";

const AGORA = Date.parse("2026-12-02T20:00:00-03:00");

test("período pelo texto do dono", () => {
  assert.deepEqual(periodoDoTexto("relatório", AGORA), { de: "2026-12-02", ate: "2026-12-02", titulo: "hoje (02/12)" });
  assert.equal(periodoDoTexto("como foi ontem?", AGORA).de, "2026-12-01");
  assert.equal(periodoDoTexto("resumo da semana", AGORA).de, "2026-11-26");
  assert.equal(periodoDoTexto("relatório do mês", AGORA).de, "2026-12-01");
  const mp = periodoDoTexto("relatório do mês passado", AGORA);
  assert.deepEqual([mp.de, mp.ate], ["2026-11-01", "2026-11-30"]);
  assert.equal(periodoDoTexto("últimos 15 dias", AGORA).de, "2026-11-18");
});

test("texto do relatório: curto, com origem dos leads e custo por lead", () => {
  const r: Relatorio = {
    periodo: { de: "2026-12-02", ate: "2026-12-02", titulo: "hoje (02/12)" },
    leads: { total: 10, anuncio: 7, instagram: 2, outros: 1, qualificados: 3 },
    trafego: { gasto: 43.2, dadosAte: "2026-12-02", porLeadAnuncio: 6.17 },
    ia: { conversas: 8, responderam: 6, respostas: 30 },
    ligacoes: { falei: 2, naoAtendeu: 1 },
    reunioes: { marcadas: 2, porReuniao: 22.6 },
    vendas: { gestao: 1, gestaoValor: 1500, hubla: 0 },
    custoSdr: 2.1,
    agora: { conversando: 3, naTrilha: 12, proximas: [{ quando: "03/12 10:00", nome: "Bianca" }] },
  };
  const t = textoRelatorio(r);
  assert.match(t, /10 novos \(7 anúncio · 2 Instagram · 1 outros\) · 3 com R\$ 30 mil\+/);
  assert.match(t, /R\$ 43,20 gastos · R\$ 6,17 por lead de anúncio/);
  assert.match(t, /1 gestão \(R\$ 1\.500,00\)/);
  assert.ok(t.split("\n").length <= 10);
});
