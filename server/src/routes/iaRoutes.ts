import express from "express";
import OpenAI from "openai";
import fs from "fs";
import path from "path";

const router = express.Router();

// The keys are loaded in index.ts via env
const openaiText = new OpenAI({ apiKey: process.env.OPENAI_KEY_TEXT });
const openaiImage = new OpenAI({ apiKey: process.env.OPENAI_KEY_IMAGE });

router.post("/generate-prompts", async (req, res) => {
    try {
        const { title, description, characteristics, imageBase64 } = req.body;

        if (!imageBase64) {
            return res.status(400).json({ error: "Missing imageBase64" });
        }

        // Read the system prompt document
        const systemPromptPath = path.resolve(__dirname, "../../../docs/agente.estrutura.foto.md");
        const systemPrompt = fs.readFileSync(systemPromptPath, "utf-8");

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

        console.log(`Generating ${prompts.length} images...`);

        // Run DALL-E 3 for all prompts concurrently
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

        // Sort just to keep order
        results.sort((a, b) => a.index - b.index);

        return res.json({ images: results });
    } catch (error: any) {
        console.error("Error generating images:", error?.response?.data || error.message);
        return res.status(500).json({ error: "Error generating images." });
    }
});

export default router;
