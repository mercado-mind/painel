// Valida decisões de simulação com o validador do painel (mesma regra do agente em produção).
// Uso: npx tsx scripts/validarSimulacao.ts fatos.json decisoes.json
import { readFileSync } from "node:fs";
import { REGUA_PADRAO } from "../src/services/publicidade/config";
import { validar } from "../src/services/publicidade/agente";
const fatos = JSON.parse(readFileSync(process.argv[2], "utf8"));
fatos.regua = REGUA_PADRAO; fatos.fase = "simulacao"; fatos.instrucoes_externas = fatos.instrucoes_externas || [];
const v = validar(JSON.parse(readFileSync(process.argv[3], "utf8")), fatos);
console.log(JSON.stringify({ aprovadas: v.aprovadas.length, rejeitadas: v.rejeitadas.map(r => ({ alvo: r.decisao.alvo_id, motivos: r.motivos })) }, null, 1));
