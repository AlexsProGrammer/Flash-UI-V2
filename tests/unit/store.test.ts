import { afterEach, describe, expect, it } from 'vitest';
import { useProjectStore } from '../../store';
import { getGeminiApiKey, loadServerConfig, storeGeminiKey } from '../../utils/validateApiKey';
import { file, getVariant, mockGemini, seedProject, variant } from './helpers';

const store = () => useProjectStore.getState();
const variants = (projectId: string) => store().projects[projectId].variants;
const content = (projectId: string) => getVariant(projectId, 'a').currentFiles[0].content;
const edit = (projectId: string, text: string) => store().updateFile(projectId, 'a', 'index.html', text);

const family = () => seedProject(
    variant('root'),
    variant('fork1', { rootId: 'root', parentId: 'root', isMain: false }),
    variant('fork2', { rootId: 'root', parentId: 'fork1', isMain: false })
);

afterEach(() => localStorage.clear());

describe('deleting', () => {
    it('makes the oldest fork the root, so the family stays reachable', () => {
        const id = family();
        store().deleteVariant(id, 'root');
        expect(variants(id).fork1).toMatchObject({ isMain: true });
        expect(variants(id).fork1.rootId).toBeUndefined();
        expect(variants(id).fork2).toMatchObject({ rootId: 'fork1', parentId: 'fork1', isMain: false });
        expect(store().projects[id].activeVariantId).toBe('fork1');
    });

    it('can be undone', () => {
        const id = family();
        store().deleteVariant(id, 'root')!();
        expect(Object.keys(variants(id))).toEqual(['root', 'fork1', 'fork2']);
        expect(variants(id).root.isMain).toBe(true);
        expect(variants(id).fork1).toMatchObject({ rootId: 'root', isMain: false });
        expect(store().projects[id].activeVariantId).toBe('root');
    });

    it('a closed project can be brought back', () => {
        const id = family();
        const undo = store().closeProject(id)!;
        expect(store().projects[id]).toBeUndefined();
        undo();
        expect(store().activeProjectId).toBe(id);
        expect(Object.keys(variants(id))).toHaveLength(3);
    });
});

describe('history', () => {
    const start = () => seedProject(variant('a', { currentFiles: [file('index.html', '1')] }));

    it('undoes a change made by hand, and redoes it', () => {
        const id = start();
        edit(id, '2');
        store().undo(id, 'a');
        expect(content(id)).toBe('1');
        store().redo(id, 'a');
        expect(content(id)).toBe('2');
    });

    it('keeps the manual change when an AI change is undone', () => {
        const id = start();
        edit(id, '2');
        store().applyEdit(id, 'a', [file('index.html', '3')], 'Change');
        store().undo(id, 'a');
        expect(content(id)).toBe('2');
        store().undo(id, 'a');
        expect(content(id)).toBe('1');
    });

    it('drops the undone steps after a new change', () => {
        const id = start();
        edit(id, '2');
        store().undo(id, 'a');
        edit(id, '3');
        store().redo(id, 'a');
        expect(content(id)).toBe('3');
    });

    it('restores an earlier step without losing anything', () => {
        const id = start();
        edit(id, '2');
        store().commitManualChanges(id, 'a');
        edit(id, '3');
        store().restoreStep(id, 'a', getVariant(id, 'a').history[0].id);
        expect(content(id)).toBe('1');
        expect(getVariant(id, 'a').history.map(s => s.files[0].content)).toEqual(['1', '2', '3', '1']);
    });
});

describe('the API key', () => {
    it('from Settings wins over the server key, also after a reload', async () => {
        mockGemini(() => new Response(JSON.stringify({ serverKey: true })));
        await loadServerConfig();
        expect(getGeminiApiKey()).toBe('proxy');
        storeGeminiKey('AQ.mine');
        store().refreshGeminiKey();
        expect(store().settings.apiKeys.gemini).toBe('AQ.mine');
        store().setApiKey('');
        expect(store().settings.apiKeys.gemini).toBe('proxy');
    });

    it('is not part of the saved data', () => {
        store().setApiKey('AQ.secret');
        const saved = useProjectStore.persist.getOptions().partialize!(store());
        expect(JSON.stringify(saved)).not.toContain('AQ.secret');
    });
});
