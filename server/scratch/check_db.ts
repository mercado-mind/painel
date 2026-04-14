import { supabase } from '../src/config/supabase';

async function checkSchema() {
    // We can't easily query schema via Supabase client without raw SQL, 
    // but we can try to select one row and see the keys.
    const { data, error } = await supabase.from('studio_pro_history').select('*').limit(1);
    if (error) {
        console.error("Error fetching studio_pro_history:", error);
    } else {
        console.log("Columns in studio_pro_history:", data.length > 0 ? Object.keys(data[0]) : "No data to infer columns");
    }

    const { data: credits, error: creditsError } = await supabase.from('user_credits').select('*').limit(1);
    if (creditsError) {
        console.error("Error fetching user_credits:", creditsError);
    } else {
        console.log("Columns in user_credits:", credits.length > 0 ? Object.keys(credits[0]) : "No data to infer columns");
    }
}

checkSchema();
