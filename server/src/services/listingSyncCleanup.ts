export function findOrphanListingIds(
    persistedItemIds: Iterable<string>,
    discoveredItemIds: ReadonlySet<string>,
): string[] {
    return Array.from(persistedItemIds)
        .filter((itemId) => !discoveredItemIds.has(itemId));
}
