/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Turns a variant's files into the single HTML document shown in a preview.
 */

import { FileAsset } from '../../types';
import { BRIDGE_SCRIPT } from './bridge';
import { findFile, numberElements } from './elements';

/** Anything without a scheme or host points at the project's own files. */
const isLocalUrl = (url: string) => !/^\s*([a-z][a-z0-9+.-]*:|\/\/)/i.test(url);

// Inlined code must not be able to close the tag that wraps it
const escapeScript = (code: string) => code.replace(/<\/script/gi, '<\\/script');
const escapeStyle = (code: string) => code.replace(/<\/style/gi, '<\\/style');

export function buildPreview(files: FileAsset[], { dark = false }: { dark?: boolean } = {}): string {
    const html = findFile(files, 'index.html')?.content;
    if (!html) return '';

    // The parser also completes fragments that have no <html>, <head> or <body>
    const doc = new DOMParser().parseFromString(html, 'text/html');
    numberElements(doc);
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

        const file = findFile(files, href);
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

        const file = findFile(files, src);
        script.remove();
        if (!file) return;

        used.add(file);
        // These only apply to external scripts
        ['src', 'defer', 'async', 'integrity', 'crossorigin'].forEach(name => script.removeAttribute(name));
        script.textContent = escapeScript(file.content);
        doc.body.append(script);
    });

    const styles = findFile(files, 'styles.css');
    if (styles && !used.has(styles)) doc.head.append(createStyle(styles.content));

    const main = findFile(files, 'script.js');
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
