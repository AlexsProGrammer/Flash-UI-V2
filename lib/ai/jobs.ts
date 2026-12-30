/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * The only place that starts AI work and writes the result to the store.
*/

import { useProjectStore } from '../../store';
import { FileAsset, GenerationSettings, Project, Variant } from '../../types';
import { generateId } from '../../utils';
import { showError, showInfo, showSuccess } from '../../utils/toastNotifications';
import { aiService, KeyTestResult } from './service';

export type { AvailableModel, KeyTestResult } from './service';

export const testKey = (apiKey: string): Promise<KeyTestResult> => aiService.testKey(apiKey);

const RESTYLE_INSTRUCTION = 'Re-imagine this entire interface in the requested style. Change layout, colors, fonts, and vibes completely.';

const store = () => useProjectStore.getState();

/** Returns the active key. Without one, explains and opens Settings. */
export function requireApiKey(): string | null {
    const key = store().settings.apiKeys.gemini?.trim();
    if (key) return key;
    showError('✕ Gemini API Key is required. Please add it in Settings.');
    store().toggleSettingsModal(true);
    return null;
}

function finish(projectId: string, variantId: string, files: FileAsset[], description: string) {
    store().setFiles(projectId, variantId, files);
    store().updateVariantStatus(projectId, variantId, 'idle');
    store().saveCheckpoint(projectId, variantId, description);
}

function fail(projectId: string, variantId: string, error: unknown, fallback: string) {
    console.error(error);
    const message = error instanceof Error ? error.message : String(error);
    let text = fallback;

    if (/api.?key|401|403|unauthorized/i.test(message)) {
        text = 'The API key is missing or was rejected. Please check it in Settings.';
        store().toggleSettingsModal(true);
    } else if (/quota|429/i.test(message)) {
        text = 'API quota exceeded. Please try again later.';
    }

    store().updateVariantStatus(projectId, variantId, 'error', `// Error: ${text}`);
    showError('✕ ' + text);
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

interface NewVariantOptions {
    styleDirective: string;
    name?: string;
    instructions?: string;
    images?: string[];
    /** Overrides of the project settings, e.g. from a style card */
    settings?: Partial<GenerationSettings>;
}

/** Generates a new design. Resolves to true on success. */
export async function startNewVariant(projectId: string, options: NewVariantOptions): Promise<boolean> {
    const apiKey = requireApiKey();
    const project = store().projects[projectId];
    if (!apiKey || !project) return false;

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
        streamedCode: '// Connecting to AI Service...',
        settings,
        currentFiles: []
    });

    try {
        const files = await aiService.generateCode(
            buildPrompt(project, options.styleDirective, settings),
            settings,
            apiKey,
            options.images
        );
        finish(projectId, variantId, files, 'Initial Generation');
        return true;
    } catch (error) {
        fail(projectId, variantId, error, 'Generation failed. Please try again.');
        return false;
    }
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

    project.cardConfigs.forEach(card => {
        startNewVariant(projectId, {
            styleDirective: card.styleDirective,
            name: card.name,
            images,
            settings: card.settings
        });
    });
}

/** Changes an existing variant in place. */
export async function startRevision(
    projectId: string,
    variantId: string,
    { instruction, images }: { instruction: string; images?: string[] }
): Promise<boolean> {
    const apiKey = requireApiKey();
    const variant = store().projects[projectId]?.variants[variantId];
    if (!apiKey || !variant) return false;

    store().updateVariantStatus(projectId, variantId, 'generating', '// Applying your feedback...');

    try {
        const files = await aiService.modifyCode(
            structuredClone(variant.currentFiles),
            instruction,
            variant.settings,
            apiKey,
            { images }
        );
        finish(projectId, variantId, files, `Feedback: ${instruction}`);
        return true;
    } catch (error) {
        fail(projectId, variantId, error, 'Failed to apply feedback.');
        return false;
    }
}

type DerivedOptions =
    | { kind: 'fork'; name?: string; instruction?: string }
    | { kind: 'restyle'; styleDirective: string }
    | { kind: 'full-build' };

/** Creates a new variant from an existing one and opens it. */
export async function startDerivedVariant(projectId: string, sourceId: string, options: DerivedOptions): Promise<boolean> {
    const source = store().projects[projectId]?.variants[sourceId];
    if (!source) return false;

    const instruction = options.kind === 'fork' ? options.instruction?.trim() ?? '' : '';
    // A fork without instructions is a plain copy and needs no AI
    const isCopy = options.kind === 'fork' && !instruction;
    const apiKey = isCopy ? null : requireApiKey();
    if (!isCopy && !apiKey) return false;

    let details: Pick<Variant, 'name' | 'styleDirective' | 'settings' | 'streamedCode'>;
    switch (options.kind) {
        case 'fork':
            details = {
                name: options.name || `Fork of ${source.name}`,
                settings: { ...source.settings, customInstructions: instruction },
                streamedCode: '// Forking and Modifying...'
            };
            break;
        case 'restyle':
            details = {
                name: `Mix: ${options.styleDirective}`,
                styleDirective: options.styleDirective,
                settings: source.settings,
                streamedCode: `// Applying Radical Style Transfer: ${options.styleDirective}...`
            };
            break;
        case 'full-build':
            details = {
                name: `${source.name} (Full Build)`,
                settings: source.settings,
                streamedCode: '// Constructing Full Application Architecture...'
            };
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

    const files = structuredClone(source.currentFiles);
    if (!apiKey) {
        finish(projectId, variantId, files, 'Direct Fork');
        return true;
    }

    try {
        switch (options.kind) {
            case 'fork':
                finish(projectId, variantId,
                    await aiService.modifyCode(files, instruction, details.settings, apiKey),
                    `Fork with: ${instruction}`);
                break;
            case 'restyle':
                finish(projectId, variantId,
                    await aiService.modifyCode(files, RESTYLE_INSTRUCTION, details.settings, apiKey, { styleDirective: options.styleDirective }),
                    `Random Mix: ${options.styleDirective}`);
                break;
            case 'full-build':
                finish(projectId, variantId,
                    await aiService.fullBuild(files, details.settings, apiKey),
                    'Full Build Generation');
                showSuccess('Full Build Complete');
                break;
        }
        return true;
    } catch (error) {
        const fallback = { fork: 'Forking failed.', restyle: 'Variation failed.', 'full-build': 'Full Build failed.' };
        fail(projectId, variantId, error, fallback[options.kind]);
        return false;
    }
}
