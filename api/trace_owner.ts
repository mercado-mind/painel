
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const supabase = createClient(supabaseUrl, supabaseKey);

async function locateOwner() {
    const ownerId = "fd318ebc-9e20-4e07-8854-8dd7d9c3b785";
    console.log(`Checking status for owner: ${ownerId}`);

    const { data: token } = await supabase.from('ml_tokens').select('*').eq('owner_id', ownerId).maybeSingle();
    console.log("ml_tokens:", token ? { client_name: token.client_name, tax_rate: token.tax_rate } : "Not found");

    const { data: account } = await supabase.from('ml_accounts').select('*').eq('owner_id', ownerId).maybeSingle();
    console.log("ml_accounts:", account ? { name: account.name, tax_rate: account.tax_rate } : "Not found");

    const { data: role } = await supabase.from('user_roles').select('*').eq('user_id', ownerId).maybeSingle();
    console.log("user_roles (as user_id):", role ? { role: role.role } : "Not found");

    const { data: roleLinked } = await supabase.from('user_roles').select('*').eq('linked_owner_id', ownerId).maybeSingle();
    console.log("user_roles (as linked_owner_id):", roleLinked ? { user_id: roleLinked.user_id, role: roleLinked.role } : "Not found");

    const { data: items } = await supabase.from('item_pricing').select('tax_amount, profit').eq('owner_id', ownerId).limit(3);
    console.log("item_pricing samples:", items);
}

locateOwner();
