import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const { u } = converse.env;

/**
 * @param {KeyboardEventInit} init
 */
function pressKeys(init) {
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
}

/**
 * @param {EventTarget} target
 * @param {KeyboardEventInit} init
 */
function pressKeysOn(target, init) {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
}

const nextUnread = () => pressKeys({ key: 'ArrowDown', altKey: true, shiftKey: true });
const previousUnread = () => pressKeys({ key: 'ArrowUp', altKey: true, shiftKey: true });
// Option+Shift+C produces a composed character on macOS; only the physical
// key identifies the shortcut.
const focusComposer = () => pressKeys({ key: 'Ç', code: 'KeyC', altKey: true, shiftKey: true });

/**
 * Opens a chat with mercutio and two hidden chats with unread messages, in
 * that order.
 * @param {import('@converse/headless').ConversePrivateGlobal} _converse
 */
async function openChatsWithUnreadMessages(_converse) {
    await mock.waitForRoster(_converse, 'current');
    await mock.openChatBoxFor(_converse, 'mercutio@montague.lit');
    const chatboxes = [];
    for (const name of mock.cur_names.slice(1, 3)) {
        const jid = name.replace(/ /g, '.').toLowerCase() + '@montague.lit';
        const chatbox = await _converse.api.chats.get(jid, {}, true);
        chatbox.save({ hidden: true, num_unread: 1 });
        chatboxes.push(chatbox);
    }
    return chatboxes;
}

const liveRegionText = () => document.getElementById('converse-live-region')?.textContent ?? '';

describe('The Chat app keyboard shortcuts', function () {
    it(
        'open the next chat with unread messages with Alt+Shift+Down',
        mock.initConverse(converse, [], {}, async (_converse) => {
            const [first, second] = await openChatsWithUnreadMessages(_converse);
            nextUnread();
            await u.waitUntil(() => !first.get('hidden'));
            expect(second.get('hidden')).toBe(true);
        }),
    );

    it(
        'open the previous chat with unread messages with Alt+Shift+Up',
        mock.initConverse(converse, [], {}, async (_converse) => {
            const [first, second] = await openChatsWithUnreadMessages(_converse);
            previousUnread();
            await u.waitUntil(() => !second.get('hidden'));
            expect(first.get('hidden')).toBe(true);
        }),
    );

    it(
        'announce when there are no chats with unread messages',
        mock.initConverse(converse, [], {}, async (_converse) => {
            await mock.waitForRoster(_converse, 'current');
            await mock.openChatBoxFor(_converse, 'mercutio@montague.lit');
            nextUnread();
            await u.waitUntil(() => liveRegionText() === 'No chats with unread messages');

            const region = document.getElementById('converse-live-region');
            expect(region.parentElement.matches('converse-root')).toBe(true);
            expect(region.classList.contains('visually-hidden')).toBe(true);
        }),
    );

    it(
        'focuses the composer of the active chat with Alt+Shift+C, even without auto_focus',
        mock.initConverse(converse, [], { auto_focus: false }, async (_converse) => {
            await mock.waitForRoster(_converse, 'current');
            const view = await mock.openChatBoxFor(_converse, 'mercutio@montague.lit');
            const form = await u.waitUntil(() => view.getBottomPanel()?.querySelector('converse-message-form'));
            const message_form = /** @type {any} */ (form);
            // The editor is created lazily, on the first focus.
            expect(message_form._handle).toBeNull();
            expect(form.contains(document.activeElement)).toBe(false);

            focusComposer();
            const handle = await u.waitUntil(() => message_form._handle);
            // Focusing the plain host is not enough: the caret belongs to the
            // Lexical root, which is created after it.
            await u.waitUntil(() => document.activeElement === handle.editor.getRootElement());
        }),
    );

    it(
        'keeps the focus when WebKit drops it while the lazy editor loads',
        mock.initConverse(converse, [], { auto_focus: false }, async (_converse) => {
            await mock.waitForRoster(_converse, 'current');
            const view = await mock.openChatBoxFor(_converse, 'mercutio@montague.lit');
            const form = /** @type {any} */ (
                await u.waitUntil(() => view.getBottomPanel()?.querySelector('converse-message-form'))
            );
            expect(form._handle).toBeNull();

            // Focusing the host starts the editor; the blur simulates WebKit
            // losing the focus while Lexical replaces the host's content.
            form.focusInput();
            form.querySelector('.chat-rich__editable').blur();

            const handle = await u.waitUntil(() => form._handle);
            await u.waitUntil(() => document.activeElement === handle.editor.getRootElement());
        }),
    );

    it(
        'does nothing with Alt+Shift+C while a modal is open',
        mock.initConverse(converse, [], { auto_focus: false }, async (_converse) => {
            await mock.waitForRoster(_converse, 'current');
            const view = await mock.openChatBoxFor(_converse, 'mercutio@montague.lit');
            const form = await u.waitUntil(() => view.getBottomPanel()?.querySelector('converse-message-form'));
            expect(form.contains(document.activeElement)).toBe(false);

            const modal = _converse.api.modal.show('converse-user-settings-modal');
            await u.waitUntil(() => document.querySelector('dialog.modal[open]'));

            // Bootstrap's focus trap pulls the focus back into the modal, so watch
            // whether it reaches the composer at all rather than where it ends up.
            let composer_focused = false;
            const onFocusIn = (ev) => {
                if (form.contains(ev.target)) composer_focused = true;
            };
            document.addEventListener('focusin', onFocusIn);
            try {
                expect(() => focusComposer()).not.toThrow();
                expect(composer_focused).toBe(false);
                expect(form.contains(document.activeElement)).toBe(false);
            } finally {
                document.removeEventListener('focusin', onFocusIn);
            }

            modal.close();
            await u.waitUntil(() => !document.querySelector('dialog.modal[open]'));

            // Without the modal, the shortcut does focus the composer.
            focusComposer();
            await u.waitUntil(() => form.contains(document.activeElement));
        }),
    );

    it(
        'does nothing with Alt+Shift+C when no chat is visible',
        mock.initConverse(converse, [], {}, async (_converse) => {
            await mock.waitForRoster(_converse, 'current');
            expect(() => focusComposer()).not.toThrow();
            expect(document.querySelector('converse-chat .chat-rich__editable:focus')).toBeNull();
        }),
    );

    it(
        'handles Alt+Shift+C in the capture phase, before a focused element can stop it',
        mock.initConverse(converse, [], { auto_focus: false }, async (_converse) => {
            await mock.waitForRoster(_converse, 'current');
            const view = await mock.openChatBoxFor(_converse, 'mercutio@montague.lit');
            const form = await u.waitUntil(() => view.getBottomPanel()?.querySelector('converse-message-form'));
            expect(form.contains(document.activeElement)).toBe(false);

            // WebKit can deliver composed Option+letter keys to the focused
            // editor and stop them from bubbling. The document-level shortcut
            // handler listens in the capture phase so it still runs.
            const target = view.querySelector('.chat-msg__text') ?? view;
            target.addEventListener('keydown', (ev) => ev.stopPropagation(), { once: true });
            pressKeysOn(target, { key: 'Ç', code: 'KeyC', altKey: true, shiftKey: true });

            await u.waitUntil(() => form.contains(document.activeElement));
        }),
    );
});
