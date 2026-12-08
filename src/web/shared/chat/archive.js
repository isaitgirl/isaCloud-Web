/**
 * @description
 *  Archiving a conversation: it leaves the recent list and stays reachable
 *  from the contacts view (roster and rooms list), like the archived rows of
 *  other chat apps. The state lives on the chatbox, next to `pinned_order`, and
 *  is local to this browser for now; PEP sync with the mobile apps comes later.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { constants, u } from '@converse/headless';

const { CHATROOMS_TYPE } = constants;

/**
 * @typedef {import('@converse/headless').Model} Model
 */

/**
 * @param {Model} model
 * @returns {boolean}
 */
export function isRoom(model) {
    return model?.get('type') === CHATROOMS_TYPE;
}

/**
 * Whether a conversation is archived. Archived conversations are hidden from
 * the recent list until a new message (1:1) or a mention (group/channel)
 * arrives, or until they are unarchived from the contacts view.
 * @param {Model} [model]
 * @returns {boolean}
 */
export function isArchived(model) {
    return !!model?.get('archived');
}

/**
 * The time of the most recent message, in milliseconds, or 0. Used to keep the
 * archive watermark above every known message, even when the server clock is
 * ahead of this browser and a message looks newer than the moment it arrived.
 * @param {Model} model
 * @returns {number}
 */
function latestMessageTime(model) {
    const messages = /** @type {any} */ (model).messages?.models ?? [];
    for (let i = messages.length - 1; i >= 0; i--) {
        const ms = new Date(messages[i].get('time')).getTime();
        if (!Number.isNaN(ms)) return ms;
    }
    return 0;
}

/**
 * Archives a conversation and marks it as read, so that the row can leave the
 * list without keeping an unread badge behind. `archived_at` is the watermark
 * used to tell new activity from what was already there.
 * @param {Model} model
 */
export function archiveConversation(model) {
    if (!model) return;

    if (!isRoom(model)) {
        // The normal read path, which sends the `displayed` marker when there
        // is something unread.
        /** @type {any} */ (model).clearUnreadMsgCounter?.();
    }

    u.safeSave(model, {
        archived: true,
        // The newest message already in the conversation, so that anything
        // fetched later (a MAM page, a message received while offline) is
        // newer even if this browser's clock disagrees with the server's.
        'archived_at': latestMessageTime(model) || Date.now(),
        'pinned_order': 0,
        'num_unread': 0,
        // The room may not be open, so its counters are cleared without
        // sending a marker to the groupchat.
        ...(isRoom(model) ? { 'num_unread_general': 0, 'has_activity': false } : null),
    });
}

/**
 * Brings an archived conversation back to the recent list.
 * @param {Model} model
 */
export function unarchiveConversation(model) {
    if (!isArchived(model)) return;
    u.safeSave(model, { archived: false, 'archived_at': 0 });
}
