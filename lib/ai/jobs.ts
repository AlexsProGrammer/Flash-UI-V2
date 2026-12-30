/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * The only place that starts AI work and writes the result to the store.
*/

import { useProjectStore } from '../../store';
import { FileAsset, GenerationSettings, PendingRequest, Project, Variant } from '../../types';
import { generateId } from '../../utils';
import { showError, showInfo, showSuccess } from '../../utils/toastNotifications';
import { AiError, toAiError } from './errors';
import { aiService, KeyTestResult } from './service';

export type { AvailableModel, KeyTestResult } from './service';

export const testKey = (apiKey: string): Promise<KeyTestResult> => aiService.testKey(apiKey);

const RESTYLE_INSTRUCTION = 'Re-imagine this entire interface in the requested style. Change layout, colors, fonts, and vibes completely.';
const FULL_BUILD_INSTRUCTION = 'Refactor this code into a fully featured, production-ready application. Expand functionality, add responsive design, improve styling, and ensure accessibility. Add navigation, footer, and proper layout structure. Ensure the design is visually stunning.';
const SIMPLER_NOTE = 'The previous reply was too long and got cut off. Make a simpler, more compact version: less code, fewer sections and shorter mock data.';

const MAX_PARALLEL = 3;
const RETRY_DELAYS = [2000, 6000];
/** A longer wait than this is left to the user */
const MAX_RETRY_WAIT = 60_000;

const store = () => useProjectStore.getState();
const findVariant = (projectId: string, variantId: string): Variant | undefined =>
    store().projects[projectId]?.variants[variantId];

/** Returns the active key. Without one, explains and opens Settings. */
export function requireApiKey(): string | null {
    const key = store().settings.apiKeys.gemini?.trim();
    if (key) return key;
    showError('✕ Gemini API Key is required. Please add it in Settings.');
    store().toggleSettingsModal(true);
    return null;
}

/** One AI request, kept so that it can be run again. */
interface Task {
    /** Shown while the request runs */
    message: string;
    /** Name of the history step */
    description: string;
    /** Saved with the variant, so the task can be rebuilt after a reload */
    request: PendingRequest;
    run: (context: {
        apiKey: string;
        variant: Variant;
        signal: AbortSignal;
        /** Set after a cut-off reply */
        simpler: boolean;
    }) => Promise<FileAsset[]>;
}

interface Job {
    projectId: string;
    variantId: string;
    controller: AbortController;
}

interface Outcome {
    ok: boolean;
    /** Missing when the job succeeded or was cancelled */
    error?: AiError;
}

const jobKey = (projectId: string, variantId: string) => `${projectId}/${variantId}`;
const running = new Map<string, Job>();
const tasks = new Map<string, Task>();

// Deleting a variant or closing a project cancels its request
useProjectStore.subscribe(state => {
    running.forEach(({ projectId, variantId, controller }, key) => {
        if (state.projects[projectId]?.variants[variantId]) return;
        running.delete(key);
        tasks.delete(key);
        controller.abort();
    });
});

let activeSlots = 0;
const queue: (() => void)[] = [];

/** Waits for one of the parallel slots. Resolves to the function that frees it. */
function acquireSlot(signal: AbortSignal): Promise<() => void> {
    return new Promise((resolve, reject) => {
        const release = () => {
            activeSlots--;
            queue.shift()?.();
        };
        const take = () => {
            signal.removeEventListener('abort', leave);
            activeSlots++;
            resolve(release);
        };
        const leave = () => {
            queue.splice(queue.indexOf(take), 1);
            reject(signal.reason);
        };

        if (signal.aborted) reject(signal.reason);
        else if (activeSlots < MAX_PARALLEL) take();
        else {
            queue.push(take);
            signal.addEventListener('abort', leave, { once: true });
        }
    });
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const stop = () => {
            clearTimeout(timer);
            reject(signal.reason);
        };
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', stop);
            resolve();
        }, ms);
        signal.addEventListener('abort', stop, { once: true });
    });
}

async function withRetry<T>(request: () => Promise<T>, signal: AbortSignal, onRetry: (error: AiError) => void): Promise<T> {
    for (let attempt = 0; ; attempt++) {
        try {
            return await request();
        } catch (e) {
            const error = toAiError(e);
            const retries = error.kind === 'rate' || error.kind === 'busy' ? 2 : error.kind === 'invalid' ? 1 : 0;
            if (signal.aborted || attempt >= retries || (error.retryAfter ?? 0) > MAX_RETRY_WAIT) throw error;
            onRetry(error);
            await wait((error.retryAfter ?? RETRY_DELAYS[attempt]) + Math.random() * 1000, signal);
        }
    }
}

function finish(projectId: string, variantId: string, files: FileAsset[], description: string) {
    store().setFiles(projectId, variantId, files);
    store().updateVariantStatus(projectId, variantId, 'idle');
    store().setPendingRequest(projectId, variantId, undefined);
    store().saveCheckpoint(projectId, variantId, description);
}

/** Runs a task for a variant and writes the result, unless it was cancelled meanwhile. */
async function execute(projectId: string, variantId: string, task: Task, simpler = false): Promise<Outcome> {
    const key = jobKey(projectId, variantId);
    running.get(key)?.controller.abort(); // A newer request replaces the older one

    const controller = new AbortController();
    const { signal } = controller;
    running.set(key, { projectId, variantId, controller });
    tasks.set(key, task);
    store().setPendingRequest(projectId, variantId, task.request);

    const progress = (text: string) => store().updateVariantStatus(projectId, variantId, 'generating', text);
    progress('// Waiting for a free slot...');

    let release: (() => void) | undefined;
    try {
        release = await acquireSlot(signal);
        progress(task.message);

        const files = await withRetry(
            () => {
                const variant = findVariant(projectId, variantId)!;
                const apiKey = store().settings.apiKeys.gemini?.trim() ?? '';
                return task.run({ apiKey, variant, signal, simpler });
            },
            signal,
            error => progress(`// ${error.kind === 'rate' ? 'Too many requests.' : error.message} Trying again shortly...`)
        );
        if (signal.aborted) return { ok: false };

        finish(projectId, variantId, files, task.description);
        return { ok: true };
    } catch (e) {
        if (signal.aborted) return { ok: false };

        const error = toAiError(e);
        console.error(e);
        store().setVariantError(projectId, variantId, { kind: error.kind, message: error.message });
        return { ok: false, error };
    } finally {
        release?.();
        if (running.get(key)?.controller === controller) running.delete(key);
    }
}

/** Shows one toast for all failures of a batch. */
function report(outcomes: Outcome[]) {
    const errors = outcomes.flatMap(o => o.error ?? []);
    if (errors.length === 0) return;
    showError(errors.length === 1 ? `✕ ${errors[0].message}` : `✕ ${errors.length} designs failed. ${errors[0].message}`);
    if (errors.some(e => e.kind === 'key')) store().toggleSettingsModal(true);
}

/** Stops the request of a variant. A working design is kept as it was. */
export function cancelVariant(projectId: string, variantId: string) {
    const key = jobKey(projectId, variantId);
    running.get(key)?.controller.abort();
    running.delete(key);

    const variant = findVariant(projectId, variantId);
    if (!variant) return;
    if (variant.currentFiles.length > 0) {
        store().updateVariantStatus(projectId, variantId, 'idle');
        store().setPendingRequest(projectId, variantId, undefined);
    }
    else store().setVariantError(projectId, variantId, { kind: 'cancelled', message: new AiError('cancelled').message });
}

function buildPrompt(project: Project, styleDirective: string, settings: GenerationSettings): string {
    return `
Create a stunning, high-fidelity UI for: "${project.prompt.trim() || project.title}".

**CONCEPTUAL DIRECTION: ${styleDirective}**
Interpret this as a physical/material metaphor. Let it drive every design decision — typography, color palette, textures, animations, and layout composition. Commit fully to this aesthetic.

${settings.customInstructions ? `**Additional Instructions:** ${settings.customInstructions}` : ''}
**Application Type:** ${settings.appType}.
${settings.theme ? `**Theme:** ${settings.theme} mode.` : ''}
${settings.colors?.length ? `**Brand Colors:** ${settings.colors.join(', ')}.` : ''}
    `;
}

function generationTask(project: Project, styleDirective: string, images?: string[]): Task {
    return {
        message: '// Connecting to AI Service...',
        description: 'Initial Generation',
        request: { kind: 'generate', images },
        run: ({ apiKey, variant, signal, simpler }) => {
            const prompt = buildPrompt(project, styleDirective, variant.settings);
            return aiService.generateCode(
                simpler ? `${prompt}\n${SIMPLER_NOTE}` : prompt,
                variant.settings,
                apiKey,
                { images, signal }
            );
        }
    };
}

/** Changes the files returned by `source` as instructed. */
function modificationTask(
    { message, description, instruction, source, from, styleDirective, images }: {
        message: string;
        description: string;
        instruction: string;
        source: (variant: Variant) => FileAsset[];
        /** Where `source` reads from, to rebuild it after a reload */
        from: 'current' | 'parent';
        styleDirective?: string;
        images?: string[];
    }
): Task {
    return {
        message,
        description,
        request: { kind: 'modify', message, description, instruction, source: from, styleDirective, images },
        run: ({ apiKey, variant, signal, simpler }) => aiService.modifyCode(
            source(variant),
            simpler ? `${instruction}\n${SIMPLER_NOTE}` : instruction,
            variant.settings,
            apiKey,
            { styleDirective, images, signal }
        )
    };
}

/** What Retry runs. After a reload or import it is rebuilt from the saved request. */
function retryTask(projectId: string, variantId: string): Task | undefined {
    const stored = tasks.get(jobKey(projectId, variantId));
    if (stored) return stored;

    const project = store().projects[projectId];
    const variant = findVariant(projectId, variantId);
    if (!project || !variant) return undefined;

    const request = variant.pendingRequest;
    if (request?.kind === 'modify') {
        const { source: from, kind, ...options } = request;
        const files = from === 'current'
            ? variant.currentFiles
            : findVariant(projectId, variant.parentId ?? '')?.currentFiles;
        if (!files?.length) return undefined;
        return modificationTask({
            ...options,
            from,
            source: from === 'current' ? current => current.currentFiles : () => structuredClone(files)
        });
    }
    // Only a design without files is generated from scratch
    if (variant.currentFiles.length > 0) return undefined;
    return generationTask(project, variant.styleDirective || variant.name, request?.images);
}

export const canRetry = (projectId: string, variantId: string): boolean => !!retryTask(projectId, variantId);

export async function retryVariant(
    projectId: string,
    variantId: string,
    { model, simpler }: { model?: string; simpler?: boolean } = {}
) {
    const task = retryTask(projectId, variantId);
    if (!task || !requireApiKey()) return;
    if (model) store().setVariantModel(projectId, variantId, model);
    report([await execute(projectId, variantId, task, simpler)]);
}

interface NewVariantOptions {
    styleDirective: string;
    name?: string;
    instructions?: string;
    images?: string[];
    /** Overrides of the project settings, e.g. from a style card */
    settings?: Partial<GenerationSettings>;
}

function addNewVariant(projectId: string, options: NewVariantOptions): Promise<Outcome> {
    const project = store().projects[projectId];
    if (!project) return Promise.resolve({ ok: false });

    const settings: GenerationSettings = { ...project.globalSettings, ...options.settings };
    if (options.instructions !== undefined) settings.customInstructions = options.instructions;

    const variantId = generateId();
    store().addVariant(projectId, {
        id: variantId,
        rootId: variantId,
        name: options.name || '',
        styleDirective: options.styleDirective,
        isMain: true,
        history: [],
        historyIndex: -1,
        status: 'generating',
        settings,
        currentFiles: []
    });

    return execute(projectId, variantId, generationTask(project, options.styleDirective, options.images));
}

/** Generates a new design. Resolves to true on success. */
export async function startNewVariant(projectId: string, options: NewVariantOptions): Promise<boolean> {
    if (!requireApiKey()) return false;
    const outcome = await addNewVariant(projectId, options);
    report([outcome]);
    return outcome.ok;
}

/** First generation of a project: a title plus one design per style card. */
export function startBrief(projectId: string, images?: string[]) {
    const apiKey = requireApiKey();
    const project = store().projects[projectId];
    if (!apiKey || !project) return;

    showInfo('⟳ Generating Variants...');

    aiService.generateProjectTitle(project.prompt, apiKey)
        .then(title => {
            if (title) store().updateProject(projectId, { title });
        })
        .catch(error => console.error('Title generation failed', error));

    Promise.all(project.cardConfigs.map(card => addNewVariant(projectId, {
        styleDirective: card.styleDirective,
        name: card.name,
        images,
        settings: card.settings
    }))).then(report);
}

/** Changes an existing variant in place. */
export async function startRevision(
    projectId: string,
    variantId: string,
    { instruction, images }: { instruction: string; images?: string[] }
): Promise<boolean> {
    const variant = findVariant(projectId, variantId);
    if (!requireApiKey() || !variant || variant.currentFiles.length === 0) return false;

    const outcome = await execute(projectId, variantId, modificationTask({
        message: '// Applying your feedback...',
        description: `Feedback: ${instruction}`,
        instruction,
        source: current => current.currentFiles,
        from: 'current',
        images
    }));
    report([outcome]);
    return outcome.ok;
}

type DerivedOptions =
    | { kind: 'fork'; name?: string; instruction?: string }
    | { kind: 'restyle'; styleDirective: string }
    | { kind: 'full-build' };

/** Creates a new variant from an existing one and opens it. */
export async function startDerivedVariant(projectId: string, sourceId: string, options: DerivedOptions): Promise<boolean> {
    const source = findVariant(projectId, sourceId);
    if (!source) return false;
    if (source.currentFiles.length === 0) {
        showInfo('This design has no files to build on yet.');
        return false;
    }

    const instruction = options.kind === 'fork' ? options.instruction?.trim() ?? '' : '';
    // A fork without instructions is a plain copy and needs no AI
    const isCopy = options.kind === 'fork' && !instruction;
    if (!isCopy && !requireApiKey()) return false;

    const files = structuredClone(source.currentFiles);
    let details: Pick<Variant, 'name' | 'styleDirective' | 'settings'>;
    let task: Task;
    switch (options.kind) {
        case 'fork':
            details = {
                name: options.name || `Fork of ${source.name}`,
                settings: { ...source.settings, customInstructions: instruction }
            };
            task = modificationTask({
                message: '// Forking and Modifying...',
                description: `Fork with: ${instruction}`,
                instruction,
                from: 'parent',
                source: () => files
            });
            break;
        case 'restyle':
            details = {
                name: `Mix: ${options.styleDirective}`,
                styleDirective: options.styleDirective,
                settings: source.settings
            };
            task = modificationTask({
                message: `// Applying Radical Style Transfer: ${options.styleDirective}...`,
                description: `Random Mix: ${options.styleDirective}`,
                instruction: RESTYLE_INSTRUCTION,
                styleDirective: options.styleDirective,
                from: 'parent',
                source: () => files
            });
            break;
        case 'full-build':
            details = {
                name: `${source.name} (Full Build)`,
                settings: source.settings
            };
            task = modificationTask({
                message: '// Constructing Full Application Architecture...',
                description: 'Full Build Generation',
                instruction: FULL_BUILD_INSTRUCTION,
                from: 'parent',
                source: () => files
            });
            break;
    }

    const variantId = generateId();
    store().addVariant(projectId, {
        ...details,
        id: variantId,
        rootId: source.rootId || source.id,
        parentId: source.id,
        isMain: false,
        history: [],
        historyIndex: -1,
        status: 'generating',
        currentFiles: []
    });
    store().setActiveVariant(projectId, variantId);

    if (isCopy) {
        finish(projectId, variantId, files, 'Direct Fork');
        return true;
    }

    const outcome = await execute(projectId, variantId, task);
    report([outcome]);
    if (outcome.ok && options.kind === 'full-build') showSuccess('Full Build Complete');
    return outcome.ok;
}
