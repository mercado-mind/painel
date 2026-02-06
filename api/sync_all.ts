
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const supabase = createClient(supabaseUrl, supabaseKey);

async function syncAll() {
    console.log("Starting global sync...");

    // 1. Get all owners from ml_tokens
    const { data: tokens } = await supabase.from('ml_tokens').select('owner_id, tax_rate');

    if (!tokens) return;

    const { MLPriceService } = await import("./src/services/mlPriceService");

    for (const token of tokens) {
        console.log(`Syncing owner ${token.owner_id} to tax_rate ${token.tax_rate}%`);
        await MLPriceService.recalculateAllForOwner(token.owner_id, token.tax_rate);
    }

    console.log("Global sync complete. All database values are now consistent with the tax rates defined in ml_tokens.");
}

syncAll();
