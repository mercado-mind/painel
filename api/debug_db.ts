
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const supabase = createClient(supabaseUrl, supabaseKey);

async function test() {
    console.log("--- START DEBUG ---");

    const { count, error: err2 } = await supabase
        .from('item_pricing')
        .select('*', { count: 'exact', head: true });

    console.log("Total Item Pricing Count:", count);

    if (count && count > 0) {
        const { data: samples } = await supabase
            .from('item_pricing')
            .select('*')
            .limit(2);
        console.log("Sample Data:", JSON.stringify(samples, null, 2));
    }

    const { data: owners } = await supabase
        .from('ml_tokens')
        .select('owner_id, client_name, tax_rate')
        .limit(5);
    console.log("Owners in ml_tokens:", JSON.stringify(owners, null, 2));

    console.log("--- END DEBUG ---");
}

test();
