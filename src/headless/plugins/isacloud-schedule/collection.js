/**
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { Collection } from '@converse/skeletor';
import { getOpenPromise } from '@converse/openpromise';
import _converse from '../../shared/_converse.js';
import api from '../../shared/api/index.js';
import { createStore } from '../../utils/storage.js';
import ScheduledMessage from './model.js';

/**
 * The messages that this account scheduled on the server, with their text.
 * Persisted under the account's bare JID: the echo may only arrive days later,
 * in the catch-up of the archive, and the text must survive a reload.
 *
 * @extends {Collection<ScheduledMessage>}
 */
class ScheduledMessages extends Collection {
    get model() {
        return ScheduledMessage;
    }

    initialize() {
        const bare_jid = _converse.session.get('bare_jid');
        this.storage = createStore(`converse.isacloud-schedule-${bare_jid}`);
        /** @type {import('../../shared/types').OpenPromise} */
        this.fetched = getOpenPromise();
        this.fetch({
            add: true,
            success: () => this.fetched.resolve(),
            error: () => this.fetched.resolve(),
        });
    }

    /**
     * @param {string} scheduled_id
     * @returns {ScheduledMessage|undefined}
     */
    getByScheduledID(scheduled_id) {
        return this.models.find((record) => record.get('scheduled_id') === scheduled_id);
    }
}

/**
 * The collection, once the session is connected. Unlike {@link getScheduledMessages}
 * this creates it, and is what the plugin calls on `connected`.
 * @returns {ScheduledMessages|undefined}
 */
export function initScheduledMessages() {
    if (!api.settings.get('isacloud_schedule')) return;

    const { state } = _converse;
    if (!state.scheduled_messages) {
        state.scheduled_messages = new ScheduledMessages();
    }
    return state.scheduled_messages;
}

/**
 * The collection, without creating it. The `parseMessage` hook uses this, so
 * that an ordinary message doesn't make every client read the schedule store
 * before the plugin has initialized it for the session.
 * @returns {ScheduledMessages|undefined}
 */
export function getScheduledMessages() {
    return _converse.state.scheduled_messages;
}

export default ScheduledMessages;
