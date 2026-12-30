import { describe, expect, it } from 'vitest';
import { migrateModels } from '../../config/models';
import { parseImport } from '../../lib/projectSchema';

const project = (over: object = {}) => ({
    id: 'p1',
    variants: {
        a: { currentFiles: [{ name: 'index.html', content: '<p>a</p>' }] },
        b: { rootId: 'a', parentId: 'a', isMain: false }
    },
    activeVariantId: 'b',
    ...over
});

describe('importing', () => {
    it('fills in missing fields', () => {
        const [imported] = parseImport(JSON.stringify({ variants: {} }));
        expect(imported).toMatchObject({ title: 'Untitled Project', prompt: '', activeVariantId: null });
        expect(imported.cardConfigs).toHaveLength(3);
        expect(imported.globalSettings.model).toBeTruthy();
    });

    it('rejects broken JSON and wrong shapes with a reason', () => {
        expect(() => parseImport('{"title": ')).toThrow('not valid JSON');
        expect(() => parseImport('{}')).toThrow(/variants/);
        expect(() => parseImport(JSON.stringify(project({ title: 5 })))).toThrow(/title/);
    });

    it('gives every project and variant a new ID, so nothing is overwritten', () => {
        const json = JSON.stringify({ projects: [project(), project()] });
        const [first, second] = parseImport(json);
        expect(new Set(['p1', first.id, second.id]).size).toBe(3);
        const ids = [...Object.keys(first.variants), ...Object.keys(second.variants)];
        expect(new Set([...ids, 'a', 'b']).size).toBe(6);
    });

    it('keeps the links between variants', () => {
        const [imported] = parseImport(JSON.stringify(project()));
        const [root, fork] = Object.values(imported.variants);
        expect(fork).toMatchObject({ rootId: root.id, parentId: root.id });
        expect(imported.activeVariantId).toBe(fork.id);
    });

    it('does not keep designs stuck on "Generating"', () => {
        const [imported] = parseImport(JSON.stringify(project({ variants: { a: { status: 'generating' } } })));
        expect(Object.values(imported.variants)[0]).toMatchObject({ status: 'error', error: { kind: 'interrupted' } });
    });

    it('accepts projects that still have the removed settings', () => {
        const globalSettings = { provider: 'openrouter', framework: 'vue', model: 'gemini-2.5-pro' };
        const [imported] = parseImport(JSON.stringify(project({ globalSettings })));
        expect(imported.globalSettings.model).toBe('gemini-3.8-flash');
        expect(imported.globalSettings).not.toHaveProperty('provider');
        expect(imported.globalSettings).not.toHaveProperty('framework');
    });

    it('replaces retired models in the saved model list', () => {
        expect(Object.keys(migrateModels({ 'gemini-2.5-flash': 'Old', 'gemini-2.5-pro': 'Older' })))
            .toEqual(['gemini-3.5-flash-lite', 'gemini-3.8-flash']);
    });
});
