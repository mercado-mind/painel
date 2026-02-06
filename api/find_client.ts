
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const supabase = createClient(supabaseUrl, supabaseKey);

async function findClient() {
    // Buscar pelo ID parcial que vimos antes
    const { data: accounts } = await supabase.from('ml_tokens').select('owner_id, client_name, tax_rate');
    const client = accounts?.find(a => a.owner_id.startsWith('fd3'));
    console.log("Client found:", client);
}
findClient();
