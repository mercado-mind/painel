
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const supabase = createClient(supabaseUrl, supabaseKey);

async function find() {
    const { data } = await supabase.from('item_pricing').select('owner_id');
    const owners = Array.from(new Set(data?.map(i => i.owner_id)));
    const target = owners.find(o => o.startsWith('fd3'));
    console.log("Found Owner:", target);

    if (target) {
        const { data: token } = await supabase.from('ml_tokens').select('*').eq('owner_id', target).maybeSingle();
        console.log("ml_tokens tax_rate:", token?.tax_rate);

        const { data: item } = await supabase.from('item_pricing').select('tax_amount, final_price').eq('owner_id', target).limit(1).single();
        console.log("item_pricing current tax_amount:", item?.tax_amount, "Price:", item?.final_price);

        if (token && item) {
            const calculated = (item.final_price * token.tax_rate) / 100;
            console.log("Calculated tax should be:", calculated);
            if (Math.abs(calculated - item.tax_amount) < 0.01) {
                console.log("MATCH: Restored correctly.");
            } else {
                console.log("MISMATCH: Not restored correctly.");
            }
        }
    }
}
find();
