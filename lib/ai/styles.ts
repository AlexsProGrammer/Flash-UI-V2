/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * What can be done with styles without asking the AI.
*/

import { FileAsset, LayoutType, StyleSpec, Variant } from '../../types';
import { LAYOUT_TYPES } from '../projectDefaults';

export const LAYOUT_NOTES: Record<LayoutType, string> = {
    'editorial': 'Columns and rules, a strong headline hierarchy and a clear reading order.',
    'split': 'Two halves with different jobs, side by side on wide screens.',
    'poster': 'One very large statement that fills the first view, with details stacked below.',
    'index-list': 'A long, numbered or grouped list that is the page itself.',
    'dense-tool': 'Panels, tables and controls packed for daily work, with little decoration.',
    'horizontal': 'Sections that move sideways in bands or tracks, with vertical scrolling on small screens.',
    'single-column': 'One narrow column, read from top to bottom.',
    'canvas': 'Items placed freely on an open surface, with deliberate overlap and space.',
    'document': 'A sheet with headings, margins and footnotes, like a well set report.',
    'modular': 'A grid of blocks in clearly different sizes, each with one job.'
};

/** The first family of a font list, without quotes */
export const fontName = (font: string) => font.split(',')[0].replace(/["']/g, '').trim();

/** The name shown for a design */
export const variantName = (v: Variant): string =>
    v.name?.trim() || v.styleDirective?.trim() || v.styleSpec?.name || 'Untitled';

/** Where a design comes from, if not from a prompt alone */
export function originLabel(variant: Variant, variants: Record<string, Variant>): string | undefined {
    if (variant.styleSource) return `Style from ${variant.styleSource}`;
    const parent = variants[variant.parentId ?? ''];
    return parent && `Fork of ${variantName(parent)}`;
}

/** Whether a spec still describes the code: its main colours and headline font are in it. */
export function specFits(files: FileAsset[], spec: StyleSpec): boolean {
    const code = files.map(f => f.content).join('\n').toLowerCase().replace(/\+/g, ' ');
    return [spec.colors.bg, spec.colors.accent, fontName(spec.type.display)]
        .every(value => code.includes(value.trim().toLowerCase()));
}

/** The same colours, type and shape, each in another layout. */
export function variationsOf(spec: StyleSpec, count: number): StyleSpec[] {
    const layouts: LayoutType[] = LAYOUT_TYPES.filter(layout => layout !== spec.layout);
    const picked: LayoutType[] = [];
    while (picked.length < count && layouts.length > 0) {
        picked.push(...layouts.splice(Math.floor(Math.random() * layouts.length), 1));
    }
    return picked.map(layout => ({ ...structuredClone(spec), layout, composition: LAYOUT_NOTES[layout] }));
}

export const MIX_GROUPS = [
    { key: 'layout', label: 'Layout', fields: ['layout', 'composition', 'density'] },
    { key: 'type', label: 'Type', fields: ['type'] },
    { key: 'colors', label: 'Colours', fields: ['colors'] },
    { key: 'shape', label: 'Shape', fields: ['shape'] },
    { key: 'motion', label: 'Motion', fields: ['motion'] }
] as const;

/** Which of the two styles each group is taken from */
export type MixChoice = Record<(typeof MIX_GROUPS)[number]['key'], 'a' | 'b'>;

export function mergeSpecs(a: StyleSpec, b: StyleSpec, choice: MixChoice): StyleSpec {
    const parts = MIX_GROUPS.flatMap(({ key, fields }) =>
        fields.map(field => [field, (choice[key] === 'a' ? a : b)[field]]));
    return structuredClone({
        ...a,
        ...Object.fromEntries(parts),
        name: `${a.name} × ${b.name}`,
        avoid: [...new Set([...a.avoid, ...b.avoid])]
    });
}
