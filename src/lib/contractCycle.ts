const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export const parseLocalDate = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const match = DATE_ONLY_PATTERN.exec(value.trim());
  if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const addOneMonthClamped = (value: Date, resetDay: number) => {
  const next = new Date(value.getFullYear(), value.getMonth() + 1, 1);
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(resetDay, lastDay));
  next.setHours(0, 0, 0, 0);
  return next;
};

export const getMonthlyContractCycle = (dataInicio: string | null | undefined, now = new Date()) => {
  const contractStart = parseLocalDate(dataInicio);
  if (!contractStart) return null;
  contractStart.setHours(0, 0, 0, 0);

  const resetDay = contractStart.getDate();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  start.setDate(Math.min(resetDay, lastDay));
  start.setHours(0, 0, 0, 0);

  if (now.getTime() < start.getTime()) {
    const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const previousLastDay = new Date(previous.getFullYear(), previous.getMonth() + 1, 0).getDate();
    start.setFullYear(previous.getFullYear(), previous.getMonth(), Math.min(resetDay, previousLastDay));
  }

  const boundedStart = start.getTime() < contractStart.getTime() ? contractStart : start;
  const end = addOneMonthClamped(boundedStart, resetDay);
  return {
    start: boundedStart,
    end,
    startTimestamp: boundedStart.getTime(),
    endTimestamp: end.getTime(),
  };
};

export const formatLocalDate = (value: Date) => value.toLocaleDateString("pt-BR");
