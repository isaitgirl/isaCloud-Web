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
 *
 * The same copy is what gets re-sent on every resumption, so a stanza too big
 * for one WebSocket frame would close the stream on each resumption, forever.
 * Oversized copies are replaced by `SKIPPED_STANZA` (see `MAX_RESEND_BYTES`).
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
 * The largest serialized stanza, in UTF-8 bytes, whose copy is kept for
 * redelivery. Chromium splits a WebSocket message of about 100 KiB into
 * continuation frames (64 KiB and 66.5 KiB go out whole), and Prosody closes
 * the stream on those with 1003 "Continuation frames are not supported". A
 * stanza that big (a vCard with an avatar, say) cannot be delivered over that
 * transport anyway, and replaying its copy after each resumption closes the
 * stream again, so the copy is not kept.
 */
const MAX_RESEND_BYTES = 60 * 1024;

/**
 * Takes the place of the copy of a stanza that is not kept for redelivery (an
 * oversized one, or one saved without its namespace). Strophe keeps exactly one
 * entry per countable stanza sent, because the server's `h` acks are matched to
 * the queue by position, so the entry stays while the stanza is still
 * unacknowledged, and only its content goes. An empty string is never sent.
 */
const SKIPPED_STANZA = '';

/**
 * The size of a serialized stanza in UTF-8 bytes, which is what the transport
 * frames, not its length in UTF-16 units.
 * @param {string} text
 * @returns {number}
 */
function utf8Length(text) {
    return new TextEncoder().encode(text).length;
}

/**
 * Runs `fn`, which is one of the engine's paths that deal with the queue after
 * a resumption or failure (`_handleResumed`, `_handleFailed`, `_resendPending`),
 * and makes two adjustments to the engine while it runs.
 *
 * - `_reconcile` drops the `SKIPPED_STANZA` entries once it has matched the
 *   server's `h`. Those entries that are still unacknowledged are stanzas the
 *   server never counted, and they are never sent again, so keeping them would
 *   leave an entry no ack ever removes and shift every later `<a h>` by one.
 *   Only this resumption path does it: on a live session the same entries are
 *   stanzas that may still be on their way, and the ordinary `<a h>` handles them.
 * - `_sendRaw` drops `SKIPPED_STANZA` as a guard, for a path that replays the
 *   queue without reconciling first (no `h` on the nonza).
 * @param {any} sm - The StreamManagement engine.
 * @param {() => any} fn
 * @returns {any}
 */
function withSkippedDropped(sm, fn) {
    const reconcile = sm._reconcile;
    const send = sm._sendRaw;
    sm._reconcile = function (h) {
        reconcile.call(this, h);
        sm._state.unacked = sm._state.unacked.filter((entry) => entry.stanza !== SKIPPED_STANZA);
    };
    sm._sendRaw = (data) => {
        if (data !== SKIPPED_STANZA) send(data);
    };
    try {
        return fn();
    } finally {
        sm._reconcile = reconcile;
        sm._sendRaw = send;
    }
}

/**
 * Replaces with `SKIPPED_STANZA` the copies, saved by an earlier version, that
 * `isSkippable` rejects. The entries are kept, not removed, so that the `h`
 * acks still line up with the queue. Those copies would otherwise be re-sent on
 * the next resumption: a copy stripped of its namespace closes the stream, and
 * an oversized one closes it on the frame limit. The pruned queue is persisted,
 * so a later start-up loads it the same way.
 * @param {any} sm - The StreamManagement engine, whose state was just loaded.
 * @param {(stanza: string) => boolean} isSkippable
 * @param {'no-namespace'|'oversized'} reason
 */
function skipUnackedStanzas(sm, isSkippable, reason) {
    const unacked = sm._state?.unacked;
    if (!Array.isArray(unacked)) return;
    let skipped = 0;
    for (const entry of unacked) {
        if (!entry || entry.stanza === SKIPPED_STANZA) continue;
        if (isSkippable(entry.stanza)) {
            entry.stanza = SKIPPED_STANZA;
            skipped++;
        }
    }
    if (!skipped) return;
    if (typeof sm._persist === 'function') sm._persist();
    log.debug(`Skipped ${skipped} unacked stanza(s) saved with reason ${reason}.`);
    // isaCloud: What was skipped, and how much, is what explains a stream that
    // the server keeps closing. The count and the reason are all that's
    // reported: the entries themselves are XML. Guarded because the engine can
    // be initialized before the API exists, as in the daemon.
    _converse?.api?.trigger?.('diagnosticEvent', { 'event': 'sm_queue_pruned', 'count': skipped, reason });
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
            // isaCloud: The stanza is still counted, so the `h` acks keep
            // matching the queue, but its copy is not kept for redelivery.
            if (typeof view?.serialized === 'string' && utf8Length(view.serialized) > MAX_RESEND_BYTES) {
                view.serialized = SKIPPED_STANZA;
            }
            return track_outbound.call(this, view);
        };
    }

    // isaCloud: The paths that replay the queue after a resumption or a failure.
    for (const name of ['_handleResumed', '_handleFailed', '_resendPending']) {
        const original = sm_proto[name];
        if (typeof original !== 'function') continue;
        sm_proto[name] = function (...args) {
            // A <failed/> without 'h' skips the reconcile, so the salvaged
            // queue can still hold skipped entries. They were never received
            // and are not sent, so they must not enter the new session's queue.
            if (name === '_resendPending' && Array.isArray(this._pendingResend)) {
                this._pendingResend = this._pendingResend.filter((entry) => entry?.stanza !== SKIPPED_STANZA);
            }
            return withSkippedDropped(this, () => original.apply(this, args));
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
            skipUnackedStanzas(this, (stanza) => !VALID_STANZA.test(String(stanza)), 'no-namespace');
            skipUnackedStanzas(
                this,
                (stanza) => typeof stanza === 'string' && utf8Length(stanza) > MAX_RESEND_BYTES,
                'oversized',
            );
            return result;
        };
    }
}

if (Strophe?.Connection?.prototype && Strophe?.StreamManagement?.prototype) applyPatch();
