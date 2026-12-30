import { afterEach, describe, expect, it, vi } from 'vitest';
import { toAiError } from '../../lib/ai/errors';
import { aiService } from '../../lib/ai/service';
import { DEFAULT_GEN_SETTINGS } from '../../lib/projectDefaults';
import { PAGE, errorReply, fileBlocks, mockGemini, streamReply } from './helpers';

afterEach(() => vi.unstubAllGlobals());

/** Generates against a fixed reply and returns the error. */
async function failure(reply: () => Response) {
    mockGemini(reply);
    const error = await aiService.generateCode('x', DEFAULT_GEN_SETTINGS, 'AQ.test').then(
        () => { throw new Error('The request did not fail'); },
        (e: unknown) => e
    );
    return toAiError(error);
}

describe('error messages', () => {
    it.each([
        [400, 'API key not valid. Please pass a valid API key.', 'key'],
        [401, 'Unauthorized', 'key'],
        [403, 'Permission denied', 'key'],
        [404, 'No such model', 'model'],
        [429, 'Quota exceeded', 'rate'],
        [503, 'The model is overloaded', 'busy'],
        [400, 'Bad request', 'unknown']
    ])('HTTP %i "%s" is a %s error', async (status, message, kind) => {
        expect((await failure(() => errorReply(status, message))).kind).toBe(kind);
    });

    it('takes the wait time from the reply', async () => {
        const details = [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '7s' }];
        expect((await failure(() => errorReply(429, 'Slow down', details))).retryAfter).toBe(7000);
    });

    it('reports a cut-off reply, and keeps its finished files', async () => {
        const text = `${fileBlocks({ 'index.html': PAGE })}\n<<<FILE styles.css>>>\nbody {`;
        const error = await failure(() => streamReply(text, 'MAX_TOKENS'));
        expect(error.kind).toBe('cut-off');
        expect(error.files?.map(f => f.name)).toEqual(['index.html']);
    });

    it('treats a connection that ends early as cut off', async () => {
        expect((await failure(() => streamReply('<<<FILE index.html>>>\n<p>', null))).kind).toBe('cut-off');
    });

    it.each(['', 'Sorry, I can\'t help with that.', fileBlocks({ 'styles.css': 'p {}' })])(
        'does not count a reply without a page as success: %j',
        async text => {
            expect((await failure(() => streamReply(text))).kind).toBe('invalid');
        }
    );

    it('reports a refused request', async () => {
        expect((await failure(() => streamReply('', 'SAFETY'))).kind).toBe('blocked');
    });

    it('reports a missing connection', async () => {
        expect(toAiError(new TypeError('Failed to fetch')).kind).toBe('network');
    });
});

describe('keys and images', () => {
    it('accepts a key that does not start with "AIza"', async () => {
        const fetch = mockGemini(() => new Response(JSON.stringify({
            models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }]
        })));
        const result = await aiService.testKey('AQ.new-style-key');
        expect(result.status).toBe('valid');
        expect(fetch.mock.calls[0][1]?.headers).toMatchObject({ 'x-goog-api-key': 'AQ.new-style-key' });
    });

    it('sends every image with its own type', async () => {
        const fetch = mockGemini(() => streamReply(fileBlocks({ 'index.html': PAGE })));
        await aiService.generateCode('x', DEFAULT_GEN_SETTINGS, 'AQ.test', {
            images: ['data:image/jpeg;base64,AA==', 'data:image/webp;base64,AA==']
        });
        const body = String(fetch.mock.calls[0][1]?.body);
        expect(body).toContain('image/jpeg');
        expect(body).toContain('image/webp');
        expect(body).not.toContain('image/png');
    });
});
