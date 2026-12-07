import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const { sizzle, u } = converse.env;

describe('A Chat Message', function () {
    it(
        'will render images served from an extensionless URL with an image content-type',
        mock.initConverse(converse, ['chatBoxesFetched'], { fetch_url_headers: true }, async function (_converse) {
            const message = 'http://foo.bar/image-stream';
            const original_fetch = window.fetch.bind(window);
            spyOn(window, 'fetch').and.callFake(async (url, options) => {
                if (String(url) !== message) return original_fetch(url, options);
                return new Response('', {
                    status: 200,
                    headers: { 'Content-Type': 'image/png' },
                });
            });

            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const view = _converse.chatboxviews.get(contact_jid);
            await mock.sendMessage(_converse, view, message);
            await u.waitUntil(() => view.querySelectorAll('.chat-content .chat-image').length, 1000);
            const msg = sizzle('.chat-content .chat-msg:last .chat-msg__text').pop();
            expect(msg.querySelector('img.chat-image').getAttribute('src')).toEqual(message);
        }),
    );

    it(
        'will render images from their URLs',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current');
            const base_url = `${window.origin}/base`;
            let message = base_url + '/logo/conversejs-filled.svg';
            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const view = _converse.chatboxviews.get(contact_jid);
            spyOn(view.model, 'sendMessage').and.callThrough();
            await mock.sendMessage(_converse, view, message);
            await u.waitUntil(() => view.querySelectorAll('.chat-content .chat-image').length, 2000);
            expect(view.model.sendMessage).toHaveBeenCalled();
            let msg = sizzle('.chat-content .chat-msg:last .chat-msg__text').pop();
            expect(msg.innerHTML.replace(/<!-.*?->/g, '').trim()).toEqual(
                `<a class="chat-image__link" target="_blank" rel="noopener" href="${base_url}/logo/conversejs-filled.svg">` +
                    `<img class="chat-image img-thumbnail" loading="lazy" src="${base_url}/logo/conversejs-filled.svg">` +
                    `</a>`,
            );

            message += '?param1=val1&param2=val2';
            await mock.sendMessage(_converse, view, message);
            await u.waitUntil(() => view.querySelectorAll('.chat-content .chat-image').length === 2, 2000);
            expect(view.model.sendMessage).toHaveBeenCalled();
            msg = sizzle('.chat-content .chat-msg:last .chat-msg__text').pop();
            expect(msg.innerHTML.replace(/<!-.*?->/g, '').trim()).toEqual(
                `<a class="chat-image__link" target="_blank" rel="noopener" href="${base_url}/logo/conversejs-filled.svg?param1=val1&amp;param2=val2">` +
                    `<img class="chat-image img-thumbnail" loading="lazy" src="${message.replace(/&/g, '&amp;')}">` +
                    `</a>`,
            );

            // Test now with two images in one message
            message += ' hello world ' + base_url + '/logo/conversejs-filled.svg';
            await mock.sendMessage(_converse, view, message);
            await u.waitUntil(() => view.querySelectorAll('.chat-content .chat-image').length === 4, 2000);
            expect(view.model.sendMessage).toHaveBeenCalled();
            msg = sizzle('.chat-content .chat-msg:last .chat-msg__text').pop();
            expect(msg.textContent.trim()).toEqual('hello world');
            expect(msg.querySelectorAll('img.chat-image').length).toEqual(2);

            // Configured image URLs are rendered
            _converse.api.settings.set('image_urls_regex', /^https?:\/\/(?:www.)?(?:imgur\.com\/\w{7})\/?$/i);
            message = 'https://imgur.com/oxymPax';
            await mock.sendMessage(_converse, view, message);
            await u.waitUntil(() => view.querySelectorAll('.chat-content .chat-image').length === 5, 2000);
            expect(view.querySelectorAll('.chat-content .chat-image').length).toBe(5);

            // Check that the Imgur URL gets a .png attached to make it render
            await u.waitUntil(
                () => Array.from(view.querySelectorAll('.chat-content .chat-image')).pop().src.endsWith('png'),
                2000,
            );
        }),
    );

    it(
        'will not render images if render_media is false',
        mock.initConverse(converse, ['chatBoxesFetched'], { 'render_media': false }, async function (_converse) {
            await mock.waitForRoster(_converse, 'current');
            const base_url = 'https://conversejs.org';
            const message = base_url + '/logo/conversejs-filled.svg';

            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const view = _converse.chatboxviews.get(contact_jid);
            await mock.sendMessage(_converse, view, message);
            const sel = '.chat-content .chat-msg:last .chat-msg__text';
            await u.waitUntil(
                () =>
                    sizzle(sel)
                        .pop()
                        .innerHTML.replace(/<!-.*?->/g, '')
                        .trim() === message,
            );
            expect(true).toBe(true);
        }),
    );

    it(
        'will automatically render images from approved URLs only',
        mock.initConverse(
            converse,
            ['chatBoxesFetched'],
            { 'render_media': ['imgur.com'] },
            async function (_converse) {
                await mock.waitForRoster(_converse, 'current');
                const base_url = 'https://conversejs.org';
                let message = 'https://imgur.com/oxymPax.png';
                const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
                await mock.openChatBoxFor(_converse, contact_jid);
                const view = _converse.chatboxviews.get(contact_jid);
                spyOn(view.model, 'sendMessage').and.callThrough();
                await mock.sendMessage(_converse, view, message);
                await u.waitUntil(() => view.querySelectorAll('.chat-content .chat-msg').length === 1);

                message = base_url + '/logo/conversejs-filled.svg';
                await mock.sendMessage(_converse, view, message);
                await u.waitUntil(() => view.querySelectorAll('.chat-content .chat-msg').length === 2, 2000);
                await u.waitUntil(() => view.querySelectorAll('.chat-content .chat-image').length === 1, 2000);
                expect(view.querySelectorAll('.chat-content .chat-image').length).toBe(1);
            },
        ),
    );

    it(
        'will automatically update its rendering of media and the message actions when settings change',
        mock.initConverse(
            converse,
            ['chatBoxesFetched'],
            { 'render_media': ['conversejs.org'] },
            async function (_converse) {
                const { api } = _converse;
                await mock.waitForRoster(_converse, 'current');
                const message = 'https://conversejs.org/logo/conversejs-filled-192.svg';
                const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
                await mock.openChatBoxFor(_converse, contact_jid);
                const view = _converse.chatboxviews.get(contact_jid);
                spyOn(view.model, 'sendMessage').and.callThrough();
                await mock.sendMessage(_converse, view, message);
                await u.waitUntil(() => view.querySelectorAll('.chat-content .chat-msg').length === 1);

                const actions_el = view.querySelector('converse-message-actions');
                await u.waitUntil(() => actions_el.textContent.includes('Hide media'));

                actions_el.querySelector('.chat-msg__action-hide-previews').click();
                await u.waitUntil(() => !view.querySelector('converse-chat-message-body img'));
                await u.waitUntil(() => actions_el.textContent.includes('Show media'));

                actions_el.querySelector('.chat-msg__action-hide-previews').click();
                await u.waitUntil(() => actions_el.textContent.includes('Hide media'));

                api.settings.set('render_media', false);
                await u.waitUntil(() => actions_el.textContent.includes('Show media'));
                await u.waitUntil(() => !view.querySelector('converse-chat-message-body img'));

                actions_el.querySelector('.chat-msg__action-hide-previews').click();
                await u.waitUntil(() => actions_el.textContent.includes('Hide media'));

                api.settings.set('render_media', ['conversejs.org']);
                await u.waitUntil(() => actions_el.textContent.includes('Hide media'));
                await u.waitUntil(() => view.querySelector('converse-chat-message-body img'));

                api.settings.set('render_media', ['imgur.com']);
                await u.waitUntil(() => actions_el.textContent.includes('Show media'));
                await u.waitUntil(() => !view.querySelector('converse-chat-message-body img'));

                api.settings.set('allowed_image_domains', ['imgur.com']);
                await u.waitUntil(() => !actions_el.textContent.includes('Show media'));
                expect(actions_el.textContent.includes('Hide media')).toBe(false);

                api.settings.set('render_media', ['conversejs.org']);
                return new Promise((resolve) =>
                    setTimeout(() => {
                        expect(actions_el.textContent.includes('Hide media')).toBe(false);
                        expect(actions_el.textContent.includes('Show media')).toBe(false);
                        expect(view.querySelector('converse-chat-message-body img')).toBe(null);
                        resolve();
                    }, 500),
                );
            },
        ),
    );

    it(
        'will fall back to rendering images as URLs',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current');
            const base_url = 'https://conversejs.org';
            const message = base_url + '/logo/non-existing.svg';
            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const view = _converse.chatboxviews.get(contact_jid);
            spyOn(view.model, 'sendMessage').and.callThrough();
            await mock.sendMessage(_converse, view, message);
            await u.waitUntil(() => view.querySelectorAll('.chat-content .chat-image').length, 2000);
            expect(view.model.sendMessage).toHaveBeenCalled();
            const msg = sizzle('.chat-content .chat-msg:last .chat-msg__text').pop();
            await u.waitUntil(
                () =>
                    msg.innerHTML.replace(/<!-.*?->/g, '').trim() ==
                    `<a target="_blank" rel="noopener" href="https://conversejs.org/logo/non-existing.svg">https://conversejs.org/logo/non-existing.svg</a>`,
                2000,
            );
        }),
    );

    it(
        'will fall back to rendering URLs that match image_urls_regex as URLs',
        mock.initConverse(
            converse,
            ['rosterGroupsFetched', 'chatBoxesFetched'],
            {
                'render_media': true,
                'image_urls_regex': /^https?:\/\/(www.)?(pbs\.twimg\.com\/)/i,
            },
            async function (_converse) {
                await mock.waitForRoster(_converse, 'current');
                const message = 'https://pbs.twimg.com/media/string?format=jpg&name=small';
                const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
                await mock.openChatBoxFor(_converse, contact_jid);
                const view = _converse.chatboxviews.get(contact_jid);
                spyOn(view.model, 'sendMessage').and.callThrough();
                await mock.sendMessage(_converse, view, message);
                expect(view.model.sendMessage).toHaveBeenCalled();
                await u.waitUntil(() => view.querySelector('.chat-content .chat-msg'), 5000);
                const msg = view.querySelector('.chat-content .chat-msg .chat-msg__text');
                await u.waitUntil(
                    () =>
                        msg.innerHTML.replace(/<!-.*?->/g, '').trim() ==
                        `<a target="_blank" rel="noopener" href="https://pbs.twimg.com/media/string?format=jpg&amp;name=small">https://pbs.twimg.com/media/string?format=jpg&amp;name=small</a>`,
                    5000,
                );
            },
        ),
    );

    it(
        'will respect a changed allowed_image_domains setting when re-rendered',
        mock.initConverse(converse, ['chatBoxesFetched'], { 'render_media': true }, async function (_converse) {
            const { api } = _converse;
            await mock.waitForRoster(_converse, 'current');
            const message = 'https://imgur.com/oxymPax.png';
            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const view = _converse.chatboxviews.get(contact_jid);
            await mock.sendMessage(_converse, view, message);
            await u.waitUntil(() => view.querySelectorAll('converse-chat-message-body .chat-image').length === 1);
            expect(view.querySelector('.chat-msg__action-hide-previews')).not.toBe(null);

            api.settings.set('allowed_image_domains', []);

            await u.waitUntil(() => view.querySelector('converse-chat-message-body .chat-image') === null);
            expect(view.querySelector('.chat-msg__action-hide-previews')).toBe(null);

            api.settings.set('allowed_image_domains', null);
            await u.waitUntil(() => view.querySelector('converse-chat-message-body .chat-image'));
            expect(view.querySelector('.chat-msg__action-hide-previews')).not.toBe(null);
        }),
    );

    it(
        'will allow the user to toggle visibility of rendered images',
        mock.initConverse(converse, ['chatBoxesFetched'], { 'render_media': true }, async function (_converse) {
            await mock.waitForRoster(_converse, 'current');
            // let message = "https://i.imgur.com/Py9ifJE.mp4";
            const base_url = 'https://conversejs.org';
            const message = base_url + '/logo/conversejs-filled.svg';

            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const view = _converse.chatboxviews.get(contact_jid);
            await mock.sendMessage(_converse, view, message);

            const sel = '.chat-content .chat-msg:last .chat-msg__text';
            await u.waitUntil(
                () =>
                    sizzle(sel)
                        .pop()
                        .innerHTML.replace(/<!-.*?->/g, '')
                        .trim() === message,
            );

            const actions_el = view.querySelector('converse-message-actions');
            await u.waitUntil(() => actions_el.textContent.includes('Hide media'));
            await u.waitUntil(() => view.querySelector('converse-chat-message-body img'));

            actions_el.querySelector('.chat-msg__action-hide-previews').click();
            await u.waitUntil(() => actions_el.textContent.includes('Show media'));
            await u.waitUntil(() => !view.querySelector('converse-chat-message-body img'));

            expect(
                view
                    .querySelector('converse-chat-message-body')
                    .innerHTML.replace(/<!-.*?->/g, '')
                    .trim(),
            ).toBe(`<a target="_blank" rel="noopener" href="${message}">${message}</a>`);
        }),
    );

    it(
        'retries a cross-origin image in CORS mode before falling back to a link',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current');
            // A server may send `Cross-Origin-Resource-Policy: same-site`, which
            // blocks the plain <img> while its CORS headers allow the same file.
            const message = 'https://elsewhere.example/logo/conversejs-filled.svg';
            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const view = _converse.chatboxviews.get(contact_jid);
            await mock.sendMessage(_converse, view, message);

            const sel = '.chat-content .chat-msg:last img.chat-image';
            const first = await u.waitUntil(() => sizzle(sel, view).pop());
            expect(first.hasAttribute('crossorigin')).toBe(false);

            first.dispatchEvent(new Event('error'));
            const retried = await u.waitUntil(() => {
                const img = sizzle(sel, view).pop();
                return img?.getAttribute('crossorigin') === 'anonymous' ? img : null;
            });
            expect(retried.getAttribute('src')).toBe(message);

            // The attempt that worked is kept when the body re-renders, so a
            // reaction or a settings change doesn't turn the image back into a URL.
            retried.dispatchEvent(new Event('load'));
            const body = sizzle('.chat-content .chat-msg:last converse-chat-message-body', view).pop();
            body.requestUpdate();
            await body.updateComplete;
            // The body draws the text until the media templates are ready, so
            // wait for the image itself.
            const rerendered = await u.waitUntil(() => sizzle(sel, view).pop());
            expect(rerendered.getAttribute('crossorigin')).toBe('anonymous');

            // When every attempt fails, the URL is shown as a link
            sizzle(sel, view).pop().dispatchEvent(new Event('error'));
            const link = await u.waitUntil(() => {
                const a = sizzle('.chat-content .chat-msg:last .chat-msg__text a', view).pop();
                return a && !a.classList.contains('chat-image__link') ? a : null;
            });
            expect(link.getAttribute('href')).toBe(message);
            expect(sizzle(sel, view).length).toBe(0);
        }),
    );
});
