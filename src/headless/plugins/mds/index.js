/**
 * XEP-0490: Message Displayed Synchronization
 *
 * Publishes the last displayed stanza id of each conversation to the user's
 * PEP service, and applies the states published by the other resources of the
 * same account. This lets several devices agree on how far each conversation
 * has been read.
 *
 * @module converse-mds
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import api from '../../shared/api/index.js';
import _converse from '../../shared/_converse.js';
import converse from '../../shared/api/public.js';
import log from '@converse/log';
import mds_api, { resetMdsPublishes } from './api.js';
import { MDS_FEATURE } from './constants.js';
import { parseDisplayedItem, registerMdsHandler, resetMdsState } from './utils.js';

/**
 * Register the PEP handler and load the current states. Only runs when the
 * feature is enabled, so a disabled plugin sends no IQs and handles no PEP.
 */
async function onConnected() {
    if (!api.settings.get('mds_enabled')) return;
    try {
        registerMdsHandler();
        await api.mds.catchUp();
    } catch (e) {
        // catchUp never rejects, this is just a safety net.
        log.error(e);
    }
}

converse.plugins.add('converse-mds', {
    dependencies: ['converse-pubsub', 'converse-disco'],

    initialize() {
        api.settings.extend({
            // Publish the displayed state to PEP and sync it across devices.
            // Off by default; the deployment opts in.
            'mds_enabled': false,
        });

        Object.assign(api, mds_api);
        Object.assign(_converse.exports, { parseDisplayedItem });

        api.listen.on('addClientFeatures', () => {
            // Only ask for `+notify` when the feature is on, otherwise the
            // server pushes states the plugin would just ignore.
            if (!api.settings.get('mds_enabled')) return;
            api.disco.own.features.add(MDS_FEATURE);
        });

        api.listen.on('clearSession', () => {
            resetMdsState();
            resetMdsPublishes();
        });

        api.listen.on('connected', onConnected);
        api.listen.on('reconnected', onConnected);
    },
});
