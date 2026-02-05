
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
    'https://dhgvskszxuhtbjldbkel.supabase.co',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRoZ3Zza3N6eHVodGJqbGRia2VsIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc2OTg0NzI2MywiZXhwIjoyMDg1NDIzMjYzfQ.eK3qufjdEh_2Jj8vWbaJbps9sNW2Ve9ZxjIRWnQIZ1E'
);

async function getData() {
    const userId = 'd41f61f2-3122-47d4-baf3-cfcc86011a67';

    // 1. Get user linked_owner_id
    const { data: roleData, error: roleError } = await supabase
        .from('user_roles')
        .select('linked_owner_id')
        .eq('user_id', userId)
        .single();

    if (roleError) console.error('Error fetching role:', roleError);
    else console.log('USER_LINKED_OWNER_ID:', roleData.linked_owner_id);

    // 2. Get plan structure
    const { data: fields, error: fieldsError } = await supabase
        .from('plan_fields')
        .select('id, label');

    if (fieldsError) console.error('Error fetching fields:', fieldsError);
    else {
        console.log('PLAN_FIELDS:');
        fields.forEach(f => console.log(`${f.id} | ${f.label}`));
    }
}

getData();
