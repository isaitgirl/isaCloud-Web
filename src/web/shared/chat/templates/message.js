import { html, nothing } from 'lit';
import { converse } from '@converse/headless';
import { shouldRenderMediaFromURL } from '../../../utils/url.js';
import { getAuthorStyle } from '../../../utils/color.js';
import { getHats } from '../utils.js';
import { getReplyQuote } from '../reply-quote.js';
import { __ } from 'i18n';
import 'shared/avatar/avatar.js';
import 'shared/chat/unfurl.js';
import 'shared/chat/reply-context.js';
import 'shared/components/time.js';
import tplSendFailed from './send-failed.js';
import tplSendPending from './send-pending.js';

const { dayjs } = converse.env;

/**
 * @param {import('../message').default} el
 */
export default (el) => {
    const i18n_new_messages = __('New messages');

    const is_first_unread = el.model_with_messages.get('first_unread_id') === el.model.get('id');
    const is_followup = el.model.isFollowup();
    const is_me_message = el.model.isMeCommand();
    const is_retracted = el.model.isRetracted();
    const msgid = el.model.get('msgid');
    const sender = el.model.get('sender');
    const time = el.model.get('time');
    const display_time = el.model.getDisplayTime();
    const pretty_time = dayjs(display_time).format('llll');

    const contact = el.model.occupant || el.model.contact;
    const author_style = getAuthorStyle(contact);

    const hats = getHats(el.model);
    const username = el.model.getDisplayName();

    const is_action = is_me_message || is_retracted;
    const tpl_action_time = is_action
        ? html`<converse-time timestamp="${display_time}" class="chat-msg__time"></converse-time>`
        : '';
    const should_show_header = !is_action && !is_followup;
    const is_unencrypted_warning = el.isUnencryptedWarning();
    const reply_quote = getReplyQuote(el.model, el.model_with_messages);

    // The isaCloud themes put the time inside the bubble, in HH:MM, and the
    // message menu in its top-right corner. Other themes keep the relative
    // time in the heading and the actions beside the body.
    const is_isacloud = !!el.closest('.theme-isacloud, .theme-isacloud-dark');
    const tpl_bubble_time =
        is_isacloud && !is_action
            ? html`<time class="chat-msg__bubble-time" datetime="${display_time}" title="${pretty_time}"
                  >${dayjs(display_time).format('HH:mm')}</time
              >`
            : '';
    // A function, not a shared TemplateResult: the actions are rendered in
    // two different positions depending on whether the message has a bubble.
    const tpl_message_actions = () =>
        html`<converse-message-actions .model=${el.model} ?is_retracted=${is_retracted}></converse-message-actions>`;
    const tpl_reply_context = reply_quote.has_quote
        ? html`<converse-reply-context
              .model=${el.model}
              .model_with_messages=${el.model_with_messages}
          ></converse-reply-context>`
        : '';
    const should_show_avatar = el.shouldShowAvatar() && should_show_header;

    // The model to use for the avatar.
    // Note: it can happen that the contact has not the vcard attribute but the message has.
    const avatar_model = contact?.vcard ? contact : el.model;

    const aria_label = [
        is_retracted
            ? __('Retracted message from %1$s', username)
            : is_me_message
              ? __('Action by %1$s', username)
              : __('Message from %1$s', username),
        pretty_time,
        ...(el.model.get('is_encrypted') ? [__('Encrypted')] : []),
    ].join(', ');

    return html`${
            is_first_unread
                ? html`<div class="message separator" role="separator" aria-label="${i18n_new_messages}">
                      <hr class="separator" />
                      <span class="separator-text">${i18n_new_messages}</span>
                  </div>`
                : ''
        }
        <article
            class="message chat-msg ${el.getExtraMessageClasses()}"
            data-isodate="${time}"
            data-msgid="${msgid}"
            data-from="${el.model.get('from')}"
            data-encrypted="${el.model.get('is_encrypted')}"
            aria-label="${aria_label}"
        >
            <!-- Anchor to allow us to scroll the message into view -->
            <a id="${msgid}" aria-hidden="true"></a>

            ${
                should_show_avatar
                    ? html`<button
                          type="button"
                          class="show-msg-author-modal"
                          @click=${el.showUserModal}
                          aria-hidden="true"
                          tabindex="-1"
                      >
                          <converse-avatar
                              .model=${avatar_model}
                              class="avatar align-self-center"
                              name="${el.model.getDisplayName()}"
                              nonce="${avatar_model.vcard?.get('vcard_updated')}"
                              height="40"
                              width="40"
                              aria-hidden="true"
                          ></converse-avatar>
                      </button>`
                    : ''
            }

            <div class="chat-msg__content chat-msg__content--${sender} ${is_action ? 'chat-msg__content--action' : ''}">
                ${
                    should_show_header
                        ? html`<span class="chat-msg__heading">
                              <span class="chat-msg__author">
                                  <button
                                      type="button"
                                      class="show-msg-author-modal"
                                      @click=${el.showUserModal}
                                      style="${author_style}"
                                  >
                                      ${username}
                                  </button>
                              </span>
                              ${hats.map((h) => html`<span class="badge badge-secondary">${h.title}</span>`)}
                              ${
                                  is_isacloud
                                      ? ''
                                      : html`<converse-time
                                            timestamp="${display_time}"
                                            class="chat-msg__time"
                                        ></converse-time>`
                              }
                              ${
                                  el.model.get('is_encrypted')
                                      ? html`<span class="chat-msg__lock"
                                            ><converse-icon
                                                class="fa fa-lock"
                                                size="1.1em"
                                                aria-label="${__('Encrypted message')}"
                                                role="img"
                                            ></converse-icon
                                        ></span>`
                                      : is_unencrypted_warning
                                        ? html`<span class="chat-msg__lock chat-msg__lock--unencrypted"
                                              ><converse-icon
                                                  class="fa fa-lock"
                                                  size="1.1em"
                                                  title="${__('Unencrypted message')}"
                                                  aria-label="${__('Unencrypted message')}"
                                                  role="img"
                                              ></converse-icon
                                          ></span>`
                                        : ''
                              }
                          </span>`
                        : ''
                }
                ${is_action ? tpl_reply_context : ''}

                <div
                    class="chat-msg__body chat-msg__body--${el.model.get('message_type')} ${
                        el.model.get('received') ? 'chat-msg__body--received' : ''
                    } ${el.model.get('is_delayed') ? 'chat-msg__body--delayed' : ''}"
                    style="position: relative;"
                >
                    <div class="chat-msg__message">
                        ${is_action ? '' : tpl_reply_context}
                        ${
                            is_me_message
                                ? html`<span class="chat-msg__author" style="${author_style}">**${username}</span>`
                                : ''
                        }
                        ${is_retracted ? el.renderRetraction(tpl_action_time) : el.renderMessageText(tpl_action_time)}
                        ${tpl_bubble_time} ${is_action ? '' : tpl_message_actions()}
                    </div>
                    ${el.model.get('send_status') === 'failed' ? tplSendFailed(el) : ''}
                    ${el.model.get('send_status') === 'pending' ? tplSendPending(el) : ''}
                    ${is_action ? tpl_message_actions() : ''}
                </div>

                <converse-reactions .model=${el.model}></converse-reactions>

                ${
                    !is_retracted
                        ? el.model
                              .get('ogp_metadata')
                              ?.map((m) =>
                                  el.model.get('hide_url_previews') === true
                                      ? ''
                                      : html`<converse-message-unfurl
                                            @animationend="${el.onUnfurlAnimationEnd}"
                                            class="${el.model.get('url_preview_transition')}"
                                            jid="${el.model_with_messages?.get('jid')}"
                                            description="${m['og:description'] || ''}"
                                            title="${m['og:title'] || ''}"
                                            image="${
                                                m['og:image'] && shouldRenderMediaFromURL(m['og:image'], 'image')
                                                    ? m['og:image']
                                                    : nothing
                                            }"
                                            site_name="${m['og:site_name'] || ''}"
                                            url="${m['og:url'] || ''}"
                                        ></converse-message-unfurl>`,
                              )
                        : ''
                }
            </div>
        </article>`;
};
