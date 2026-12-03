/**
 * @description
 *  Taking the user from a message result to the message itself. The list is
 *  virtualized, so the target may be loaded but outside the drawn window; the
 *  window is moved before scrolling. If the message can't be shown even after
 *  loading the local history, a short toast says so instead of jumping
 *  somewhere arbitrary.
 *
 *  This is the same approach as the reply jump (`isacloud-replies/jump.js`),
 *  kept here so the conversation list doesn't depend on that plugin.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { _converse, api, log, u } from '@converse/headless';
import { isHiddenMessage } from 'shared/chat/utils.js';
import { t } from './i18n.js';

const HIGHLIGHT_DURATION = 2000;
const SCROLL_TIMEOUT = 2000;
const DEFAULT_WINDOW_SIZE = 100;
const TOAST_NAME = 'recent-search-message-unavailable';

/**
 * The ids a message can be found by in the DOM, in order of preference. Room
 * messages may have no `msgid` of their own, hence the archive id.
 * @param {import('@converse/headless').BaseMessage} message
 * @returns {string[]}
 */
function getMessageIDs(message) {
    return [message.get('msgid'), message.get('origin_id'), message.getArchiveID?.()].filter(Boolean);
}

/**
 * The element of a message under `root`. The model reference is preferred;
 * `data-msgid` is the fallback for a message whose element was rendered from a
 * different model instance.
 * @param {ParentNode} root
 * @param {import('@converse/headless').BaseMessage} message
 * @returns {HTMLElement|undefined}
 */
function findMessageElement(root, message) {
    const components = /** @type {any[]} */ (Array.from(root.querySelectorAll('converse-chat-message')));
    const component = components.find((el) => el.model === message);
    if (component) return component.querySelector('article') ?? component;

    const ids = getMessageIDs(message);
    if (!ids.length) return undefined;
    const articles = /** @type {HTMLElement[]} */ (Array.from(root.querySelectorAll('article[data-msgid]')));
    return articles.find((el) => ids.includes(el.dataset.msgid));
}

/**
 * The same message in the conversation's collection, found by model id or by
 * any of its ids when the collection was reloaded from storage.
 * @param {import('@converse/headless').Model} conversation
 * @param {import('@converse/headless').BaseMessage} message
 * @returns {import('@converse/headless').BaseMessage|undefined}
 */
function findHeldMessage(conversation, message) {
    const messages = conversation.messages;
    if (!messages) return undefined;
    const held = messages.get(message.id);
    if (held) return held;
    const ids = getMessageIDs(message);
    return messages.models.find((model) => {
        const model_ids = getMessageIDs(model);
        return ids.some((id) => model_ids.includes(id));
    });
}

/**
 * Scrolls to an element and marks it for a moment.
 * @param {HTMLElement} el
 */
function highlight(el) {
    el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    el.classList.add('chat-msg--highlighted');
    setTimeout(() => el.classList.remove('chat-msg--highlighted'), HIGHLIGHT_DURATION);
}

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Tells the user the message can't be shown right now. */
function showUnavailable() {
    const body = t('Could not show this message');
    if (api.toast) {
        api.toast.show(TOAST_NAME, { type: 'info', title: t('Message unavailable'), body });
    } else {
        log.warn(`recent-list search: ${body}`);
    }
}

/**
 * Moves the virtualized window so that `index` sits in the middle of the drawn
 * messages.
 * @param {any} content - A `converse-chat-content` element.
 * @param {number} total
 * @param {number} index
 * @returns {Promise<void>}
 */
async function centerWindow(content, total, index) {
    let size = content.window_bottom - content.window_top + 1;
    if (!(size > 0)) size = DEFAULT_WINDOW_SIZE;

    let top = Math.max(0, index - Math.floor(size / 2));
    const bottom = Math.min(total - 1, top + size - 1);
    top = Math.max(0, bottom - size + 1);

    content.window_top = top;
    content.window_bottom = bottom;
    await content.updateComplete;
}

/**
 * Opens the conversation (if needed), moves the drawn window to the message,
 * scrolls to it and highlights it.
 * @param {import('@converse/headless').Model} conversation
 * @param {import('@converse/headless').BaseMessage} message
 * @returns {Promise<void>}
 */
export async function jumpToMessage(conversation, message) {
    const jid = conversation.get('jid');
    const view = await u.waitUntil(() => _converse.state.chatboxviews.get(jid), SCROLL_TIMEOUT).catch(() => undefined);
    if (!view) {
        showUnavailable();
        return;
    }

    const chat = view.model ?? conversation;
    // The open may still be foregrounding the box when the view already exists.
    await u.waitUntil(() => !chat.get('hidden'), 1000).catch(() => undefined);

    let held = findHeldMessage(chat, message);
    if (!held) {
        // The result came from a search that already loaded the local cache, but
        // the conversation may have been reloaded since. Try once more before
        // telling the user the message can't be shown.
        try {
            await Promise.race([chat.fetchMessages?.(), delay(1500)]);
            held = findHeldMessage(chat, message);
        } catch (e) {
            log.warn(`Could not load ${jid} to show the searched message`, e);
        }
    }
    if (!held) {
        showUnavailable();
        return;
    }

    const content = /** @type {any} */ (
        await u
            .waitUntil(() => view.querySelector('converse-chat-content, converse-muc-chat-content'), SCROLL_TIMEOUT)
            .catch(() => undefined)
    );
    if (content) {
        await content.updateComplete;
        const drawn = chat.messages.filter((/** @type {any} */ m) => !isHiddenMessage(m));
        const index = drawn.indexOf(held);
        if (index > -1) {
            const visible = index >= content.window_top && index <= content.window_bottom;
            if (!visible) await centerWindow(content, drawn.length, index);
        }
    }

    const el = await u.waitUntil(() => findMessageElement(view, held), SCROLL_TIMEOUT).catch(() => undefined);
    if (!el) {
        showUnavailable();
        return;
    }
    highlight(el);
}
