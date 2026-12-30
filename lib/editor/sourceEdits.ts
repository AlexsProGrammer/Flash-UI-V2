/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Changes one element in a design's source files. Elements are named by their
 * position in the parsed `index.html`, the same way the preview numbers them.
 *
 * Every change returns new files, or the files it got if there is nothing to change.
 */

import { FileAsset } from '../../types';
import { ELEMENT_ID, elementById, findFile } from '../preview/elements';

/** 'one' writes an inline style, 'similar' a rule for a class */
export type StyleScope = { type: 'one' } | { type: 'similar'; className: string };

/** CSS properties and their values. An empty value removes the property. */
export type Styles = Record<string, string>;

export interface SourceElement {
    tag: string;
    id: string;
    classes: string[];
    /** The element contains nothing but text, so that text can be edited */
    textOnly: boolean;
    text: string;
    attributes: Record<string, string>;
}

/** Elements whose content is not text that is shown on the page */
const NO_TEXT = 'img,input,br,hr,video,audio,canvas,iframe,script,style,template,textarea,select,svg,source,track,embed,object';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

function serialize(doc: Document): string {
    return [...doc.childNodes].map(node => {
        if (node instanceof DocumentType) return `<!DOCTYPE ${node.name}>`;
        if (node instanceof Comment) return `<!--${node.data}-->`;
        return (node as Element).outerHTML;
    }).join('\n');
}

const withContent = (files: FileAsset[], file: FileAsset, content: string): FileAsset[] =>
    files.map(f => f === file ? { ...f, content } : f);

/** Parses `index.html` and lets `change` work on one element of it. */
function editElement(
    files: FileAsset[],
    id: string,
    change: (element: HTMLElement, doc: Document) => boolean
): FileAsset[] {
    const file = findFile(files, 'index.html');
    if (!file) return files;
    const doc = parse(file.content);
    const element = elementById(doc, id);
    if (!element || !change(element, doc)) return files;
    return withContent(files, file, serialize(doc));
}

export function readElement(files: FileAsset[], id: string): SourceElement | null {
    const file = findFile(files, 'index.html');
    const element = file && elementById(parse(file.content), id);
    if (!element) return null;
    return {
        tag: element.localName,
        id: element.id,
        classes: [...element.classList],
        textOnly: isTextOnly(element),
        text: (element.textContent ?? '').trim(),
        attributes: Object.fromEntries([...element.attributes].map(a => [a.name, a.value]))
    };
}

const isTextOnly = (element: Element) =>
    !element.matches(NO_TEXT) && element.childElementCount === 0 && !!element.textContent?.trim();

export function setText(files: FileAsset[], id: string, text: string): FileAsset[] {
    return editElement(files, id, element => {
        if (element.childElementCount > 0 || element.matches(NO_TEXT)) return false;
        const old = element.textContent ?? '';
        if (old.trim() === text.trim()) return false;
        // The line breaks and indentation around the text stay as they are
        const [, before, after] = old.match(/^(\s*)[\s\S]*?(\s*)$/)!;
        element.textContent = old.trim() ? before + text.trim() + after : text;
        return true;
    });
}

export function setAttribute(files: FileAsset[], id: string, name: 'src' | 'alt' | 'href', value: string): FileAsset[] {
    return editElement(files, id, element => {
        if (element.getAttribute(name) === value) return false;
        element.setAttribute(name, value);
        // Otherwise the browser would go on showing one of these
        if (name === 'src') element.removeAttribute('srcset');
        return true;
    });
}

export function setStyles(files: FileAsset[], id: string, styles: Styles, scope: StyleScope): FileAsset[] {
    const entries = Object.entries(styles);
    if (entries.length === 0) return files;

    if (scope.type === 'one') {
        return editElement(files, id, element => {
            const before = element.getAttribute('style');
            entries.forEach(([property, value]) => element.style.setProperty(property, value));
            if (!element.getAttribute('style')) element.removeAttribute('style');
            return element.getAttribute('style') !== before;
        });
    }

    const target = readElement(files, id);
    if (!target?.classes.includes(scope.className)) return files;

    // An inline style from an earlier "only this one" would hide the rule
    const cleared = editElement(files, id, element => {
        const before = element.getAttribute('style');
        if (before === null) return false;
        entries.forEach(([property]) => element.style.removeProperty(property));
        if (!element.getAttribute('style')) element.removeAttribute('style');
        return element.getAttribute('style') !== before;
    });

    // Repeating the class outranks rules such as `.hero .btn`, but not inline styles
    const selector = `.${CSS.escape(scope.className)}`.repeat(3);
    const declarations = entries.filter(([, value]) => value).map(([property, value]) => `${property}: ${value};`);
    return declarations.length > 0 ? addRule(cleared, selector, declarations) : cleared;
}

/** Adds CSS at the end of `styles.css`, and makes sure that the page loads it. */
export function appendCss(files: FileAsset[], css: string): FileAsset[] {
    if (!css.trim()) return files;
    const styles = findFile(files, 'styles.css');
    const content = `${styles?.content.trimEnd() ?? ''}\n\n${css.trim()}\n`.replace(/^\n+/, '');
    const next: FileAsset[] = styles
        ? withContent(files, styles, content)
        : [...files, { name: 'styles.css', content, language: 'css', type: 'file', isOpen: true }];

    // The preview adds styles.css by itself, but an exported page needs the link
    const page = findFile(next, 'index.html');
    if (!page || /<link[^>]+styles\.css/i.test(page.content)) return next;
    const doc = parse(page.content);
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'styles.css';
    doc.head.append(link);
    return withContent(next, page, serialize(doc));
}

/** Adds a rule, or extends the last one if it has the same selector. */
function addRule(files: FileAsset[], selector: string, declarations: string[]): FileAsset[] {
    const styles = findFile(files, 'styles.css');
    const content = styles?.content.trimEnd() ?? '';
    const start = content.lastIndexOf(`${selector} {`);
    const last = start >= 0 ? content.slice(start + selector.length + 2) : '';
    if (!styles || !/^[^{}]*\}$/.test(last)) {
        return appendCss(files, `${selector} {\n  ${declarations.join('\n  ')}\n}`);
    }

    const names = new Set(declarations.map(d => d.split(':')[0]));
    const kept = last.slice(0, -1).split(';').map(d => d.trim()).filter(d => d && !names.has(d.split(':')[0]));
    const all = [...kept.map(d => `${d};`), ...declarations];
    return withContent(files, styles, `${content.slice(0, start)}${selector} {\n  ${all.join('\n  ')}\n}\n`);
}

/** The text node that indents `node`, if there is one */
const indentOf = (node: Node) =>
    node.previousSibling?.nodeType === Node.TEXT_NODE && !node.previousSibling.textContent?.trim()
        ? node.previousSibling
        : null;

/** Adds a copy behind the element. Returns the files and the ID of the copy. */
export function duplicateElement(files: FileAsset[], id: string): { files: FileAsset[]; id: string } {
    let copyId = id;
    const next = editElement(files, id, (element, doc) => {
        if (element === doc.body) return false;
        const copy = element.cloneNode(true) as Element;
        // IDs have to stay unique
        [copy, ...copy.querySelectorAll('[id]')].forEach(el => el.removeAttribute('id'));
        const indent = indentOf(element);
        element.after(...(indent ? [indent.cloneNode(), copy] : [copy]));
        copyId = String([...doc.body.querySelectorAll('*')].indexOf(copy));
        return true;
    });
    return { files: next, id: copyId };
}

export function removeElement(files: FileAsset[], id: string): FileAsset[] {
    return editElement(files, id, (element, doc) => {
        if (element === doc.body) return false;
        indentOf(element)?.remove();
        element.remove();
        return true;
    });
}

/**
 * Puts `html` in place of the element. It must have exactly one root element,
 * otherwise nothing changes.
 */
export function replaceElement(files: FileAsset[], id: string, html: string): FileAsset[] {
    return editElement(files, id, element => {
        const root = parseRoot(element, html);
        if (!root) return false;
        element.replaceWith(root);
        return true;
    });
}

/** The single root element of `html`, read as content of the element's parent. */
function parseRoot(element: Element, html: string): Element | null {
    const parent = element.parentElement;
    if (!parent) return null;
    // The parent decides how tags such as <li>, <tr> or <path> are read
    const context = element.ownerDocument.createElementNS(parent.namespaceURI, parent.localName);
    context.innerHTML = html.trim();
    const hasText = [...context.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
    if (context.childElementCount !== 1 || hasText) return null;

    const root = context.firstElementChild!;
    [root, ...root.querySelectorAll(`[${ELEMENT_ID}]`)].forEach(el => el.removeAttribute(ELEMENT_ID));
    return root;
}

/** Selectors of a list, without splitting inside brackets such as `:is(a, b)` */
function splitSelectors(list: string): string[] {
    const parts: string[] = [];
    let depth = 0, start = 0;
    for (let i = 0; i < list.length; i++) {
        if (list[i] === '(' || list[i] === '[') depth++;
        else if (list[i] === ')' || list[i] === ']') depth--;
        else if (list[i] === ',' && depth === 0) {
            parts.push(list.slice(start, i).trim());
            start = i + 1;
        }
    }
    parts.push(list.slice(start).trim());
    return parts;
}

const PSEUDO_ELEMENT = /(::[\w-]+(\([^)]*\))?|:(before|after|first-line|first-letter))+$/;
const STATE = /:(hover|focus-visible|focus-within|focus|active|visited|checked|disabled)\b/g;

/** Whether an element matches the selector, ignoring states such as `:hover`. */
function matchesIgnoringState(element: Element, selector: string): boolean {
    const plain = selector.replace(PSEUDO_ELEMENT, '').replace(STATE, '').trim();
    try {
        // `.a > :hover` leaves `.a >` behind
        return element.matches(!plain || /[>+~]$/.test(plain) ? `${plain} *` : plain);
    } catch {
        return false;
    }
}

/** Calls `visit` for every style rule, also those inside `@media` and the like. */
function eachStyleRule(rules: CSSRuleList, visit: (rule: CSSStyleRule, wrappers: string[]) => void, wrappers: string[] = []) {
    for (const rule of rules) {
        if (rule instanceof CSSStyleRule) visit(rule, wrappers);
        else if (rule instanceof CSSGroupingRule) {
            eachStyleRule(rule.cssRules, visit, [...wrappers, rule.cssText.slice(0, rule.cssText.indexOf('{')).trim()]);
        }
    }
}

function parseCss(css: string): CSSStyleSheet {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    return sheet;
}

/** The stylesheet of the project and the `<style>` blocks of the page */
function cssOf(files: FileAsset[], doc: Document): string {
    return [findFile(files, 'styles.css')?.content ?? '', ...[...doc.querySelectorAll('style')].map(s => s.textContent ?? '')]
        .join('\n');
}

export interface ElementContext {
    /** Outer HTML, as it is in the source */
    html: string;
    /** The rules that apply to the element or its content */
    css: string;
    /** The `:root` blocks */
    variables: string;
}

const MAX_CSS = 20_000;

export function elementContext(files: FileAsset[], id: string): ElementContext | null {
    const file = findFile(files, 'index.html');
    if (!file) return null;
    const doc = parse(file.content);
    const element = elementById(doc, id);
    if (!element) return null;

    const inside = [element, ...element.querySelectorAll('*')];
    const rules: string[] = [];
    const variables: string[] = [];
    eachStyleRule(parseCss(cssOf(files, doc)).cssRules, (rule, wrappers) => {
        const selectors = splitSelectors(rule.selectorText);
        const wrapped = wrappers.reduceRight((css, wrapper) => `${wrapper} { ${css} }`, rule.cssText);
        if (selectors.includes(':root')) variables.push(wrapped);
        // Resets such as `*` match everything and say nothing about this element
        else if (selectors.some(s => !/^(\*|html|body)(::?[\w-]+)?$/.test(s) && inside.some(el => matchesIgnoringState(el, s)))) {
            rules.push(wrapped);
        }
    });

    return { html: element.outerHTML, css: rules.join('\n').slice(-MAX_CSS), variables: variables.join('\n') };
}

/** The custom properties of `:root` that hold a colour, such as `--accent` */
export function colorVariables(files: FileAsset[]): { name: string; value: string }[] {
    const file = findFile(files, 'index.html');
    if (!file) return [];
    const found = new Map<string, string>();
    eachStyleRule(parseCss(cssOf(files, parse(file.content))).cssRules, (rule, wrappers) => {
        if (wrappers.length > 0 || !splitSelectors(rule.selectorText).includes(':root')) return;
        for (const name of rule.style) {
            const value = rule.style.getPropertyValue(name).trim();
            if (name.startsWith('--') && CSS.supports('color', value)) found.set(name, value);
        }
    });
    return [...found].map(([name, value]) => ({ name, value }));
}

/**
 * Applies a change made by the AI: the new element, and its CSS at the end of
 * `styles.css`. Returns null if the HTML does not have exactly one root element.
 */
export function applyElementChange(
    files: FileAsset[],
    id: string,
    { html, css }: { html: string; css: string }
): FileAsset[] | null {
    const file = findFile(files, 'index.html');
    if (!file) return null;
    const doc = parse(file.content);
    const element = elementById(doc, id);
    const root = element && parseRoot(element, html);
    if (!root) return null;

    // Page scripts may look for these
    [...element.attributes]
        .filter(a => (a.name === 'id' || a.name.startsWith('data-')) && a.name !== ELEMENT_ID && !root.hasAttribute(a.name))
        .forEach(a => root.setAttribute(a.name, a.value));
    element.replaceWith(root);

    const scoped = scopeCss(css, doc, root);
    return appendCss(withContent(files, file, serialize(doc)), scoped);
}

/** Limits rules that would also change something outside `root` to `root`. */
function scopeCss(css: string, doc: Document, root: Element): string {
    const marker = `fui-${Math.random().toString(36).slice(2, 8)}`;
    const outside = [doc.documentElement, ...doc.querySelectorAll('*')].filter(el => !root.contains(el));
    const sheet = parseCss(css);
    let used = false;

    eachStyleRule(sheet.cssRules, rule => {
        const selectors = splitSelectors(rule.selectorText);
        if (!selectors.some(s => outside.some(el => matchesIgnoringState(el, s)))) return;
        used = true;
        rule.selectorText = selectors.map(selector => {
            const pseudo = selector.match(PSEUDO_ELEMENT)?.[0] ?? '';
            const base = selector.slice(0, selector.length - pseudo.length) || '*';
            return `${base}:where(.${marker}, .${marker} *)${pseudo}`;
        }).join(', ');
    });

    if (used) root.classList.add(marker);
    return [...sheet.cssRules].map(rule => rule.cssText).join('\n');
}
