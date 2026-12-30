/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

export const MAX_IMAGES = 5;
const MAX_SIDE = 1600;

/** Scales an upload down and returns it as a JPEG or, if it has transparency, a PNG data URL. */
export async function prepareImage(file: File): Promise<string> {
    const url = URL.createObjectURL(file);
    try {
        const img = new Image();
        img.src = url;
        await img.decode();

        const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas is not available');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        return hasTransparency(ctx, file.type)
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', 0.9);
    } finally {
        URL.revokeObjectURL(url);
    }
}

function hasTransparency(ctx: CanvasRenderingContext2D, type: string): boolean {
    if (type === 'image/jpeg') return false;
    const { data } = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 255) return true;
    }
    return false;
}

/** Turns a data URL into a request part with its own MIME type. */
export function toInlineData(dataUrl: string) {
    const match = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl);
    if (!match) throw new Error('Unsupported image data');
    return { inlineData: { mimeType: match[1], data: match[2] } };
}
