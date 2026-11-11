/**
 * Jurídico › Contratos: quantos clientes entraram e quantos saíram num período.
 * Conta clientes (não contratos): renovação não é entrada nem saída.
 *
 * Entrou: o primeiro contrato da cadeia (sem contrato anterior ligado) começou no período.
 *         Cliente que cancelou e voltou com contrato novo conta de novo.
 * Saiu:   cancelado no período (data do cancelamento; sem ela, a data de fim);
 *         marcado como "não renovado", ou venceu sem renovação e sem negociação aberta (data de fim).
 */
export interface MovementContract {
  id: number;
  storeName: string;
  mlTokenId?: string | null;
  format: string;
  status: string;
  startDate: string;
  endDate: string;
  renewalNumber: number;
  renewalOutcome: string | null;
  renewalOutcomeReason?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  previousContractId?: number | null;
}

export type ExitKind = "cancelado" | "nao_renovado" | "encerrado";
export interface Entry { client: string; storeName: string; date: string; format: string; contractId: number }
export interface Exit extends Entry { kind: ExitKind; reason: string | null }

export const EXIT_LABEL: Record<ExitKind, string> = {
  cancelado: "Cancelou",
  nao_renovado: "Não renovou",
  encerrado: "Venceu sem renovar",
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const clientKey = (c: MovementContract) => (c.mlTokenId ? `ml:${c.mlTokenId}` : `nome:${norm(c.storeName)}`);
const inPeriod = (d: string | null | undefined, from: string, to: string) => !!d && d.slice(0, 10) >= from && d.slice(0, 10) <= to;

export function contractMovement(contracts: MovementContract[], from: string, to: string, today: string) {
  // Contrato com sucessor (alguém aponta para ele) foi renovado: não é saída.
  const hasSuccessor = new Set(contracts.map((c) => c.previousContractId).filter((id): id is number => id != null).map(Number));

  const entries = new Map<string, Entry>();
  for (const c of contracts) {
    if (c.renewalNumber || c.previousContractId != null) continue;
    if (!inPeriod(c.startDate, from, to)) continue;
    const key = clientKey(c);
    const prev = entries.get(key);
    if (!prev || c.startDate < prev.date) entries.set(key, { client: key, storeName: c.storeName, date: c.startDate, format: c.format, contractId: c.id });
  }

  const exits = new Map<string, Exit>();
  for (const c of contracts) {
    let kind: ExitKind | null = null;
    let date: string | null = null;
    let reason: string | null = null;
    if (c.status === "cancelado") {
      kind = "cancelado"; date = (c.cancelledAt || c.endDate).slice(0, 10); reason = c.cancelReason || null;
    } else if (!hasSuccessor.has(Number(c.id)) && c.status !== "renovado") {
      if (c.renewalOutcome === "nao_renovado") { kind = "nao_renovado"; date = c.endDate; reason = c.renewalOutcomeReason || null; }
      else if (c.endDate < today && c.renewalOutcome !== "em_negociacao") { kind = "encerrado"; date = c.endDate; }
    }
    if (!kind || !date || !inPeriod(date, from, to)) continue;
    const key = clientKey(c);
    const prev = exits.get(key);
    if (!prev || date > prev.date) exits.set(key, { client: key, storeName: c.storeName, date, format: c.format, contractId: c.id, kind, reason });
  }

  const byName = (a: Entry, b: Entry) => a.date.localeCompare(b.date) || a.storeName.localeCompare(b.storeName, "pt-BR");
  const exitList = [...exits.values()].sort(byName);
  return {
    entries: [...entries.values()].sort(byName),
    exits: exitList,
    exitsByKind: {
      cancelado: exitList.filter((e) => e.kind === "cancelado").length,
      nao_renovado: exitList.filter((e) => e.kind === "nao_renovado").length,
      encerrado: exitList.filter((e) => e.kind === "encerrado").length,
    },
    balance: entries.size - exits.size,
  };
}
