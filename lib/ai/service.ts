/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { GenerateContentParameters, GenerateContentResponse, GoogleGenAI, Part, Schema, Type } from "@google/genai";
import { z } from 'zod';
import { FileAsset, GenerationSettings, StyleSpec } from '../../types';
import { LAYOUT_TYPES } from '../projectDefaults';
import { styleSpecSchema } from '../projectSchema';
import { DEFAULT_MODEL, TITLE_MODEL, migrateModelId } from '../../config/models';
import { toInlineData } from './images';
import { PROXY_KEY } from '../../utils/validateApiKey';
import { AiError, toAiError } from './errors';
import { createFileParser, languageOf, mergeFiles } from './fileStream';
import {
  EXTRACT_STYLE_PROMPT, EditContext, GENERATE_SYSTEM_PROMPT, IMAGE_STYLE_PROMPT, OUTLINE_PROMPT, PlanContext,
  TITLE_PROMPT, artDirectorPrompt, continueDesignNote, continueEditNote, editSystemPrompt, mixPrompt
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

/** The proxy for the server key, or Google directly with a key from Settings. */
const baseUrl = (apiKey: string) => apiKey === PROXY_KEY
  ? `${location.origin}/api/gemini`
  : 'https://generativelanguage.googleapis.com';

/** A schema object with every property required */
const object = (properties: Record<string, Schema>): Schema =>
  ({ type: Type.OBJECT, properties, required: Object.keys(properties) });

const SPEC_SCHEMA = object({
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
});

const PLAN_SCHEMA = object({ directions: { type: Type.ARRAY, items: SPEC_SCHEMA } });

/** The reply format of older versions */
const jsonReplySchema = z.object({ files: z.array(z.object({ name: z.string(), content: z.string() })) });

const textPart = (value: string): Part => ({ text: value });

export interface StreamUpdate {
  /** The new text */
  delta: string;
  /** The file being written */
  current?: string;
  /** The files of this reply that are complete */
  files: FileAsset[];
}

export interface ElementChange {
  html: string;
  css: string;
}

export interface FileRequest {
  images?: string[];
  signal?: AbortSignal;
  /** Finished files of an earlier reply that was cut off */
  done?: FileAsset[];
  onStream?: (update: StreamUpdate) => void;
}

const fileContext = (files: FileAsset[]) =>
  files.map(f => `File: ${f.name}\n\`\`\`${f.language}\n${f.content}\n\`\`\``).join('\n\n');

export class AiService {
  private getClient(apiKey: string) {
    // SDK 3.x defaults to v1. Stay on v1beta, which preview models need.
    return new GoogleGenAI({ apiKey, apiVersion: 'v1beta', httpOptions: { baseUrl: baseUrl(apiKey) } });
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
        const url = new URL(`${baseUrl(apiKey.trim())}/v1beta/models`);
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
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');

    if (start === -1 || end === -1) {
        // Fallback: try to remove markdown fencing if braces aren't clear
        return text.replace(/```json/g, '').replace(/```/g, '').trim();
    }

    return text.substring(start, end + 1);
  }

  /** Throws an AiError if the model refused to answer. */
  private checkBlocked(response: GenerateContentResponse) {
    if (response.promptFeedback?.blockReason || BLOCKED_REASONS.includes(String(response.candidates?.[0]?.finishReason))) {
      throw new AiError('blocked');
    }
  }

  /** Returns the JSON of a reply. Throws an AiError if there is none. */
  private readJson(response: GenerateContentResponse): unknown {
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

  /** The files of a reply in the older JSON format. Empty if it is something else. */
  private readJsonFiles(text: string): FileAsset[] {
    try {
      const { files } = jsonReplySchema.parse(JSON.parse(this.cleanJson(text)));
      return files.map(f => ({ name: f.name, content: f.content, language: languageOf(f.name), isOpen: true, type: 'file' }));
    } catch {
      return [];
    }
  }

  /**
   * Streams a reply and returns its files. If the reply breaks off, the error
   * holds the files that were complete.
   */
  private async streamFiles(
    client: GoogleGenAI,
    params: GenerateContentParameters,
    { signal, onStream }: FileRequest
  ): Promise<FileAsset[]> {
    const parser = createFileParser();
    let text = '';
    let reason = '';

    try {
      const stream = await client.models.generateContentStream(params);
      for await (const chunk of stream) {
        signal?.throwIfAborted();
        this.checkBlocked(chunk);
        reason = String(chunk.candidates?.[0]?.finishReason ?? '') || reason;

        const delta = chunk.text ?? '';
        if (!delta) continue;
        text += delta;
        parser.push(delta);
        onStream?.({ delta, current: parser.current, files: parser.files });
      }
      signal?.throwIfAborted();
    } catch (e) {
      const error = toAiError(e);
      if (error.kind !== 'blocked') error.files = parser.files;
      throw error;
    }

    const { files, unfinished } = parser.finish();
    // Without a finish reason, the connection ended before the reply did
    if (reason === 'MAX_TOKENS' || !reason) {
      const error = new AiError(text ? 'cut-off' : 'invalid');
      error.files = files;
      throw error;
    }
    // A forgotten end marker on the last file
    const all = unfinished ? mergeFiles(files, [unfinished]) : files;
    return all.length > 0 ? all : this.readJsonFiles(text);
  }

  /** Throws if the files are not a usable design. */
  private requirePage(files: FileAsset[]): FileAsset[] {
    if (!files.some(f => f.name === 'index.html' && f.content.trim())) throw new AiError('invalid');
    return files;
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
    request: FileRequest = {}
  ): Promise<FileAsset[]> {
    this.requireKey(apiKey);

    const { images, signal, done = [] } = request;
    const contents = [
        textPart(done.length > 0 ? `${prompt}\n\n${continueDesignNote(fileContext(done))}` : prompt),
        ...(images ?? []).map(toInlineData)
    ];

    const files = await this.streamFiles(this.getClient(apiKey), {
        model: this.resolveModel(settings),
        contents: contents,
        config: {
            systemInstruction: GENERATE_SYSTEM_PROMPT,
            temperature: settings.temperature ?? 1.0,
            abortSignal: signal
        }
    }, request);

    return this.requirePage(mergeFiles(done, files));
  }

  /** The art director: plans one direction per requested design, without code. */
  async planStyles(
    context: PlanContext,
    settings: GenerationSettings,
    apiKey: string,
    { images, signal }: { images?: string[]; signal?: AbortSignal } = {}
  ): Promise<StyleSpec[]> {
    this.requireKey(apiKey);

    const contents = [textPart(artDirectorPrompt(context)), ...(images ?? []).map(toInlineData)];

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

  /** The visual system of a design or of a screenshot, without its content. */
  async extractStyle(
    source: { files: FileAsset[] } | { image: string },
    settings: GenerationSettings,
    apiKey: string,
    { signal }: { signal?: AbortSignal } = {}
  ): Promise<StyleSpec> {
    this.requireKey(apiKey);

    const response = await this.getClient(apiKey).models.generateContent({
        model: this.resolveModel(settings),
        contents: 'files' in source ? [{ text: fileContext(source.files) }] : [toInlineData(source.image)],
        config: {
            systemInstruction: 'files' in source ? EXTRACT_STYLE_PROMPT : IMAGE_STYLE_PROMPT,
            responseMimeType: "application/json",
            responseSchema: SPEC_SCHEMA,
            abortSignal: signal
        }
    });

    const spec = styleSpecSchema.safeParse(this.readJson(response));
    if (!spec.success) throw new AiError('invalid');
    return spec.data as StyleSpec;
  }

  /** A name, concept and signature for a style that was mixed from two others. */
  async nameStyle(
    mixed: StyleSpec,
    settings: GenerationSettings,
    apiKey: string,
    { signal }: { signal?: AbortSignal } = {}
  ): Promise<Pick<StyleSpec, 'name' | 'concept' | 'signature'>> {
    this.requireKey(apiKey);

    const response = await this.getClient(apiKey).models.generateContent({
        model: this.resolveModel(settings),
        contents: [{ text: mixPrompt(mixed) }],
        config: {
            responseMimeType: "application/json",
            responseSchema: object({ name: text, concept: text, signature: text }),
            abortSignal: signal
        }
    });

    const data = z.object({ name: z.string().min(1), concept: z.string(), signature: z.string() })
        .safeParse(this.readJson(response));
    if (!data.success) throw new AiError('invalid');
    return data.data as Pick<StyleSpec, 'name' | 'concept' | 'signature'>;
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

  /** A new version of one element, or several to choose from. */
  async changeElement(
    prompt: string,
    versions: number,
    settings: GenerationSettings,
    apiKey: string,
    { signal }: { signal?: AbortSignal } = {}
  ): Promise<ElementChange[]> {
    this.requireKey(apiKey);

    const change = object({ html: text, css: text });
    const response = await this.getClient(apiKey).models.generateContent({
        model: this.resolveModel(settings),
        contents: [{ text: prompt }],
        config: {
            responseMimeType: "application/json",
            responseSchema: versions === 1 ? change : object({ versions: { type: Type.ARRAY, items: change } }),
            abortSignal: signal
        }
    });

    const data = this.readJson(response) as { versions?: unknown } | null;
    const result = z.array(z.object({ html: z.string().min(1), css: z.string() })).min(1)
        .safeParse(versions === 1 ? [data] : data?.versions);
    if (!result.success) throw new AiError('invalid');
    return result.data.slice(0, versions) as ElementChange[];
  }

  /** Returns all files: the changed ones merged into the current ones. */
  async modifyCode(
    currentFiles: FileAsset[], 
    instruction: string, 
    settings: GenerationSettings,
    apiKey: string,
    edit: EditContext,
    request: FileRequest = {}
  ): Promise<FileAsset[]> {
    this.requireKey(apiKey);

    const { images, signal, done = [] } = request;
    const base = mergeFiles(currentFiles, done);
    const note = done.length > 0 ? `\n\n${continueEditNote(done.map(f => f.name))}` : '';

    const contents = [
        textPart(`Current Code:\n${fileContext(base)}\n\nInstruction: ${instruction}${note}`),
        ...(images ?? []).map(toInlineData)
    ];

    const files = await this.streamFiles(this.getClient(apiKey), {
        model: this.resolveModel(settings),
        contents: contents,
        config: {
            systemInstruction: editSystemPrompt(edit),
            abortSignal: signal
        }
    }, request);

    // A continued edit may have nothing left to do
    if (files.length === 0 && done.length === 0) throw new AiError('invalid');
    return this.requirePage(mergeFiles(base, files));
  }
}

export const aiService = new AiService();
