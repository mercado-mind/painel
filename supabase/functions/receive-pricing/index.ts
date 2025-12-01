import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Configuração da PONTE:
    // Conecta no banco do Lovable (cesatohbarlbsfohtedh) usando as credenciais do .env
    const LOVABLE_URL = "https://cesatohbarlbsfohtedh.supabase.co"
    const LOVABLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNlc2F0b2hiYXJsYnNmb2h0ZWRoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTkyMjUxOTYsImV4cCI6MjA3NDgwMTE5Nn0.4qRP560IWRG89Kbj-hJwH_KxZ3AV7rAWwH0xHrlqx-w"

    const supabase = createClient(LOVABLE_URL, LOVABLE_KEY)

    const reqBody = await req.json()
    console.log("Recebido payload:", JSON.stringify(reqBody)) // Log do payload recebido

    let data = reqBody

    // Se vier embrulhado em "body"
    if (reqBody.body) {
      if (typeof reqBody.body === 'string') {
        try {
          data = JSON.parse(reqBody.body)
        } catch (e) {
          console.error("Erro ao fazer parse do body string:", e)
          // Se falhar o parse, tenta usar como está ou falha mais tarde
          data = reqBody.body
        }
      } else {
        data = reqBody.body
      }
    }

    // Validação básica
    if (!data.clickup_id && !data.clickup_task_id) {
      throw new Error("Campo 'clickup_id' ou 'clickup_task_id' é obrigatório.")
    }

    // Mapeando os campos do JSON para as colunas da tabela
    const pricingData = {
      clickup_task_id: data.clickup_id || data.clickup_task_id, // Aceita ambos
      mm_ref: data.mm_ref,
      mlb: data.mlb,
      title: data.titulo,
      url: data.url,
      images: data.imagens,
      input_data: data.entrada,
      fees_data: data.taxas,
      shipping_data: data.frete,
      result_data: data.resultado
    }

    const { error } = await supabase
      .from('item_pricing_pesquisa')
      .insert(pricingData)

    if (error) {
      console.error("Erro ao inserir no Supabase:", error)
      throw error
    }

    return new Response(
      JSON.stringify({ message: 'Dados de precificação salvos com sucesso' }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    )
  } catch (error) {
    console.error("Erro processando requisição:", error)
    const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido'
    return new Response(
      JSON.stringify({ error: errorMessage }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      }
    )
  }
})
