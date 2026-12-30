import { describe, expect, it } from 'vitest';
import { prepareImage } from '../../lib/ai/images';

async function image(width: number, height: number, type: string, fill?: string): Promise<File> {
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width, height });
    const context = canvas.getContext('2d')!;
    if (fill) {
        context.fillStyle = fill;
        context.fillRect(0, 0, width, height);
    }
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), type));
    return new File([blob], 'upload', { type });
}

describe('uploaded images', () => {
    it('are scaled down to 1,600 px', async () => {
        const result = new Image();
        result.src = await prepareImage(await image(3200, 800, 'image/jpeg', 'red'));
        await result.decode();
        expect([result.naturalWidth, result.naturalHeight]).toEqual([1600, 400]);
    });

    it('become a JPEG, or a PNG if they are transparent', async () => {
        expect(await prepareImage(await image(10, 10, 'image/png', 'red'))).toMatch(/^data:image\/jpeg;/);
        expect(await prepareImage(await image(10, 10, 'image/png'))).toMatch(/^data:image\/png;/);
    });
});
