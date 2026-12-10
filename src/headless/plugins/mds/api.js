/**
 * XEP-0490: Message Displayed Synchronization - API
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import api from '../../shared/api/index.js';
import converse from '../../shared/api/public.js';
import log from '@converse/log';
import { getOpenPromise } from '@converse/openpromise';
import { MDS_CATCHUP_TIMEOUT, MDS_DEBOUNCE_MILLIS, MDS_NODE } from './constants.js';
import {
    applyDisplayedItem,
    clearPublishedState,
    getDisplayed,
    getPublishedState,
    setPublishedState,
} from './utils.js';

const { Strophe, stx } = converse.env;

/**
 * Pending debounce timers per conversation JID.
 * @type {Map<string, ReturnType<typeof setTimeout>>}
 */
const publish_timers = new Map();

/**
 * Serialise the two attrs that make up a displayed watermark.
 * @param {string} by
 * @param {string} id
 * @returns {string}
 */
function stateKey(by, id) {
    return `${by}\u0000${id}`;
}

/**
 * Publish the given chat's displayed state to PEP.
 *
 * Fire-and-forget: failures are logged and never thrown, since this runs from a
 * debounce timer with no caller to report to.
 *
 * @param {import('../../shared/chatbox').default} chat
 * @returns {Promise<void>}
 */
async function publishDisplayed(chat) {
    try {
        if (!api.settings.get('mds_enabled')) return;
        if (!api.connection.authenticated()) return;

        const jid = chat.get('jid');
        const by = chat.get('last_displayed_by');
        const id = chat.get('last_displayed_id');
        if (!jid || !by || !id) return;

        const state = stateKey(by, id);
        if (getPublishedState(jid) === state) return;

        const item = stx`<item id="${jid}"><displayed xmlns="${MDS_NODE}"><stanza-id xmlns="${Strophe.NS.SID}" by="${by}" id="${id}"/></displayed></item>`;

        // Set optimistically so overlapping calls can't publish twice; a failed
        // publish clears it again so a later mark can retry.
        setPublishedState(jid, state);
        try {
            await api.pubsub.publish(
                null,
                MDS_NODE,
                item,
                {
                    persist_items: true,
                    max_items: 'max',
                    send_last_published_item: 'never',
                    access_model: 'whitelist',
                },
                false,
            );
        } catch (e) {
            if (getPublishedState(jid) === state) clearPublishedState(jid);
            log.warn(`converse-mds: could not publish displayed state for ${jid}`);
            log.debug(e);
        }
    } catch (e) {
        log.warn(`converse-mds: publishing displayed state failed: ${e}`);
    }
}

/**
 * Schedule a debounced publish for the given chat.
 * @param {import('../../shared/chatbox').default} chat
 */
function schedulePublish(chat) {
    const jid = chat.get('jid');
    if (!jid) return;

    const pending = publish_timers.get(jid);
    if (pending) clearTimeout(pending);

    const timer = setTimeout(() => {
        publish_timers.delete(jid);
        publishDisplayed(chat);
    }, MDS_DEBOUNCE_MILLIS);
    publish_timers.set(jid, timer);
}

/**
 * Publish the chat's `last_displayed_by`/`last_displayed_id` attrs to the MDS
 * node, unless they match the state already published for that conversation.
 *
 * Reads the attrs from the chat model, which the MAM/unread logic is expected
 * to set before calling this. Never throws.
 *
 * @method api.mds.markDisplayed
 * @param {import('../../shared/chatbox').default} chat
 */
function markDisplayed(chat) {
    try {
        if (!api.settings.get('mds_enabled')) return;
        if (!chat?.get) return;

        const jid = chat.get('jid');
        const by = chat.get('last_displayed_by');
        const id = chat.get('last_displayed_id');
        if (!jid || !by || !id) return;
        if (getPublishedState(jid) === stateKey(by, id)) return;

        schedulePublish(chat);
    } catch (e) {
        log.warn(`converse-mds: markDisplayed failed: ${e}`);
    }
}

/**
 * Fetch the displayed states from the MDS node and fill the in-memory map.
 *
 * Replaces {@link api.mds.ready} with a promise that resolves when this
 * catch-up finishes, whether it succeeds or not. Never rejects.
 *
 * @method api.mds.catchUp
 * @returns {Promise<void>}
 */
async function catchUp() {
    /** @type {import('../../shared/types').OpenPromise} */
    const deferred = getOpenPromise();
    api.mds.ready = deferred;

    try {
        if (!api.settings.get('mds_enabled')) return;

        try {
            const { items } = await api.pubsub.items.get(null, MDS_NODE, { timeout: MDS_CATCHUP_TIMEOUT });
            items.forEach((item) => applyDisplayedItem(item));
        } catch (e) {
            // item-not-found (never published), a timeout, or PEP being
            // unavailable are all expected; there's simply no state to load.
            log.debug(`converse-mds: could not fetch displayed states from ${MDS_NODE}`);
            log.debug(e);
        }
    } finally {
        deferred.resolve();
        /**
         * Triggered when a catch-up of the displayed states has finished.
         * @event _converse#mdsReady
         */
        api.trigger('mdsReady');
    }
}

/**
 * Clear pending debounce timers, e.g. on logout.
 */
export function resetMdsPublishes() {
    publish_timers.forEach((timer) => clearTimeout(timer));
    publish_timers.clear();
}

export default {
    /**
     * XEP-0490: Message Displayed Synchronization.
     *
     * Lets several devices of the same account agree on how far a conversation
     * has been read, by publishing the last displayed stanza id to the user's
     * PEP service.
     *
     * @namespace api.mds
     * @memberOf api
     */
    mds: {
        /**
         * Resolves when the current catch-up of the displayed states has
         * finished. Initially already resolved.
         * @type {Promise<void>}
         */
        ready: Promise.resolve(),

        /**
         * The last displayed state received for a conversation.
         * @method api.mds.getDisplayed
         * @param {string} jid - The conversation JID
         * @returns {{ by: string, id: string }|undefined}
         */
        getDisplayed,

        /**
         * Publish the chat's displayed state, if it changed.
         * @method api.mds.markDisplayed
         * @param {import('../../shared/chatbox').default} chat
         */
        markDisplayed,

        /**
         * Fetch and apply the displayed states from the PEP node.
         * @method api.mds.catchUp
         * @returns {Promise<void>}
         */
        catchUp,
    },
};
