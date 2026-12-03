/**
 * @description
 *  The messages scope searches the local cache only: every conversation the
 *  client can open, including a room whose history is in IndexedDB but not in
 *  memory. No query goes to the server's archive (MAM).
 *
 *  The text and the filtering mirror `src/daemon/search.js`, so the CLI and the
 *  Web find the same locally held messages: all words must occur, case and
 *  accents are ignored, and retracted, system, empty and undecryptable messages
 *  are left out.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { MAMPlaceholderMessage, log } from '@converse/headless';
import { getConversations } from '../utils.js';
import { MIN_MESSAGE_LENGTH, fold, getWords } from './utils.js';

/** The newest matches kept. */
export const MESSAGE_RESULT_LIMIT = 30;

/**
 * @typedef {Object} MessageResult
 * @property {import('@converse/headless').Model} conversation
 * @property {import('@converse/headless').BaseMessage} message
 * @property {string} text
 * @property {number} time
 */

/** Conversations whose cache this search has already read. */
const loaded_locally = new WeakSet();

/**
 * Loads a conversation's messages from IndexedDB when they aren't in memory
 * yet. It deliberately does not go through `conversation.fetchMessages()`:
 * that method also triggers `afterMessagesFetched`, whose listeners ask the
 * server's archive for new messages and flush pending sends. Reading the
 * collection's local storage directly keeps this a read-only search.
 * @param {import('@converse/headless').Model} conversation
 * @returns {Promise<void>}
 */
async function loadLocalMessages(conversation) {
    try {
        const messages = conversation.messages;
        if (!messages) return;
        if (messages.fetched_flag) {
            // The chat's own setup is already loading it; wait for that local
            // fetch to settle rather than scanning a half-filled collection.
            await messages.fetched;
            return;
        }
        if (loaded_locally.has(messages)) return;
        await new Promise((resolve) =>
            messages.fetch({
                'add': true,
                'success': () => {
                    loaded_locally.add(messages);
                    resolve(null);
                },
                'error': () => resolve(null),
            }),
        );
    } catch (e) {
        log.warn(`Could not load the local history of ${conversation.get('jid')} for the search`, e);
    }
}

/**
 * Whether a message can be shown as a search result: retractions, system,
 * info, error and empty messages, placeholders, and anything that failed to
 * decrypt are left out.
 * @param {import('@converse/headless').BaseMessage} message
 * @param {string} [text] - The already-computed searchable text, when the
 *  caller has it, so reply fallbacks are not resolved twice.
 * @returns {boolean}
 */
export function isSearchableMessage(message, text = getSearchableText(message)) {
    if (message instanceof MAMPlaceholderMessage) return false;
    if (
        message.get('dangling_retraction') ||
        message.get('dangling_reaction') ||
        message.get('dangling_moderation') ||
        message.get('is_only_key')
    ) {
        return false;
    }
    if (message.isRetracted?.()) return false;
    const type = message.get('type');
    if (type === 'info' || type === 'error' || message.get('is_error')) return false;
    // An encrypted message without plaintext is one that couldn't be read.
    if (message.get('is_encrypted') && !message.get('plaintext')) return false;
    return !!text?.trim();
}

/**
 * The text a message is searched by: its decrypted plaintext for OMEMO, its
 * body otherwise, without the XEP-0461 reply fallback.
 * @param {import('@converse/headless').BaseMessage} message
 * @returns {string}
 */
export function getSearchableText(message) {
    // `getMessageText()` has already stripped the fallback. Use the raw text and
    // strip it once here, as the daemon does, so a reply is not sliced twice.
    // The quoted copy must not be searchable even when the original message is
    // no longer held, hence `keep_if_unresolved: false`.
    const raw = message.getRawMessageText?.() ?? message.getMessageText?.() ?? '';
    return message.stripReplyFallback?.(raw, { keep_if_unresolved: false }) ?? raw;
}

/**
 * The newest messages whose text has every word of `query`.
 * @param {string} query
 * @param {number} [limit]
 * @returns {Promise<MessageResult[]>}
 */
export async function searchMessages(query, limit = MESSAGE_RESULT_LIMIT) {
    const words = getWords(query);
    if (fold(query).trim().length < MIN_MESSAGE_LENGTH || !words.length) return [];

    const conversations = getConversations();
    await Promise.all(conversations.map((conversation) => loadLocalMessages(conversation)));

    /** @type {MessageResult[]} */
    const results = [];
    for (const conversation of conversations) {
        for (const message of conversation.messages?.models ?? []) {
            const text = getSearchableText(message);
            if (!isSearchableMessage(message, text)) continue;
            const haystack = fold(text);
            if (!words.every((word) => haystack.includes(word))) continue;
            results.push({
                conversation,
                message,
                text,
                time: Date.parse(message.get('time')) || 0,
            });
        }
    }

    return results.sort((a, b) => b.time - a.time).slice(0, limit);
}
