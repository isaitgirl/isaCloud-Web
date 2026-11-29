/**
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import log from '@converse/log';
import api from '../../shared/api/index.js';
import { getStanzaIDsByJID } from '../../shared/parsers.js';
import { getScheduledMessages } from './collection.js';

/**
 * The ids by which a received message may be recognized as the echo of a
 * scheduled one. The server preserves the `<message>` id, and with it the
 * XEP-0359 origin id the sender assigned; the archive's stanza id is included
 * as well for servers that use the message id for it.
 * @param {Record<string, any>} attrs
 * @returns {Set<string>}
 */
function getCandidateIDs(attrs) {
    return new Set(
        [attrs.origin_id, attrs.msgid, attrs.id, ...Object.values(getStanzaIDsByJID(attrs))].filter(Boolean),
    );
}

/**
 * @param {import('./collection').default} collection
 * @param {Record<string, any>} attrs
 * @returns {import('./model').default|undefined}
 */
function findRecord(collection, attrs) {
    const ids = getCandidateIDs(attrs);
    if (!ids.size) return;

    const jid = attrs.contact_jid?.toLowerCase();
    return collection.models.find((record) => {
        if (!ids.has(record.get('message_id'))) return false;
        const record_jid = record.get('jid')?.toLowerCase();
        return !jid || !record_jid || jid === record_jid;
    });
}

/**
 * Hook listener for `parseMessage`.
 *
 * The server delivers a scheduled message as a normal one from the account,
 * as a XEP-0280 `<sent>` carbon and in the account's archive. This device kept
 * the text, so the message is shown with it, at the scheduled time, instead of
 * as the copy it can't decrypt (with OMEMO, nobody encrypts to the sending
 * device). The local record is dropped once the message has been seen, so the
 * same echo from the other path isn't handled twice.
 *
 * Messages that have no record here were scheduled on another device, or are
 * ordinary messages we sent; they're returned untouched.
 *
 * This listener runs after the OMEMO one, so it overwrites the attributes of
 * the failed decryption attempt (`error_condition`, `error_type`, `type`) and
 * keeps the readable text in `plaintext`, which is what the UI shows.
 *
 * @param {Element} _stanza - The message stanza, once unwrapped from its carbon or archive result.
 * @param {Record<string, any>} attrs - The parsed message attributes.
 * @returns {Promise<Record<string, any>>}
 */
export async function parseScheduledMessage(_stanza, attrs) {
    if (attrs?.sender !== 'me') return attrs;

    const collection = getScheduledMessages();
    if (!collection) return attrs;

    await collection.fetched;
    const record = findRecord(collection, attrs);
    if (!record) return attrs;

    const body = record.get('body');
    const at = record.get('at');
    const time = at && !Number.isNaN(new Date(at).getTime()) ? new Date(at).toISOString() : attrs.time;

    Object.assign(attrs, {
        // Whatever the decryption attempt left behind: the message is readable,
        // and must not be counted as undecryptable or drawn as an error.
        error_condition: undefined,
        error_message: undefined,
        error_text: undefined,
        error_type: undefined,
        is_error: false,
        is_ephemeral: false,
        is_only_key: undefined,
        defer_ephemeral_timer: undefined,
        message: body,
        time,
        type: 'chat',
    });

    if (record.get('encrypted')) {
        // An encrypted message is stored with its text in `plaintext`; the body
        // on the wire is the fallback that clients without OMEMO show.
        Object.assign(attrs, { is_encrypted: true, plaintext: body });
    } else {
        Object.assign(attrs, { is_encrypted: false, plaintext: undefined, body });
    }

    const jid = record.get('jid');
    try {
        await record.destroy();
    } catch (e) {
        // The message is readable either way; the record just wasn't dropped from the store.
        log.error(e);
    }
    api.trigger('scheduledMessagesChanged', { jid });
    return attrs;
}
