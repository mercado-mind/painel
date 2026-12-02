/** Planos cujas contas entram na coleta diária de vendas, visitas e ads (métricas e evolução do cliente). */
export const COMMERCE_PLANS = ['gestao', 'publicidade'] as const;

export const normalizePlan = (value: unknown) => String(value || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

export const isCommercePlan = (value: unknown) => (COMMERCE_PLANS as readonly string[]).includes(normalizePlan(value));
