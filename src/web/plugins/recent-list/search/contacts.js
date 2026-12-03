/**
 * @description
 *  The people the contacts scope searches: the roster plus the recent 1:1
 *  chats (which include contacts outside the roster when the server allows
 *  messaging them). Groups and channels are left out.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { _converse } from '@converse/headless';
import { getConversationKind, getConversations, isSelfChat } from '../utils.js';
import { fold, getWords, matchesWords } from './utils.js';

/**
 * @typedef {Object} ContactResult
 * @property {string} jid
 * @property {string} name
 * @property {import('@converse/headless').Model} model
 * @property {string} search_text
 */

/**
 * The display name, nickname, vCard name and JID of a contact, folded into one
 * string for matching.
 * @param {import('@converse/headless').Model} model
 * @param {string} jid
 * @returns {ContactResult}
 */
function toContactResult(model, jid) {
    const name = model.getDisplayName?.() || jid;
    const nickname = model.get('nickname') ?? '';
    const vcard_name = model.vcard?.getName?.() ?? '';
    return {
        jid,
        name,
        model,
        search_text: [name, nickname, vcard_name, jid].filter(Boolean).join(' '),
    };
}

/**
 * Sorts by display name, with the JID as the tie-breaker, so that contacts with
 * the same name keep a stable order.
 * @param {ContactResult} a
 * @param {ContactResult} b
 */
function compareContacts(a, b) {
    const name_a = fold(a.name);
    const name_b = fold(b.name);
    if (name_a !== name_b) return name_a < name_b ? -1 : 1;
    return a.jid < b.jid ? -1 : a.jid > b.jid ? 1 : 0;
}

/**
 * Every person matching `query`, alphabetically. An empty query lists
 * everybody, which makes the scope useful for discovery.
 * @param {string} query
 * @returns {ContactResult[]}
 */
export function searchContacts(query) {
    const words = getWords(query);
    /** @type {Map<string, ContactResult>} */
    const contacts = new Map();

    _converse.state.roster?.forEach((contact) => {
        const jid = contact.get('jid');
        if (!jid || contacts.has(jid)) return;
        contacts.set(jid, toContactResult(contact, jid));
    });

    getConversations().forEach((model) => {
        if (getConversationKind(model) !== 'chat' || isSelfChat(model)) return;
        const jid = model.get('jid');
        if (!jid || contacts.has(jid)) return;
        contacts.set(jid, toContactResult(model, jid));
    });

    return [...contacts.values()].filter((contact) => matchesWords(contact.search_text, words)).sort(compareContacts);
}
