/**
 * Counts archived (MAM) messages newer than a conversation's reading watermark
 * as unread, and applies the readings announced by other devices through
 * XEP-0490 (`converse-mds`).
 *
 * @module converse-mam-unread
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import _converse from '../../shared/_converse.js';
import api from '../../shared/api/index.js';
import converse from '../../shared/api/public.js';
import { markChatDisplayed, reconcile, reconcileAll, resetUnreadQueues } from './utils.js';

converse.plugins.add('converse-mam-unread', {
    dependencies: ['converse-mam', 'converse-chat', 'converse-muc', 'converse-chatboxes', 'converse-mds'],

    initialize() {
        api.settings.extend({
            // Count archived messages newer than the reading watermark as
            // unread. Off by default; the deployment opts in.
            'mam_unread': false,
        });

        Object.assign(api, { unread: { reconcile, reconcileAll } });

        const isEnabled = () => api.settings.get('mam_unread');

        // A MAM page has been queued and processed: boot, a reconnection gap or
        // an older page. The watermark filters what is actually unread.
        api.listen.on('mamMessagesProcessed', (chat) => {
            if (isEnabled()) reconcile(chat);
        });

        // Another resource of the account displayed a conversation.
        api.listen.on('displayedStateSynced', ({ jid }) => {
            if (!isEnabled()) return;
            const chat = _converse.state.chatboxes?.get(jid);
            if (chat) reconcile(chat);
        });

        api.listen.on('mdsReady', () => reconcileAll());
        api.listen.on('connected', () => reconcileAll());
        api.listen.on('reconnected', () => reconcileAll());
        api.listen.on('chatBoxesFetched', () => reconcileAll());

        // The conversation was just read locally.
        api.listen.on('chatDisplayed', (chat) => markChatDisplayed(chat));

        api.listen.on('clearSession', () => resetUnreadQueues());
    },
});
