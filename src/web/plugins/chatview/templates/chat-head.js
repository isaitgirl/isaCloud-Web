import { html } from 'lit';
import { until } from 'lit/directives/until.js';
import { _converse, constants, u } from '@converse/headless';
import { __ } from 'i18n';
import { getRoomKind } from 'shared/chat/kind.js';
import { getStandaloneButtons, getDropdownButtons } from 'shared/chat/utils.js';

const { HEADLINES_TYPE } = constants;

/**
 * @param {import('../heading').default} el
 * @returns {import('lit').TemplateResult}
 */
export default (el) => {
    const { jid, type } = el.model.attributes;
    const heading_buttons_promise = el.getHeadingButtons();
    const showUserDetailsModal = /** @param {Event} ev */ (ev) => el.showUserDetailsModal(ev);

    // The contact's status message, as last received in a presence stanza.
    // It's kept on the contact rather than on the chat, and our own profile
    // spells it differently: there `status` is the availability ('away',
    // 'dnd') and the free text is `status_message`.
    const contact = el.model.contact;
    const status =
        contact instanceof _converse.exports.Profile ? contact.get('status_message') : contact?.get('status');
    // Our own profile's status is not the status of a contact, so it is not
    // shown as the description of the "Notes to self" chat.
    const is_self = u.isSameBareJID(jid, _converse.session.get('bare_jid'));

    const i18n_profile = __("The User's Profile Image");
    const display_name = el.model.getDisplayName();
    const placeholder = getRoomKind(el.model) === 'channel' ? '#' : '';
    const avatar = html`<span title="${i18n_profile}">
        <converse-avatar
            .model=${el.model.contact || el.model}
            class="avatar chat-msg__avatar"
            name="${display_name}"
            placeholder=${placeholder}
            nonce=${el.model.contact?.vcard?.get('vcard_updated')}
            height="40"
            width="40"
        ></converse-avatar
    ></span>`;

    // `chatbox-title--no-desc` unconditionally: the status message sits inside
    // the title row here, in the column beside the avatar, rather than on a row
    // of its own below it, so the title keeps its bottom padding either way.
    return html`
        <div class="chatbox-title chatbox-title--no-desc">
            <div class="chatbox-title--row">
                ${
                    !_converse.api.settings.get('singleton')
                        ? html`<converse-controlbox-navback jid="${jid}"></converse-controlbox-navback>`
                        : ''
                }
                ${
                    type !== HEADLINES_TYPE
                        ? html`<a class="show-msg-author-modal" @click=${showUserDetailsModal}>${avatar}</a>`
                        : ''
                }
                <div class="chatbox-title__details">
                    <div class="chatbox-title__text" title="${jid}" role="heading" aria-level="2">
                        ${
                            type !== HEADLINES_TYPE
                                ? html`<a class="user show-msg-author-modal" @click=${showUserDetailsModal}
                                      >${display_name}</a
                                  >`
                                : display_name
                        }
                    </div>
                    ${status && !is_self ? html`<p class="chat-head__desc">${status}</p>` : ''}
                </div>
            </div>
            <div class="chatbox-title__buttons btn-toolbar g-0">
                ${until(getStandaloneButtons(heading_buttons_promise), '')}
                ${until(getDropdownButtons(heading_buttons_promise), '')}
            </div>
        </div>
    `;
};
