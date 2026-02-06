
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const supabase = createClient(supabaseUrl, supabaseKey);

async function checkPrecise() {
    const ownerId = "fd339d4a-2efb-4806-a578-83dfda6646a4";
    const { data: token } = await supabase.from('ml_tokens').select('tax_rate').eq('owner_id', ownerId).single();
    console.log(`Tax rate precisely in DB for ${ownerId}:`, token?.tax_rate);
}
checkPrecise();
