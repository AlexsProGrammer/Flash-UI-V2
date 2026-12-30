/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { GenerateContentResponse, GoogleGenAI, Schema, Type } from "@google/genai";
import { z } from 'zod';
import { FileAsset, GenerationSettings, StyleSpec } from '../../types';
import { LAYOUT_TYPES, styleSpecSchema } from '../projectSchema';
import { DEFAULT_MODEL, TITLE_MODEL, migrateModelId } from '../../config/models';
import { toInlineData } from './images';
import { AiError } from './errors';
import {
  EditContext, GENERATE_SYSTEM_PROMPT, OUTLINE_PROMPT, PlanContext, TITLE_PROMPT, artDirectorPrompt, editSystemPrompt
} from './prompts';

export interface AvailableModel {
  id: string;
  name: string;
}

export type KeyTestResult =
  | { status: 'valid'; models: AvailableModel[] }
  | { status: 'rejected' | 'offline'; message: string };

// Finish reasons that mean the model refused, not that something broke
const BLOCKED_REASONS = ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'IMAGE_SAFETY'];

const text = { type: Type.STRING };

/** A schema object with every property required */
const object = (properties: Record<string, Schema>): Schema =>
  ({ type: Type.OBJECT, properties, required: Object.keys(properties) });

const PLAN_SCHEMA = object({
  directions: {
    type: Type.ARRAY,
    items: object({
      name: text,
      concept: text,
      layout: { type: Type.STRING, enum: [...LAYOUT_TYPES] },
      composition: text,
      type: object({ display: text, body: text, scale: { type: Type.NUMBER }, notes: text }),
      colors: object({ bg: text, surface: text, text, accent: text, extra: { type: Type.ARRAY, items: text } }),
      shape: object({ radius: text, border: text, shadow: text }),
      density: { type: Type.STRING, enum: ['airy', 'normal', 'dense'] },
      motion: text,
      signature: text,
      avoid: { type: Type.ARRAY, items: text }
    })
  }
});

const fileContext = (files: FileAsset[]) =>
  files.map(f => `File: ${f.name}\n\`\`\`${f.language}\n${f.content}\n\`\`\``).join('\n\n');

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

  /** Returns the JSON of a reply. Throws an AiError if there is none. */
  private readJson(response: GenerateContentResponse): any {
    const candidate = response.candidates?.[0];
    const reason = String(candidate?.finishReason ?? '');
    if (response.promptFeedback?.blockReason || !candidate || BLOCKED_REASONS.includes(reason)) {
      throw new AiError('blocked');
    }
    // Checked before the text, which is half a document at this point
    if (reason === 'MAX_TOKENS') throw new AiError('cut-off');

    try {
      return JSON.parse(this.cleanJson(response.text ?? ''));
    } catch (e) {
      throw new AiError('invalid', undefined, undefined, { cause: e });
    }
  }

  /** Returns the files of a reply. Throws an AiError if it is not a usable design. */
  private readFiles(response: GenerateContentResponse): FileAsset[] {
    const data = this.readJson(response);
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
    try {
        const response = await client.models.generateContent({
            model: TITLE_MODEL,
            contents: prompt,
            config: {
                systemInstruction: TITLE_PROMPT,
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

    const contents: any = [
        { text: prompt }
    ];

    images?.forEach(img => contents.push(toInlineData(img)));

    const response = await client.models.generateContent({
        model: modelId,
        contents: contents,
        config: {
            systemInstruction: GENERATE_SYSTEM_PROMPT,
            responseMimeType: "application/json",
            temperature: settings.temperature ?? 1.0,
            abortSignal: signal
        }
    });

    return this.readFiles(response);
  }

  /** The art director: plans one direction per requested design, without code. */
  async planStyles(
    context: PlanContext,
    settings: GenerationSettings,
    apiKey: string,
    { images, signal }: { images?: string[]; signal?: AbortSignal } = {}
  ): Promise<StyleSpec[]> {
    this.requireKey(apiKey);

    const contents: any = [{ text: artDirectorPrompt(context) }];
    images?.forEach(img => contents.push(toInlineData(img)));

    const response = await this.getClient(apiKey).models.generateContent({
        model: this.resolveModel(settings),
        contents,
        config: {
            responseMimeType: "application/json",
            responseSchema: PLAN_SCHEMA,
            abortSignal: signal
        }
    });

    const plan = z.object({ directions: z.array(styleSpecSchema) }).safeParse(this.readJson(response));
    if (!plan.success || plan.data.directions.length < context.directions.length) {
      throw new AiError('invalid');
    }
    return plan.data.directions.slice(0, context.directions.length) as StyleSpec[];
  }

  /** Describes what a page contains and how it looks, to rebuild it in another style. */
  async outlineContent(
    files: FileAsset[],
    settings: GenerationSettings,
    apiKey: string,
    { signal }: { signal?: AbortSignal } = {}
  ): Promise<{ outline: string; look: string }> {
    this.requireKey(apiKey);

    const response = await this.getClient(apiKey).models.generateContent({
        model: this.resolveModel(settings),
        contents: [{ text: fileContext(files) }],
        config: {
            systemInstruction: OUTLINE_PROMPT,
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: { outline: { type: Type.STRING }, look: { type: Type.STRING } },
                required: ['outline', 'look']
            },
            abortSignal: signal
        }
    });

    const data = z.object({ outline: z.string().min(1), look: z.string() }).safeParse(this.readJson(response));
    if (!data.success) throw new AiError('invalid');
    return data.data;
  }

  async modifyCode(
    currentFiles: FileAsset[], 
    instruction: string, 
    settings: GenerationSettings,
    apiKey: string,
    edit: EditContext,
    { images, signal }: { images?: string[]; signal?: AbortSignal } = {}
  ): Promise<FileAsset[]> {
    this.requireKey(apiKey);
    
    const client = this.getClient(apiKey);

    const contents: any = [
        { text: `Current Code:\n${fileContext(currentFiles)}\n\nInstruction: ${instruction}` }
    ];

    images?.forEach(img => contents.push(toInlineData(img)));

    const response = await client.models.generateContent({
        model: this.resolveModel(settings),
        contents: contents,
        config: {
            systemInstruction: editSystemPrompt({ ...edit, annotated: !!images?.length }),
            responseMimeType: "application/json",
            abortSignal: signal
        }
    });

    return this.readFiles(response);
  }
}

export const aiService = new AiService();