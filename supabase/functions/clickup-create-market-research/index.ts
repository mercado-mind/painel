import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const clickupApiKey = Deno.env.get('CHAVE_CLICKUP');
    if (!clickupApiKey) {
      throw new Error('CHAVE_CLICKUP not configured');
    }

    console.log('ClickUp API Key configured:', clickupApiKey ? 'Yes' : 'No');

    // Parse multipart/form-data
    const formData = await req.formData();
    
    const listId = formData.get('listId') as string;
    const name = formData.get('name') as string;
    const description = formData.get('description') as string;
    const researchType = formData.get('researchType') as string;
    const quantidade = formData.get('quantidade') as string;
    const linkReferencia = formData.get('linkReferencia') as string;
    const precoCusto = formData.get('precoCusto') as string;
    
    const files = formData.getAll('files') as File[];

    if (!listId || !name || !researchType) {
      throw new Error('listId, name, and researchType are required');
    }

    console.log('Creating market research task in ClickUp for list "Demanda Gerais":', { 
      listId, 
      name,
      researchType,
      hasFiles: files?.length > 0,
      filesCount: files?.length || 0
    });

    // Build custom fields array based on research type
    const customFields = [];
    
    if (researchType === "catalogo") {
      // Quantidade
      if (quantidade) {
        customFields.push({
          id: "44b1a5e1-16a8-4281-8d77-eb239c189794",
          value: parseFloat(quantidade) || 0
        });
      }
      // Pesquisa de mercado realizada (catálogo) - dropdown automático
      customFields.push({
        id: "a1e61181-a880-453f-93bf-7fd6395b57db",
        value: 0 // Set appropriate dropdown value
      });
    } else if (researchType === "individual") {
      // Link de referência
      if (linkReferencia) {
        customFields.push({
          id: "674ea73e-0def-420c-9e34-716af2e090bc",
          value: linkReferencia
        });
      }
      // Preço de Custo
      if (precoCusto) {
        customFields.push({
          id: "f0be75f1-6568-44a0-9ae2-aaa8e7ea8650",
          value: parseFloat(precoCusto) || 0
        });
      }
      // Pesquisa de mercado realizada (individual) - dropdown automático
      customFields.push({
        id: "a0698bcd-d00f-4f9e-95bc-21bf7bbd97e1",
        value: 0 // Set appropriate dropdown value
      });
    } else if (researchType === "marca") {
      // Link de referência
      if (linkReferencia) {
        customFields.push({
          id: "674ea73e-0def-420c-9e34-716af2e090bc",
          value: linkReferencia
        });
      }
      // Pesquisa por marca - dropdown automático
      customFields.push({
        id: "989d61f4-6bab-4f5f-ae3e-c517e3dccd5e",
        value: 0 // Set appropriate dropdown value
      });
    }

    // Create task in ClickUp with the "pesquisa de mercado" tag
    const taskPayload: any = {
      name: name,
      description: description || "",
      assignees: [106047129],
      tags: ["pesquisa de mercado"]
    };

    if (customFields.length > 0) {
      taskPayload.custom_fields = customFields;
    }

    console.log('=== MARKET RESEARCH TASK CREATION PAYLOAD ===');
    console.log('List ID (Demanda Gerais):', listId);
    console.log('Research Type:', researchType);
    console.log('Task Data:', JSON.stringify(taskPayload, null, 2));
    console.log('Custom Fields Count:', customFields.length);
    console.log('=============================================');

    const createTaskResponse = await fetch(
      `https://api.clickup.com/api/v2/list/${listId}/task`,
      {
        method: 'POST',
        headers: {
          'Authorization': clickupApiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(taskPayload),
      }
    );

    if (!createTaskResponse.ok) {
      const errorText = await createTaskResponse.text();
      console.error('ClickUp API error:', errorText);
      throw new Error(`Failed to create task: ${createTaskResponse.status} - ${errorText}`);
    }

    const taskData = await createTaskResponse.json();
    const taskId = taskData.id;

    console.log('Market research task created successfully:', taskId);

    // Upload files if any (for catalogo type)
    if (files && files.length > 0 && researchType === "catalogo") {
      console.log(`Uploading ${files.length} catalog files...`);
      
      for (const file of files) {
        if (!file || file.size === 0) continue;

        const fileFormData = new FormData();
        fileFormData.append('attachment', file);

        const uploadResponse = await fetch(
          `https://api.clickup.com/api/v2/task/${taskId}/attachment`,
          {
            method: 'POST',
            headers: {
              'Authorization': clickupApiKey,
            },
            body: fileFormData,
          }
        );

        if (!uploadResponse.ok) {
          const errorText = await uploadResponse.text();
          console.error(`Failed to upload file ${file.name}:`, errorText);
          // Continue with other files even if one fails
        } else {
          console.log(`File ${file.name} uploaded successfully`);
        }
      }
    }

    return new Response(
      JSON.stringify({ 
        success: true, 
        task: taskData,
        filesUploaded: files?.length || 0,
        researchType
      }),
      { 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        } 
      }
    );
  } catch (error) {
    console.error('Error creating market research task:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { 
        status: 500,
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        } 
      }
    );
  }
});
