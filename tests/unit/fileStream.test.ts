import { describe, expect, it } from 'vitest';
import { createFileParser, mergeFiles } from '../../lib/ai/fileStream';
import { file, fileBlocks } from './helpers';

const REPLY = `Here you go.\n${fileBlocks({ 'index.html': '<p>\n  a\n</p>', 'styles.css': 'p {}' })}\nDone.`;

function read(chunks: string[]) {
    const parser = createFileParser();
    chunks.forEach(chunk => parser.push(chunk));
    return parser.finish();
}

const contents = (files: { name: string; content: string }[]) =>
    Object.fromEntries(files.map(f => [f.name, f.content]));

const EXPECTED = { 'index.html': '<p>\n  a\n</p>', 'styles.css': 'p {}' };

describe('the file parser', () => {
    it('reads the files and ignores text around them', () => {
        expect(contents(read([REPLY]).files)).toEqual(EXPECTED);
    });

    it('reads a reply that arrives one character at a time', () => {
        expect(contents(read([...REPLY]).files)).toEqual(EXPECTED);
    });

    it('reads markers that are split between chunks, and Windows line breaks', () => {
        const text = REPLY.replace(/\n/g, '\r\n');
        for (const at of [3, text.indexOf('<<<END') + 2, text.indexOf('<<<FILE styles') + 9]) {
            expect(contents(read([text.slice(0, at), text.slice(at)]).files)).toEqual(EXPECTED);
        }
    });

    it('reports a file without an end marker as unfinished', () => {
        const { files, unfinished } = read(['<<<FILE index.html>>>\n<p>a</p>\n<<<END>>>\n<<<FILE script.js>>>\nlet a =']);
        expect(files.map(f => f.name)).toEqual(['index.html']);
        expect(unfinished).toMatchObject({ name: 'script.js', content: 'let a =' });
    });

    it('closes a file when the next one starts without an end marker', () => {
        const { files } = read(['<<<FILE a.css>>>\na {}\n<<<FILE b.css>>>\nb {}\n<<<END>>>']);
        expect(contents(files)).toEqual({ 'a.css': 'a {}', 'b.css': 'b {}' });
    });

    it('removes code fences around a file', () => {
        const { files } = read(['<<<FILE styles.css>>>\n```css\np {}\n```\n<<<END>>>']);
        expect(files[0].content).toBe('p {}');
    });

    it('removes the fence that closes a reply without an end marker', () => {
        expect(read(['<<<FILE styles.css>>>\np {}\n```\n']).unfinished?.content).toBe('p {}');
    });

    it('merges changed files and keeps the others', () => {
        const merged = mergeFiles([file('index.html', '1'), file('styles.css', '2')], [file('styles.css', '3')]);
        expect(contents(merged)).toEqual({ 'index.html': '1', 'styles.css': '3' });
    });
});
