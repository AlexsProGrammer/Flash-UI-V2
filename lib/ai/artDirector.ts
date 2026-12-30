/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Plans the design directions of a request before any code is written.
*/

import { GenerationSettings, StyleSpec } from '../../types';
import { LAYOUT_TYPES } from '../projectDefaults';
import { PlanContext } from './prompts';
import { aiService } from './lazyService';

const fontName = (font: string) => font.split(',')[0].replace(/["']/g, '').trim().toLowerCase();

/** One line about a direction, for the list of looks that are taken */
export function summarizeSpec({ layout, type, colors }: StyleSpec): string {
    return `${layout} layout, ${type.display} with ${type.body}, background ${colors.bg}, accent ${colors.accent}`;
}

/** Layouts and display fonts that appear twice, or are already taken by the project. */
export function findConflicts(specs: StyleSpec[], existing: StyleSpec[] = []): string[] {
    // Once every layout has been used, repeating one is fine
    const takenLayouts = new Set<string>(existing.map(s => s.layout));
    if (takenLayouts.size + specs.length > LAYOUT_TYPES.length) takenLayouts.clear();
    const takenFonts = new Set(existing.map(s => fontName(s.type.display)));

    const conflicts: string[] = [];
    specs.forEach(({ name, layout, type }) => {
        const font = fontName(type.display);
        if (takenLayouts.has(layout)) conflicts.push(`"${name}" reuses the layout "${layout}".`);
        if (takenFonts.has(font)) conflicts.push(`"${name}" reuses the display font "${type.display}".`);
        takenLayouts.add(layout);
        takenFonts.add(font);
    });
    return conflicts;
}

/**
 * Plans the directions, and asks a second time if two of them are too alike.
 * Throws if there is no usable first answer.
 */
export async function planDirections(
    context: PlanContext,
    existing: StyleSpec[],
    settings: GenerationSettings,
    apiKey: string,
    options: { images?: string[]; signal?: AbortSignal }
): Promise<StyleSpec[]> {
    const specs = await aiService.planStyles(context, settings, apiKey, options);
    const conflicts = findConflicts(specs, existing);
    if (conflicts.length === 0) return specs;

    try {
        const second = await aiService.planStyles({ ...context, conflicts }, settings, apiKey, options);
        return findConflicts(second, existing).length < conflicts.length ? second : specs;
    } catch (error) {
        if (options.signal?.aborted) throw error;
        console.error('Could not improve the design directions', error);
        return specs;
    }
}
