/**
 * Patches Strophe's XEP-0198 engine so that the copies of sent stanzas it
 * keeps for redelivery survive Firefox.
 *
 * Strophe fills the `serialized` field of a StanzaView with the DOM's
 * `XMLSerializer`. Firefox drops the `xmlns` attributes of elements that live
 * in no namespace (`namespaceURI === null`), which is exactly how
 * `Strophe.Builder` makes elements (`createElement`, with `xmlns` as an
 * ordinary attribute). Chrome and WebKit keep them.
 *
 * The serialized copy is what gets re-sent when a `<resume/>` fails, and what
 * is replayed after a `<resumed/>`, so on Firefox the peer receives stanzas
 * without their namespace: for example an IQ whose root is `<iq type="set">`
 * and whose child is `<enable/>`, neither with an `xmlns`. Prosody answers
 * that with a stream error (`unsupported-stanza-type`), the client reconnects,
 * and the same corrupted copy is sent again.
 *
 * `Builder.serialize` writes every attribute of the tree, `xmlns` included,
 * and is also what the transports put on the wire, so the stored copy stays
 * byte-for-byte what the server already received. `trackOutbound` is only
 * handed the StanzaView, hence the module-level element around the original
 * `_queueData` call, where the element is still available.
 */
import log from '@converse/log';
import _converse from '../_converse.js';
import { Builder, Strophe } from 'strophe.js';

/** Marks the prototypes as patched, so that a second evaluation is a no-op. */
const PATCHED = '__converse_stream_management_patched';

/**
 * The stanza element `_queueData` is currently handing to `trackOutbound`.
 * @type {Element|null}
 */
let queued_element = null;

/**
 * The storage key Strophe's engine uses for the persisted state of a JID.
 * Mirrors `StreamManagement.initialize`, which prefixes the bare JID.
 * @param {string} jid
 * @returns {string|null}
 */
function getStorageKey(jid) {
    if (typeof jid !== 'string') return null;
    return `strophe-sm:${jid.split('/')[0].toLowerCase()}`;
}

/**
 * A stanza serialized by `Builder.serialize`, which is what the transports put
 * on the wire and what this patch keeps, always starts with one of the three
 * stanza tags and declares an `xmlns` on its root. Those the browser's
 * `XMLSerializer` stripped have no `xmlns` at all.
 */
const VALID_STANZA = /^<(?:iq|message|presence)\b[^>]*\sxmlns=/;

/**
 * Drops the unacked stanzas an earlier version persisted after the browser's
 * `XMLSerializer` had stripped their `xmlns` attributes. This is the migration
 * for queues already in storage: loading the page would otherwise bring the
 * corrupted copies back, and the first re-send after a failed `<resume/>` would
 * close the stream again, which no amount of reconnecting fixes.
 *
 * A stripped copy can't be repaired in general, since the namespace it lost is
 * exactly what is missing from the text, so those entries are dropped rather
 * than guessed at. Only the unacknowledged, best-effort queue is affected: at
 * worst a stanza the server never received isn't retried. The pruned queue is
 * persisted, so a later start-up loads it clean.
 * @param {any} sm - The StreamManagement engine, whose state was just loaded.
 */
function discardCorruptedStanzas(sm) {
    const unacked = sm._state?.unacked;
    if (!Array.isArray(unacked)) return;
    const valid = unacked.filter((entry) => VALID_STANZA.test(entry?.stanza ?? ''));
    const discarded = unacked.length - valid.length;
    if (!discarded) return;
    sm._state.unacked = valid;
    if (typeof sm._persist === 'function') sm._persist();
    log.debug(`Dropped ${discarded} unacked stanza(s) saved without a namespace.`);
    // isaCloud: What was dropped, and how much, is what explains a stream that
    // the server keeps closing. The count is all that's reported: the entries
    // themselves are XML. Guarded because the engine can be initialized before
    // the API exists, as in the daemon.
    _converse?.api?.trigger?.('diagnosticEvent', { 'event': 'sm_queue_pruned', 'count': discarded });
}

/**
 * Replaces the serialized stanza with Strophe's own serializer, and resets the
 * engine when it is initialized for a different account.
 */
function applyPatch() {
    const connection_proto = /** @type {any} */ (Strophe.Connection.prototype);
    const sm_proto = /** @type {any} */ (Strophe.StreamManagement.prototype);
    if (connection_proto[PATCHED]) return;
    Object.defineProperty(connection_proto, PATCHED, { 'value': true });

    const queue_data = connection_proto._queueData;
    if (typeof queue_data === 'function') {
        connection_proto._queueData = function (element) {
            // `trackOutbound` runs within this call, and is passed only the
            // StanzaView, so the element is held here for its duration.
            queued_element = element;
            try {
                return queue_data.call(this, element);
            } finally {
                queued_element = null;
            }
        };
    }

    const track_outbound = sm_proto.trackOutbound;
    if (typeof track_outbound === 'function') {
        sm_proto.trackOutbound = function (view) {
            // Only the element that is being queued right now is re-serialized,
            // so a view from anywhere else keeps what Strophe gave it.
            if (queued_element && view && view.name === queued_element.tagName) {
                try {
                    view.serialized = Builder.serialize(queued_element) ?? view.serialized;
                } catch (e) {
                    // Keep Strophe's copy rather than losing the stanza.
                    log.debug(e);
                }
            }
            return track_outbound.call(this, view);
        };
    }

    const initialize = sm_proto.initialize;
    if (typeof initialize === 'function') {
        sm_proto.initialize = function (jid) {
            // The engine only replaces its state when storage holds state for
            // the new JID. Without the reset, the unacked queue of a previous
            // account on the same Connection (with the corrupted copies this
            // patch fixes) survives into the new account's stream. Reconnecting
            // with the same JID keeps the queue, which is what resumption needs.
            const key = getStorageKey(jid);
            if (this._storageKey && key && this._storageKey !== key) this.reset();
            const result = initialize.call(this, jid);
            // Whatever was just loaded may come from an older version, so it is
            // pruned on every initialization, for any JID.
            discardCorruptedStanzas(this);
            return result;
        };
    }
}

if (Strophe?.Connection?.prototype && Strophe?.StreamManagement?.prototype) applyPatch();
