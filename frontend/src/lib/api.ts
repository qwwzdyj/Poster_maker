import OpenAI from 'openai';
import { GoogleGenAI } from '@google/genai';

export interface ModelConfig {
    baseUrl: string;
    apiKey: string;
    modelName: string;
}

export interface GenerateSchemaResponse {
    schema: string;
}

export interface RenderImageResponse {
    imageUrl: string | null;
    text?: string;
}

// Prompt templates (moved from backend)
const ARCHITECT_PROMPT_TEMPLATE = `You are an expert academic diagram architect. Analyze the following paper content and generate a detailed Visual Schema that describes a publication-quality academic diagram.

The Visual Schema should include:
1. Layout structure (zones, panels, sections)
2. Visual elements (shapes, icons, connections)
3. Color scheme
4. Text labels and annotations
5. Flow/direction indicators

Paper Content:
{paper_content}

Generate a comprehensive Visual Schema in the following format:

---BEGIN PROMPT---
[DIAGRAM TITLE]
A clear, descriptive title for the diagram

[OVERALL LAYOUT]
Describe the overall structure and organization

[ZONES/SECTIONS]
Detail each zone or section with:
- Position and size
- Background color/style
- Content description

[VISUAL ELEMENTS]
List all visual elements with:
- Type (box, arrow, icon, etc.)
- Position
- Style (color, border, shadow)
- Content/label

[CONNECTIONS]
Describe connections between elements:
- From/To
- Arrow style
- Labels

[COLOR PALETTE]
List the main colors used

[KEY TEXT LABELS]
Important text annotations
---END PROMPT---`;

const RENDERER_PROMPT_TEMPLATE = `You are an expert academic diagram renderer. Based on the following Visual Schema, generate a high-quality academic diagram suitable for CVPR/NeurIPS publications.

{visual_schema_content}

Create a clean, professional academic diagram with:
- Clear visual hierarchy
- Professional color scheme
- Crisp lines and shapes
- Readable text labels
- Publication-quality aesthetics
- 4K resolution, ultra high detail, landscape 16:9 format`;

const RENDERER_WITH_REFERENCES_TEMPLATE = `You are an expert academic diagram renderer. Based on the following Visual Schema and reference images, generate a high-quality academic diagram that matches the style of the references.

{visual_schema_content}

The reference images show the desired aesthetic style. Generate a diagram that:
- Follows the layout and structure from the Visual Schema
- Matches the visual style of the reference images
- Has publication-quality aesthetics suitable for CVPR/NeurIPS`;

/**
 * Generate Visual Schema from paper content using OpenAI-compatible API
 */
export async function generateSchema(
    paperContent: string,
    config: ModelConfig,
    inputImages?: string[]
): Promise<GenerateSchemaResponse> {
    // Check if we should use Google Native API
    // Use Native API if model name starts with 'gemini' and we are likely hitting Google (or if URL implies it)
    // We'll prioritize Native if the model makes sense for it.
    const isGoogleModel = config.modelName.toLowerCase().startsWith('gemini');
    const isGoogleEndpoint = config.baseUrl.includes('googleapis.com') || config.baseUrl.includes('goog') || !config.baseUrl;

    if (isGoogleModel && isGoogleEndpoint) {
        return await generateSchemaGoogleNative(paperContent, config, inputImages);
    }

    // Normalize Base URL: Ensure it ends with /v1 if it's a custom OpenAI endpoint and missing it
    // (unless it's Google, which uses a different format handled above)
    // Normalize Base URL: Ensure it ends with /v1 if it's a custom OpenAI endpoint and missing it
    // (unless it's Google, which uses a different format handled above)
    let finalBaseUrl = config.baseUrl;
    if (!isGoogleModel && !finalBaseUrl.includes('googleapis') && !finalBaseUrl.endsWith('/v1') && !finalBaseUrl.endsWith('/v1/')) {
        // Simple heuristic: if it doesn't look like it has a version path, append /v1
        finalBaseUrl = finalBaseUrl.replace(/\/$/, '') + '/v1';
    }

    const prompt = ARCHITECT_PROMPT_TEMPLATE.replace('{paper_content}', paperContent);

    // Build message content
    let content: any[];

    if (inputImages && inputImages.length > 0) {
        // Multimodal format with images
        content = inputImages.map((img) => ({
            type: 'image_url',
            image_url: { url: img },
        }));
        content.push({
            type: 'text',
            text: prompt,
        });
    } else {
        // Text only
        content = [{
            type: 'text',
            text: prompt,
        }];
    }

    // Direct client-side API call (pure frontend mode)
    const client = new OpenAI({
        apiKey: config.apiKey,
        baseURL: finalBaseUrl,
        dangerouslyAllowBrowser: true,
    });

    const response = await client.chat.completions.create({
        model: config.modelName,
        messages: [{ role: 'user', content }],
        temperature: 0.7,
    });

    const schema = response.choices?.[0]?.message?.content || '';
    return { schema };
}

/**
 * Generate Visual Schema using Google Native GenAI SDK
 */
async function generateSchemaGoogleNative(
    paperContent: string,
    config: ModelConfig,
    inputImages?: string[]
): Promise<GenerateSchemaResponse> {
    try {
        const ai = new GoogleGenAI({ apiKey: config.apiKey });
        const prompt = ARCHITECT_PROMPT_TEMPLATE.replace('{paper_content}', paperContent);

        const contents: any[] = [prompt];

        if (inputImages && inputImages.length > 0) {
            // Convert data URLs to inlineData parts
            // Format: data:image/png;base64,....
            inputImages.forEach(img => {
                const match = img.match(/^data:(image\/[a-z]+);base64,(.+)$/);
                if (match) {
                    contents.push({
                        inlineData: {
                            mimeType: match[1],
                            data: match[2]
                        }
                    });
                }
            });
        }

        const response = await ai.models.generateContent({
            model: config.modelName,
            contents: contents.length === 1 ? contents[0] : contents,
        });

        // Extract text
        let schema = '';
        if (response.candidates && response.candidates[0]?.content?.parts) {
            for (const part of response.candidates[0].content.parts) {
                if (part.text) {
                    schema += part.text;
                }
            }
        }
        return { schema };

    } catch (error: any) {
        console.error("Google Native Schema Gen Error:", error);
        throw new Error(`Google Native API Failed: ${error.message}`);
    }
}

/**
 * Extract a compact visual prompt from the full schema.
 * gpt-image-2 needs a concise visual description, not a full academic spec.
 * Keeping under ~800 chars ensures generation stays within the 60s server window.
 */
function extractCompactPrompt(schema: string): string {
    const extract = (tag: string) => {
        const m = schema.match(new RegExp(`\\[${tag}\\][\\s\\S]*?\\n([^\\[]+)`));
        return m ? m[1].replace(/\*\*/g, '').replace(/\n/g, ' ').trim() : '';
    };

    const title = extract('DIAGRAM TITLE') || extract('DIAGRAM TITLE]');
    const layout = extract('OVERALL LAYOUT');
    const colorSection = schema.match(/\[COLOR PALETTE\]([\s\S]*?)(?:\[|---END)/);
    const colors = colorSection
        ? colorSection[1].replace(/\*\*/g, '').replace(/\n/g, ' ').trim().slice(0, 150)
        : '';

    const parts = [
        title && `Title: ${title.slice(0, 120)}`,
        layout && `Layout: ${layout.slice(0, 150)}`,
        colors && `Colors: ${colors.slice(0, 80)}`,
        'Publication-quality academic diagram, clean professional layout.',
    ].filter(Boolean);

    return parts.join(' ').slice(0, 400);
}

/**
 * Render image using gpt-image-2 via /v1/images/generations (4K by default)
 */
async function renderImageGptImage2(
    visualSchema: string,
    config: ModelConfig,
    referenceImages?: string[]
): Promise<RenderImageResponse> {
    let baseUrl = config.baseUrl.replace(/\/$/, '');
    if (!baseUrl.endsWith('/v1')) baseUrl += '/v1';

    // Extract compact visual prompt from schema to stay within API's ~60s generation window
    const compactSchema = extractCompactPrompt(visualSchema);

    let prompt: string;
    if (referenceImages && referenceImages.length > 0) {
        prompt = RENDERER_WITH_REFERENCES_TEMPLATE.replace('{visual_schema_content}', compactSchema);
    } else {
        prompt = RENDERER_PROMPT_TEMPLATE.replace('{visual_schema_content}', compactSchema);
    }

    console.log('[gpt-image-2] prompt length:', prompt.length, 'original schema length:', visualSchema.length);

    const body: Record<string, any> = {
        model: 'gpt-image-2',
        prompt,
        size: '2048x1152',
        output_format: 'png',
    };

    // Route through Next.js server-side proxy to avoid CORS
    const response = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            apiKey: config.apiKey,
            baseUrl,
            path: '/images/generations',
            body,
        }),
    });

    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        const detail = (err as any)?.details || (err as any)?.error || response.statusText;
        console.error('[gpt-image-2] proxy error status:', response.status, JSON.stringify(err).slice(0, 500));
        throw new Error(`gpt-image-2 error: ${detail}`);
    }

    const data = await response.json() as { data: Array<{ b64_json?: string; url?: string }> };
    const img = data.data?.[0];
    if (!img) throw new Error('gpt-image-2: empty response');

    if (img.url) return { imageUrl: img.url };
    if (img.b64_json) return { imageUrl: `data:image/png;base64,${img.b64_json}` };

    throw new Error('gpt-image-2: no image in response');
}

/**
 * Render image using Gemini native format via proxy
 * Endpoint: /v1beta/models/{model}:generateContent
 * 4K controlled via generationConfig.imageConfig.imageSize
 */
async function renderImageGemini(
    visualSchema: string,
    config: ModelConfig,
    referenceImages?: string[],
): Promise<RenderImageResponse> {
    const baseUrl = config.baseUrl.replace(/\/$/, '');
    const path = `/v1beta/models/${config.modelName}:generateContent`;

    const prompt = RENDERER_PROMPT_TEMPLATE.replace('{visual_schema_content}', visualSchema);

    // Build parts: prepend reference images as inline_data if provided
    const parts: any[] = [];
    if (referenceImages && referenceImages.length > 0) {
        for (const img of referenceImages) {
            const [header, data] = img.split(',');
            const mimeType = header.match(/data:([^;]+)/)?.[1] || 'image/jpeg';
            parts.push({ inline_data: { mime_type: mimeType, data } });
        }
    }
    parts.push({ text: prompt });

    const body = {
        contents: [{ role: 'user', parts }],
        generationConfig: {
            responseModalities: ['TEXT', 'IMAGE'],
            imageConfig: {
                aspectRatio: '16:9',
                imageSize: '4K',
            },
        },
    };

    // Call yunwu.ai directly from the browser — bypasses Next.js dev server connection timeout.
    // The proxy route (maxDuration=300) only takes effect in Vercel production, not dev server.
    const url = `${baseUrl}${path}`;
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        const detail = (err as any)?.error?.message || (err as any)?.error || response.statusText;
        throw new Error(`Gemini error: ${detail}`);
    }

    const data = await response.json();

    // Recursively find inlineData / inline_data in response
    function extractInlineImage(node: any): { data: string; mimeType: string } | null {
        if (!node || typeof node !== 'object') return null;
        for (const key of ['inline_data', 'inlineData']) {
            const n = node[key];
            if (n && typeof n === 'object' && n.data) {
                return { data: n.data, mimeType: n.mimeType || 'image/jpeg' };
            }
        }
        for (const val of Object.values(node)) {
            const result = extractInlineImage(val);
            if (result) return result;
        }
        return null;
    }

    const img = extractInlineImage(data);
    if (img) {
        return { imageUrl: `data:${img.mimeType};base64,${img.data}` };
    }

    return { imageUrl: null, text: 'Gemini returned no image' };
}

/**
 * Render image from Visual Schema using OpenAI-compatible API or Google Native API
 */
export async function renderImage(
    visualSchema: string,
    config: ModelConfig,
    referenceImages?: string[]
): Promise<RenderImageResponse> {

    // Route to gpt-image-2 dedicated image generation endpoint
    if (config.modelName === 'gpt-image-2' || config.modelName === 'gpt-image-2-all') {
        return await renderImageGptImage2(visualSchema, config, referenceImages);
    }

    // Route Gemini models to native Gemini API format
    if (config.modelName.startsWith('gemini')) {
        return await renderImageGemini(visualSchema, config, referenceImages);
    }

    // If using Google's official API (googleapis.com), use Google Native SDK directly
    const isGoogleEndpoint = config.baseUrl.includes('googleapis.com');

    if (isGoogleEndpoint) {
        return await renderImageGoogleNative(visualSchema, config);
    }

    // Normalize Base URL: Ensure it ends with /v1 if it's a custom OpenAI endpoint and missing it
    // 1. 清理用户可能误填的 /chat/completions 后缀
    let finalBaseUrl = config.baseUrl.replace(/\/chat\/completions\/?$/, '');

    // 2. 清理末尾可能多余的斜杠 (防止 .ai//v1 这种情况)
    finalBaseUrl = finalBaseUrl.replace(/\/$/, '');

    // 3. 判断是否需要补充 /v1
    const isOfficialGoogle = finalBaseUrl.includes('googleapis.com') || finalBaseUrl.includes('goog');

    // 只有在非 Google 官方地址，且当前不以 /v1 结尾时，才追加 /v1
    if (!isOfficialGoogle && !finalBaseUrl.endsWith('/v1')) {
        finalBaseUrl = finalBaseUrl + '/v1';
    }

    // Choose template based on whether reference images are provided
    let prompt: string;
    if (referenceImages && referenceImages.length > 0) {
        prompt = RENDERER_WITH_REFERENCES_TEMPLATE.replace('{visual_schema_content}', visualSchema);
    } else {
        prompt = RENDERER_PROMPT_TEMPLATE.replace('{visual_schema_content}', visualSchema);
    }

    // Build message content
    let content: any[];

    if (referenceImages && referenceImages.length > 0) {
        content = referenceImages.map((img) => ({
            type: 'image_url',
            image_url: { url: img },
        }));
        content.push({
            type: 'text',
            text: prompt,
        });
    } else {
        content = [{
            type: 'text',
            text: prompt,
        }];
    }

    // Direct client-side API call (pure frontend mode)
    const client = new OpenAI({
        apiKey: config.apiKey,
        baseURL: finalBaseUrl,
        dangerouslyAllowBrowser: true,
    });

    const response = await client.chat.completions.create({
        model: config.modelName,
        messages: [{ role: 'user', content }],
        temperature: 0.7,
    });

    const resultContent = response.choices?.[0]?.message?.content || '';

    // Try to extract image from response
    if (resultContent) {
        // Look for base64 image pattern
        const base64Pattern = /data:image\/[^;]+;base64,[A-Za-z0-9+/=]+/;
        const match = resultContent.match(base64Pattern);
        if (match) {
            return { imageUrl: match[0] };
        }

        // Check for raw base64 (without data URL prefix)
        if (resultContent.length > 1000 && /^[A-Za-z0-9+/=\s]+$/.test(resultContent)) {
            return { imageUrl: `data:image/png;base64,${resultContent.trim()}` };
        }
    }

    // Attempt to parse JSON response if model outputted JSON
    try {
        const jsonMatch = resultContent.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            const jsonPart = JSON.parse(jsonMatch[0]);
            if (jsonPart.image_url) return { imageUrl: jsonPart.image_url };
            if (jsonPart.b64_json) return { imageUrl: `data:image/png;base64,${jsonPart.b64_json}` };
        }
    } catch (e) {
        // Ignore JSON parse error
    }

    // Fallback: Return raw content if it looks like a URL
    if (resultContent.startsWith('http')) {
        return { imageUrl: resultContent.trim() };
    }

    return { imageUrl: null, text: resultContent };
}

/**
 * Render image using Google Native GenAI SDK (@google/genai)
 * Specifically for models like gemini-3-pro-image-preview
 */
async function renderImageGoogleNative(
    visualSchema: string,
    config: ModelConfig
): Promise<RenderImageResponse> {
    try {
        const ai = new GoogleGenAI({ apiKey: config.apiKey });

        // Construct prompt similar to normal flow
        const prompt = RENDERER_PROMPT_TEMPLATE.replace('{visual_schema_content}', visualSchema);

        const response = await ai.models.generateContent({
            model: config.modelName,
            contents: prompt,
            config: {
                tools: [{ googleSearch: {} }], // As per user example
                imageConfig: {
                    aspectRatio: "16:9",
                    imageSize: "4K" // Assuming high quality requested
                }
            }
        });

        // Extract image from response
        const parts = response.candidates?.[0]?.content?.parts;
        if (parts) {
            for (const part of parts) {
                if (part.inlineData && part.inlineData.data) {
                    const base64Image = part.inlineData.data;
                    const mimeType = part.inlineData.mimeType || 'image/png';
                    return {
                        imageUrl: `data:${mimeType};base64,${base64Image}`
                    };
                }
            }
        }

        return { imageUrl: null, text: "No image generated in Google Native response." };

    } catch (error: any) {
        console.error("Google Native API Error:", error);
        throw new Error(`Google Native API Failed: ${error.message}`);
    }
}
