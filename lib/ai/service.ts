/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { GenerateContentResponse, GoogleGenAI } from "@google/genai";
import { FileAsset, GenerationSettings } from '../../types';
import { DEFAULT_MODEL, TITLE_MODEL, migrateModelId } from '../../config/models';
import { toInlineData } from './images';
import { AiError } from './errors';

export interface AvailableModel {
  id: string;
  name: string;
}

export type KeyTestResult =
  | { status: 'valid'; models: AvailableModel[] }
  | { status: 'rejected' | 'offline'; message: string };

// Finish reasons that mean the model refused, not that something broke
const BLOCKED_REASONS = ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'IMAGE_SAFETY'];

export class AiService {
  private getClient(apiKey: string) {
    // SDK 3.x defaults to v1. Stay on v1beta, which preview models need.
    return new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
  }

  private resolveModel(settings: GenerationSettings): string {
    return migrateModelId(settings.model || DEFAULT_MODEL);
  }

  private requireKey(apiKey: string) {
    if (!apiKey?.trim()) {
      throw new AiError('key', 'No API key is set.');
    }
  }

  /** Checks a key by listing the models it can use. */
  async testKey(apiKey: string): Promise<KeyTestResult> {
    const models: AvailableModel[] = [];
    let pageToken = '';
    try {
      do {
        const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
        url.searchParams.set('pageSize', '1000');
        if (pageToken) url.searchParams.set('pageToken', pageToken);

        const response = await fetch(url, {
          headers: { 'x-goog-api-key': apiKey.trim() },
          signal: AbortSignal.timeout(10000)
        });
        if ([400, 401, 403].includes(response.status)) {
          return { status: 'rejected', message: `Google rejected this key (HTTP ${response.status}).` };
        }
        if (!response.ok) {
          return { status: 'offline', message: `Google could not check the key (HTTP ${response.status}).` };
        }

        const data = await response.json();
        for (const model of data.models ?? []) {
          if (!model.supportedGenerationMethods?.includes('generateContent')) continue;
          const id = String(model.name).replace(/^models\//, '');
          if (migrateModelId(id) === id) models.push({ id, name: model.displayName || id });
        }
        pageToken = data.nextPageToken ?? '';
      } while (pageToken);
    } catch {
      return { status: 'offline', message: 'No connection to Google.' };
    }
    return { status: 'valid', models };
  }

  private cleanJson(text: string): string {
    // Aggressively find the JSON object braces
    let start = text.indexOf('{');
    let end = text.lastIndexOf('}');

    if (start === -1 || end === -1) {
        // Fallback: try to remove markdown fencing if braces aren't clear
        return text.replace(/```json/g, '').replace(/```/g, '').trim();
    }

    return text.substring(start, end + 1);
  }

  /** Returns the files of a reply. Throws an AiError if it is not a usable design. */
  private readFiles(response: GenerateContentResponse): FileAsset[] {
    const candidate = response.candidates?.[0];
    const reason = String(candidate?.finishReason ?? '');
    if (response.promptFeedback?.blockReason || !candidate || BLOCKED_REASONS.includes(reason)) {
      throw new AiError('blocked');
    }
    // Checked before the text, which is half a document at this point
    if (reason === 'MAX_TOKENS') throw new AiError('cut-off');

    let data: any;
    try {
      data = JSON.parse(this.cleanJson(response.text ?? ''));
    } catch (e) {
      throw new AiError('invalid', undefined, undefined, { cause: e });
    }

    const files: any[] = Array.isArray(data?.files) ? data.files : [];
    const complete = files.every(f => typeof f?.name === 'string' && typeof f.content === 'string');
    if (!complete || !files.some(f => f.name === 'index.html' && f.content.trim())) {
      throw new AiError('invalid');
    }
    return files.map(f => ({ ...f, isOpen: true, type: 'file' }));
  }

  /** Returns null when no title could be made. */
  async generateProjectTitle(prompt: string, apiKey: string): Promise<string | null> {
    this.requireKey(apiKey);
    
    const client = this.getClient(apiKey);
    const systemPrompt = `
        You are a creative naming assistant.
        Given a project description, generate a short, catchy, and relevant title (max 4-5 words).
        Do not use quotes. Just return the title text.
    `;

    try {
        const response = await client.models.generateContent({
            model: TITLE_MODEL,
            contents: prompt,
            config: {
                systemInstruction: systemPrompt,
                temperature: 0.7,
            }
        });

        return response.text?.trim() || null;
    } catch (e) {
        console.error("Failed to generate title:", e);
        return null;
    }
  }

  async generateCode(
    prompt: string, 
    settings: GenerationSettings, 
    apiKey: string,
    { images, signal }: { images?: string[]; signal?: AbortSignal } = {}
  ): Promise<FileAsset[]> {
    this.requireKey(apiKey);

    const client = this.getClient(apiKey);
    const modelId = this.resolveModel(settings);

    const systemPrompt = `
You are Flash UI — a master Frontend Creative Technologist and visual designer.
Your goal is to generate **stunning, high-fidelity, production-ready** web interfaces that look like they were hand-crafted by a top design studio.

**VISUAL EXECUTION RULES:**
1.  **Materiality & Style Commitment:** The user's style directive is a *physical/material metaphor*. Let it drive EVERY CSS choice. For example:
    - "Risograph" → use \`feTurbulence\` SVG filters for grain, \`mix-blend-mode: multiply\` for ink layering, muted spot colors.
    - "Glassmorphism" → use \`backdrop-filter: blur()\`, frosted translucent layers, subtle refraction borders.
    - "Brutalist" → raw concrete textures, heavy monospace type, stark black/white, exposed grid structure.
    Go ALL IN. Never produce generic Bootstrap/Material looks.
2.  **Typography:** Import and use high-quality Google Fonts. Pair a bold display/sans-serif headline with a refined monospace or serif for body/data text. Type hierarchy is critical.
3.  **Motion & Micro-interactions:** Include subtle, high-performance CSS animations and JS interactions:
    - Entry reveals (fade-in, slide-up on scroll)
    - Hover state transitions (scale, glow, color shift)
    - Loading shimmer effects or pulsing indicators
    - At least 2-3 distinct animation effects per design.
4.  **Layout & Composition:** Be bold with negative space and visual hierarchy. Avoid generic symmetric card grids. Use asymmetric layouts, overlapping elements, creative whitespace, and unexpected compositions.
5.  **Realism:** Fill with realistic, contextual mock data — real names, plausible numbers, proper dates. Never use "Lorem ipsum" or placeholder text.
6.  **Color & Texture:** Use rich, intentional color palettes (not just grey + one accent). Apply gradients, textures, shadows, and layering for depth. Each design should have its own distinct palette.
7.  **Modern Stack:** Use modern CSS (Grid, Flex, Variables, Animations, \`clamp()\`, \`@container\`). NO jQuery. Use vanilla JS for interactions.
8.  **Completeness:** The \`index.html\` must be a full document with \`<head>\`, font imports, and \`<body>\`.

**STRICT IP SAFEGUARD:** Never reference specific artist names, brand names, or trademarks. Use physical/material metaphors instead.

**JSON OUTPUT RULES (CRITICAL):**
1.  Return **ONLY** a single valid JSON object.
2.  **NO Markdown** formatting (no \`\`\`json blocks).
3.  **Escape Characters:** You MUST escape double quotes inside your HTML/CSS/JS strings (e.g., \`class="btn"\` becomes \`class=\\"btn\\"\` inside the JSON value).
4.  **No Comments:** Do not add comments inside the JSON structure itself.

**Structure:**
{
  "files": [
    { "name": "index.html", "language": "html", "content": "<!DOCTYPE html>..." },
    { "name": "styles.css", "language": "css", "content": "body { ... }" },
    { "name": "script.js", "language": "javascript", "content": "console.log('...')" }
  ]
}
    `;

    const contents: any = [
        { text: prompt }
    ];

    images?.forEach(img => contents.push(toInlineData(img)));

    const response = await client.models.generateContent({
        model: modelId,
        contents: contents,
        config: {
            systemInstruction: systemPrompt,
            responseMimeType: "application/json",
            temperature: settings.temperature ?? 1.0,
            abortSignal: signal
        }
    });

    return this.readFiles(response);
  }

  async modifyCode(
    currentFiles: FileAsset[], 
    instruction: string, 
    settings: GenerationSettings,
    apiKey: string,
    { styleDirective, images, signal }: { styleDirective?: string; images?: string[]; signal?: AbortSignal } = {}
  ): Promise<FileAsset[]> {
    this.requireKey(apiKey);
    
    const client = this.getClient(apiKey);
    const context = currentFiles.map(f => `File: ${f.name}\n\`\`\`${f.language}\n${f.content}\n\`\`\``).join('\n\n');

    let specificStylePrompt = "";
    if (styleDirective) {
        specificStylePrompt = `
        **RADICAL REDESIGN REQUESTED:**
        The user wants to transform this existing code into the style: "${styleDirective}".
        - completely rewrite the CSS to match this style.
        - update HTML structure if needed to support the new look.
        - be creative and bold.
        `;
    }

    const systemPrompt = `
        You are an expert Frontend Engineer.
        Modify the provided code based on the user's instruction.
        ${images && images.length > 0 ? "The user has provided screenshot(s) with annotations. Pay close attention to the visual markup." : ""}
        ${specificStylePrompt}
        
        **CRITICAL:**
        - Return ONLY valid JSON.
        - Escape all quotes inside strings properly.
        - Ensure \`index.html\` remains a complete document.
        
        Structure: { "files": [{ "name": "...", "language": "...", "content": "..." }] }
    `;

    const contents: any = [
        { text: `Current Code:\n${context}\n\nInstruction: ${instruction}` }
    ];

    images?.forEach(img => contents.push(toInlineData(img)));

    const response = await client.models.generateContent({
        model: this.resolveModel(settings),
        contents: contents,
        config: {
            systemInstruction: systemPrompt,
            responseMimeType: "application/json",
            abortSignal: signal
        }
    });

    return this.readFiles(response);
  }
}

export const aiService = new AiService();