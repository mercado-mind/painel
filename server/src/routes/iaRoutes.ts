import express from "express";
import OpenAI from "openai";
import fs from "fs";
import path from "path";
import axios from "axios";
import FormData from "form-data";
import Bottleneck from "bottleneck";
import { supabase } from "../config/supabase";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";

const router = express.Router();

// As chaves são carregadas no index.ts via env
const openaiText = new OpenAI({ apiKey: process.env.OPENAI_KEY_TEXT });
console.log("[IA Router] Carregando rotas de estúdio e galeria...");

/**
 * Endpoint para obter informações básicas de uma imagem do histórico
 */
router.get("/asset-info/:id", async (req, res) => {
    try {
        const { id } = req.params;
        console.log(`[IA Router] Buscando info do asset: ${id}`);
        const { data, error } = await supabase
            .from('studio_pro_history')
            .select('image_url')
            .eq('id', id)
            .single();

        if (error || !data) return res.status(404).json({ error: "Imagem não encontrada" });
        res.json(data);
    } catch (error: any) {
        res.status(500).json({ error: error.message });
    }
});
const openaiImage = new OpenAI({ apiKey: process.env.OPENAI_KEY_IMAGE });
const PHOTOROOM_KEY = process.env.PHOTOROOM_API_KEY || "sandbox_sk_pr_default_6f96dced58f3e76ea257d13f3033c4ced5337939";

/**
 * 🔒 FILA DE PRODUÇÃO GLOBAL (Photoroom)
 * Limite: 60 req/min (1 a cada 1s). 
 * Usamos 1100ms por segurança.
 */
const photoroomLimiter = new Bottleneck({
    minTime: 1100,
    maxConcurrent: 1 // Processamento sequencial para garantir ordem e evitar 429
});

// Log de status da fila
photoroomLimiter.on("queued", () => {
    const stats = photoroomLimiter.counts();
    if (stats.QUEUED > 0) {
        console.log(`[QUEUE] Nova tarefa agendada. Aguardando processamento... (Fila: ${stats.QUEUED})`);
    }
});

/**
 * Engine do Estúdio Pro (Proxy Discreto com Fila e Histórico)
 */
router.post("/studio-processor", authenticateUser as any, async (req: AuthenticatedRequest, res) => {
    try {
        const { imageBase64, options = {}, mode = "unknown", skipHistory } = req.body;
        const userId = req.user?.id;

        if (!userId) return res.status(401).json({ error: "Não autorizado" });

        // VERIFICAÇÃO DE CRÉDITOS
        const { data: credits, error: creditError } = await supabase
            .from('user_credits')
            .select('free_balance, paid_balance')
            .eq('user_id', userId)
            .eq('credit_type', 'estudio_pro')
            .single();

        if (creditError || !credits) {
            return res.status(403).json({ error: "Saldo insuficiente", details: "Você não possui créditos para gerar imagens." });
        }

        const totalBalance = Number(credits.free_balance) + Number(credits.paid_balance);
        if (totalBalance < 200) {
            return res.status(403).json({ error: "Saldo insuficiente", details: "Você precisa de 200 créditos para gerar uma imagem." });
        }

        if (!imageBase64) {
            return res.status(400).json({ error: "Imagem ausente" });
        }

        // Enfileira a tarefa globalmente
        const resultB64 = await photoroomLimiter.schedule(async () => {
            console.log("[Photoroom] Iniciando processamento de imagem enfileirada...");

            // Converte base64 para buffer para enviar no FormData
            const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");
            const buffer = Buffer.from(base64Data, 'base64');

            const fd = new FormData();
            fd.append('imageFile', buffer, { filename: 'product.jpg' });

            // Lógica específica para o modo "Imagens que Convertem" (Kit de 6 imagens)
            if (mode === "converting") {
                const title = options.productTitle || "Produto";
                const version = Number(options.version) || 1;
                const seed = Math.floor(Math.random() * 1000000000);
                
                // Agora todas as versões utilizam editWithAI para respeitar a composição pedida nos prompts
                options['editWithAI.mode'] = 'ai.auto';
                options['editWithAI.seed'] = seed;
                options['removeBackground'] = false;

                switch(version) {
                    case 1: // Foto de Capa
                        options['editWithAI.prompt'] = `Create a clean and professional e-commerce product image. Product title: ${title}. Present the product alone, without any environment or context. Place the product centered on a pure white background (#FFFFFF). Ensure the product is fully visible, large, and occupies most of the frame. Use studio lighting with soft shadows for grounding. Keep the image extremely sharp, minimal, and distraction-free. Do not include any props, environment, or human presence. Do not include any text, labels, logos, captions, or graphic elements.`;
                        break;
                        
                    case 2: // Benefício (Espaçamento Global para Setas)
                        options['editWithAI.prompt'] = `Create a clean and professional product image designed for e-commerce callouts. Product title: ${title}. High-quality COMPLETE WIDE SHOT. Scale down the product so it is smaller and placed perfectly in the center. There must be massive clean space on all four sides (top, bottom, left, right). Do not crop, cut, or zoom in on the product. The product must be 100% visible and grounded on a surface. Use a soft, natural, and continuous background environment. The transitions between the surface and the background must be seamless. No human presence. No text or logos.`;
                        break;
                        
                    case 3: // Quebra de Objeção (Mantido)
                        options['editWithAI.prompt'] = `Create a realistic product image that demonstrates practical real-life usage. Product title: ${title}. Analyze the product title to understand its function. Place the product on the LEFT side of the image in a functional environment. Design the composition so that the RIGHT side is intentionally clean and empty for future text placement. The empty space must be part of the natural environment (such as a wall, surface, or softly blurred background), not artificial blank space. Position the product on the left, occupying around 40–60% of the image. Apply shallow depth of field with a soft blurred background. Keep the product sharp and well-lit. Human presence is optional. No text or logos.`;
                        break;
                        
                    case 4: // Banner Coringa (Top Copy - Product at Bottom)
                        options['editWithAI.prompt'] = `Create a premium product marketing image. Product title: ${title}. High-quality wide shot. Place the product at the BOTTOM of the frame, fully visible and naturally resting on a surface. Ensure the TOP 50% of the image is intentionally clean, minimal, and empty for a large title placement. Avoid zooming in; show the complete product and its connection to the surface. Elegant and commercially viable. No text or logos.`;
                        break;
                        
                    case 5: // Foto Ambientada (Natural Lifestyle)
                        options['editWithAI.prompt'] = `Create a natural lifestyle product image. Product title: ${title}. Wide shot environment. Place the product in a realistic everyday environment where it would naturally exist. The scene should feel casual, authentic, and not staged. Ensure the entire product and its surroundings are visible. No text or logos.`;
                        break;
                        
                    case 6: // Conexão (Right Copy - Subject on Left)
                        options['editWithAI.prompt'] = `Create a lifestyle product image focused on human interaction. Product title: ${title}. Complete wide shot. Include a person interacting naturally with the product on the LEFT side of the image. The entire subject (person and product) must be fully visible and centered in their quadrant. Leave significant clean, empty space on the RIGHT side for a large text block. Avoid cropping or zooming into the subject; show the full context of the room or environment. No text or logos.`;
                        break;
                }

                delete options['background.prompt'];
                delete options['background.expandPrompt.mode'];
            }

            // Aplica as opções que vierem do frontend
            Object.entries(options).forEach(([key, value]) => {
                if (value !== undefined && value !== null) {
                    if (key === 'background.imageBase64') {
                        const bgBase64Data = String(value).replace(/^data:image\/\w+;base64,/, "");
                        const bgBuffer = Buffer.from(bgBase64Data, 'base64');
                        fd.append('background.imageFile', bgBuffer, { filename: 'background.jpg' });
                    } 
                    // Remove chaves internas que não devem ir para o Photoroom
                    else if (!['productTitle', 'version', 'skipHistory'].includes(key)) { 
                        fd.append(key, String(value));
                    }
                }
            });

            const response = await axios.post("https://image-api.photoroom.com/v2/edit", fd, {
                headers: {
                    ...fd.getHeaders(),
                    'x-api-key': PHOTOROOM_KEY
                },
                responseType: 'arraybuffer'
            });

            return Buffer.from(response.data, 'binary').toString('base64');
        });

        // ☁️ SALVAR NO HISTÓRICO (Async para não travar o response)
        if (userId && resultB64 && !skipHistory) {
            (async () => {
                try {
                    const timestamp = Date.now();
                    const filePath = `${userId}/${timestamp}.png`;
                    const buffer = Buffer.from(resultB64, 'base64');

                    const { error: uploadError } = await supabase.storage
                        .from('studio-pro')
                        .upload(filePath, buffer, { contentType: 'image/png', upsert: true });

                    if (!uploadError) {
                        const { data: { publicUrl } } = supabase.storage.from('studio-pro').getPublicUrl(filePath);

                        await supabase.from('studio_pro_history').insert({
                            user_id: userId,
                            image_url: publicUrl,
                            mode: mode,
                            prompt: (options['editWithAI.prompt'] || options['background.prompt'] || options['ghostMannequin.prompt'] || '').slice(0, 500),
                            metadata: options
                        });
                    } else {
                        console.error("[History] Erro no upload:", uploadError.message);
                    }
                } catch (err) {
                    console.error("[History] Erro ao salvar geração:", err);
                }
            })();
        }

        // 💰 DEDUZIR CRÉDITOS (Sincronamente para retornar saldo atualizado)
        let finalCredits = { free: credits.free_balance, paid: credits.paid_balance };
        if (userId && resultB64) {
            try {
                let toDeduct = 200;
                let newFree = Number(credits.free_balance);
                let newPaid = Number(credits.paid_balance);

                if (newFree >= toDeduct) {
                    newFree -= toDeduct;
                } else {
                    const remaining = toDeduct - newFree;
                    newFree = 0;
                    newPaid -= remaining;
                }

                const { error: updateError } = await supabase
                    .from('user_credits')
                    .update({ free_balance: newFree, paid_balance: newPaid, updated_at: new Date().toISOString() })
                    .eq('user_id', userId)
                    .eq('credit_type', 'estudio_pro');
                
                if (!updateError) {
                    finalCredits = { free: newFree, paid: newPaid };
                }
            } catch (err) {
                console.error("[Credits] Erro ao descontar créditos:", err);
            }
        }

        return res.json({ imageBase64: `data:image/png;base64,${resultB64}`, credits: finalCredits });

    } catch (error: any) {
        let errorMsg = "Ocorreu um erro inesperado.";
        
        if (error?.response?.data) {
            try {
              // Photoroom V2 costuma retornar erros em JSON ou binário dependendo da falha
              const decoded = Buffer.from(error.response.data).toString();
              const json = JSON.parse(decoded);
              errorMsg = json.message || json.error || decoded;
            } catch {
              errorMsg = String(Buffer.from(error.response.data));
            }
        } else {
            errorMsg = error.message;
        }

        console.error("Erro no Proxy Photoroom (Interno):", errorMsg);

        if (error?.response?.status === 429) {
            return res.status(429).json({
                error: "Muitos pedidos",
                details: "Nosso estúdio está em alta demanda. Sua imagem será processada em instantes, por favor tente novamente em 30 segundos."
            });
        }

        return res.status(error?.response?.status || 500).json({
            error: "Erro na IA de Imagem",
            details: errorMsg
        });
    }
});

router.get("/history", authenticateUser as any, async (req: AuthenticatedRequest, res) => {
    try {
        const userId = req.user?.id;
        const { data, error } = await supabase
            .from('studio_pro_history')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(50);

        if (error) throw error;
        return res.json(data);
    } catch (error: any) {
        console.error("Erro ao buscar histórico:", error.message);
        return res.status(500).json({ error: "Erro ao buscar histórico." });
    }
});

router.get("/credits", authenticateUser as any, async (req: AuthenticatedRequest, res) => {
    try {
        const userId = req.user?.id;
        const { data, error } = await supabase
            .from('user_credits')
            .select('free_balance, paid_balance')
            .eq('user_id', userId)
            .eq('credit_type', 'estudio_pro')
            .single();

        if (error) {
            // Se não existir, tentamos criar (caso a trigger tenha falhado ou usuário antigo)
            if (error.code === 'PGRST116') {
                const { data: newData, error: insertError } = await supabase
                    .from('user_credits')
                    .insert({ user_id: userId, credit_type: 'estudio_pro', free_balance: 1000 })
                    .select()
                    .single();

                if (insertError) throw insertError;
                return res.json(newData);
            }
            throw error;
        }
        return res.json(data);
    } catch (error: any) {
        console.error("Erro ao buscar créditos:", error.message);
        return res.status(500).json({ error: "Erro ao buscar créditos." });
    }
});

router.post("/generate-prompts", async (req, res) => {
    try {
        const { title, description, characteristics, imageBase64 } = req.body;

        if (!imageBase64) {
            return res.status(400).json({ error: "Missing imageBase64" });
        }

        const systemPromptPath = path.resolve(__dirname, "../../../docs/agente.estrutura.foto.md");
        const systemPrompt = fs.existsSync(systemPromptPath) ? fs.readFileSync(systemPromptPath, "utf-8") : "You are a product photography assistant.";

        const promptTemplate = `
You are the Prompt Generator Agent. Read the following rules and instructions:
${systemPrompt}

Below is the user's product info:
Title: ${title}
Description: ${description}
Characteristics: ${characteristics}

Look at the image provided and extract all physical details (shape, color, label, visible text).
Combine these details with the product info and the rules above.
Generate exactly 6 DALL-E 3 prompts, as text strings, strictly in the following JSON format:
{
  "prompts": [
    "Prompt 1...",
    "Prompt 2...",
    "Prompt 3...",
    "Prompt 4...",
    "Prompt 5...",
    "Prompt 6..."
  ]
}
DO NOT RETURN MARKDOWN OR EXTRA TEXT. ONLY RETURN A RAW JSON OBJECT WITH THE "prompts" ARRAY.
`;

        const response = await openaiText.chat.completions.create({
            model: "gpt-4o",
            messages: [
                {
                    role: "user",
                    content: [
                        { type: "text", text: promptTemplate },
                        {
                            type: "image_url",
                            image_url: {
                                url: imageBase64.startsWith("data:") ? imageBase64 : `data:image/jpeg;base64,${imageBase64}`,
                            },
                        },
                    ],
                },
            ],
            response_format: { type: "json_object" },
            max_tokens: 3000,
            temperature: 0.7,
        });

        const content = response.choices[0].message.content;
        if (!content) throw new Error("No content returned from OpenAI");

        const parsed = JSON.parse(content);
        return res.json({ prompts: parsed.prompts });
    } catch (error: any) {
        console.error("Error generating prompts:", error?.response?.data || error.message);
        return res.status(500).json({ error: "Error generating prompts." });
    }
});

router.post("/generate-images", async (req, res) => {
    try {
        const { prompts } = req.body;

        if (!prompts || !Array.isArray(prompts) || prompts.length === 0) {
            return res.status(400).json({ error: "Missing or invalid prompts array" });
        }

        const imagePromises = prompts.map(async (promptText, index) => {
            try {
                const response = await openaiImage.images.generate({
                    model: "dall-e-3",
                    prompt: promptText,
                    n: 1,
                    size: "1024x1024",
                    response_format: "url",
                });
                return { index, url: response.data[0].url, prompt: promptText };
            } catch (err: any) {
                console.error(`Failed to generate image ${index}:`, err?.response?.data || err.message);
                return { index, error: "Failed to generate image.", prompt: promptText };
            }
        });

        const results = await Promise.all(imagePromises);
        results.sort((a, b) => a.index - b.index);
        return res.json({ images: results });
    } catch (error: any) {
        console.error("Error generating images:", error?.response?.data || error.message);
        return res.status(500).json({ error: "Error generating images." });
    }
});



router.post("/save-history", authenticateUser as any, async (req: AuthenticatedRequest, res: any) => {
    try {
        const { imageBase64, mode, prompt, options } = req.body;
        const userId = req.user?.id;

        if (!userId || !imageBase64) {
            return res.status(400).json({ error: "Missing data" });
        }

        const timestamp = Date.now();
        const filePath = `${userId}/${timestamp+Math.random()}.png`;
        const buffer = Buffer.from(imageBase64.replace(/^data:image\/\w+;base64,/, ""), 'base64');

        const { error: uploadError } = await supabase.storage
            .from('studio-pro')
            .upload(filePath, buffer, { contentType: 'image/png', upsert: true });

        if (uploadError) throw uploadError;

        const { data: { publicUrl } } = supabase.storage.from('studio-pro').getPublicUrl(filePath);

        await supabase.from('studio_pro_history').insert({
            user_id: userId,
            image_url: publicUrl,
            mode: mode || 'manual',
            prompt: (prompt || '').slice(0, 500),
            metadata: options || {}
        });

        res.json({ success: true, url: publicUrl });
    } catch (err: any) {
        console.error("Error saving manual history:", err);
        res.status(500).json({ error: err.message });
    }
});

/**
 * Busca o histórico de gerações paginado
 */
router.get("/studio-history", authenticateUser as any, async (req: AuthenticatedRequest, res) => {
    try {
        const userId = req.user?.id;
        const page = parseInt(req.query.page as string) || 1;
        const limit = parseInt(req.query.limit as string) || 12; // 12 por kit é um bom número visual
        const offset = (page - 1) * limit;

        if (!userId) return res.status(401).json({ error: "Não autorizado" });

        const { data, error, count } = await supabase
            .from('studio_pro_history')
            .select('*', { count: 'exact' })
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .range(offset, offset + limit - 1);

        if (error) throw error;

        res.json({
            history: data,
            total: count,
            page,
            totalPages: Math.ceil((count || 0) / limit)
        });
    } catch (error: any) {
        console.error("[History] Erro ao buscar histórico:", error.message);
        res.status(500).json({ error: error.message });
    }
});


/**
 * Endpoint para download direto da imagem (Força o navegador a baixar em vez de abrir)
 */
router.get("/download/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const { data: record, error } = await supabase
            .from('studio_pro_history')
            .select('image_url')
            .eq('id', id)
            .single();

        if (error || !record) return res.status(404).send("Imagem não encontrada");

        const response = await axios({
            url: record.image_url,
            method: 'GET',
            responseType: 'stream'
        });

        res.setHeader('Content-Type', response.headers['content-type'] || 'image/png');
        res.setHeader('Content-Disposition', `attachment; filename="EstudioPro_${id}.png"`);
        response.data.pipe(res);
    } catch (err: any) {
        console.error("[Download] Erro:", err.message);
        res.status(500).send("Erro ao processar download");
    }
});

export default router;
