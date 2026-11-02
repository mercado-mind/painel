/** Ciclo do cartão (mesma regra do servidor, financeRules.ts) para mostrar a data de pagamento no formulário. */
const pad = (n: number) => String(n).padStart(2, "0");
const dayIn = (month: string, day: number) => {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${pad(Math.min(Math.max(1, day || 1), last))}`;
};
const nextMonth = (month: string, n = 1) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};

export interface CardCycle { name: string; method: string; closingDay: number; dueDay: number; creditLimit: number }

/** Vencimento da fatura em que cai uma compra (compra no dia do fechamento ou depois vai para a fatura seguinte). */
export function cardPaymentDate(purchaseDate: string, card: Pick<CardCycle, "closingDay" | "dueDay">): string {
  const month = purchaseDate.slice(0, 7);
  const closingThis = dayIn(month, card.closingDay);
  const closing = purchaseDate < closingThis ? closingThis : dayIn(nextMonth(month), card.closingDay);
  const cm = closing.slice(0, 7);
  return card.dueDay > card.closingDay ? dayIn(cm, card.dueDay) : dayIn(nextMonth(cm), card.dueDay);
}

/** Datas das parcelas: uma por fatura. */
export function installmentDates(firstDue: string, count: number, dueDay: number): string[] {
  return Array.from({ length: Math.max(1, Math.min(48, count || 1)) }, (_, i) => (i === 0 ? firstDue : dayIn(nextMonth(firstDue.slice(0, 7), i), dueDay)));
}
