/**
 * @description
 *  Converse.js plugin which replaces the sidebar of the Chat app with a single
 *  list of conversations (1:1 chats and groupchats), most recent first. The
 *  original rooms and roster lists are still reachable from the contacts view.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { html } from 'lit';
import { _converse, api, constants, converse } from '@converse/headless';
import { __ } from 'i18n';
import { isAltShift, isCtrlOrCmd } from 'plugins/rootview/shortcuts.js';
import { t } from './search/i18n.js';
import { canPin, isConversation, isNotesToSelf, isPinned, togglePin } from './utils.js';
import { getRoomKind } from 'shared/chat/kind.js';
import './view.js';

const { PRIVATE_CHAT_TYPE } = constants;
const IS_MAC = ['Mac', 'iPhone', 'iPad'].some((p) => navigator.platform.startsWith(p));

converse.plugins.add('converse-recent-list', {
    dependencies: [
        'converse-app-chat',
        'converse-roomslist',
        'converse-rosterview',
        'converse-chatboxes',
        'converse-muc',
    ],

    initialize() {
        api.settings.extend({
            show_recent_list: false,
        });

        if (!api.settings.get('show_recent_list')) return;

        const app = api.apps.get('chat');
        if (app) {
            const original = app.renderControlbox;
            app.renderControlbox = () =>
                html`<converse-recent-list .renderContacts=${original}></converse-recent-list>`;
        }

        // The same accelerator as the usual command palettes. The global
        // handler prevents the browser's own Ctrl/Cmd+K only while the list
        // (and therefore the search field) exists.
        api.shortcuts.add({
            id: 'recent-list-search',
            group: __('Conversations'),
            label: IS_MAC ? '⌘+K' : 'Ctrl+K',
            description: t('Focus the conversation search'),
            matches: (ev) => isCtrlOrCmd(ev) && ev.key.toLowerCase() === 'k',
            handler: () => {
                const controlbox = _converse.state.chatboxviews?.get('controlbox');
                /** @type {any} */ (controlbox?.querySelector('converse-recent-list'))?.focusSearch();
            },
        });

        // Match on the physical key, since Option+Shift+L produces a composed
        // character on macOS. `keyCode` is the fallback for WebKit builds that
        // don't fill in `code` here.
        api.shortcuts.add({
            id: 'recent-list-toggle-view',
            group: __('Conversations'),
            label: 'Alt+Shift+L',
            description: __('Switch between the conversation and contact lists'),
            matches: (ev) => isAltShift(ev) && (ev.code === 'KeyL' || ev.keyCode === 76),
            handler: () => {
                const controlbox = _converse.state.chatboxviews?.get('controlbox');
                const list = /** @type {any} */ (controlbox?.querySelector('converse-recent-list'));
                if (!list?.model) return;
                if (list.model.get('view') !== 'contacts') {
                    list.showContacts();
                } else {
                    list.showRecent();
                }
            },
        });

        // The conversation's own header menu exposes the same pin, so the
        // user can pin it without going back to the list. A 1:1 chat also
        // keeps "Remove from list" there, now that rows have no actions menu.
        api.listen.on('getHeadingButtons', (view, buttons) => {
            const model = view.model;
            if (!model || !isConversation(model)) return buttons;

            const pinned = isPinned(model);
            const can_pin = canPin(model);
            const pin_button = {
                'a_class': pinned ? 'unpin-conversation' : 'pin-conversation',
                'handler': (ev) => {
                    ev?.preventDefault?.();
                    togglePin(model);
                },
                'i18n_text': pinned ? __('Unpin from top') : __('Pin to top'),
                'i18n_title': pinned
                    ? __('Unpin from top')
                    : can_pin
                      ? __('Pin to top')
                      : __('You can pin up to 3 conversations'),
                'icon_class': 'fa-thumbtack',
                'name': 'pin-conversation',
                'standalone': false,
                'disabled': !pinned && !can_pin,
            };

            const extra = [pin_button];
            if (model.get('type') === PRIVATE_CHAT_TYPE && !isNotesToSelf(model)) {
                extra.push({
                    'a_class': 'remove-from-list',
                    'handler': async (ev) => {
                        ev?.preventDefault?.();
                        const confirmed = await api.confirm(
                            __('Confirm'),
                            __('Remove this conversation from the list?'),
                        );
                        if (confirmed) model.destroy();
                    },
                    'i18n_text': __('Remove from list'),
                    'i18n_title': __('Remove from list'),
                    'icon_class': 'fa-times',
                    'name': 'remove-from-list',
                    'standalone': false,
                    'disabled': false,
                });
            }

            const names = buttons.map((b) => b.name);
            const close_idx = names.indexOf('close');
            const leave_idx = names.indexOf('signout');
            const idx = close_idx > -1 ? close_idx : leave_idx;
            return idx > -1 ? [...buttons.slice(0, idx), ...extra, ...buttons.slice(idx)] : [...buttons, ...extra];
        });

        // A group (not a channel) takes the 1:1 chats' colour, as in the list.
        api.listen.on('chatRoomViewInitialized', (view) => {
            const update = () => view.classList.toggle('chatroom--group', getRoomKind(view.model) === 'group');
            view.listenTo(view.model.features, 'change', update);
            update();
        });

        // Closing a 1:1 chat keeps it in the list (it is saved as closed).
        // Closing a groupchat still leaves it, so it is removed from the list.
        api.listen.on('shouldDestroyOnClose', (chatbox, should_destroy) => {
            if (chatbox.get('type') === PRIVATE_CHAT_TYPE) return false;
            return should_destroy;
        });
    },
});
