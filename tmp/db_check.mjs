import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../.env') });
dotenv.config({ path: path.join(__dirname, '../server/.env') });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

async function run() {
    console.log("Checking for Gestores (aluno_white_label)...");
    const { data: gestores, error: gError } = await supabase
        .from('user_roles')
        .select('user_id, user_name, role')
        .eq('role', 'aluno_white_label');
    
    if (gError) console.error("Error fetching gestores:", gError);
    else console.log("Gestores:", gestores);

    console.log("\nChecking for ML Account 1881231182...");
    const { data: accounts, error: aError } = await (supabase
        .from('ml_tokens') as any)
        .select('owner_id, ml_user_id, client_name')
        .eq('ml_user_id', '1881231182');
    
    if (aError) console.error("Error fetching accounts:", aError);
    else console.log("Accounts found:", accounts);
}

run();
