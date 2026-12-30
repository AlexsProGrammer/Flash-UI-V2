/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Turns a variant's files into the single HTML document shown in a preview.
 */

import { FileAsset } from '../../types';
import { BRIDGE_SCRIPT } from './bridge';

/** `./css/a.css?v=2` and `/css/a.css` both refer to the file `css/a.css`. */
const normalizePath = (path: string) => path.trim().replace(/[?#].*$/, '').replace(/^(\.?\/)+/, '');

/** Anything without a scheme or host points at the project's own files. */
const isLocalUrl = (url: string) => !/^\s*([a-z][a-z0-9+.-]*:|\/\/)/i.test(url);

// Inlined code must not be able to close the tag that wraps it
const escapeScript = (code: string) => code.replace(/<\/script/gi, '<\\/script');
const escapeStyle = (code: string) => code.replace(/<\/style/gi, '<\\/style');

export function buildPreview(files: FileAsset[], { dark = false }: { dark?: boolean } = {}): string {
    const findFile = (path: string) => {
        const target = normalizePath(path);
        return files.find(f => normalizePath(f.name) === target);
    };

    const html = findFile('index.html')?.content;
    if (!html) return '';

    // The parser also completes fragments that have no <html>, <head> or <body>
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const used = new Set<FileAsset>();

    const createStyle = (css: string) => {
        const style = doc.createElement('style');
        style.textContent = escapeStyle(css);
        return style;
    };

    // Local links without a matching file are dropped. Left in place, they would
    // be requested from the app's own server.
    doc.querySelectorAll('link[rel~="stylesheet" i][href]').forEach(link => {
        const href = link.getAttribute('href')!;
        if (!isLocalUrl(href)) return;

        const file = findFile(href);
        if (!file) {
            link.remove();
            return;
        }
        used.add(file);
        const style = createStyle(file.content);
        const media = link.getAttribute('media');
        if (media) style.setAttribute('media', media);
        link.replaceWith(style);
    });

    doc.querySelectorAll('script[src]').forEach(script => {
        const src = script.getAttribute('src')!;
        if (!isLocalUrl(src)) return;

        const file = findFile(src);
        script.remove();
        if (!file) return;

        used.add(file);
        // These only apply to external scripts
        ['src', 'defer', 'async', 'integrity', 'crossorigin'].forEach(name => script.removeAttribute(name));
        script.textContent = escapeScript(file.content);
        doc.body.append(script);
    });

    const styles = findFile('styles.css');
    if (styles && !used.has(styles)) doc.head.append(createStyle(styles.content));

    const main = findFile('script.js');
    if (main && !used.has(main)) {
        const script = doc.createElement('script');
        script.textContent = escapeScript(main.content);
        doc.body.append(script);
    }

    if (dark) doc.documentElement.classList.add('dark');

    // First in <head>, so it is in place before any of the page's own code runs
    const bridge = doc.createElement('script');
    bridge.textContent = BRIDGE_SCRIPT;
    doc.head.prepend(bridge);

    return '<!DOCTYPE html>' + doc.documentElement.outerHTML;
}
