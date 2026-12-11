/**
 * @typedef {import('@converse/headless').Model} Model
 */
import { getRoomKind } from './kind.js';

/**
 * Whether a conversation has something the user has not seen yet. A 1:1 chat
 * counts every unread message; a group or channel counts mentions and general
 * activity (`num_unread_general`, or `has_activity` from XEP-0437).
 * @param {Model} model
 * @returns {boolean}
 */
export function isUnread(model) {
    if (getRoomKind(model) === 'chat') return (model.get('num_unread') || 0) > 0;
    return !!(model.get('num_unread_general') || model.get('num_unread') || model.get('has_activity'));
}

/**
 * The number shown in the badge. In a room it is the larger of the mention
 * count and the general count, so the row reflects all the unread messages.
 * @param {Model} model
 * @returns {number}
 */
export function getUnreadCount(model) {
    if (getRoomKind(model) === 'chat') return model.get('num_unread') || 0;
    return Math.max(model.get('num_unread_general') || 0, model.get('num_unread') || 0);
}

/**
 * Whether the unread messages of a conversation are notifications, which is
 * what the badge's colour shows. Same rule as the page-title counter:
 * `num_unread` counts every unread 1:1 message and, in a group or channel, only
 * the mentions. General room activity (`num_unread_general`, `has_activity`) is
 * unread but does not notify.
 *
 * A muted conversation is never notifying. Nothing sets `muted` yet (muting a
 * conversation is still pending); the badge follows it as soon as the feature
 * lands.
 * @param {Model} model
 * @returns {boolean}
 */
export function isNotifyingUnread(model) {
    if (model.get('muted')) return false;
    return (model.get('num_unread') || 0) > 0;
}

/** @param {number} count */
export function formatUnreadCount(count) {
    // A three-digit count does not fit the circular badge, so it becomes an
    // ellipsis, as in the mobile apps.
    return count < 100 ? String(count) : '...';
}
