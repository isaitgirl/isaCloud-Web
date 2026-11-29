/**
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { Model } from '@converse/skeletor';

/**
 * @typedef {Object} ScheduledMessageAttributes
 * @property {string} message_id - The id of the scheduled `<message>`, which
 *  the server preserves on delivery and by which the echo is recognized.
 * @property {string} scheduled_id - The id the server gave the scheduled
 *  message, used to cancel it.
 * @property {string} jid - The JID of the conversation it will be sent to.
 * @property {string} body - The text, as it was sent (already decrypted, when
 *  the message was encrypted).
 * @property {boolean} encrypted - Whether the text was sent encrypted.
 * @property {string} at - When it will be sent, as an ISO date.
 * @property {string} created - When it was scheduled, as an ISO date.
 */

/**
 * The text of a message that's scheduled on the server, kept locally until
 * the server echoes the message back. The record is what lets this client show
 * its own scheduled message with readable text, since with OMEMO it can't
 * decrypt the copy that the server delivers.
 *
 * See `urn:isacloud:schedule:0`.
 */
class ScheduledMessage extends Model {
    get idAttribute() {
        return 'message_id';
    }

    defaults() {
        return { encrypted: false };
    }
}

export default ScheduledMessage;
