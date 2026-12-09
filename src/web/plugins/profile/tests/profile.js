import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const u = converse.env.utils;

describe('The Controlbox', function () {
    describe('The user profile', function () {
        it(
            "shows the user's configured nickname",
            mock.initConverse(
                converse,
                [],
                { blacklisted_plugins: ['converse-vcard'], nickname: 'nicky' },
                async function (_converse) {
                    mock.openControlBox(_converse);
                    const el = await u.waitUntil(() => document.querySelector('converse-user-profile .username'));
                    // The JID goes under the nickname.
                    const jid_el = el.querySelector('.username__jid');
                    expect(jid_el.textContent.trim()).toBe(_converse.session.get('bare_jid'));
                    expect(el.textContent.replace(jid_el.textContent, '').trim()).toBe('nicky');
                },
            ),
        );
    });
});

describe('The profile avatar upload', function () {
    it(
        'compresses a large avatar before saving it in the vCard',
        mock.initConverse(converse, [], {}, async function (_converse) {
            const canvas = new OffscreenCanvas(1200, 1200);
            const pixels = new Uint8ClampedArray(1200 * 1200 * 4);
            for (let i = 0; i < pixels.length; i += 4) {
                pixels[i] = Math.random() * 256;
                pixels[i + 1] = Math.random() * 256;
                pixels[i + 2] = Math.random() * 256;
                pixels[i + 3] = 255;
            }
            canvas.getContext('2d').putImageData(new ImageData(pixels, 1200, 1200), 0, 0);
            const blob = await canvas.convertToBlob({ type: 'image/jpeg' });
            const image_file = new File([blob], 'me.jpg', { type: 'image/jpeg' });
            expect(image_file.size).toBeGreaterThan(100 * 1024);

            const form = document.createElement('form');
            const input = document.createElement('input');
            input.type = 'file';
            input.name = 'avatar_image';
            const dataTransfer = new DataTransfer();
            dataTransfer.items.add(image_file);
            input.files = dataTransfer.files;
            form.appendChild(input);

            let saved;
            const fake_modal = {
                _submitting: false,
                setVCard: async (data) => {
                    saved = data;
                    return false;
                },
                close() {},
            };
            const Modal = customElements.get('converse-profile-modal');
            await Modal.prototype.onProfileFormSubmitted.call(fake_modal, {
                preventDefault() {},
                target: form,
            });
            await u.waitUntil(() => saved);

            expect(saved.image_type).toBe('image/jpeg');
            expect(saved.image.length).toBeLessThan(64 * 1024);
        }),
    );
});
