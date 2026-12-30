/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Reads the files of a reply while it arrives:
 *
 *   <<<FILE index.html>>>
 *   ...
 *   <<<END>>>
*/

import { FileAsset } from '../../types';

const FILE_MARKER = /^\s*<<<FILE\s+(.+?)\s*>>>\s*$/;
// The end marker may follow the last line of a file without a line break
const END_MARKER = /^(.*?)<<<END>>>\s*$/;
const FENCE = /^\s*```[\w-]*\s*$/;

const LANGUAGES: Record<string, FileAsset['language']> = {
    html: 'html', htm: 'html', css: 'css', js: 'javascript', mjs: 'javascript', json: 'json', md: 'markdown'
};

export const languageOf = (name: string): FileAsset['language'] =>
    LANGUAGES[name.split('.').pop()!.toLowerCase()] ?? 'html';

function toFile(name: string, lines: string[], ended: boolean): FileAsset {
    const body = [...lines];
    const language = languageOf(name);
    // Some models wrap the content of a file in a code fence
    if (body.length > 0 && FENCE.test(body[0])) {
        body.shift();
        while (body.length > 0 && !body[body.length - 1].trim()) body.pop();
        if (body.length > 0 && FENCE.test(body[body.length - 1])) body.pop();
    }
    // Without an end marker, a closing fence around the whole reply lands in the last file
    else if (!ended && language !== 'markdown') {
        while (body.length > 0 && (!body[body.length - 1].trim() || FENCE.test(body[body.length - 1]))) body.pop();
    }
    return { name, language, content: body.join('\n'), isOpen: true, type: 'file' };
}

/** Changed files replace those of the same name. New ones are added at the end. */
export function mergeFiles(base: FileAsset[], changed: FileAsset[]): FileAsset[] {
    const byName = new Map(base.map(f => [f.name, f]));
    changed.forEach(f => byName.set(f.name, { ...byName.get(f.name), ...f }));
    return [...byName.values()];
}

export interface FileParser {
    push(chunk: string): void;
    /** The files that are complete so far */
    readonly files: FileAsset[];
    /** The name of the file being written */
    readonly current: string | undefined;
    /** Call once after the last chunk. `unfinished` is a file without an end marker. */
    finish(): { files: FileAsset[]; unfinished?: FileAsset };
}

export function createFileParser(): FileParser {
    let buffer = '';
    let files: FileAsset[] = [];
    let open: { name: string; lines: string[] } | undefined;

    const close = () => {
        if (!open) return;
        files = mergeFiles(files, [toFile(open.name, open.lines, true)]);
        open = undefined;
    };

    const readLine = (line: string) => {
        const start = line.match(FILE_MARKER);
        if (start) {
            close(); // A forgotten end marker
            const name = start[1].replace(/^["'`]+|["'`]+$/g, '').replace(/^(\.?\/)+/, '');
            open = { name, lines: [] };
            return;
        }
        // Text outside a file is ignored
        if (!open) return;

        const end = line.match(END_MARKER);
        if (!end) open.lines.push(line);
        else {
            if (end[1]) open.lines.push(end[1]);
            close();
        }
    };

    return {
        push(chunk) {
            // Only whole lines are read, so a marker may be split across chunks
            const lines = (buffer + chunk).split('\n');
            buffer = lines.pop()!;
            lines.forEach(line => readLine(line.replace(/\r$/, '')));
        },
        get files() {
            return files;
        },
        get current() {
            return open?.name;
        },
        finish() {
            if (buffer) readLine(buffer.replace(/\r$/, ''));
            buffer = '';
            return { files, unfinished: open && toFile(open.name, open.lines, false) };
        }
    };
}
