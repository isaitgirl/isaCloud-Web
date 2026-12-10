/**
 * XEP-0490: Message Displayed Synchronization - State and stanza handling
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import converse from '../../shared/api/public.js';
import _converse from '../../shared/_converse.js';
import api from '../../shared/api/index.js';
import log from '@converse/log';
import { MDS_NODE } from './constants.js';

const { Strophe, sizzle } = converse.env;

/**
 * The last displayed state received per conversation JID, as
 * `{ by, id }` taken from the `<stanza-id>` element.
 * @type {Map<string, { by: string, id: string }>}
 */
const displayed_states = new Map();

/**
 * The last state published per conversation JID, so the same state isn't
 * republished. Serialised as `by` + `id`, since both make up the watermark.
 * @type {Map<string, string>}
 */
const published_states = new Map();

// The connection and handler reference of the registered PEP handler. The
// reference (not the connection object) is what identifies the handler: a
// reconnect without resume calls `connection.reset()`, which empties
// `connection.handlers` while keeping the same connection object.
let handler_connection = null;
let handler_ref = null;

/**
 * @typedef {object} DisplayedState
 * @property {string} jid - The conversation JID (the PubSub item id).
 * @property {string} by - The entity that assigned the stanza id.
 * @property {string} id - The stanza id of the last displayed message.
 */

/**
 * Parse a `<displayed>` PubSub item into its conversation JID and stanza id.
 * @param {Element} item - An `<item>` element from the MDS node
 * @returns {DisplayedState|undefined}
 */
export function parseDisplayedItem(item) {
    const jid = item.getAttribute('id');
    if (!jid) return;

    const displayed_el = sizzle(`displayed[xmlns="${MDS_NODE}"]`, item).pop();
    if (!displayed_el) return;

    const stanza_id = sizzle(`stanza-id[xmlns="${Strophe.NS.SID}"]`, displayed_el).pop();
    if (!stanza_id) return;

    const by = stanza_id.getAttribute('by');
    const id = stanza_id.getAttribute('id');
    if (!by || !id) return;

    return { jid, by, id };
}

/**
 * Apply a `<displayed>` item to the in-memory map.
 * @param {Element} item - An `<item>` element from the MDS node
 * @param {boolean} [notify=false] - Whether to trigger `displayedStateSynced`
 * @returns {DisplayedState|undefined} The applied state, if the item was valid
 */
export function applyDisplayedItem(item, notify = false) {
    const state = parseDisplayedItem(item);
    if (!state) return;

    displayed_states.set(state.jid, { by: state.by, id: state.id });
    if (notify) {
        /**
         * Triggered when another device (or resource) publishes its displayed
         * state via PEP.
         * @event _converse#displayedStateSynced
         * @type {DisplayedState}
         */
        api.trigger('displayedStateSynced', state);
    }
    return state;
}

/**
 * The last displayed state received for a conversation.
 * @param {string} jid - The conversation JID
 * @returns {{ by: string, id: string }|undefined}
 */
export function getDisplayed(jid) {
    const state = displayed_states.get(jid);
    return state ? { ...state } : undefined;
}

/**
 * The serialised state last published for a conversation.
 * @param {string} jid
 * @returns {string|undefined}
 */
export function getPublishedState(jid) {
    return published_states.get(jid);
}

/**
 * Remember the state published for a conversation.
 * @param {string} jid
 * @param {string} state
 */
export function setPublishedState(jid, state) {
    published_states.set(jid, state);
}

/**
 * Forget the state published for a conversation, allowing a retry.
 * @param {string} jid
 */
export function clearPublishedState(jid) {
    published_states.delete(jid);
}

/**
 * Handle an incoming PEP event carrying a `<displayed>` item.
 *
 * Only events from the user's own bare JID are accepted: the MDS node lives in
 * the user's PEP service, and another entity must not be able to move our
 * displayed watermark (XEP-0490 § Security Considerations).
 *
 * An item may arrive as a bare `<item id/>` header when the node is
 * notification-only; its payload is then fetched with
 * `api.pubsub.items.resolve`.
 *
 * @param {Element} message - The incoming `<message>` stanza
 * @returns {boolean} Always `true`, to keep the Strophe handler registered
 */
export function handlePubSubEvent(message) {
    try {
        if (!api.settings.get('mds_enabled')) return true;

        const own_bare_jid = _converse.session.get('bare_jid');
        const from = message.getAttribute('from');
        if (!own_bare_jid || !from || Strophe.getBareJidFromJid(from) !== own_bare_jid) return true;

        const event = sizzle(`event[xmlns="${Strophe.NS.PUBSUB}#event"]`, message).pop();
        if (!event) return true;

        for (const items_el of sizzle(`items[node="${MDS_NODE}"]`, event)) {
            const items = sizzle('> item', items_el);
            if (!items.length) continue;

            // Items that carry their payload are applied synchronously, so the
            // state is available as soon as the stanza has been handled.
            items.filter((item) => item.firstElementChild).forEach((item) => applyDisplayedItem(item, true));

            const headers = items.filter((item) => !item.firstElementChild);
            if (headers.length) {
                api.pubsub.items
                    .resolve(null, MDS_NODE, headers)
                    .then((resolved) => resolved.forEach((item) => applyDisplayedItem(item, true)))
                    .catch((e) => log.warn(`converse-mds: could not resolve event items: ${e}`));
            }
        }
    } catch (e) {
        log.error(e);
    }
    return true;
}

/**
 * Register (or re-register) the PEP handler on the current connection.
 *
 * Always replacing the previous handler is deliberate: after a reconnect
 * without stream resumption Strophe resets the connection, which drops every
 * handler but keeps the same connection object. Removing the stale reference
 * first also keeps `connected` + `reconnected` on the same connection from
 * leaving two handlers that process every event twice.
 */
export function registerMdsHandler() {
    const connection = api.connection.get();
    if (!connection) return;

    if (handler_ref) {
        handler_connection?.deleteHandler(handler_ref);
        handler_ref = null;
    }

    handler_ref = connection.addHandler(handlePubSubEvent, null, 'message');
    handler_connection = connection;
}

/**
 * Drop the in-memory state and remove the registered handler, e.g. on logout.
 * The persisted chat attrs are the other executor's concern.
 */
export function resetMdsState() {
    displayed_states.clear();
    published_states.clear();

    if (handler_ref) {
        handler_connection?.deleteHandler(handler_ref);
        handler_ref = null;
    }
    handler_connection = null;
}
