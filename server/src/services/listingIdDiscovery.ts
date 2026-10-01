export interface ListingSearchPage {
    results?: string[] | null;
    paging?: { total?: number };
    scroll_id?: string | null;
}

export type ListingSearchParams = Record<string, string | number>;

interface DiscoverListingIdsOptions {
    status: string;
    params?: ListingSearchParams;
    fetchPage: (params: ListingSearchParams) => Promise<ListingSearchPage>;
    log?: (message: string) => void;
}

/**
 * Descobre todos os IDs de um status sem conhecer HTTP, token ou banco de dados.
 * Até 1.000 itens preserva a paginação histórica por offset. Acima disso utiliza
 * o scan/scroll exigido pelo Mercado Livre.
 */
export async function discoverListingIdsForStatus({
    status,
    params = {},
    fetchPage,
    log = () => undefined
}: DiscoverListingIdsOptions): Promise<{ ids: string[]; totalExpected: number; mode: 'offset' | 'scan' }> {
    const firstPage = await fetchPage({ ...params, status, offset: 0, limit: 100 });
    const totalExpected = Number(firstPage.paging?.total || 0);

    log(`Total estimado para ${status}: ${totalExpected}`);

    if (totalExpected <= 1000) {
        const ids = new Set<string>(Array.isArray(firstPage.results) ? firstPage.results : []);
        let offset = 0;
        let pageResults = Array.isArray(firstPage.results) ? firstPage.results : [];

        while (pageResults.length === 100 && (offset + 100) < totalExpected) {
            offset += 100;
            const page = await fetchPage({ ...params, status, offset, limit: 100 });
            pageResults = Array.isArray(page.results) ? page.results : [];
            pageResults.forEach(id => ids.add(id));
        }

        return { ids: Array.from(ids), totalExpected, mode: 'offset' };
    }

    log(`${status} possui ${totalExpected} itens; alternando somente este status para scan/scroll.`);

    const ids = new Set<string>();
    let scrollId: string | undefined;
    let scanPage = 0;

    while (true) {
        const page = await fetchPage({
            ...params,
            status,
            search_type: 'scan',
            limit: 100,
            ...(scrollId ? { scroll_id: scrollId } : {})
        });
        const results = page.results;

        if (!Array.isArray(results) || results.length === 0) {
            break;
        }

        const countBeforePage = ids.size;
        results.forEach(id => ids.add(id));
        scanPage += 1;

        if (ids.size === countBeforePage) {
            throw new Error(`O scan de ${status} repetiu uma página sem descobrir novos anúncios.`);
        }

        const nextScrollId = page.scroll_id || undefined;
        if (!nextScrollId) {
            if (results.length < 100) break;
            throw new Error(`O Mercado Livre não retornou scroll_id durante o scan de ${status}.`);
        }
        scrollId = nextScrollId;
    }

    if (ids.size <= 1000) {
        throw new Error(
            `O scan de ${status} terminou incompleto: ` +
            `${ids.size} de aproximadamente ${totalExpected} anúncios descobertos.`
        );
    }

    log(`Scan de ${status} concluído em ${scanPage} páginas.`);
    return { ids: Array.from(ids), totalExpected, mode: 'scan' };
}
