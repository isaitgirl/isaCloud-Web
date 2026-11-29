/**
 * @module converse-isacloud-schedule
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 * @description isaCloud scheduled messages (`urn:isacloud:schedule:0`)
 */
import _converse from '../../shared/_converse.js';
import api from '../../shared/api/index.js';
import converse from '../../shared/api/public.js';
import { shouldClearCache } from '../../utils/session.js';
import schedule_api from './api.js';
import ScheduledMessage from './model.js';
import ScheduledMessages, { initScheduledMessages } from './collection.js';
import { parseScheduledMessage } from './parsers.js';

converse.plugins.add('converse-isacloud-schedule', {
    // `converse-disco` for the feature and its form, `converse-chat` for the
    // chatbox and the stanza hooks. OMEMO isn't a dependency: it takes part
    // through `getOutgoingMessageAttributes` and `createMessageStanza`.
    dependencies: ['converse-disco', 'converse-chat'],

    initialize() {
        api.settings.extend({ isacloud_schedule: true });

        Object.assign(api, schedule_api);

        const exports = { ScheduledMessage, ScheduledMessages };
        Object.assign(_converse.exports, exports);

        api.listen.on('parseMessage', parseScheduledMessage);

        api.listen.on('connected', initScheduledMessages);
        api.listen.on('reconnected', initScheduledMessages);

        api.listen.on('clearSession', () => {
            const { state } = _converse;
            if (!state.scheduled_messages) return;

            state.scheduled_messages.stopListening();
            if (shouldClearCache(_converse)) state.scheduled_messages.clearStore({ silent: true });
            delete state.scheduled_messages;
        });
    },
});
