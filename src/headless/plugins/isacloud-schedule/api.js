/**
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import log from '@converse/log';
import _converse from '../../shared/_converse.js';
import api from '../../shared/api/index.js';
import { CodedError } from '../../shared/errors.js';
import { PRIVATE_CHAT_TYPE } from '../../shared/constants.js';
import Message from '../chat/message.js';
import { getScheduledMessages, initScheduledMessages } from './collection.js';
import {
    assertScheduleEnabled,
    buildCancelIQ,
    buildListIQ,
    buildScheduleIQ,
    getScheduleLimits,
    isScheduleSupported,
    mapScheduleError,
    parseScheduleTime,
    parseScheduledList,
    parseScheduledResult,
} from './utils.js';

/**
 * @throws {CodedError} With the code `no-connection` without an authenticated session.
 */
function assertConnected() {
    if (!api.connection.authenticated()) {
        throw new CodedError('no-connection', 'Scheduling messages requires a connection');
    }
}

/**
 * The collection, which the plugin creates when the session is connected.
 * @returns {import('./collection').default}
 */
function getCollection() {
    const collection = getScheduledMessages() || initScheduledMessages();
    if (!collection) {
        throw new CodedError('no-connection', 'The schedule store has not been initialized for this session');
    }
    return collection;
}

const schedule = {
    /**
     * Whether the account's server offers scheduled messages. Reads what
     * service discovery has learned so far; re-check it when
     * `discoInitialized` or `serviceDiscovered` fires.
     *
     * @method api.schedule.supported
     * @returns {boolean}
     */
    supported() {
        return isScheduleSupported();
    },

    /**
     * The server's limits for scheduled messages.
     *
     * @method api.schedule.limits
     * @returns {import('./utils').ScheduleLimits}
     */
    limits() {
        return getScheduleLimits();
    },

    /**
     * Schedules a text message. The message is built as a normal one, with the
     * encryption that the chat would apply (OMEMO encrypts it now), and sent
     * inside the scheduling IQ instead of to the contact. Nothing appears in
     * the conversation yet; it appears when the server echoes it back.
     *
     * @method api.schedule.create
     * @param {import('../chat/model').default} chatbox - A one-on-one chat.
     * @param {string} body - The text to send.
     * @param {Date|string} at - When to send it, as a Date or an ISO date string.
     * @returns {Promise<{ scheduled_id: string, message_id: string, at: string }>}
     * @throws {CodedError} With one of `no-connection`, `bad-request`, `bad-time`,
     *  `limit-reached`, `not-supported` or `failed`.
     */
    async create(chatbox, body, at) {
        assertScheduleEnabled();

        if (!chatbox || chatbox.get('type') !== PRIVATE_CHAT_TYPE) {
            throw new CodedError('bad-request', 'Only a one-on-one chat can be scheduled');
        }
        if (typeof body !== 'string' || !body.trim()) {
            throw new CodedError('bad-request', 'A scheduled message needs some text');
        }
        const date = parseScheduleTime(at);
        assertConnected();

        const collection = getCollection();
        await collection.fetched;

        // As `sendMessage` does, before the body's emoji shortnames are converted.
        await api.emojis.initialize();

        let attrs;
        let stanza;
        try {
            attrs = await chatbox.getOutgoingMessageAttributes(
                /** @type {import('../../shared/types').MessageAttributes} */ ({ body }),
            );
            // A message of its own, outside the conversation's collection: it's
            // never stored, it only gives the hooks that build the stanza (notably
            // OMEMO's) the model they expect.
            const message = new Message(attrs, {});
            stanza = await chatbox.createMessageStanza(message);
        } catch (e) {
            log.error(e);
            throw mapScheduleError(/** @type {Error} */ (e));
        }

        let result;
        try {
            result = await api.sendIQ(buildScheduleIQ(date, stanza));
        } catch (e) {
            throw mapScheduleError(/** @type {Element|null} */ (e));
        }

        const scheduled = parseScheduledResult(result);
        if (!scheduled) {
            throw new CodedError('failed', 'The server did not confirm the scheduled message');
        }

        const message_id = attrs.origin_id || attrs.msgid;
        if (!message_id) {
            throw new CodedError('failed', 'The message to schedule has no id');
        }

        const record = {
            message_id,
            scheduled_id: scheduled.scheduled_id,
            jid: chatbox.get('jid'),
            // The text as it was sent: for an encrypted message that's the
            // plaintext, since the body becomes the fallback that other clients show.
            body: attrs.is_encrypted ? attrs.plaintext : attrs.body,
            encrypted: !!attrs.is_encrypted,
            at: scheduled.at || date.toISOString(),
            created: new Date().toISOString(),
        };
        try {
            await collection.create(record, { promise: true });
        } catch (e) {
            // The server did take it, so the message will be delivered. Only the
            // text that this device shows on the echo is lost.
            log.error(e);
        }

        api.trigger('scheduledMessagesChanged', { jid: record.jid });
        return { scheduled_id: record.scheduled_id, message_id: record.message_id, at: record.at };
    },

    /**
     * The messages this account has scheduled, joined with the text that this
     * device kept. A message scheduled on another device has no text here
     * (`local: false`); the UI shows it as such.
     *
     * @method api.schedule.get
     * @param {string} [jid] - Only the messages to this conversation.
     * @returns {Promise<import('./utils').ScheduledItem[]>} Oldest first.
     * @throws {CodedError} With one of `no-connection`, `not-supported` or `failed`.
     */
    async get(jid) {
        assertScheduleEnabled();
        assertConnected();

        const collection = getCollection();
        let result;
        try {
            result = await api.sendIQ(buildListIQ(jid));
        } catch (e) {
            throw mapScheduleError(/** @type {Element|null} */ (e));
        }

        await collection.fetched;
        return parseScheduledList(result)
            .map((item) => {
                const record = collection.getByScheduledID(item.scheduled_id);
                if (!record) return { ...item, local: false };
                return {
                    ...item,
                    body: record.get('body'),
                    encrypted: !!record.get('encrypted'),
                    local: true,
                };
            })
            .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    },

    /**
     * Cancels a scheduled message. A message that was already sent or cancelled
     * is reported with the code `already-sent`.
     *
     * @method api.schedule.cancel
     * @param {string} scheduled_id - The id the server gave it.
     * @returns {Promise<void>}
     * @throws {CodedError} With one of `no-connection`, `bad-request`,
     *  `not-supported`, `already-sent` or `failed`.
     */
    async cancel(scheduled_id) {
        assertScheduleEnabled();
        if (typeof scheduled_id !== 'string' || !scheduled_id) {
            throw new CodedError('bad-request', 'A scheduled message id is required');
        }
        assertConnected();

        const collection = getCollection();
        try {
            await api.sendIQ(buildCancelIQ(scheduled_id));
        } catch (e) {
            throw mapScheduleError(/** @type {Element|null} */ (e), { cancel: true });
        }

        const record = collection.getByScheduledID(scheduled_id);
        const jid = record?.get('jid');
        if (record) {
            try {
                await record.destroy();
            } catch (e) {
                // It is cancelled on the server either way.
                log.error(e);
            }
        }
        api.trigger('scheduledMessagesChanged', { jid });
    },
};

export default { schedule };
