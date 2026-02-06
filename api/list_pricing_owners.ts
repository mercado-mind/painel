
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const supabase = createClient(supabaseUrl, supabaseKey);

async function listAllOwnersInPricing() {
    const { data } = await supabase.from('item_pricing').select('owner_id');
    const owners = new Set(data?.map(i => i.owner_id));
    console.log("Unique Owners in item_pricing:", Array.from(owners));
}

listAllOwnersInPricing();
