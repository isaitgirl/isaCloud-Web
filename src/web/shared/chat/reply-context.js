/**
 * @copyright 2025, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 * @description A custom element to display reply context for a message
 */
import { api } from '@converse/headless';
import { CustomElement } from 'shared/components/element.js';
import { getReplyQuote } from 'shared/chat/reply-quote.js';
import { html, nothing } from 'lit';
import { __ } from 'i18n';

/**
 * The name of the toast shown when the info button of an unlinked quote is
 * pressed. Shared with the specs.
 */
export const UNLINKED_TOAST_NAME = 'isacloud-reply-unlinked';

/**
 * A custom element that displays the context of the message being replied to.
 */
class ReplyContext extends CustomElement {
    static get properties() {
        return {
            model: { type: Object },
            model_with_messages: { type: Object },
        };
    }

    constructor() {
        super();
        this.model = null;
        this.model_with_messages = null;
    }

    /**
     * Get the message being replied to, if this message is a reply.
     * @returns {import('@converse/headless').BaseMessage|undefined}
     */
    getRepliedMessage() {
        return this.model_with_messages?.getReferencedMessage(this.model.get('reply_to_id'));
    }

    /**
     * Scroll to and highlight the replied message
     * @param {MouseEvent} ev
     */
    scrollToRepliedMessage(ev) {
        ev?.preventDefault();
        const replied_message = this.getRepliedMessage();
        if (!replied_message) return;

        const msgid = replied_message.get('msgid');
        const el = this.closest('.chatbox')?.querySelector(`[data-msgid="${msgid}"]`);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            // Add highlight effect
            el.classList.add('chat-msg--highlighted');
            setTimeout(() => el.classList.remove('chat-msg--highlighted'), 2000);
        }
    }

    /**
     * Explains that the citation is not linked to the original message.
     * @param {MouseEvent} ev
     */
    showUnlinkedHint(ev) {
        ev?.preventDefault();
        ev?.stopPropagation();
        api.toast?.show(UNLINKED_TOAST_NAME, {
            type: 'info',
            body: __('This quote is not linked to the original message'),
        });
    }

    render() {
        // Don't render if message is retracted
        if (this.model.isRetracted()) {
            return nothing;
        }

        const quote = getReplyQuote(this.model, this.model_with_messages);
        if (!quote.has_quote) return nothing;

        const i18n_unlinked = __('This quote is not linked to the original message');
        const text = quote.text || (quote.linked ? __('(empty message)') : __('Replying to a message'));

        const classes = [
            'chat-msg__reply-context',
            quote.linked ? '' : 'chat-msg__reply-context--unlinked',
            quote.unavailable ? 'chat-msg__reply-context--unavailable' : '',
            quote.citation ? 'chat-msg__reply-context--citation' : '',
            quote.can_jump ? 'chat-msg__reply-context--jumpable' : '',
        ]
            .filter((c) => c)
            .join(' ');

        return html`
            <div
                class="${classes}"
                @click=${
                    quote.can_jump ? /** @param {MouseEvent} ev */ (ev) => this.scrollToRepliedMessage(ev) : undefined
                }
            >
                <converse-icon class="fa fa-reply" size="0.9em"></converse-icon>
                ${quote.sender ? html`<span class="chat-msg__reply-sender">${quote.sender}</span>` : ''}
                <span class="chat-msg__reply-text">${text}</span>
                ${
                    quote.show_info
                        ? html`<button
                              type="button"
                              class="chat-msg__reply-info"
                              title="${i18n_unlinked}"
                              aria-label="${i18n_unlinked}"
                              @click=${/** @param {MouseEvent} ev */ (ev) => this.showUnlinkedHint(ev)}
                          >
                              <converse-icon class="fa fa-info-circle" size="1em"></converse-icon>
                          </button>`
                        : ''
                }
            </div>
        `;
    }
}

api.elements.define('converse-reply-context', ReplyContext);
