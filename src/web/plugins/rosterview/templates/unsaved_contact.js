import { __ } from 'i18n';
import { api, _converse } from '@converse/headless';
import { html } from 'lit';
import tplUnreadBadge from 'shared/chat/templates/unread-badge.js';
import { isUnread } from 'shared/chat/unread.js';
import { tplDetailsButton, tplRemoveButton, tplUnarchiveButton } from './roster_item.js';

/**
 * @param {import('../contactview').default} el
 */
function tplAddContactButton(el) {
    const display_name = el.model.getDisplayName();
    const i18n_add_contact = __('Click to add %1$s as a contact', display_name);
    return html`<a
        class="dropdown-item add-contact"
        role="button"
        @click="${(ev) => el.addContact(ev)}"
        title="${i18n_add_contact}"
    >
        <converse-icon class="fa fa-user-plus" size="1.5em"></converse-icon>
        ${__('Save as contact')}
    </a>`;
}

/**
 * @param {import('../contactview').default} el
 */
export default (el) => {
    const unread = isUnread(el.model);
    const display_name = el.model.getDisplayName();
    const jid = el.model.get('jid');
    const i18n_chat = __('Click to chat with %1$s (XMPP address: %2$s)', display_name, jid);
    const unarchive = tplUnarchiveButton(el);
    const btns = [
        tplDetailsButton(el),
        tplAddContactButton(el),
        ...(unarchive ? [unarchive] : []),
        ...(api.settings.get('allow_contact_removal') ? [tplRemoveButton(el)] : []),
    ];

    return html`
        <a
            class="list-item-link cbox-list-item open-chat ${unread ? 'unread-msgs' : ''}"
            title="${i18n_chat}"
            href="#"
            data-jid=${jid}
            @click=${el.openChat}
        >
            <span>
                <converse-avatar
                    .model=${el.model}
                    class="avatar"
                    name="${el.model.getDisplayName()}"
                    nonce=${el.model.vcard?.get('vcard_updated')}
                    height="30"
                    width="30"
                ></converse-avatar>
            </span>
            <span class="contact-name-block">
                <span class="contact-name ${unread ? 'unread-msgs' : ''}">${display_name}</span>
            </span>
        </a>
        ${tplUnreadBadge(el.model)}
        <span class="contact-actions">
            <converse-dropdown class="btn-group dropstart list-item-action" .items=${btns}></converse-dropdown>
        </span>
    `;
};
