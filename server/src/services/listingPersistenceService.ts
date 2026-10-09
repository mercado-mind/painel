import { supabase } from '../config/supabase';
import { withRetry } from '../utils/retry';

export type LocalListingRow = Readonly<{
    owner_id: string;
    item_id: string;
    title?: string | null;
    price?: number | null;
    available_quantity?: number | null;
    status?: string | null;
    permalink?: string | null;
    thumbnail?: string | null;
    catalog_listing?: boolean | null;
    shipping_mode?: string | null;
    logistic_type?: string | null;
    sku?: string | null;
    date_created?: string | null;
    last_synced_at: string;
}>;

export class ListingPersistenceService {
    static async persist(row: LocalListingRow): Promise<void> {
        await withRetry(async () => {
            const { data, error } = await supabase
                .from('ml_listings')
                .upsert(row, { onConflict: 'item_id,owner_id' })
                .select('item_id,owner_id')
                .single();

            if (error) throw error;
            if (!data || data.item_id !== row.item_id || data.owner_id !== row.owner_id) {
                throw new Error(`Supabase did not confirm persistence for ${row.item_id}`);
            }
        }, {
            attempts: 3,
            delaysMs: [500, 1_500, 4_000],
            label: `persist listing ${row.item_id}`,
        });
    }
}
