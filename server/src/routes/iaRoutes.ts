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
        const { imageBase64, options = {}, mode = "unknown" } = req.body;
        const userId = req.user?.id;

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
            
            // Aplica as opções que vierem do frontend
            Object.entries(options).forEach(([key, value]) => {
                if (value !== undefined && value !== null) {
                    if (key === 'background.imageBase64') {
                        const bgBase64Data = String(value).replace(/^data:image\/\w+;base64,/, "");
                        const bgBuffer = Buffer.from(bgBase64Data, 'base64');
                        fd.append('background.imageFile', bgBuffer, { filename: 'background.jpg' });
                    } else {
                        fd.append(key, String(value));
                    }
                }
            });

            const response = await axios.post("https://image-api.photoroom.com/v2/edit", fd, {
                headers: {
                    ...fd.getHeaders(),
                    'x-api-key': PHOTOROOM_KEY,
                    'pr-hd-background-removal': 'auto',
                    'pr-ai-background-model-version': 'background-studio-beta-2025-03-17'
                },
                responseType: 'arraybuffer'
            });

            return Buffer.from(response.data, 'binary').toString('base64');
        });

        // ☁️ SALVAR NO HISTÓRICO (Async para não travar o response)
        if (userId && resultB64) {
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

        return res.json({ imageBase64: `data:image/png;base64,${resultB64}` });

    } catch (error: any) {
        const errorMsg = error?.response?.data ? String(Buffer.from(error.response.data)) : error.message;
        console.error("Erro no Proxy Photoroom (Interno):", errorMsg);
        
        // Se for 429 mesmo com a fila, avisamos o usuário que o sistema está em alta demanda
        if (error?.response?.status === 429) {
            return res.status(429).json({
                error: "Muitos pedidos",
                details: "Nosso estúdio está em alta demanda. Sua imagem será processada em instantes, por favor tente novamente em 30 segundos."
            });
        }

        return res.status(error?.response?.status || 500).json({ 
            error: "Erro na Imagem", 
            details: "Não foi possível processar esta foto. Verifique o formato ou tente outra imagem." 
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

router.get("/asset/:id", async (req, res) => {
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
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        response.data.pipe(res);
    } catch (err: any) {
        console.error("[AssetProxy] Erro:", err.message);
        res.status(500).send("Erro ao processar imagem");
    }
});

export default router;
