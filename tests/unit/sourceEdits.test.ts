import { describe, expect, it } from 'vitest';
import {
    applyElementChange, duplicateElement, removeElement, setAttribute, setStyles, setText
} from '../../lib/editor/sourceEdits';
import { buildPreview } from '../../lib/preview/buildPreview';
import { ELEMENT_ID } from '../../lib/preview/elements';
import type { FileAsset } from '../../types';
import { file } from './helpers';

// 0: h1, 1: p.card, 2: p.card, 3: img
const files = [
    file('index.html', '<!DOCTYPE html>\n<html><head></head><body>\n  <h1 id="title">Hi</h1>\n  <p class="card">One</p>\n  <p class="card">Two</p>\n  <img src="a.png">\n</body></html>'),
    file('styles.css', 'p { margin: 0; }')
];

const source = (changed: FileAsset[], name = 'index.html') => changed.find(f => f.name === name)!.content;

describe('element edits', () => {
    it('change the text of one element', () => {
        expect(source(setText(files, '1', 'New'))).toContain('<p class="card">New</p>');
        expect(source(setText(files, '1', 'New'))).toContain('<p class="card">Two</p>');
    });

    it('write a style on one element', () => {
        const next = setStyles(files, '1', { color: 'red' }, { type: 'one' });
        expect(source(next)).toContain('<p class="card" style="color: red;">One</p>');
        expect(source(next, 'styles.css')).toBe(source(files, 'styles.css'));
    });

    it('write a rule for all similar elements', () => {
        const next = setStyles(files, '1', { color: 'red' }, { type: 'similar', className: 'card' });
        expect(source(next, 'styles.css')).toContain('.card.card.card {\n  color: red;\n}');
        expect(source(next)).toContain('href="styles.css"');
    });

    it('remove and duplicate an element', () => {
        expect(source(removeElement(files, '1'))).not.toContain('One');
        const { files: copied, id } = duplicateElement(files, '0');
        expect(id).toBe('1');
        expect(source(copied).match(/<h1/g)).toHaveLength(2);
        // IDs stay unique
        expect(source(copied).match(/id="title"/g)).toHaveLength(1);
    });

    it('drop `srcset` with a new image address', () => {
        expect(source(setAttribute(files, '3', 'src', 'b.png'))).toContain('<img src="b.png">');
    });

    it('take over the reply of the AI, if it is one element', () => {
        const change = { html: `<p class="card" ${ELEMENT_ID}="1">AI</p>`, css: 'p { color: blue; }' };
        const next = applyElementChange(files, '1', change)!;
        expect(source(next)).toContain('AI');
        // The rule would have hit the other paragraph too, so it is limited
        expect(source(next, 'styles.css')).toMatch(/p:where\(\.fui-\w+, \.fui-\w+ \*\)/);
        expect(applyElementChange(files, '1', { html: '<p></p><p></p>', css: '' })).toBeNull();
    });

    it('never write element IDs into the files', () => {
        // The preview is built first, as in the app
        buildPreview(files);
        let next = setText(files, '1', 'New');
        next = setStyles(next, '0', { color: 'red' }, { type: 'one' });
        next = removeElement(next, '2');
        next = duplicateElement(next, '1').files;
        next = applyElementChange(next, '0', { html: `<h1 ${ELEMENT_ID}="0">x</h1>`, css: '' })!;
        next.forEach(f => expect(f.content).not.toContain(ELEMENT_ID));
    });

    it('leave the files alone if there is nothing to change', () => {
        expect(setText(files, '99', 'x')).toBe(files);
        expect(setText(files, '1', 'One')).toBe(files);
    });
});
