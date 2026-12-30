/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * The only place that starts AI work and writes the result to the store.
*/

import { useProjectStore } from '../../store';
import { FileAsset, GenerationSettings, PendingRequest, Project, StreamState, StyleChoice, StyleSpec, Variant } from '../../types';
import { generateId } from '../../utils';
import { announce } from '../overlayHost';
import { applyElementChange, elementContext } from '../editor/sourceEdits';
import { showError, showInfo, showSuccess } from '../../utils/toastNotifications';
import { planDirections, summarizeSpec } from './artDirector';
import { AiError, toAiError } from './errors';
import { mergeFiles } from './fileStream';
import { FULL_BUILD_INSTRUCTION, SIMPLER_NOTE, buildBrief, elementPrompt, generatePrompt } from './prompts';
import { aiService } from './lazyService';
import type { KeyTestResult, StreamUpdate } from './service';
import { MixChoice, mergeSpecs, specFits, variantName, variationsOf } from './styles';
import { DEFAULT_GEN_SETTINGS } from '../projectDefaults';

export type { AvailableModel, KeyTestResult } from './service';

export const testKey = (apiKey: string): Promise<KeyTestResult> => aiService.testKey(apiKey);

const MAX_PARALLEL = 3;
const RETRY_DELAYS = [2000, 6000];
/** A longer wait than this is left to the user */
const MAX_RETRY_WAIT = 60_000;

const store = () => useProjectStore.getState();
const findVariant = (projectId: string, variantId: string): Variant | undefined =>
    store().projects[projectId]?.variants[variantId];

/** The direction of one design. Undefined if the art director failed. */
type Planner = (signal: AbortSignal) => Promise<StyleSpec | undefined>;

interface PlanRequest {
    projectId: string;
    /** The variants that get one direction each, in this order */
    variantIds: string[];
    images?: string[];
    /** Looks to avoid that have no spec, such as the source of a Radical Variation */
    otherLooks?: string[];
}

/** What the project's finished or planned designs look like */
function existingSpecs(projectId: string, except: string[]): StyleSpec[] {
    return Object.values(store().projects[projectId]?.variants ?? {})
        .filter(v => !except.includes(v.id))
        .flatMap(v => v.styleSpec ?? []);
}

/**
 * One request that several variants wait for. It is only cancelled once every one
 * of them has been cancelled. After a failure, the next caller asks again.
 */
function shared<T>(request: (signal: AbortSignal) => Promise<T>): (signal: AbortSignal) => Promise<T> {
    let controller = new AbortController();
    let waiting = 0;
    let result: Promise<T> | undefined;
    let settled = false;

    return async signal => {
        waiting++;
        try {
            if (!result) {
                const { signal: ownSignal } = controller;
                const current = request(ownSignal);
                result = current;
                current.then(
                    () => { if (!ownSignal.aborted) settled = true; },
                    () => { if (result === current) result = undefined; }
                );
            }
            return await untilAborted(result, signal);
        } finally {
            waiting--;
            // Nobody is left to use the answer. A queued variant starts a new call.
            if (signal.aborted && waiting === 0 && !settled) {
                controller.abort();
                controller = new AbortController();
                result = undefined;
            }
        }
    };
}

/** One art director call for all variants of the request. */
function sharedPlan({ projectId, variantIds, images, otherLooks = [] }: PlanRequest) {
    const plan = async (planSignal: AbortSignal) => {
        const project = store().projects[projectId];
        const variants = variantIds.flatMap(id => findVariant(projectId, id) ?? []);
        const [first] = variants;
        // Choices shared by all designs go into the brief, the others next to their direction
        const settings: GenerationSettings = { ...project.globalSettings, model: first.settings.model };
        const specs = existingSpecs(projectId, variantIds);

        return planDirections(
            {
                brief: buildBrief(project, settings, { prompt: first.prompt, imageCount: images?.length }),
                boldness: settings.boldness ?? 'bold',
                directions: variantIds.map(id => {
                    const variant = findVariant(projectId, id);
                    return { style: variant?.styleDirective, notes: variant?.settings.customInstructions?.trim() };
                }),
                used: [...specs.map(summarizeSpec), ...otherLooks]
            },
            specs,
            settings,
            store().settings.apiKeys.gemini?.trim() ?? '',
            { images, signal: planSignal }
        );
    };

    const specs = shared(signal => withRetry(() => plan(signal), signal, () => {}));

    return (variantId: string): Planner => async signal => {
        try {
            return (await specs(signal))[variantIds.indexOf(variantId)];
        } catch (error) {
            if (signal.aborted) throw error;
            // Generating works without a plan
            console.error('The art director failed', error);
            return undefined;
        }
    };
}

function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason);
        const stop = () => reject(signal.reason);
        signal.addEventListener('abort', stop, { once: true });
        promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
    });
}

/** The saved direction of a variant, or a new one. */
async function resolveSpec(
    { projectId, variantId, planner, signal }: {
        projectId: string;
        variantId: string;
        planner: Planner;
        signal: AbortSignal;
    }
): Promise<StyleSpec | undefined> {
    const saved = findVariant(projectId, variantId)?.styleSpec;
    if (saved) return saved;

    const spec = await planner(signal);
    signal.throwIfAborted();
    if (spec) store().setStyleSpec(projectId, variantId, spec);
    return spec;
}

/** Returns the active key. Without one, explains and opens Settings. */
export function requireApiKey(): string | null {
    const key = store().settings.apiKeys.gemini?.trim();
    if (key) return key;
    showError('✕ Gemini API Key is required. Please add it in Settings.');
    store().toggleSettingsModal(true);
    return null;
}

const CODE_TAIL = 4000;
const UPDATE_INTERVAL = 100;

/** Collects what a request writes and passes it to the store, at most ten times a second. */
function createReporter(variantId: string) {
    let state: StreamState = { step: '', startedAt: Date.now(), code: '' };
    let done: FileAsset[] = [];
    let base: FileAsset[] = [];
    let shown = 0;
    let lastFlush = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const flush = () => {
        clearTimeout(timer);
        timer = undefined;
        lastFlush = Date.now();
        store().setStream(variantId, state);
    };
    const update = (changes: Partial<StreamState>) => {
        state = { ...state, ...changes };
        timer ??= setTimeout(flush, Math.max(0, lastFlush + UPDATE_INTERVAL - Date.now()));
    };

    return {
        step: (step: string) => update({ step }),
        /** Starts over, for a first or repeated attempt */
        reset(finished: FileAsset[], source: FileAsset[]) {
            done = finished;
            base = source;
            shown = 0;
            update({ code: '', preview: undefined });
        },
        stream({ delta, current, files }: StreamUpdate) {
            const changes: Partial<StreamState> = { code: (state.code + delta).slice(-CODE_TAIL) };
            if (current) changes.step = `Writing ${current}`;
            else if (files.some(f => f.name === 'script.js')) changes.step = 'Finishing';

            // Replaced only when another file is complete, so the preview doesn't reload
            if (files.length > shown) {
                shown = files.length;
                const written = mergeFiles(done, files);
                if (['index.html', 'styles.css'].every(name => written.some(f => f.name === name))) {
                    changes.preview = mergeFiles(base, written);
                }
            }
            update(changes);
        },
        stop: () => clearTimeout(timer)
    };
}

type Reporter = ReturnType<typeof createReporter>;

/** One AI request, kept so that it can be run again. */
interface Task {
    /** Name of the history step */
    description: string;
    /** Saved with the variant, so the task can be rebuilt after a reload */
    request: PendingRequest;
    /** Changes the design in place, so a cut-off reply leaves the working files alone */
    inPlace?: boolean;
    /** The files that the reply is merged into. Empty for a new design. */
    base?: (variant: Variant) => FileAsset[];
    run: (context: {
        apiKey: string;
        project: Project;
        variant: Variant;
        signal: AbortSignal;
        /** Set after a cut-off reply */
        simpler: boolean;
        /** Finished files of a cut-off reply that is being continued */
        done: FileAsset[];
        reporter: Reporter;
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

/** Requests that change one element. The design stays usable while they run. */
const elementJobs = new Map<string, Job>();

// Deleting a variant or closing a project cancels its request
useProjectStore.subscribe(state => {
    elementJobs.forEach(({ projectId, variantId }) => {
        if (!state.projects[projectId]?.variants[variantId]) cancelElementChange(projectId, variantId);
    });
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
    // Changes made by hand while the request ran stay in the history
    store().commitManualChanges(projectId, variantId);
    store().setFiles(projectId, variantId, files);
    store().updateVariantStatus(projectId, variantId, 'idle');
    store().setPendingRequest(projectId, variantId, undefined);
    store().saveCheckpoint(projectId, variantId, description);
}

interface RunOptions {
    simpler?: boolean;
    /** Finished files of an earlier cut-off reply. Kept until a request succeeds. */
    finished?: FileAsset[];
    /** Ask only for the rest, instead of starting over */
    resume?: boolean;
}

const spokenName = (projectId: string, variantId: string): string => {
    const variant = findVariant(projectId, variantId);
    return variant ? variantName(variant) : 'Design';
};

/** Runs a task for a variant and writes the result, unless it was cancelled meanwhile. */
async function execute(
    projectId: string,
    variantId: string,
    task: Task,
    { simpler = false, finished = [], resume = false }: RunOptions = {}
): Promise<Outcome> {
    const key = jobKey(projectId, variantId);
    running.get(key)?.controller.abort(); // A newer request replaces the older one
    // The whole design is about to change
    cancelElementChange(projectId, variantId);
    store().setSuggestions(variantId, undefined);

    const controller = new AbortController();
    const { signal } = controller;
    running.set(key, { projectId, variantId, controller });
    tasks.set(key, task);
    store().setPendingRequest(projectId, variantId, { ...task.request, done: finished.length ? finished : undefined });
    store().updateVariantStatus(projectId, variantId, 'generating');

    const reporter = createReporter(variantId);
    reporter.step('Waiting for a free slot');
    const done = resume ? finished : [];

    let release: (() => void) | undefined;
    try {
        release = await acquireSlot(signal);

        const files = await withRetry(
            () => {
                const project = store().projects[projectId];
                const variant = findVariant(projectId, variantId)!;
                const apiKey = store().settings.apiKeys.gemini?.trim() ?? '';
                reporter.reset(done, task.base?.(variant) ?? []);
                return task.run({ apiKey, project, variant, signal, simpler, done, reporter });
            },
            signal,
            error => reporter.step(`${error.kind === 'rate' ? 'Too many requests.' : error.message} Trying again shortly`)
        );
        if (signal.aborted) return { ok: false };

        finish(projectId, variantId, files, task.description);
        announce(`${spokenName(projectId, variantId)} is ready`);
        // The annotations have been applied, also by a later Retry
        if (task.inPlace) store().clearDraft(variantId);
        return { ok: true };
    } catch (e) {
        if (signal.aborted) return { ok: false };

        const error = toAiError(e);
        console.error(e);
        if (error.files?.length) keepFinished(projectId, variantId, task, mergeFiles(done, error.files));
        store().setVariantError(projectId, variantId, { kind: error.kind, message: error.message });
        announce(`${spokenName(projectId, variantId)} failed. ${error.message}`);
        return { ok: false, error };
    } finally {
        reporter.stop();
        release?.();
        const current = running.get(key);
        // A newer request has its own progress
        if (!current || current.controller === controller) {
            running.delete(key);
            store().setStream(variantId, undefined);
        }
    }
}

/** Saves the complete files of a broken-off reply, and shows them if there is no design yet. */
function keepFinished(projectId: string, variantId: string, task: Task, done: FileAsset[]) {
    const variant = findVariant(projectId, variantId);
    if (!variant) return;
    store().setPendingRequest(projectId, variantId, { ...task.request, done });
    if (!task.inPlace) store().setFiles(projectId, variantId, mergeFiles(task.base?.(variant) ?? [], done));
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
    store().setStream(variantId, undefined);

    const variant = findVariant(projectId, variantId);
    if (!variant) return;
    // A cancelled Continue can be continued again
    if (variant.pendingRequest?.done?.length) {
        store().setVariantError(projectId, variantId, { kind: 'cut-off', message: new AiError('cut-off').message });
    }
    else if (variant.currentFiles.length > 0) {
        store().updateVariantStatus(projectId, variantId, 'idle');
        store().setPendingRequest(projectId, variantId, undefined);
    }
    else store().setVariantError(projectId, variantId, { kind: 'cancelled', message: new AiError('cancelled').message });
}

/** A style from elsewhere brings its own colours, so the brief's theme and brand colours don't apply. */
const briefSettings = ({ settings, styleSource }: Variant): GenerationSettings =>
    styleSource ? { ...settings, theme: 'auto', colors: [] } : settings;

/** `plan` is shared between the designs of a batch. A retry plans on its own. */
function generationTask(images?: string[], plan?: Planner): Task {
    let batchPlan = plan;
    return {
        description: 'Initial Generation',
        request: { kind: 'generate', images },
        run: async ({ apiKey, project, variant, signal, simpler, done, reporter }) => {
            if (!variant.styleSpec) reporter.step('Planning');
            // A later attempt plans again, in case the shared call failed
            const planner = batchPlan ?? sharedPlan({ projectId: project.id, variantIds: [variant.id], images })(variant.id);
            batchPlan = undefined;
            const spec = await resolveSpec({ projectId: project.id, variantId: variant.id, planner, signal });
            reporter.step('Waiting for Gemini');

            const brief = buildBrief(project, briefSettings(variant), { prompt: variant.prompt, imageCount: images?.length });
            const prompt = generatePrompt(brief, { style: variant.styleDirective, spec, borrowed: !!variant.styleSource });
            return aiService.generateCode(
                simpler ? `${prompt}\n${SIMPLER_NOTE}` : prompt,
                variant.settings,
                apiKey,
                { images, signal, done, onStream: reporter.stream }
            );
        }
    };
}

type Content = { outline: string; look: string };

/** Reads the outline of a design once, also for several new designs and their retries. */
function contentReader(source: FileAsset[], settings: GenerationSettings): (signal: AbortSignal) => Promise<Content> {
    return shared(signal => aiService.outlineContent(source, settings, store().settings.apiKeys.gemini?.trim() ?? '', { signal }));
}

/**
 * Radical Variation: outline the content, plan a different direction, build from both.
 * A variant that already has a style, taken from elsewhere, needs no planning.
 * The old code is only used for the outline.
 */
function redesignTask(
    styleDirective: string,
    source: FileAsset[],
    { description = `Random Mix: ${styleDirective}`, readContent }: {
        description?: string;
        readContent?: (signal: AbortSignal) => Promise<Content>;
    } = {}
): Task {
    let reader = readContent;
    return {
        description,
        request: { kind: 'redesign', styleDirective },
        run: async ({ apiKey, project, variant, signal, simpler, done, reporter }) => {
            reporter.step('Reading the current design');
            reader ??= contentReader(source, variant.settings);
            const content = await reader(signal);

            if (!variant.styleSpec) reporter.step('Planning');
            const planner = sharedPlan({ projectId: project.id, variantIds: [variant.id], otherLooks: [content.look] })(variant.id);
            const spec = await resolveSpec({ projectId: project.id, variantId: variant.id, planner, signal });
            reporter.step('Waiting for Gemini');

            const brief = buildBrief(project, briefSettings(variant), { prompt: variant.prompt });
            const prompt = generatePrompt(brief, {
                style: styleDirective, spec, outline: content.outline, borrowed: !!variant.styleSource
            });
            return aiService.generateCode(
                simpler ? `${prompt}\n${SIMPLER_NOTE}` : prompt,
                variant.settings,
                apiKey,
                { signal, done, onStream: reporter.stream }
            );
        }
    };
}

/** Changes the files returned by `source` as instructed. */
function modificationTask(
    { description, instruction, source, from, images }: {
        description: string;
        instruction: string;
        source: (variant: Variant) => FileAsset[];
        /** Where `source` reads from, to rebuild it after a reload */
        from: 'current' | 'parent';
        images?: string[];
    }
): Task {
    return {
        description,
        request: { kind: 'modify', description, instruction, source: from, images },
        inPlace: from === 'current',
        base: source,
        run: ({ apiKey, project, variant, signal, simpler, done, reporter }) => {
            reporter.step('Waiting for Gemini');
            return aiService.modifyCode(
                source(variant),
                simpler ? `${instruction}\n${SIMPLER_NOTE}` : instruction,
                variant.settings,
                apiKey,
                {
                    brief: buildBrief(project, briefSettings(variant), { prompt: variant.prompt }),
                    style: variant.styleDirective,
                    spec: variant.styleSpec
                },
                { images, signal, done, onStream: reporter.stream }
            );
        }
    };
}

/** What Retry runs. After a reload or import it is rebuilt from the saved request. */
function retryTask(projectId: string, variantId: string): Task | undefined {
    const stored = tasks.get(jobKey(projectId, variantId));
    if (stored) return stored;

    const variant = findVariant(projectId, variantId);
    if (!variant) return undefined;

    const request = variant.pendingRequest;
    const parentFiles = findVariant(projectId, variant.parentId ?? '')?.currentFiles;

    // Older versions saved a Radical Variation as a modification with a style
    if (request?.kind === 'redesign' || (request?.kind === 'modify' && request.styleDirective)) {
        if ((variant.currentFiles.length > 0 && !request.done) || !parentFiles?.length) return undefined;
        return redesignTask(request.styleDirective!, structuredClone(parentFiles), {
            description: variant.styleSource ? `Style: ${variant.styleSource}` : undefined
        });
    }
    if (request?.kind === 'modify') {
        const { source: from, kind, styleDirective, done, ...options } = request;
        const files = from === 'current' ? variant.currentFiles : parentFiles;
        if (!files?.length) return undefined;
        return modificationTask({
            ...options,
            from,
            source: from === 'current' ? current => current.currentFiles : () => structuredClone(files)
        });
    }
    // Only a design without files, or with a cut-off reply, is generated from scratch
    if (variant.currentFiles.length > 0 && !request?.done) return undefined;
    return generationTask(request?.images);
}

export const canRetry = (projectId: string, variantId: string): boolean => !!retryTask(projectId, variantId);

export async function retryVariant(
    projectId: string,
    variantId: string,
    { model, simpler, resume }: { model?: string; simpler?: boolean; resume?: boolean } = {}
) {
    const task = retryTask(projectId, variantId);
    if (!task || !requireApiKey()) return;
    if (model) store().setVariantModel(projectId, variantId, model);
    const finished = findVariant(projectId, variantId)?.pendingRequest?.done;
    report([await execute(projectId, variantId, task, { simpler, resume, finished })]);
}

interface NewVariantOptions extends StyleChoice {
    name?: string;
    instructions?: string;
    /** Replaces the project prompt for this design */
    prompt?: string;
    images?: string[];
    /** Overrides of the project settings, e.g. from a style card */
    settings?: Partial<GenerationSettings>;
}

/** Adds an empty variant that waits for its design. Returns its ID. */
function addNewVariant(projectId: string, options: NewVariantOptions): string {
    const project = store().projects[projectId];
    const settings: GenerationSettings = { ...project.globalSettings, ...options.settings };
    if (options.instructions !== undefined) settings.customInstructions = options.instructions;

    const variantId = generateId();
    store().addVariant(projectId, {
        id: variantId,
        rootId: variantId,
        name: options.name || '',
        styleDirective: options.styleDirective.trim(),
        styleSpec: options.styleSpec && structuredClone(options.styleSpec),
        styleSource: options.styleSource,
        prompt: options.prompt?.trim() || project.prompt,
        isMain: true,
        history: [],
        historyIndex: -1,
        status: 'generating',
        settings,
        currentFiles: []
    });
    return variantId;
}

/** Plans the designs without a style together, then generates each of them. */
function generateTogether(projectId: string, variantIds: string[], images?: string[]): Promise<Outcome[]> {
    const unplanned = variantIds.filter(id => !findVariant(projectId, id)?.styleSpec);
    const planner = sharedPlan({ projectId, variantIds: unplanned, images });
    return Promise.all(variantIds.map(id =>
        execute(projectId, id, generationTask(images, unplanned.includes(id) ? planner(id) : undefined))));
}

/** Generates a new design. Resolves to true on success. */
export async function startNewVariant(projectId: string, options: NewVariantOptions): Promise<boolean> {
    if (!requireApiKey() || !store().projects[projectId]) return false;
    const [outcome] = await generateTogether(projectId, [addNewVariant(projectId, options)], options.images);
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

    const variantIds = project.cardConfigs.map(card => addNewVariant(projectId, {
        styleDirective: card.styleDirective,
        styleSpec: card.styleSpec,
        styleSource: card.styleSource,
        name: card.name,
        settings: card.settings
    }));
    generateTogether(projectId, variantIds, images).then(report);
}

/** Changes an existing variant in place. */
export async function startRevision(
    projectId: string,
    variantId: string,
    { instruction, description }: {
        instruction: string;
        /** Name of the history step */
        description: string;
    }
): Promise<boolean> {
    const variant = findVariant(projectId, variantId);
    if (!requireApiKey() || !variant || variant.currentFiles.length === 0) return false;

    const outcome = await execute(projectId, variantId, modificationTask({
        description,
        instruction,
        source: current => current.currentFiles,
        from: 'current'
    }));
    report([outcome]);
    return outcome.ok;
}

/** Stops a running element request. */
export function cancelElementChange(projectId: string, variantId: string) {
    const key = jobKey(projectId, variantId);
    const job = elementJobs.get(key);
    if (!job) return;
    // Removed first, because the store update below calls this again
    elementJobs.delete(key);
    job.controller.abort();
    store().setElementRequest(variantId, undefined);
}

/**
 * Asks the AI to change one element. With several versions, they are offered to
 * choose from instead of being applied.
 */
export async function startElementChange(
    projectId: string,
    variantId: string,
    { elementId, instruction, versions = 1 }: { elementId: string; instruction: string; versions?: number }
): Promise<boolean> {
    const apiKey = requireApiKey();
    const variant = findVariant(projectId, variantId);
    const context = variant && elementContext(variant.currentFiles, elementId);
    if (!apiKey || !variant || !context) return false;

    cancelElementChange(projectId, variantId);
    store().setSuggestions(variantId, undefined);
    const controller = new AbortController();
    const { signal } = controller;
    const key = jobKey(projectId, variantId);
    elementJobs.set(key, { projectId, variantId, controller });
    store().setElementRequest(variantId, { elementId, instruction });

    const prompt = elementPrompt({
        instruction,
        style: variant.styleDirective,
        spec: variant.styleSpec,
        context,
        versions
    });
    let release: (() => void) | undefined;
    try {
        release = await acquireSlot(signal);
        const changes = await withRetry(
            () => aiService.changeElement(prompt, versions, variant.settings, apiKey, { signal }),
            signal,
            () => {}
        );
        if (signal.aborted) return false;

        // The files may have been edited by hand while the request ran
        const files = findVariant(projectId, variantId)!.currentFiles;
        if (elementContext(files, elementId)?.html !== context.html) {
            showInfo('The element changed in the meantime, so the reply was not used.');
            return false;
        }
        const options = changes.flatMap(change => {
            const next = applyElementChange(files, elementId, change);
            return next ? [next] : [];
        });
        if (options.length === 0) {
            throw new AiError('invalid', 'The reply was not a single element, so nothing was changed.');
        }

        if (versions === 1) store().applyEdit(projectId, variantId, options[0], `Element: ${instruction}`);
        else store().setSuggestions(variantId, { elementId, instruction, base: files, options, shown: 0 });
        announce(versions === 1 ? 'The element was changed' : `${options.length} versions are ready`);
        return true;
    } catch (e) {
        if (signal.aborted) return false;
        console.error(e);
        report([{ ok: false, error: toAiError(e) }]);
        return false;
    } finally {
        release?.();
        if (elementJobs.get(key)?.controller === controller) {
            elementJobs.delete(key);
            store().setElementRequest(variantId, undefined);
        }
    }
}

/** Adds an empty variant to the family of `source`. Returns its ID. */
function addFork(
    projectId: string,
    source: Variant,
    details: Pick<Variant, 'name' | 'styleDirective' | 'styleSpec' | 'styleSource' | 'settings'>
): string {
    const variantId = generateId();
    store().addVariant(projectId, {
        ...details,
        id: variantId,
        rootId: source.rootId || source.id,
        parentId: source.id,
        prompt: source.prompt,
        isMain: false,
        history: [],
        historyIndex: -1,
        status: 'generating',
        currentFiles: []
    });
    return variantId;
}

type DerivedOptions =
    | { kind: 'fork'; name?: string; instruction?: string }
    | { kind: 'restyle'; styleDirective: string }
    /** A new design with the content of this one in a style from elsewhere */
    | { kind: 'apply-style'; spec: StyleSpec; source: string }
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
    let details: Pick<Variant, 'name' | 'styleDirective' | 'styleSpec' | 'styleSource' | 'settings'>;
    let task: Task;
    switch (options.kind) {
        case 'fork':
            details = {
                name: options.name || `Fork of ${source.name}`,
                styleDirective: source.styleDirective,
                styleSpec: source.styleSpec,
                styleSource: source.styleSource,
                settings: source.settings
            };
            task = modificationTask({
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
            task = redesignTask(options.styleDirective, files);
            break;
        case 'apply-style':
            details = {
                name: variantName(source) === options.source
                    ? `${options.source}, restyled`
                    : `${variantName(source)} in ${options.source}`,
                styleDirective: '',
                styleSpec: structuredClone(options.spec),
                styleSource: options.source,
                settings: source.settings
            };
            task = redesignTask('', files, { description: `Style: ${options.source}` });
            break;
        case 'full-build':
            details = {
                name: `${source.name} (Full Build)`,
                styleDirective: source.styleDirective,
                styleSpec: source.styleSpec,
                styleSource: source.styleSource,
                settings: source.settings
            };
            task = modificationTask({
                description: 'Full Build Generation',
                instruction: FULL_BUILD_INSTRUCTION,
                from: 'parent',
                source: () => files
            });
            break;
    }

    const variantId = addFork(projectId, source, details);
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

// --- Style library ---

/** The model for requests that belong to no design */
const librarySettings = (): GenerationSettings => {
    const { projects, activeProjectId, settings } = store();
    return projects[activeProjectId ?? '']?.globalSettings
        ?? { ...DEFAULT_GEN_SETTINGS, model: Object.keys(settings.models)[0] };
};

/** Runs a request of the style library. Undefined if it failed or was cancelled. */
async function styleRequest<T>(request: (apiKey: string) => Promise<T>, signal: AbortSignal): Promise<T | undefined> {
    const apiKey = requireApiKey();
    if (!apiKey) return undefined;
    try {
        return await withRetry(() => request(apiKey), signal, () => {});
    } catch (e) {
        if (signal.aborted) return undefined;
        console.error(e);
        report([{ ok: false, error: toAiError(e) }]);
        return undefined;
    }
}

/**
 * The style of a design. Its own spec is used while it still describes the code;
 * otherwise the AI reads it from the files.
 */
export async function readStyle(projectId: string, variantId: string, signal: AbortSignal): Promise<StyleSpec | undefined> {
    const variant = findVariant(projectId, variantId);
    if (!variant || variant.currentFiles.length === 0) return undefined;
    const { styleSpec, currentFiles, settings } = variant;
    if (styleSpec && specFits(currentFiles, styleSpec)) return structuredClone(styleSpec);
    return styleRequest(apiKey => aiService.extractStyle({ files: currentFiles }, settings, apiKey, { signal }), signal);
}

export const styleFromImage = (image: string, signal: AbortSignal): Promise<StyleSpec | undefined> =>
    styleRequest(apiKey => aiService.extractStyle({ image }, librarySettings(), apiKey, { signal }), signal);

/** The parts are combined here. The AI only names the result. */
export function mixStyles(a: StyleSpec, b: StyleSpec, choice: MixChoice, signal: AbortSignal): Promise<StyleSpec | undefined> {
    const mixed = mergeSpecs(a, b, choice);
    return styleRequest(
        async apiKey => ({ ...mixed, ...await aiService.nameStyle(mixed, librarySettings(), apiKey, { signal }) }),
        signal
    );
}

/** Three new designs with the colours and type of this one, each in another layout. */
export async function startMoreLikeThis(projectId: string, sourceId: string): Promise<void> {
    const source = findVariant(projectId, sourceId);
    if (!source || !requireApiKey()) return;
    if (source.currentFiles.length === 0) {
        showInfo('This design has no files to build on yet.');
        return;
    }

    showInfo('Making three more like this...', undefined, 'more-like-this');
    const spec = await readStyle(projectId, sourceId, new AbortController().signal);
    // The design may have been deleted while its style was read
    if (!spec || !findVariant(projectId, sourceId)) return;

    const files = structuredClone(source.currentFiles);
    const readContent = contentReader(files, source.settings);
    const sourceName = variantName(source);
    const outcomes = variationsOf(spec, 3).map(variation => {
        const variantId = addFork(projectId, source, {
            name: `${sourceName}, ${variation.layout}`,
            styleDirective: '',
            styleSpec: variation,
            styleSource: sourceName,
            settings: source.settings
        });
        return execute(projectId, variantId, redesignTask('', files, { description: `Style: ${sourceName}`, readContent }));
    });
    report(await Promise.all(outcomes));
}
