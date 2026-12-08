/**
 * @typedef {import('plugins/roomslist/view').RoomsList} RoomsList
 * @typedef {import('@converse/headless').MUC} MUC
 */
import { html } from 'lit';
import { api, u } from '@converse/headless';
import { __ } from 'i18n';
import { isArchived } from 'shared/chat/archive.js';
import { getUnreadMsgsDisplay } from 'shared/chat/utils.js';
import tplArchivedLabel from 'shared/chat/templates/archived-label.js';

const { isUniView } = u;

/** @param {MUC} room */
function isCurrentlyOpen(room) {
    return isUniView() && !room.get('hidden');
}

/** @param {MUC} room */
function tplUnreadIndicator(room) {
    return html`<span class="list-item-badge badge badge--muc msgs-indicator">${getUnreadMsgsDisplay(room)}</span>`;
}

function tplActivityIndicator() {
    return html`<span class="list-item-badge badge badge--muc msgs-indicator"></span>`;
}

/**
 * @param {RoomsList} el
 * @param {MUC} room
 */
export function tplRoomItem(el, room) {
    const i18n_leave_room = __('Leave this groupchat');
    const has_unread_msgs = room.get('num_unread_general') || room.get('has_activity');

    const buttons = [];

    if (isArchived(room)) {
        buttons.push(
            tplRoomMenuItem({
                room,
                alt_text: __('Unarchive'),
                text: __('Unarchive'),
                icon_class: 'fa-box-archive',
                btn_class: 'unarchive-room',
                handler: (ev) => el.unarchiveRoom(ev),
            }),
        );
    }

    buttons.push(
        tplRoomMenuItem({
            room,
            alt_text: i18n_leave_room,
            text: __('Leave'),
            icon_class: 'fa-sign-out-alt',
            btn_class: 'close-room',
            handler: (ev) => el.closeRoom(ev),
        }),
    );

    if (api.settings.get('allow_bookmarks') && el.canPinRooms()) {
        if (!el.isRoomPinned(room)) {
            buttons.push(
                tplRoomMenuItem({
                    room,
                    alt_text: __('Pin this groupchat to the top of the list'),
                    text: __('Pin to top'),
                    icon_class: 'fa-thumbtack',
                    btn_class: 'pin-room',
                    handler: (ev) => el.pinRoom(ev),
                }),
            );
        } else {
            buttons.push(
                tplRoomMenuItem({
                    room,
                    alt_text: __('Unpin this groupchat from the top of the list'),
                    text: __('Unpin from top'),
                    icon_class: 'fa-thumbtack',
                    btn_class: 'unpin-room',
                    handler: (ev) => el.unpinRoom(ev),
                }),
            );
        }
    }

    return html` <li
        class="list-item controlbox-padded available-chatroom d-flex flex-row ${isCurrentlyOpen(room) ? 'open' : ''} ${has_unread_msgs ? 'unread-msgs' : ''}"
        data-room-jid="${room.get('jid')}"
    >
        <a
            class="list-item-link open-room available-room w-100"
            data-room-jid="${room.get('jid')}"
            data-room-name="${room.getDisplayName()}"
            title="${__('Click to open this groupchat')}"
            @click=${(ev) => el.openRoom(ev)}
        >
            <converse-avatar
                .model=${room}
                class="avatar avatar-muc"
                name="${room.getDisplayName()}"
                nonce=${room.vcard?.get('vcard_updated')}
                height="30"
                width="30"
            ></converse-avatar>
            <span class="room-name-block">
                <span class="room-name-line">
                    ${
                        room.get('num_unread')
                            ? tplUnreadIndicator(room)
                            : room.get('has_activity')
                              ? tplActivityIndicator()
                              : ''
                    }
                    <span class="room-name">${room.getDisplayName()}</span>
                </span>
                ${isArchived(room) ? tplArchivedLabel() : ''}
            </span>
        </a>

        <converse-dropdown class="btn-group dropstart list-item-action" .items=${buttons}></converse-dropdown>
    </li>`;
}

/**
 * @param {Object} config
 * @param {MUC} config.room
 * @param {string} config.alt_text
 * @param {string} config.text
 * @param {function} config.handler
 * @param {string} config.icon_class
 * @param {string} config.btn_class
 * @returns
 */
function tplRoomMenuItem(config) {
    const { room, alt_text, text, handler, icon_class, btn_class } = config;
    return html`<a
        class="dropdown-item ${btn_class}"
        role="button"
        @click="${handler}"
        tabindex="0"
        data-room-jid="${room.get('jid')}"
        data-room-name="${room.getDisplayName()}"
        title="${alt_text}"
    >
        <converse-icon aria-hidden="true" class="fa ${icon_class}" size="1em"></converse-icon>
        ${text}
    </a>`;
}
