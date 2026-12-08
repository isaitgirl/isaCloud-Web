/**
 * @typedef {import('../view').RecentList} RecentList
 * @typedef {import('@converse/headless').Model} Model
 */
import { html } from 'lit';
import { u } from '@converse/headless';
import { __ } from 'i18n';
import { formatActivityTime, formatUnreadCount, getPreview, getUnreadCount, isPinned, isUnread } from '../utils.js';

/** @param {Model} model */
function isCurrentlyOpen(model) {
    return u.isUniView() && !model.get('hidden') && !model.get('closed');
}

/**
 * @param {string} kind
 */
function tplKindBadge(kind) {
    if (kind === 'channel') {
        return html`<span class="recent-item__kind recent-item__kind--channel" aria-hidden="true">#</span>`;
    }
    return html`<span class="recent-item__kind recent-item__kind--group" aria-hidden="true"
        ><converse-icon class="fa fa-users" size="0.7em" color="#fff"></converse-icon
    ></span>`;
}

/**
 * @param {Model} model
 */
function tplUnreadBadge(model) {
    if (!isUnread(model)) return '';
    const count = getUnreadCount(model);
    if (count > 0) return html`<span class="recent-item__unread">${formatUnreadCount(count)}</span>`;
    return html`<span class="recent-item__dot" aria-hidden="true"></span>`;
}

/**
 * The pin indicator shown on the right of a pinned row. Pinned rows are marked
 * only by this icon; they stay in the single list.
 * @param {Model} model
 */
function tplPinIndicator(model) {
    if (!isPinned(model)) return '';
    const label = __('Pinned conversation');
    return html`<span class="recent-item__pin" role="img" title="${label}" aria-label="${label}">
        <converse-icon class="fa fa-thumbtack" size="0.75em" aria-hidden="true"></converse-icon>
    </span>`;
}

/**
 * One row of the conversation list.
 * @param {RecentList} el
 * @param {{ model: Model, kind: string, activity: number, pinned_order: number }} item
 */
export default function tplRecentRow(el, { model, kind, activity }) {
    const is_room = kind !== 'chat';
    const is_pinned = isPinned(model);
    const is_unread = isUnread(model);
    const preview = getPreview(model);

    return html`<li
        class="recent-item ${is_pinned ? 'pinned' : ''} ${isCurrentlyOpen(model) ? 'open' : ''} ${is_unread ? 'unread' : ''} ${model.get('closed') ? 'closed' : ''}"
        data-jid="${model.get('jid')}"
    >
        <a
            href="#"
            class="recent-item__link"
            title="${__('Click to open this conversation')}"
            @click=${(/** @type {Event} */ ev) => el.openConversation(ev, model)}
        >
            <span class="recent-item__avatar">
                <converse-avatar
                    .model=${model}
                    class="avatar ${is_room ? 'avatar-muc' : ''}"
                    name=${model.getDisplayName()}
                    nonce=${model.vcard?.get('vcard_updated')}
                    height="44"
                    width="44"
                ></converse-avatar>
                ${is_room ? tplKindBadge(kind) : ''} ${tplUnreadBadge(model)}
            </span>
            <span class="recent-item__body">
                <span class="recent-item__name">${model.getDisplayName()}</span>
                <span class="recent-item__preview"
                    >${preview.prefix ? html`<span class="recent-item__prefix">${`${preview.prefix}: `}</span>` : ''}${preview.text}</span
                >
            </span>
            <span class="recent-item__meta">
                <time class="recent-item__time">${formatActivityTime(activity)}</time>
                ${tplPinIndicator(model)}
            </span>
        </a>
        <button
            type="button"
            class="recent-item__archive"
            title="${__('Archive conversation')}"
            aria-label="${__('Archive conversation')}"
            @click=${(/** @type {Event} */ ev) => el.archive(ev, model)}
        >
            <converse-icon class="fa fa-box-archive" size="0.9em"></converse-icon>
        </button>
    </li>`;
}
