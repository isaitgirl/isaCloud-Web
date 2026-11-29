/**
 * @description
 *  isaCloud: scheduled messages (UI).
 *
 *  The protocol (discovery, IQs, local storage and the echo) lives in the
 *  headless plugin; this one only paints it. A clock joins the composer
 *  toolbar, right beside the send button, and a banner above the composer says
 *  how many messages are waiting and when the next one goes out. The banner
 *  opens the list, where a scheduled message can be cancelled.
 *
 *  Hooks used:
 *  - `getToolbarButtons`, for the clock. It is added only to a one-to-one chat;
 *    the element itself decides whether it is visible (the server feature, the
 *    connection, the text, a reply, a correction or an attachment).
 *  - `getComposerPanels`, for the banner, just above the composer.
 *
 *  Everything the UI knows comes from `api.schedule` and from the
 *  `scheduledMessagesChanged` event. Strings are in pt-BR through `i18n.js`,
 *  without `.po` edits.
 *
 *  See isacloud-docs analysis 2026-11-29-mensagem-agendada (in the private docs
 *  repo).
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { api, constants, converse } from '@converse/headless';
import { html } from 'lit';
import ScheduleBanner from './banner.js';
import ScheduleMenu, { ScheduleTimeModal } from './menu.js';
import ScheduleListModal from './list-modal.js';

import './styles/schedule.scss';

const { PRIVATE_CHAT_TYPE } = constants;

// The banner's slot among the composer panels, smallest at the top. The reply
// preview (300) stays above it, and it sits immediately above the composer.
const SCHEDULE_BANNER_ORDER = 350;

/**
 * `getToolbarButtons` handler: the clock that opens the schedule menu.
 *
 * The clock is added to every one-to-one chat, and the element itself decides
 * whether it shows. `api.schedule.supported()` reads what service discovery has
 * learned so far, and a chat can be rendered before the server's features
 * arrive; since the toolbar is rendered only once, asking here would leave a
 * chat opened early without the clock for good. The element asks again when
 * `discoInitialized` and `serviceDiscovered` fire.
 * @param {import('shared/chat/toolbar').ChatToolbar} toolbar_el
 * @param {Array<import('lit').TemplateResult>} buttons
 * @returns {Promise<Array<import('lit').TemplateResult>>}
 */
async function addScheduleToolbarButton(toolbar_el, buttons) {
    if (!api.settings.get('isacloud_schedule')) return buttons;
    // Groupchats have no scheduling at all.
    if (toolbar_el.model.get('type') !== PRIVATE_CHAT_TYPE) return buttons;
    buttons.push(html`<converse-isacloud-schedule-menu .model=${toolbar_el.model}></converse-isacloud-schedule-menu>`);
    return buttons;
}

/**
 * `getComposerPanels` handler: the banner, which draws nothing until there is
 * something scheduled.
 * @param {import('shared/chat/composer-panels').default} container
 * @param {import('shared/chat/types').ComposerPanelEntry[]} panels
 * @returns {import('shared/chat/types').ComposerPanelEntry[]}
 */
function addScheduleBanner(container, panels) {
    if (!api.settings.get('isacloud_schedule')) return panels;
    if (container.model.get('type') !== PRIVATE_CHAT_TYPE) return panels;
    panels.push({
        'name': 'isacloud-schedule-banner',
        'order': SCHEDULE_BANNER_ORDER,
        'template': html`<converse-isacloud-schedule-banner
            .model=${container.model}
        ></converse-isacloud-schedule-banner>`,
    });
    return panels;
}

converse.plugins.add('converse-isacloud-schedule-views', {
    // `converse-isacloud-schedule` is the headless half (protocol, storage and
    // the echo), which registers the `api.schedule` namespace. The name carries
    // `-views`, as `converse-omemo-views` does for `converse-omemo`, so that the
    // two halves don't try to register the same plugin name.
    dependencies: ['converse-isacloud-schedule', 'converse-chatview', 'converse-modal'],

    initialize() {
        api.settings.extend({ isacloud_schedule: true });

        // Defined here rather than at module level, so that blacklisting this
        // plugin leaves the elements undefined and the hooks never add them.
        api.elements.define('converse-isacloud-schedule-banner', ScheduleBanner);
        api.elements.define('converse-isacloud-schedule-menu', ScheduleMenu);
        api.elements.define('converse-isacloud-schedule-list', ScheduleListModal);
        api.elements.define('converse-isacloud-schedule-time', ScheduleTimeModal);

        api.listen.on('getToolbarButtons', addScheduleToolbarButton);
        api.listen.on('getComposerPanels', addScheduleBanner);
    },
});
