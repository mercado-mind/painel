export function isLosingCompetition(data: any): boolean {
    return data?.status !== 'winning' && data?.current_price != null && data?.price_to_win != null;
}

export function hasPriceDivergence(systemPrice: unknown, mlPrices: unknown[]): boolean {
    if (systemPrice === null || systemPrice === undefined || systemPrice === '') return false;
    const expected = Number(systemPrice);
    const prices = mlPrices.map(Number).filter((value) => Number.isFinite(value) && value > 0);
    return Number.isFinite(expected) && prices.length > 0 && Math.abs(Math.min(...prices) - expected) > 3;
}
