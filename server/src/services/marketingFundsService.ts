import { marketingGraph, MarketingMetaError } from "./marketingGraphService";

type Row = Record<string, unknown>;
/** Account monetary values are reported in the currency's minor unit, unlike Insights spend. */
/** Lê o valor do texto do meio de pagamento pré-pago; null se não houver saldo explícito. */
export function parseAvailableBalance(details: unknown): number | null {
  const text = typeof (details as Row | undefined)?.display_string === "string" ? String((details as Row).display_string) : "";
  const m = text.match(/(saldo dispon[ií]vel|available (balance|funds)|saldo)[^\d-]*(-?[\d.,]+)/i);
  if (!m) return null;
  let raw = m[3];
  const lastComma = raw.lastIndexOf(","), lastDot = raw.lastIndexOf(".");
  raw = lastComma > lastDot ? raw.replace(/\./g, "").replace(",", ".") : raw.replace(/,/g, "");
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function normalizeMetaFunds(row: Row) {
  const currency = typeof row.currency === "string" && /^[A-Z]{3}$/.test(row.currency) ? row.currency : null;
  const amount = (value: unknown): number | null => {
    if (!currency || value === null || value === undefined || value === "" || !/^-?\d+$/.test(String(value))) return null;
    const numeric = Number(value);
    if (!Number.isSafeInteger(numeric)) return null;
    const digits = new Intl.NumberFormat("pt-BR", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
    return numeric / 10 ** digits;
  };
  const balance = amount(row.balance), spent = amount(row.amount_spent), cap = amount(row.spend_cap);
  const isPrepay = typeof row.is_prepay_account === "boolean" ? row.is_prepay_account : null;
  return { id: String(row.id || ""), name: typeof row.name === "string" ? row.name : String(row.id || "Conta Meta"), currency, isPrepay,
    // `balance` is billing balance, not a reliable prepaid wallet balance. Do not relabel it as cash.
    // Pré-paga: a Meta mostra o saldo só como texto em funding_source_details.display_string ("Saldo disponível (R$ 1.234,56 BRL)").
    availableFunds: isPrepay ? parseAvailableBalance(row.funding_source_details) : null, amountDue: isPrepay === false && balance !== null && balance >= 0 ? balance : null,
    spendCap: cap !== null && cap > 0 ? cap : null,
    remainingLimit: cap !== null && cap > 0 && spent !== null && spent >= 0 ? Math.max(0, Math.round((cap - spent) * 100) / 100) : null,
    notice: isPrepay ? "Conta pré-paga: a Meta não disponibilizou um saldo em caixa verificável nesta consulta." :
      "Valores de cobrança e limite de gastos não representam dinheiro depositado na BM." };
}

export async function fetchMetaAccountFunds(token: string, configuredAccount?: string, graph = marketingGraph) {
  const signal = AbortSignal.timeout(20000);
  const accounts: ReturnType<typeof normalizeMetaFunds>[] = [];
  const warnings: string[] = [];
  let catalog: Array<{ id: string }> = [];
  if (!configuredAccount) try {
    let after: string | undefined;
    const cursors = new Set<string>();
    for (let page = 0; page < 5; page++) {
      const payload = await graph("me/adaccounts", token, { fields: "id,name,currency", limit: "100", ...(after ? { after } : {}) }, signal);
      if (!Array.isArray(payload.data)) throw new Error("Invalid account catalog");
      catalog.push(...payload.data);
      if (!payload.paging?.next) break;
      after = payload.paging?.cursors?.after;
      if (!after || cursors.has(after)) { warnings.push("Lista de contas Meta incompleta."); break; }
      cursors.add(after);
      if (page === 4) warnings.push("Lista de contas Meta limitada a cinco páginas.");
    }
  } catch (error) { warnings.push(error instanceof MarketingMetaError ? `${error.message} (código ${error.code})` : "Não foi possível consultar as contas financeiras da Meta."); }
  if (configuredAccount) {
    const id = configuredAccount.startsWith("act_") ? configuredAccount : `act_${configuredAccount}`;
    if (!catalog.some((row) => row.id === id)) catalog.push({ id });
  }
  const unique = [...new Set(catalog.map((row) => row.id))];
  for (const id of unique.slice(0, 20)) {
    if (signal.aborted) { warnings.push("A consulta financeira atingiu o tempo limite."); break; }
    try {
      const row = await graph(id, token, { fields: "id,name,currency,is_prepay_account,balance,amount_spent,spend_cap,funding_source_details" }, signal);
      if (!row.id) throw new Error("Invalid account response");
      accounts.push(normalizeMetaFunds(row));
    } catch (error) { warnings.push(error instanceof MarketingMetaError ? `${error.message} (código ${error.code})` : `Informações financeiras indisponíveis para a conta ${id}.`); }
  }
  if (unique.length > 20) warnings.push("Consulta financeira limitada a 20 contas.");
  if (!unique.length && !warnings.length) warnings.push("Nenhuma conta de anúncios disponível.");
  return { accounts, complete: !warnings.length, warnings: [...new Set(warnings)], fetchedAt: new Date().toISOString(),
    note: "Consulta por conta de anúncios. A API consultada não fornece um caixa consolidado da BM. Saldo disponível fica indisponível quando não pode ser confirmado." };
}
