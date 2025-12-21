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
    const tempoGarantia = formData.get('tempoGarantia') as string;
    const flexAtivo = formData.get('flexAtivo') as string;
    const linkReferencia = formData.get('linkReferencia') as string;
    const precoCusto = formData.get('precoCusto') as string;
    const qntdProduto = formData.get('qntdProduto') as string;
    const qntdEstoque = formData.get('qntdEstoque') as string;
    
    const files = formData.getAll('files') as File[];

    if (!listId || !name) {
      throw new Error('listId and name are required');
    }

    console.log('Creating task in ClickUp for list "Demanda Anúncio":', { 
      listId, 
      name,
      hasFiles: files?.length > 0,
      filesCount: files?.length || 0
    });

    // Build custom fields array
    const customFields = [];
    
    if (tempoGarantia) {
      customFields.push({
        id: "45fcb573-2f79-48dd-bda7-b29744307c06",
        value: parseFloat(tempoGarantia) || 0
      });
    }
    
    if (flexAtivo) {
      customFields.push({
        id: "a8dfed35-bf6d-43ce-bc09-efda55dfaf6c",
        value: flexAtivo
      });
    }
    
    if (linkReferencia) {
      customFields.push({
        id: "674ea73e-0def-420c-9e34-716af2e090bc",
        value: linkReferencia
      });
    }
    
    if (precoCusto) {
      customFields.push({
        id: "f0be75f1-6568-44a0-9ae2-aaa8e7ea8650",
        value: parseFloat(precoCusto) || 0
      });
    }
    
    if (qntdProduto) {
      customFields.push({
        id: "44b1a5e1-16a8-4281-8d77-eb239c189794",
        value: parseFloat(qntdProduto) || 0
      });
    }
    
    if (qntdEstoque) {
      customFields.push({
        id: "2e6732d5-c3a7-4533-9e22-86ea81548bcd",
        value: parseFloat(qntdEstoque) || 0
      });
    }

    // Create task in ClickUp
    const taskPayload: any = {
      name: name,
      description: description || "",
      assignees: [106047129],
    };

    if (customFields.length > 0) {
      taskPayload.custom_fields = customFields;
    }

    console.log('=== TASK CREATION PAYLOAD ===');
    console.log('List ID (Demanda Anúncio):', listId);
    console.log('Task Data:', JSON.stringify(taskPayload, null, 2));
    console.log('Custom Fields Count:', customFields.length);
    console.log('=============================');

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

    console.log('Task created successfully:', taskId);

    // Upload files if any
    if (files && files.length > 0) {
      console.log(`Uploading ${files.length} files...`);
      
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
        filesUploaded: files?.length || 0
      }),
      { 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        } 
      }
    );
  } catch (error) {
    console.error('Error creating task:', error);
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
