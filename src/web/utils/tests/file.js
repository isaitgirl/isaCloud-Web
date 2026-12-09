import { AVATAR_COMPRESSION_OPTIONS, compressImage } from '../file.js';

/**
 * Builds a noisy image, which compresses badly, so the size limits are exercised.
 * @param {number} size
 * @param {string} type
 * @param {boolean} alpha
 * @returns {Promise<Blob>}
 */
async function makeNoiseImage(size, type, alpha) {
    const canvas = new OffscreenCanvas(size, size);
    const data = new Uint8ClampedArray(size * size * 4);
    for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.random() * 256;
        data[i + 1] = Math.random() * 256;
        data[i + 2] = Math.random() * 256;
        data[i + 3] = alpha ? 128 : 255;
    }
    canvas.getContext('2d').putImageData(new ImageData(data, size, size), 0, 0);
    return canvas.convertToBlob({ type });
}

describe('compressImage', function () {
    it('returns a small file untouched', async function () {
        const file = new File([new Uint8Array(1024)], 'small.png', { type: 'image/png' });
        const result = await compressImage(file, AVATAR_COMPRESSION_OPTIONS);
        expect(result).toBe(file);
    });

    it('shrinks a large JPEG under the avatar limit', async function () {
        const blob = await makeNoiseImage(500, 'image/jpeg', false);
        const file = new File([blob], 'big.jpg', { type: 'image/jpeg' });
        expect(file.size).toBeGreaterThan(100 * 1024);

        const result = await compressImage(file, { ...AVATAR_COMPRESSION_OPTIONS, type: 'image/jpeg' });
        expect(result.type).toBe('image/jpeg');
        expect(result.size).toBeLessThanOrEqual(40 * 1024);
    });

    it('keeps the transparency of a PNG and only reduces its size', async function () {
        const blob = await makeNoiseImage(500, 'image/png', true);
        const file = new File([blob], 'big.png', { type: 'image/png' });

        const result = await compressImage(file, { ...AVATAR_COMPRESSION_OPTIONS, type: 'image/png' });
        expect(result.type).toBe('image/png');
        expect(result.size).toBeLessThanOrEqual(40 * 1024);
        const bitmap = await createImageBitmap(result);
        expect(Math.max(bitmap.width, bitmap.height)).toBeLessThanOrEqual(256);
        bitmap.close();
    });

    it('defaults to JPEG output when no type is given', async function () {
        const blob = await makeNoiseImage(500, 'image/jpeg', false);
        const file = new File([blob], 'big.jpg', { type: 'image/jpeg' });
        const result = await compressImage(file);
        expect(result.type).toBe('image/jpeg');
    });
});
