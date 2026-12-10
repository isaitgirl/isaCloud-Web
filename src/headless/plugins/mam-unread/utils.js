/**
 * Reconciles the unread counters of a conversation with its reading watermark,
 * so that archived (MAM) messages newer than the last displayed one count as
 * unread. The watermark is shared with XEP-0490 (`converse-mds`), which lets
 * a read on another device keep messages from counting here.
 *
 * @module converse-mam-unread
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import _converse from '../../shared/_converse.js';
import api from '../../shared/api/index.js';
import converse from '../../shared/api/public.js';
import log from '@converse/log';
import { CHATROOMS_TYPE } from '../../shared/constants.js';

const { u } = converse.env;

/**
 * @typedef {object} Watermark
 * @property {string} [id] - XEP-0359 stanza id of the last displayed message
 * @property {string} [by] - JID that assigned `id`: the account's bare JID in a
 *   one-on-one chat, the room's JID in a MUC
 * @property {string} [at] - Server time of the last displayed message
 */

/**
 * The JID of the archive that holds the conversation's history, which is also
 * the `by` of its stanza ids.
 * @param {import('../../shared/chatbox').default} chat
 * @returns {string|undefined}
 */
function getArchiveJID(chat) {
    return chat.get('type') === CHATROOMS_TYPE ? chat.get('jid') : _converse.session.get('bare_jid');
}

/**
 * Whether time `a` is strictly newer than time `b`.
 * @param {string} [a]
 * @param {string} [b]
 * @returns {boolean}
 */
function isNewer(a, b) {
    if (!a) return false;
    if (!b) return true;
    return Date.parse(a) > Date.parse(b);
}

/**
 * The reading watermark stored on a chatbox.
 * @param {import('../../shared/chatbox').default} chat
 * @returns {Watermark}
 */
export function getWatermark(chat) {
    return {
        'id': chat.get('last_displayed_id'),
        'by': chat.get('last_displayed_by'),
        'at': chat.get('last_displayed_at'),
    };
}

/**
 * Advance the chat's reading watermark. It never moves backwards: the watermark
 * is only saved when `at` is newer than the stored one, or when there's none.
 *
 * @param {import('../../shared/chatbox').default} chat
 * @param {Watermark} watermark
 * @returns {boolean} Whether the watermark advanced
 */
export function saveWatermark(chat, { id, by, at }) {
    if (!at) return false;

    const current_at = chat.get('last_displayed_at');
    if (current_at && !isNewer(at, current_at)) return false;

    const attrs = { last_displayed_at: at };
    if (id && by) {
        attrs.last_displayed_id = id;
        attrs.last_displayed_by = by;
    }
    u.safeSave(chat, attrs);
    return true;
}

/**
 * The watermark of a message: its archive stanza id (when the server assigned
 * one) and its server time.
 * @param {import('../../shared/chatbox').default} chat
 * @param {import('../../shared/message').default} message
 * @returns {Watermark}
 */
export function getMessageWatermark(chat, message) {
    const by = getArchiveJID(chat);
    const id = message.getArchiveID?.() ?? (by ? message.getStanzaIDs?.(by)?.[0] : undefined);
    return { id, by, at: message.get('time') };
}

/**
 * Find the cached message carrying the given stanza id.
 * @param {import('../../shared/chatbox').default} chat
 * @param {string} by
 * @param {string} id
 * @returns {import('../../shared/message').default|undefined}
 */
export function findMessageByStanzaID(chat, by, id) {
    if (!by || !id) return undefined;
    return chat.messages.find((m) => m.getStanzaIDs?.(by)?.includes(id));
}

/**
 * The messages after the watermark, in collection order. The watermark's id is
 * authoritative when the message is still in the cache; otherwise its time is
 * the cut-off.
 *
 * @param {import('../../shared/chatbox').default} chat
 * @param {Watermark} watermark
 * @returns {import('../../shared/message').default[]}
 */
export function getMessagesAfter(chat, watermark) {
    const models = chat.messages?.models ?? [];

    if (watermark.id && watermark.by) {
        const index = models.findIndex((m) => m.getStanzaIDs?.(watermark.by)?.includes(watermark.id));
        if (index !== -1) return models.slice(index + 1);
    }

    if (watermark.at) {
        const at = Date.parse(watermark.at);
        return models.filter((m) => Date.parse(m.get('time')) > at);
    }

    return [];
}

/**
 * Whether a message has something the UI can display.
 * @param {import('../../shared/message').default} message
 * @returns {boolean}
 */
export function hasDisplayableContent(message) {
    const attrs = message.attributes ?? message;
    return !!(attrs['body'] || attrs['plaintext'] || attrs['oob_url'] || attrs['file'] || attrs['is_encrypted']);
}

/**
 * Whether a message counts as unread: a chat message from someone else, with
 * displayable content, that isn't an error, an info message, a retraction, a
 * reaction or an OMEMO key transport.
 *
 * @param {import('../../shared/chatbox').default} chat
 * @param {import('../../shared/message').default} message
 * @returns {boolean}
 */
export function isCountableMessage(chat, message) {
    if (!chat.isChatMessage(message)) return false;
    if (message.get('sender') === 'me') return false;
    if (message.get('is_error') || message.get('retracted')) return false;
    if (message.get('type') === 'info') return false;
    if (message.get('reaction_to_id') || message.get('is_only_key')) return false;
    return hasDisplayableContent(message);
}

/**
 * Whether a MUC message mentions the user. `MUC.isUserMentioned` assumes the
 * `references` field exists, but an older or cached message may not have it, so
 * only call it when the field is an array.
 *
 * @param {import('../../shared/chatbox').default} chat
 * @param {import('../../shared/message').default} message
 * @returns {boolean}
 */
function isUserMentioned(chat, message) {
    if (!Array.isArray(message.get('references'))) return false;
    return !!chat.isUserMentioned?.(message);
}

/**
 * The counters that a list of countable messages results in.
 *
 * In a one-on-one chat all messages count towards `num_unread`. In a MUC they
 * all count towards `num_unread_general`, and only the mentions towards
 * `num_unread`.
 *
 * @param {import('../../shared/chatbox').default} chat
 * @param {import('../../shared/message').default[]} messages
 * @returns {{ unread: number, general: number|undefined, first_unread_id: string|undefined }}
 */
export function countUnread(chat, messages) {
    const first_unread_id = messages[0]?.get('id');
    if (chat.get('type') === CHATROOMS_TYPE) {
        return {
            'unread': messages.filter((m) => isUserMentioned(chat, m)).length,
            'general': messages.length,
            first_unread_id,
        };
    }
    return { 'unread': messages.length, 'general': undefined, first_unread_id };
}

/**
 * Store the counters, only saving what actually changed.
 * @param {import('../../shared/chatbox').default} chat
 * @param {{ unread: number, general: number|undefined, first_unread_id: string|undefined }} counters
 */
export function saveUnreadCounters(chat, { unread, general, first_unread_id }) {
    const attrs = {};
    if (chat.get('num_unread') !== unread) attrs.num_unread = unread;
    if (general !== undefined && chat.get('num_unread_general') !== general) attrs.num_unread_general = general;
    if (chat.get('first_unread_id') !== first_unread_id) attrs.first_unread_id = first_unread_id;
    if (Object.keys(attrs).length) u.safeSave(chat, attrs);
}

/**
 * Zero the counters, only saving what actually changed.
 * @param {import('../../shared/chatbox').default} chat
 */
export function clearUnreadCounters(chat) {
    saveUnreadCounters(chat, {
        unread: 0,
        general: chat.get('type') === CHATROOMS_TYPE ? 0 : undefined,
        first_unread_id: undefined,
    });
}

/**
 * Per-conversation task queues, so that overlapping reconciles (a MAM page and
 * a PEP update, say) don't interleave their reads and writes.
 * @type {Map<string, Promise<void>>}
 */
const queues = new Map();

/**
 * Run a task after the previous one for the same conversation has finished.
 * @param {import('../../shared/chatbox').default} chat
 * @param {() => Promise<void>} task
 * @returns {Promise<void>}
 */
function enqueue(chat, task) {
    const jid = chat?.get?.('jid');
    if (!jid) return Promise.resolve();

    const previous = queues.get(jid) ?? Promise.resolve();
    const next = previous.then(task).catch((e) => log.warn(`converse-mam-unread: reconcile failed for ${jid}: ${e}`));
    queues.set(jid, next);
    return next;
}

/**
 * Forget the pending queues, e.g. on logout.
 */
export function resetUnreadQueues() {
    queues.clear();
}

/**
 * Reconcile the unread counters of a conversation with its reading watermark.
 *
 * @method api.unread.reconcile
 * @param {import('../../shared/chatbox').default} chat
 * @returns {Promise<void>}
 */
export function reconcile(chat) {
    if (!api.settings.get('mam_unread')) return Promise.resolve();
    return enqueue(chat, () => reconcileNow(chat));
}

/**
 * @param {import('../../shared/chatbox').default} chat
 */
async function reconcileNow(chat) {
    if (!api.settings.get('mam_unread')) return;
    if (!chat?.messages) return;

    await chat.messages.fetched;
    await api.mds?.ready;

    // The session may have ended, or the feature been turned off, while waiting.
    if (!api.settings.get('mam_unread')) return;

    const jid = chat.get('jid');
    if (!jid) return;

    // 1. Apply what another device displayed, if the message is in the cache.
    //    An unknown stanza id is left in the MDS map: a later MAM page may
    //    bring the message and a new reconcile applies it then.
    const remote = api.mds?.getDisplayed?.(jid);
    if (remote) {
        const message = findMessageByStanzaID(chat, remote.by, remote.id);
        if (message) {
            const candidate = { id: remote.id, by: remote.by, at: message.get('time') };
            if (!saveWatermark(chat, candidate)) {
                const local = getWatermark(chat);
                if (isNewer(local.at, candidate.at)) api.mds?.markDisplayed?.(chat);
            }
        }
    }

    // 2. First run for this conversation: adopt its newest message instead of
    //    counting all of its history. Live unreads already counted are kept.
    let watermark = getWatermark(chat);
    if (!watermark.id && !watermark.at) {
        if (chat.get('mam_unread_initialized')) return;

        u.safeSave(chat, { mam_unread_initialized: true });
        if ((chat.get('num_unread') ?? 0) > 0 || (chat.get('num_unread_general') ?? 0) > 0) return;

        const newest = chat.getMostRecentMessage?.();
        if (newest) saveWatermark(chat, getMessageWatermark(chat, newest));
        return;
    }

    // 3. A visible conversation is being read as messages arrive.
    if (!chat.isHidden()) {
        const newest = chat.getMostRecentMessage?.();
        if (newest) saveWatermark(chat, getMessageWatermark(chat, newest));
        clearUnreadCounters(chat);
        api.mds?.markDisplayed?.(chat);
        return;
    }

    // 4. A hidden conversation: count the messages after the watermark.
    watermark = getWatermark(chat);
    const messages = getMessagesAfter(chat, watermark).filter((m) => isCountableMessage(chat, m));
    saveUnreadCounters(chat, countUnread(chat, messages));
}

/**
 * Reconcile every conversation.
 * @method api.unread.reconcileAll
 * @returns {Promise<void>}
 */
export async function reconcileAll() {
    if (!api.settings.get('mam_unread')) return;
    const chatboxes = _converse.state.chatboxes?.models ?? [];
    await Promise.all(chatboxes.map((chat) => reconcile(chat)));
}

/**
 * Advance the watermark of a conversation that was just displayed locally, and
 * publish it through XEP-0490.
 * @param {import('../../shared/chatbox').default} chat
 * @returns {Promise<void>}
 */
export function markChatDisplayed(chat) {
    if (!api.settings.get('mam_unread')) return Promise.resolve();
    return enqueue(chat, () => markDisplayedNow(chat));
}

/**
 * @param {import('../../shared/chatbox').default} chat
 */
async function markDisplayedNow(chat) {
    if (!api.settings.get('mam_unread') || !chat?.messages) return;

    await chat.messages.fetched;
    if (!api.settings.get('mam_unread')) return;

    const newest = chat.getMostRecentMessage?.();
    if (newest) saveWatermark(chat, getMessageWatermark(chat, newest));
    if (!chat.get('mam_unread_initialized')) u.safeSave(chat, { mam_unread_initialized: true });

    api.mds?.markDisplayed?.(chat);
}
