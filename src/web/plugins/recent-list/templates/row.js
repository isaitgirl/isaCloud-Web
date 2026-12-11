/**
 * @typedef {import('../view').RecentList} RecentList
 * @typedef {import('@converse/headless').Model} Model
 */
import { html } from 'lit';
import { u } from '@converse/headless';
import { __ } from 'i18n';
import { isArchived } from 'shared/chat/archive.js';
import tplUnreadBadge from 'shared/chat/templates/unread-badge.js';
import tplBoxArchiveIcon from 'shared/components/templates/box-archive-icon.js';
import { formatActivityTime, getPreview, isPinned, isUnread } from '../utils.js';

/** @param {Model} model */
function isCurrentlyOpen(model) {
    return u.isUniView() && !model.get('hidden') && !model.get('closed');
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
    const is_archived = isArchived(model);
    const preview = getPreview(model);

    return html`<li
        class="recent-item recent-item--${kind} ${is_archived ? 'recent-item--archived' : ''} ${is_pinned ? 'pinned' : ''} ${isCurrentlyOpen(model) ? 'open' : ''} ${is_unread ? 'unread' : ''} ${model.get('closed') ? 'closed' : ''}"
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
                    placeholder=${kind === 'channel' ? '#' : ''}
                    nonce=${model.vcard?.get('vcard_updated')}
                    height="44"
                    width="44"
                ></converse-avatar>
            </span>
            <span class="recent-item__body">
                <span class="recent-item__name">${model.getDisplayName()}</span>
                <span class="recent-item__preview"
                    >${preview.prefix ? html`<span class="recent-item__prefix">${`${preview.prefix}: `}</span>` : ''}${preview.text}</span
                >
            </span>
        </a>
        <div class="recent-item__meta">
            <span class="recent-item__meta-top">
                <time class="recent-item__time">${formatActivityTime(activity)}</time>
                ${tplPinIndicator(model)}
            </span>
            ${tplUnreadBadge(model)}
            <button
                type="button"
                class="recent-item__archive"
                title="${is_archived ? __('Unarchive') : __('Archive conversation')}"
                aria-label="${is_archived ? __('Unarchive') : __('Archive conversation')}"
                @click=${(/** @type {Event} */ ev) => el.archive(ev, model)}
            >
                ${tplBoxArchiveIcon(14)}
            </button>
        </div>
    </li>`;
}
