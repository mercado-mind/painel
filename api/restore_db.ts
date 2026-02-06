
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const supabase = createClient(supabaseUrl, supabaseKey);

async function restore() {
    const ownerId = "fd318ebc-9e20-4e07-8854-8dd7d9c3b785"; // O ID que usei no teste

    // 1. Ver qual a taxa real no ml_tokens
    const { data: token } = await supabase
        .from('ml_tokens')
        .select('tax_rate')
        .eq('owner_id', ownerId)
        .single();

    if (token) {
        console.log(`Restoring owner ${ownerId} to tax_rate: ${token.tax_rate}`);
        const { MLPriceService } = await import("./src/services/mlPriceService");
        await MLPriceService.recalculateAllForOwner(ownerId, token.tax_rate);
        console.log("Restoration complete.");
    } else {
        console.log("Owner not found in ml_tokens.");
    }
}

restore();
