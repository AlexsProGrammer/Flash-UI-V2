/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Reads and changes the CSS variables on `:root` that the style sliders work on.
 * Values are replaced where they are declared, so that rules such as `.dark`
 * or media queries keep overriding them.
*/

import { FileAsset } from '../../types';
import { findFile } from '../preview/elements';

interface Declaration {
    name: string;
    value: string;
    /** Position of the value in the CSS */
    start: number;
    end: number;
}

const COMMENT_OR_STRING = /\/\*[\s\S]*?(\*\/|$)|"(\\.|[^"\\\n])*"|'(\\.|[^'\\\n])*'/g;
const STYLE_BLOCK = /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi;

/** The variables of the `:root` rules that are not inside `@media` or the like. */
function rootDeclarations(css: string): Declaration[] {
    // Braces and semicolons in comments and strings must not count. Lengths stay the same.
    const blank = (match: string) => ' '.repeat(match.length);
    const plain = css.replace(COMMENT_OR_STRING, blank);
    // For where a value ends, which may be with a string
    const uncommented = css.replace(COMMENT_OR_STRING, match => match.startsWith('/*') ? blank(match) : match);
    const found: Declaration[] = [];
    let depth = 0, parens = 0, start = 0, root = false;

    const declare = (from: number, to: number) => {
        const head = plain.slice(from, to).match(/^\s*(--[\w-]+)\s*:/);
        if (!head) return;
        let valueStart = from + head[0].length;
        const valueEnd = from + uncommented.slice(from, to).trimEnd().length;
        while (valueStart < valueEnd && /\s/.test(uncommented[valueStart])) valueStart++;
        const value = css.slice(valueStart, valueEnd);
        found.push({ name: head[1], value, start: valueStart, end: valueEnd });
    };

    for (let i = 0; i < plain.length; i++) {
        const char = plain[i];
        if (char === '(') parens++;
        else if (char === ')') parens--;
        else if (parens > 0) continue;
        else if (char === '{') {
            if (depth === 0) root = plain.slice(start, i).split(',').some(s => s.trim() === ':root');
            depth++;
            start = i + 1;
        } else if (char === '}') {
            if (depth === 1 && root) declare(start, i);
            depth = Math.max(depth - 1, 0);
            start = i + 1;
        } else if (char === ';') {
            if (depth === 1 && root) declare(start, i);
            start = i + 1;
        }
    }
    return found;
}

const styleBlocks = (html: string) => [...html.matchAll(STYLE_BLOCK)].map(match => match[2]);

/** Every variable on `:root`, and whether the design uses it with `var()`. */
export function readVariables(files: FileAsset[]): Record<string, string> {
    const sheets = [
        ...styleBlocks(findFile(files, 'index.html')?.content ?? ''),
        findFile(files, 'styles.css')?.content ?? ''
    ];
    const all = files.map(f => f.content).join('\n');
    const used = new Set([...all.matchAll(/var\(\s*(--[\w-]+)/g)].map(match => match[1]));

    return Object.fromEntries(sheets.flatMap(rootDeclarations)
        .filter(d => used.has(d.name))
        .map(d => [d.name, d.value]));
}

function replaceValues(css: string, values: Record<string, string>, done: Set<string>): string {
    // From the end, so that the earlier positions stay right
    return rootDeclarations(css).reverse().reduce((result, { name, start, end }) => {
        if (!(name in values)) return result;
        done.add(name);
        return result.slice(0, start) + values[name] + result.slice(end);
    }, css);
}

/** Writes new values into `styles.css`, or into the page for variables that are only declared there. */
export function setVariables(files: FileAsset[], values: Record<string, string>): FileAsset[] {
    const styles = findFile(files, 'styles.css');
    const page = findFile(files, 'index.html');
    const done = new Set<string>();
    const css = styles && replaceValues(styles.content, values, done);
    const rest = Object.fromEntries(Object.entries(values).filter(([name]) => !done.has(name)));
    const html = page?.content.replace(STYLE_BLOCK, (_, open, block, close) =>
        open + replaceValues(block, rest, new Set()) + close);

    return files.map(file => {
        const content = file === styles ? css : file === page ? html : file.content;
        return content === undefined || content === file.content ? file : { ...file, content };
    });
}

// --- Fonts ---

export const FONT_PAIRS = [
    { display: 'Fraunces', body: 'Source Sans 3', fallback: ['serif', 'sans-serif'] },
    { display: 'Playfair Display', body: 'Lato', fallback: ['serif', 'sans-serif'] },
    { display: 'DM Serif Display', body: 'DM Sans', fallback: ['serif', 'sans-serif'] },
    { display: 'Archivo Black', body: 'Archivo', fallback: ['sans-serif', 'sans-serif'] },
    { display: 'Bricolage Grotesque', body: 'Instrument Sans', fallback: ['sans-serif', 'sans-serif'] },
    { display: 'Syne', body: 'Work Sans', fallback: ['sans-serif', 'sans-serif'] },
    { display: 'IBM Plex Mono', body: 'IBM Plex Sans', fallback: ['monospace', 'sans-serif'] },
    { display: 'Newsreader', body: 'Public Sans', fallback: ['serif', 'sans-serif'] }
] as const;

const FONT_IMPORT = /\/\* fui-fonts \*\/[^\n]*\n?/;

/** Puts one of the pairs in place, and loads its fonts from `styles.css`. */
export function setFontPair(files: FileAsset[], pair: (typeof FONT_PAIRS)[number]): FileAsset[] {
    const family = (name: string) => `family=${name.replace(/ /g, '+')}`;
    const load = `/* fui-fonts */ @import url('https://fonts.googleapis.com/css2?${family(pair.display)}&${family(pair.body)}&display=swap');\n`;
    const next = setVariables(files, {
        '--font-display': `'${pair.display}', ${pair.fallback[0]}`,
        '--font-body': `'${pair.body}', ${pair.fallback[1]}`
    });
    // `@import` only works before the first rule
    const styles = findFile(next, 'styles.css');
    if (!styles) return [...next, { name: 'styles.css', content: load, language: 'css', type: 'file', isOpen: true }];
    const content = load + styles.content.replace(FONT_IMPORT, '').replace(/^@charset[^;]*;\s*/i, '');
    return next.map(file => file === styles ? { ...file, content } : file);
}

// --- Colours ---

export interface Rgb { r: number; g: number; b: number; a: number }

const clamp = (value: number, max = 255) => Math.min(max, Math.max(0, value));

/** Reads hex and `rgb()` colours. Everything else is left to the browser, see `resolve`. */
export function parseColor(value: string, resolve?: (value: string) => Rgb | null): Rgb | null {
    const text = value.trim().toLowerCase();
    const hex = text.match(/^#([0-9a-f]{3,8})$/)?.[1];
    if (hex && [3, 4, 6, 8].includes(hex.length)) {
        const long = hex.length < 6 ? [...hex].map(c => c + c).join('') : hex;
        const [r, g, b, a = 255] = long.match(/../g)!.map(pair => parseInt(pair, 16));
        return { r, g, b, a: a / 255 };
    }
    const rgb = text.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/);
    if (rgb) {
        const [, r, g, b, a = '1', percent] = rgb;
        return { r: +r, g: +g, b: +b, a: percent ? +a / 100 : +a };
    }
    return resolve?.(text) ?? null;
}

export function formatColor({ r, g, b, a }: Rgb): string {
    const parts = a < 1 ? [r, g, b, a * 255] : [r, g, b];
    return `#${parts.map(c => Math.round(clamp(c)).toString(16).padStart(2, '0')).join('')}`;
}

/** Turns the hue by `degrees`. Greys stay as they are. */
export function rotateHue({ r, g, b, a }: Rgb, degrees: number): Rgb {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const chroma = max - min;
    if (chroma === 0) return { r, g, b, a };
    let hue = max === r ? (g - b) / chroma : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
    hue = ((hue + degrees / 60) % 6 + 6) % 6;
    const x = chroma * (1 - Math.abs(hue % 2 - 1));
    const [nr, ng, nb] = [[chroma, x, 0], [x, chroma, 0], [0, chroma, x], [0, x, chroma], [x, 0, chroma], [chroma, 0, x]][Math.floor(hue)];
    return { r: nr + min, g: ng + min, b: nb + min, a };
}

/** Moves a colour away from the background (above 1) or towards it (below 1). */
export function adjustContrast(color: Rgb, background: Rgb, factor: number): Rgb {
    const mix = (c: number, bg: number) => clamp(bg + (c - bg) * factor);
    return { r: mix(color.r, background.r), g: mix(color.g, background.g), b: mix(color.b, background.b), a: color.a };
}

function luminance({ r, g, b }: Rgb): number {
    const [lr, lg, lb] = [r, g, b].map(c => {
        const s = c / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

/** The WCAG contrast ratio of text on a background */
export function contrastRatio(text: Rgb, background: Rgb): number {
    // A see-through colour is seen mixed with what is behind it
    const seen = adjustContrast(text, background, text.a);
    const [high, low] = [luminance(seen), luminance(background)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
}

// --- Lengths ---

const SIMPLE = /^(-?\d*\.?\d+)([a-z%]*)$/i;
const SCALED = /^calc\(\((.*)\) \* (\d*\.?\d+)\)$/;
const round = (value: number) => Math.round(value * 1000) / 1000;

/** Multiplies a length. Values such as `clamp()` are wrapped in `calc()`. */
export function scaleLength(value: string, factor: number): string {
    const simple = value.trim().match(SIMPLE);
    if (simple) return `${round(+simple[1] * factor)}${simple[2]}`;
    const scaled = value.trim().match(SCALED);
    if (scaled) return `calc((${scaled[1]}) * ${round(+scaled[2] * factor)})`;
    return `calc((${value.trim()}) * ${round(factor)})`;
}

/** A length in px, if it is a plain number in px or rem. */
export function toPixels(value: string): number | null {
    const [, number, unit] = value.trim().match(SIMPLE) ?? [];
    if (number === undefined) return null;
    if (unit === 'rem' || unit === 'em') return +number * 16;
    return unit === 'px' || +number === 0 ? +number : null;
}
