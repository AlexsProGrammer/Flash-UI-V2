/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * The shape of a saved or imported project, its defaults, and the repairs applied
 * to data that comes from outside the running app.
*/

import { z } from 'zod';
import { RANDOM_STYLES } from '../data/styles';
import { DEFAULT_MODEL, migrateModelId } from '../config/models';
import { ArtifactCardConfig, GenerationSettings, Project, SavedStyle, Variant } from '../types';
import { generateId } from '../utils';
import { AiError } from './ai/errors';

export const MAX_HISTORY = 50;

export const LAYOUT_TYPES = [
    'editorial', 'split', 'poster', 'index-list', 'dense-tool',
    'horizontal', 'single-column', 'canvas', 'document', 'modular'
] as const;

export const DEFAULT_GEN_SETTINGS: GenerationSettings = {
    model: DEFAULT_MODEL,
    temperature: 1.0,
    provider: 'gemini',
    appType: 'landing_page',
    framework: 'vanilla',
    theme: 'auto',
    boldness: 'bold',
    colors: []
};

/**
 * Random style names that the project doesn't use yet, each from a different group
 * where that is possible.
 */
export function pickRandomStyles(count: number, exclude: (string | undefined)[] = []): string[] {
    const usedGroups = new Set(RANDOM_STYLES.filter(s => exclude.includes(s.name)).map(s => s.group));
    let pool = RANDOM_STYLES.filter(s => !exclude.includes(s.name));
    if (pool.length < count) pool = [...RANDOM_STYLES];

    const picked: string[] = [];
    while (picked.length < count && pool.length > 0) {
        const fresh = pool.filter(s => !usedGroups.has(s.group));
        const from = fresh.length > 0 ? fresh : pool;
        // Group first, so that large groups are not picked more often
        const groups = [...new Set(from.map(s => s.group))];
        const group = groups[Math.floor(Math.random() * groups.length)];
        const inGroup = from.filter(s => s.group === group);
        const style = inGroup[Math.floor(Math.random() * inGroup.length)];
        picked.push(style.name);
        usedGroups.add(group);
        pool = pool.filter(s => s !== style);
    }
    return picked;
}

/** The cards of a new project leave every style to the AI. */
export function createDefaultCards(): ArtifactCardConfig[] {
    return [1, 2, 3].map(i => ({ id: `c${i}`, styleDirective: '', isGenerated: false }));
}

/** Ends a request that is no longer running. Returns the variant for convenience. */
export function settleVariant(variant: Variant, reason: 'interrupted' | 'cancelled'): Variant {
    if (variant.status !== 'generating' && variant.status !== 'streaming') return variant;

    // Cancelling keeps a working design as it was. An interruption is always reported.
    if (reason === 'cancelled' && variant.currentFiles.length > 0) {
        variant.status = 'idle';
    } else {
        variant.status = 'error';
        variant.error = { kind: reason, message: new AiError(reason).message };
    }
    return variant;
}

/**
 * Makes the oldest fork of a root that no longer exists the new root of the family.
 * Returns it, or undefined if there were no forks.
 */
export function promoteOldestFork(variants: Record<string, Variant>, rootId: string): Variant | undefined {
    // Object order is creation order
    const forks = Object.values(variants).filter(v => v.rootId === rootId && v.id !== rootId);
    const [root, ...others] = forks;
    if (!root) return undefined;

    root.isMain = true;
    delete root.rootId;
    delete root.parentId;
    others.forEach(fork => {
        fork.rootId = root.id;
        if (fork.parentId === rootId) fork.parentId = root.id;
    });
    return root;
}

// --- Schema ---

const settingsShape = {
    model: z.string(),
    temperature: z.number(),
    provider: z.enum(['gemini', 'openrouter', 'local']),
    appType: z.enum(['landing_page', 'dashboard', 'mobile_app', 'ecommerce', 'blog', 'custom']),
    customAppType: z.string().optional(),
    framework: z.enum(['vanilla', 'react', 'vue']),
    theme: z.enum(['auto', 'light', 'dark', 'system']),
    boldness: z.enum(['safe', 'bold', 'wild']).optional(),
    colors: z.array(z.string()).optional(),
    customInstructions: z.string().optional()
};

const settings = z.object({
    ...settingsShape,
    model: settingsShape.model.default(DEFAULT_GEN_SETTINGS.model),
    temperature: settingsShape.temperature.default(DEFAULT_GEN_SETTINGS.temperature),
    provider: settingsShape.provider.default(DEFAULT_GEN_SETTINGS.provider),
    appType: settingsShape.appType.default(DEFAULT_GEN_SETTINGS.appType),
    framework: settingsShape.framework.default(DEFAULT_GEN_SETTINGS.framework),
    theme: settingsShape.theme.default(DEFAULT_GEN_SETTINGS.theme)
}).prefault({});

export const styleSpecSchema = z.object({
    name: z.string(),
    concept: z.string(),
    layout: z.enum(LAYOUT_TYPES),
    composition: z.string(),
    type: z.object({ display: z.string(), body: z.string(), scale: z.number(), notes: z.string() }),
    colors: z.object({
        bg: z.string(), surface: z.string(), text: z.string(), accent: z.string(),
        extra: z.array(z.string()).default([])
    }),
    shape: z.object({ radius: z.string(), border: z.string(), shadow: z.string() }),
    density: z.enum(['airy', 'normal', 'dense']),
    motion: z.string(),
    signature: z.string(),
    avoid: z.array(z.string()).default([])
});

const file = z.object({
    name: z.string().min(1),
    content: z.string().default(''),
    // Files added by hand use their extension, so any string is accepted
    language: z.string().default('html'),
    type: z.enum(['file', 'folder']).optional(),
    isOpen: z.boolean().optional()
});

const historyStep = z.object({
    id: z.string().default(generateId),
    timestamp: z.number().default(0),
    files: z.array(file),
    description: z.string().default(''),
    thumbnail: z.string().optional()
});

const images = z.array(z.string()).optional();

const done = z.array(file).optional();

const pendingRequest = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('generate'), images, done }),
    z.object({ kind: z.literal('redesign'), styleDirective: z.string(), done }),
    z.object({
        kind: z.literal('modify'),
        description: z.string(),
        instruction: z.string(),
        source: z.enum(['current', 'parent']),
        styleDirective: z.string().optional(),
        images,
        done
    })
]);

const variant = z.object({
    parentId: z.string().optional(),
    rootId: z.string().optional(),
    name: z.string().default(''),
    styleDirective: z.string().optional(),
    styleSpec: styleSpecSchema.optional(),
    styleSource: z.string().optional(),
    prompt: z.string().optional(),
    thumbnail: z.string().optional(),
    currentFiles: z.array(file).default([]),
    activeFileName: z.string().optional(),
    history: z.array(historyStep).default([]),
    historyIndex: z.number().int().optional(),
    settings,
    status: z.enum(['idle', 'generating', 'error', 'streaming']).default('idle'),
    error: z.object({ kind: z.string(), message: z.string() }).optional(),
    pendingRequest: pendingRequest.optional(),
    isMain: z.boolean().optional()
});

const card = z.object({
    id: z.string().default(generateId),
    name: z.string().optional(),
    styleDirective: z.string(),
    styleSpec: styleSpecSchema.optional(),
    styleSource: z.string().optional(),
    isGenerated: z.boolean().default(false),
    settings: z.object(settingsShape).partial().optional()
});

const project = z.object({
    title: z.string().default('Untitled Project'),
    createdAt: z.number().default(() => Date.now()),
    updatedAt: z.number().default(() => Date.now()),
    activeVariantId: z.string().nullable().default(null),
    variants: z.record(z.string(), variant),
    prompt: z.string().default(''),
    cardConfigs: z.array(card).default(createDefaultCards),
    globalSettings: settings
});

/** A file holding several projects, written by "Export my projects". */
const backup = z.object({ projects: z.array(project) });

const savedStyle = z.object({
    spec: styleSpecSchema,
    createdAt: z.number().default(() => Date.now()),
    origin: z.object({ projectId: z.string(), variantId: z.string() }).optional()
});

const styleFile = z.object({ styles: z.array(savedStyle) });

function describe(error: z.ZodError): string {
    const issue = error.issues[0];
    const where = issue.path.join('.');
    return where ? `${where}: ${issue.message}` : issue.message;
}

/** Turns validated data into a project with IDs of its own, so it never replaces another. */
function toProject(data: z.infer<typeof project>): Project {
    const variants: Record<string, Variant> = {};
    Object.entries(data.variants).forEach(([id, v]) => {
        const length = v.history.length;
        variants[id] = {
            ...(v as Omit<Variant, 'id' | 'isMain' | 'historyIndex'>),
            id,
            isMain: v.isMain ?? !v.parentId,
            historyIndex: Math.min(Math.max(v.historyIndex ?? length - 1, -1), length - 1)
        };
        settleVariant(variants[id], 'interrupted');
        capHistory(variants[id]);
        variants[id].settings.model = migrateModelId(variants[id].settings.model);
    });

    // Forks without their root would not show up on the dashboard
    Object.values(variants).forEach(v => {
        if (v.rootId && v.rootId !== v.id && !variants[v.rootId]) promoteOldestFork(variants, v.rootId);
    });

    const ids = new Map(Object.keys(variants).map(id => [id, generateId()]));
    const renamed: Record<string, Variant> = {};
    Object.values(variants).forEach(v => {
        const id = ids.get(v.id)!;
        const rootId = v.rootId ? ids.get(v.rootId) : undefined;
        const parentId = v.parentId ? ids.get(v.parentId) : undefined;
        renamed[id] = { ...v, id, rootId, parentId, isMain: v.isMain || !rootId };
    });

    data.cardConfigs.forEach(c => {
        if (c.settings?.model) c.settings.model = migrateModelId(c.settings.model);
    });
    data.globalSettings.model = migrateModelId(data.globalSettings.model);

    return {
        ...(data as Omit<Project, 'id' | 'variants' | 'activeVariantId'>),
        id: generateId(),
        variants: renamed,
        activeVariantId: ids.get(data.activeVariantId ?? '') ?? Object.keys(renamed)[0] ?? null
    };
}

export function capHistory(variant: Variant) {
    const excess = variant.history.length - MAX_HISTORY;
    if (excess <= 0) return;
    variant.history.splice(0, excess);
    variant.historyIndex = Math.max(variant.historyIndex - excess, 0);
}

function readJson(json: string): unknown {
    try {
        return JSON.parse(json);
    } catch {
        throw new Error('The file is not valid JSON.');
    }
}

/** Reads an exported style file. The styles get IDs of their own, so none is replaced. */
export function parseStyles(json: string): SavedStyle[] {
    const result = styleFile.safeParse(readJson(json));
    if (!result.success) throw new Error(describe(result.error));
    return result.data.styles.map(style => ({ ...(style as Omit<SavedStyle, 'id'>), id: generateId() }));
}

/** Reads an exported project or backup. Throws an error that says what is wrong. */
export function parseImport(json: string): Project[] {
    const data = readJson(json);

    const isBackup = typeof data === 'object' && data !== null && 'projects' in data;
    const result = (isBackup ? backup : project).safeParse(data);
    if (!result.success) throw new Error(describe(result.error));

    return ('projects' in result.data ? result.data.projects : [result.data]).map(toProject);
}
