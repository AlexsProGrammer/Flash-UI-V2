import { afterEach, describe, expect, it, vi } from 'vitest';
import { cancelVariant, retryVariant, startNewVariant, startRevision } from '../../lib/ai/jobs';
import { useProjectStore } from '../../store';
import {
    PAGE, SPEC, errorReply, fileBlocks, getVariant, mockGemini, seedProject, streamReply, variant
} from './helpers';

const store = () => useProjectStore.getState();
const revise = (projectId: string) => startRevision(projectId, 'a', { instruction: 'Bolder', description: 'Bolder' });
const NEW_PAGE = PAGE.replace('Hello', 'Changed');

function setup() {
    store().setApiKey('AQ.test');
    const settings = { ...variant('a').settings, model: 'gemini-3.5-flash-lite' };
    return seedProject(variant('a', { settings }));
}

afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
});

describe('requests', () => {
    it('use the model of the design for changes', async () => {
        const id = setup();
        const fetch = mockGemini(() => streamReply(fileBlocks({ 'index.html': NEW_PAGE })));
        expect(await revise(id)).toBe(true);
        expect(String(fetch.mock.calls[0][0])).toContain('/models/gemini-3.5-flash-lite:');
        expect(getVariant(id, 'a').currentFiles[0].content).toBe(NEW_PAGE);
    });

    it('keep the working design after a failed change', async () => {
        const id = setup();
        mockGemini(() => streamReply('no files here'));
        expect(await revise(id)).toBe(false);
        expect(getVariant(id, 'a')).toMatchObject({ status: 'error', error: { kind: 'invalid' } });
        expect(getVariant(id, 'a').currentFiles[0].content).toBe(PAGE);
    });

    it('are repeated after a rate limit', async () => {
        const id = setup();
        const details = [{ retryDelay: '0.01s' }];
        let calls = 0;
        mockGemini(() => ++calls === 1
            ? errorReply(429, 'Slow down', details)
            : streamReply(fileBlocks({ 'index.html': NEW_PAGE })));
        expect(await revise(id)).toBe(true);
        expect(calls).toBe(2);
    });

    it('can be cancelled', async () => {
        const id = setup();
        let aborted = false;
        const fetch = mockGemini((_url, init) => new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
                aborted = true;
                reject(new DOMException('Aborted', 'AbortError'));
            });
        }));
        const result = revise(id);
        await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
        cancelVariant(id, 'a');
        expect(await result).toBe(false);
        expect(aborted).toBe(true);
        expect(getVariant(id, 'a')).toMatchObject({ status: 'idle' });
        expect(getVariant(id, 'a').currentFiles[0].content).toBe(PAGE);
    });

    it('can be retried after a failure', async () => {
        const id = setup();
        mockGemini(() => errorReply(404));
        await startNewVariant(id, { styleDirective: '', styleSpec: SPEC });
        const added = Object.keys(store().projects[id].variants)[1];
        expect(getVariant(id, added)).toMatchObject({ status: 'error', error: { kind: 'model' } });

        mockGemini(() => streamReply(fileBlocks({ 'index.html': NEW_PAGE })));
        await retryVariant(id, added);
        expect(getVariant(id, added)).toMatchObject({ status: 'idle' });
        expect(getVariant(id, added).currentFiles[0].content).toBe(NEW_PAGE);
    });
});
