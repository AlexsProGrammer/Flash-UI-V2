/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * How elements are named, shared by the preview and the source edits so that
 * both count the same way.
 */

import { FileAsset } from '../../types';

/** Only added to previews. It is never saved or exported. */
export const ELEMENT_ID = 'data-fui-id';

/** `./css/a.css?v=2` and `/css/a.css` both refer to the file `css/a.css`. */
const normalizePath = (path: string) => path.trim().replace(/[?#].*$/, '').replace(/^(\.?\/)+/, '');

export function findFile(files: FileAsset[], path: string): FileAsset | undefined {
    const target = normalizePath(path);
    return files.find(f => normalizePath(f.name) === target);
}

/** Call on the parsed `index.html`, before anything is added to or removed from it. */
export function numberElements(doc: Document) {
    doc.body.querySelectorAll('*').forEach((element, i) => element.setAttribute(ELEMENT_ID, String(i)));
}

export function elementById(doc: Document, id: string): HTMLElement | null {
    return /^\d+$/.test(id) ? (doc.body.querySelectorAll<HTMLElement>('*')[Number(id)] ?? null) : null;
}
