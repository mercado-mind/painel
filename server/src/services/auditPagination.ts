export async function fetchAllAuditRows<T>(
    fetchPage: (from: number, to: number) => Promise<{ data: T[] | null; error: any }>,
    pageSize = 500,
): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += pageSize) {
        const { data, error } = await fetchPage(from, from + pageSize - 1);
        if (error) throw error;
        const page = data || [];
        rows.push(...page);
        if (page.length < pageSize) return rows;
    }
}
