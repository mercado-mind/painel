
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkRoles() {
    console.log("--- ROLES ---");
    const { data: roles } = await supabase.from('user_roles').select('*');
    roles?.forEach(r => {
        console.log(`User: ${r.user_id}, Role: ${r.role}, LinkedOwner: ${r.linked_owner_id}`);
    });
}

checkRoles();
