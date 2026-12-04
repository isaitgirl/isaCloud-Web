/**
 * @copyright 2024, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { html } from 'lit';
import { _converse, api, constants, converse, u } from '@converse/headless';
import './view.js';
import ChatBoxViews from './container.js';
import { openConversationRouted } from './navigation.js';
import { markUserOpened } from './view.js';
import { addShortcuts } from './shortcuts.js';
import 'plugins/rootview/index.js';

import './styles/chats.scss';

let focus_request = 0;

/**
 * Focus the composer after a user-initiated open. The view may not exist yet
 * when routing goes through the URL hash, and the rich composer is created
 * asynchronously, so wait for both. A modal (join, nickname, add-contact) keeps
 * the focus.
 * @param {string} jid
 * @returns {Promise<void>}
 */
async function focusComposerAfterOpen(jid) {
    const request = ++focus_request;
    if (!api.settings.get('auto_focus')) return;

    const bare_jid = converse.env.Strophe.getBareJidFromJid(jid.toLowerCase());
    const view = await u.waitUntil(() => _converse.state.chatboxviews?.get(bare_jid), 2000).catch(() => null);
    if (!view || request !== focus_request || !view.isConnected) return;

    const visible = await u.waitUntil(() => !view.model?.get('hidden'), 1000).catch(() => false);
    if (!visible || request !== focus_request || !view.isConnected) return;

    // The MUC composer only exists once the room is entered. Wait for the
    // bottom panel's own form, so an occupant sidebar form isn't mistaken for
    // the room's composer.
    const form = await u
        .waitUntil(
            () => {
                const panel = view.getBottomPanel?.();
                return panel?.querySelector('converse-message-form, converse-muc-message-form');
            },
            view.model?.get('type') === constants.CHATROOMS_TYPE ? 5000 : 2000,
        )
        .catch(() => null);
    if (!form || request !== focus_request || !view.isConnected) return;

    // A join/nickname/password modal that is still open keeps the focus.
    if (document.querySelector('#converse-modals .modal.show, .modal.show')) return;

    view.maybeFocus();
}

/**
 * On the empty "no conversation" screen, Escape returns the sidebar from the
 * contacts view to the recent conversations. It does the same when the focus
 * is inside the contacts panel, even with a conversation open. The first
 * Escape, which closes an open conversation, is already `preventDefault`ed by
 * the composer.
 * @param {KeyboardEvent} ev
 */
function onPlaceholderEscape(ev) {
    if (ev.key !== 'Escape' || ev.defaultPrevented || document.querySelector('.modal.show')) return;

    const active = document.activeElement;
    if (active?.matches?.('input, textarea, [contenteditable="true"]')) return;

    const recent_list = /** @type {any} */ (document.querySelector('converse-recent-list'));
    if (!recent_list?.model || recent_list.model.get('view') === 'recent') return;

    // The contacts panel keeps Escape for itself only while it has the focus;
    // the empty screen keeps working wherever the focus is.
    const in_contacts_panel = active instanceof Element && recent_list.contains(active);
    if (!in_contacts_panel && !document.querySelector('.chat-placeholder')) return;

    ev.preventDefault();
    recent_list.showRecent();
}

converse.plugins.add('converse-app-chat', {
    dependencies: ['converse-rootview', 'converse-chatboxes', 'converse-vcard'],

    initialize() {
        api.promises.add(['chatBoxViewsInitialized']);

        // Configuration values for this plugin
        // ====================================
        // Refer to docs/source/configuration.rst for explanations of these
        // configuration settings.
        api.settings.extend({ animate: true });

        api.apps.add({
            name: 'chat',
            title: 'Chat',
            icon: 'fa-comments',
            primary: true,
            render: () => {
                const extra_classes = api.settings.get('singleton') ? ['converse-singleton'] : [];
                extra_classes.push(`converse-${api.settings.get('view_mode')}`);
                return html`<converse-app-chat
                    class="converse-app row justify-content-start g-0 ${extra_classes.join(' ')}"
                ></converse-app-chat>`;
            },
            renderControlbox: () => html`
                <converse-headlines-feeds-list class="controlbox-section"></converse-headlines-feeds-list>
                <div id="chatrooms" class="controlbox-section">
                    <converse-rooms-list></converse-rooms-list>
                </div>
                ${
                    api.settings.get('authentication') === constants.ANONYMOUS
                        ? ''
                        : html`<div id="converse-roster" class="controlbox-section">
                              <converse-roster />
                          </div>`
                }
            `,
        });

        if (api.settings.get('apps')?.includes('chat')) addShortcuts();

        const chatboxviews = new ChatBoxViews();
        Object.assign(_converse, { chatboxviews }); // XXX DEPRECATED
        Object.assign(_converse.state, { chatboxviews });

        /************************ BEGIN Event Handlers ************************/
        api.listen.on('chatBoxesInitialized', () => {
            _converse.state.chatboxes.on('destroy', (m) => chatboxviews.remove(m.get('jid')));
        });

        // The Chat app owns router navigation. The individual plugins announce
        // intent by triggering `openConversation`, so the dependency arrow stays
        // app -> plugin.
        api.listen.on(
            'openConversation',
            /** @param {{ view: 'chat'|'room', jid: string, attrs?: object, focus_composer?: boolean }} data */
            ({ view, jid, attrs, focus_composer = true }) => {
                // A conversation opened before the boot empty-state hide runs (an
                // `xmpp:` link arriving on a cold page, for example) must survive it.
                markUserOpened(jid);
                // The Chat app's views only exist while it is the active app.
                if (api.apps.getActive?.()?.name !== 'chat') api.apps.switch('chat');
                openConversationRouted(view, jid, attrs);
                if (focus_composer) {
                    focusComposerAfterOpen(jid);
                } else {
                    // Cancel a focus still waiting from an earlier open.
                    focus_request += 1;
                }
            },
        );

        document.addEventListener('keydown', onPlaceholderEscape);
        api.listen.on('cleanup', () => Object.assign(_converse, { chatboxviews: null })); // DEPRECATED
        api.listen.on('cleanup', () => delete _converse.state.chatboxviews);
        api.listen.on('cleanup', () => document.removeEventListener('keydown', onPlaceholderEscape));
        /************************ END Event Handlers ************************/

        Object.assign(converse, {
            /**
             * Public API method which will ensure that the #conversejs element
             * is inserted into a container element.
             *
             * This method is useful when the #conversejs element has been
             * detached from the DOM somehow.
             * @async
             * @memberOf converse
             * @method insertInto
             * @param {HTMLElement} container
             * @example
             * converse.insertInto(document.querySelector('#converse-container'));
             */
            insertInto(container) {
                const el = chatboxviews.el;
                if (el && !container.contains(el)) {
                    container.insertAdjacentElement('afterbegin', el);
                } else if (!el) {
                    throw new Error('Cannot insert non-existing #conversejs element into the DOM');
                }
            },
        });
    },
});
