/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Defaults and repairs of a project. Kept apart from the schema, so that the app
 * can start without the validation library.
*/

import { RANDOM_STYLES } from '../data/styles';
import { DEFAULT_MODEL } from '../config/models';
import { ArtifactCardConfig, GenerationSettings, Variant } from '../types';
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

export function capHistory(variant: Variant) {
    const excess = variant.history.length - MAX_HISTORY;
    if (excess <= 0) return;
    variant.history.splice(0, excess);
    variant.historyIndex = Math.max(variant.historyIndex - excess, 0);
}
