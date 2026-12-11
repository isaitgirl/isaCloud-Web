/**
 * The round unread counter. Shared by the conversation list and the contacts
 * view so both show the same badge and the same colours.
 * @param {import('@converse/headless').Model} model
 */
import { html } from 'lit';
import '../styles/unread-badge.scss';
import { formatUnreadCount, getUnreadCount, isNotifyingUnread, isUnread } from '../unread.js';

export default function tplUnreadBadge(model) {
    if (!isUnread(model)) return '';
    const count = getUnreadCount(model);
    if (count > 0) {
        const text = formatUnreadCount(count);
        const quiet = isNotifyingUnread(model) ? '' : ' unread-badge--quiet';
        // The ellipsis sits on the baseline; a wrapper lifts it to the centre
        // of the circle.
        const ellipsis = text === '...' ? html`<span class="unread-badge__ellipsis">${text}</span>` : text;
        return html`<span class="unread-badge${quiet}">${ellipsis}</span>`;
    }
    return html`<span class="unread-badge__dot" aria-hidden="true"></span>`;
}
