
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const supabase = createClient(supabaseUrl, supabaseKey);

async function countPerOwner() {
    const { data: items } = await supabase.from('item_pricing').select('owner_id');
    const counts: Record<string, number> = {};
    items?.forEach(i => {
        counts[i.owner_id] = (counts[i.owner_id] || 0) + 1;
    });
    console.log("Items per Owner:", counts);

    const { data: tokens } = await supabase.from('ml_tokens').select('owner_id, client_name');
    console.log("Owners in ml_tokens:", tokens);
}

countPerOwner();
