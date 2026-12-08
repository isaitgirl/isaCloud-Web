/**
 * @description
 *  isaCloud: only one tab of the browser is logged in at a time (see lock.js
 *  for why). The check runs in the `attachSession` hook, which every login
 *  awaits before it loads or resumes anything, both the automatic one on page
 *  load and the one from the login form. While another tab is active, this tab
 *  waits there behind a notice whose button moves the chat to it.
 *
 *  Off by default, so other installations are unchanged; the isaCloud page
 *  turns it on with `isacloud_single_tab: true`.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { _converse, api, converse } from '@converse/headless';
import { SingleTab } from './lock.js';
import './notice.js';
import './styles/isacloud-single-tab.scss';

/** @type {(name: string) => SingleTab} */
let createSingleTab = (name) => new SingleTab(name);

/** @type {SingleTab|null} */
let single_tab = null;

/** @returns {SingleTab} */
function getSingleTab() {
    single_tab ??= createSingleTab(api.settings.get('isacloud_single_tab_name'));
    return single_tab;
}

/**
 * Shows the notice and resolves once this tab has taken over.
 * @param {SingleTab} single
 * @returns {Promise<void>}
 */
function waitForTakeOver(single) {
    const notice = document.createElement('converse-isacloud-single-tab-notice');
    const root = document.querySelector('#conversejs') ?? document.body;
    root.appendChild(notice);

    return new Promise((resolve) => {
        notice.addEventListener('isacloud-single-tab-use-here', async () => {
            await single.takeOver({ steal_after_ms: api.settings.get('isacloud_single_tab_steal_after') });
            notice.remove();
            resolve();
        });
    });
}

/**
 * Makes this tab the active one before the login goes on.
 * @returns {Promise<void>}
 */
async function ensureActiveTab() {
    const single = getSingleTab();
    if (!single.supported) return;
    const acquired = await single.acquire({ wait_ms: api.settings.get('isacloud_single_tab_wait') });
    if (!acquired) await waitForTakeOver(single);
}

converse.plugins.add('converse-isacloud-single-tab', {
    initialize() {
        api.settings.extend({
            isacloud_single_tab: false,
            // Lock and BroadcastChannel name, per origin.
            isacloud_single_tab_name: 'isacloud-web-active-tab',
            // How long a starting tab waits for the lock: a reload of the
            // active tab frees it once the old page is gone.
            isacloud_single_tab_wait: 2000,
            // How long taking over waits for the active tab to answer before
            // stealing the lock (a frozen background tab does not answer).
            isacloud_single_tab_steal_after: 8000,
        });

        api.listen.on(
            'attachSession',
            /**
             * @param {null} _context
             * @param {{ attached: boolean }} data
             */
            async (_context, data) => {
                if (api.settings.get('isacloud_single_tab') && !data?.attached) await ensureActiveTab();
                return data;
            },
        );

        // For the specs, which load the bundle and cannot import the module.
        _converse.exports.isacloud_single_tab = {
            SingleTab,
            /** @param {(name: string) => SingleTab} factory */
            setFactory(factory) {
                createSingleTab = factory;
                single_tab = null;
            },
            getSingleTab: () => single_tab,
        };
    },
});
