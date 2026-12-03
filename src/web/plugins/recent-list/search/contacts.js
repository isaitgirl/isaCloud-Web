/**
 * @description
 *  The names the conversation search's contacts scope matches: the people the
 *  client knows (the roster plus the recent 1:1 chats, which include contacts
 *  outside the roster when the server allows messaging them) and every
 *  bookmarked group or channel. A room that is not bookmarked is left out.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { _converse } from '@converse/headless';
import { getConversationKind, getConversations, isSelfChat } from '../utils.js';
import { fold, getWords, matchesWords } from './utils.js';

/**
 * One row of the name scope: a person or a bookmarked room.
 * @typedef {Object} NameResult
 * @property {string} jid
 * @property {string} name
 * @property {import('@converse/headless').Model|null} model The roster contact or
 *  chatbox when the client knows the conversation, `null` for a room that only
 *  exists as a bookmark.
 * @property {'chat'|'room'} view How the result is opened.
 * @property {{ name: string }} [attrs] Extra attributes for opening the
 *  conversation, used to carry the room's name.
 * @property {string} search_text
 */

/**
 * The display name, nickname, vCard name and JID of a contact, folded into one
 * string for matching.
 * @param {import('@converse/headless').Model} model
 * @param {string} jid
 * @param {'chat'|'room'} view
 * @returns {NameResult}
 */
function toNameResult(model, jid, view) {
    const name = model.getDisplayName?.() || jid;
    const nickname = model.get('nickname') ?? '';
    const vcard_name = model.vcard?.getName?.() ?? '';
    return {
        jid,
        name,
        model,
        view,
        search_text: [name, nickname, vcard_name, jid].filter(Boolean).join(' '),
    };
}

/**
 * Sorts by display name, with the JID as the tie-breaker, so that results with
 * the same name keep a stable order.
 * @param {NameResult} a
 * @param {NameResult} b
 */
function compareResults(a, b) {
    const name_a = fold(a.name);
    const name_b = fold(b.name);
    if (name_a !== name_b) return name_a < name_b ? -1 : 1;
    return a.jid < b.jid ? -1 : a.jid > b.jid ? 1 : 0;
}

/**
 * Every person and bookmarked group/channel matching `query`, alphabetically.
 * An empty query lists all of them, which makes the scope useful for
 * discovery.
 *
 * Bookmarks are matched by display name and JID. A room that is already open
 * keeps its chatbox, for the avatar and the group/channel distinction, but is
 * listed once.
 *
 * @param {string} query
 * @returns {NameResult[]}
 */
export function searchNames(query) {
    const words = getWords(query);
    /** @type {Map<string, NameResult>} */
    const results = new Map();

    _converse.state.roster?.forEach((contact) => {
        const jid = contact.get('jid');
        if (!jid || results.has(jid)) return;
        results.set(jid, toNameResult(contact, jid, 'chat'));
    });

    getConversations().forEach((model) => {
        if (getConversationKind(model) !== 'chat' || isSelfChat(model)) return;
        const jid = model.get('jid');
        if (!jid || results.has(jid)) return;
        results.set(jid, toNameResult(model, jid, 'chat'));
    });

    _converse.state.bookmarks?.forEach((bookmark) => {
        const jid = bookmark.get('jid');
        if (!jid || results.has(jid)) return;
        const name = bookmark.getDisplayName?.() || jid;
        // A bookmarked room may already have a chatbox (open or closed); use it
        // so the row has the room's avatar and kind. A bookmark-only room has
        // no model and renders an initials fallback.
        const room = _converse.state.chatboxes?.get(jid);
        results.set(jid, {
            jid,
            name,
            model: room ?? null,
            view: 'room',
            attrs: { name },
            search_text: [name, jid].filter(Boolean).join(' '),
        });
    });

    return [...results.values()].filter((result) => matchesWords(result.search_text, words)).sort(compareResults);
}
