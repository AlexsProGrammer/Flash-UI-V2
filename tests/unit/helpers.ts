import { vi } from 'vitest';
import { languageOf } from '../../lib/ai/fileStream';
import { DEFAULT_GEN_SETTINGS } from '../../lib/projectDefaults';
import { useProjectStore } from '../../store';
import type { FileAsset, Project, StyleSpec, Variant } from '../../types';

export const file = (name: string, content: string): FileAsset =>
    ({ name, content, language: languageOf(name), type: 'file', isOpen: true });

export const PAGE = '<!DOCTYPE html><html><head></head><body><h1>Hello</h1></body></html>';

export const SPEC: StyleSpec = {
    name: 'Ledger',
    concept: 'A bookkeeper\'s ledger',
    layout: 'document',
    composition: 'One sheet',
    type: { display: 'Fraunces', body: 'Work Sans', scale: 1.25, notes: '' },
    colors: { bg: '#f7f3ea', surface: '#ffffff', text: '#111111', accent: '#a3341f', extra: [] },
    shape: { radius: '0', border: '1px solid', shadow: 'none' },
    density: 'normal',
    motion: 'none',
    signature: 'Red margin rule',
    avoid: []
};

export const variant = (id: string, over: Partial<Variant> = {}): Variant => ({
    id,
    rootId: id,
    name: id,
    currentFiles: [file('index.html', PAGE)],
    history: [],
    historyIndex: -1,
    settings: { ...DEFAULT_GEN_SETTINGS },
    status: 'idle',
    isMain: true,
    ...over
});

/** An empty store with one project that holds the given variants. Returns its ID. */
export function seedProject(...variants: Variant[]): string {
    useProjectStore.setState({ projects: {}, activeProjectId: null, streams: {}, styles: {} });
    const id = useProjectStore.getState().createProject('Test');
    useProjectStore.setState(state => ({
        projects: {
            ...state.projects,
            [id]: {
                ...state.projects[id],
                prompt: 'A page for a bakery',
                activeVariantId: variants[0]?.id ?? null,
                variants: Object.fromEntries(variants.map(v => [v.id, structuredClone(v)]))
            } satisfies Project
        }
    }));
    return id;
}

export const getVariant = (projectId: string, variantId: string): Variant =>
    useProjectStore.getState().projects[projectId].variants[variantId];

// --- Replies of Gemini ---

const chunk = (text: string, finishReason?: string) =>
    ({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason }] });

/** A streamed reply. Without a finish reason, it broke off. */
export const streamReply = (text: string, finishReason: string | null = 'STOP') =>
    new Response(`data: ${JSON.stringify(chunk(text, finishReason ?? undefined))}\n\n`, {
        headers: { 'Content-Type': 'text/event-stream' }
    });

export const fileBlocks = (files: Record<string, string>) =>
    Object.entries(files).map(([name, content]) => `<<<FILE ${name}>>>\n${content}\n<<<END>>>`).join('\n');

export const errorReply = (status: number, message = 'Something failed', details: unknown[] = []) =>
    new Response(JSON.stringify({ error: { code: status, message, details } }), {
        status,
        headers: { 'Content-Type': 'application/json' }
    });

/** Replaces `fetch`, and returns the mock to look at the requests. */
export function mockGemini(reply: (url: string, init?: RequestInit) => Response | Promise<Response>) {
    const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        reply(input instanceof Request ? input.url : String(input), init));
    vi.stubGlobal('fetch', mock);
    return mock;
}
