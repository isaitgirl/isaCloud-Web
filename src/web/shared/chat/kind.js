/**
 * @typedef {import('@converse/headless').Model} Model
 * @typedef {'chat'|'group'|'channel'} ConversationKind
 */
import { constants } from '@converse/headless';

const { CHATROOMS_TYPE } = constants;

/**
 * The kind of a conversation, for the UI.
 *
 * A group is a members-only, non-anonymous room; every other room is a channel.
 * See https://docs.modernxmpp.org/client/groupchat/
 *
 * A room whose disco#info has not been fetched yet is treated as a group, as the
 * isaCloud Android app does: `MUC.isGroup()` alone cannot tell "not a group"
 * from "not known yet", and at the protocol layer unknown must not mean group.
 *
 * @param {Model} model
 * @returns {ConversationKind}
 */
export function getRoomKind(model) {
    if (model.get('type') !== CHATROOMS_TYPE) return 'chat';
    const muc = /** @type {import('@converse/headless').MUC} */ (model);
    if (!muc.features?.get('fetched')) return 'group';
    return muc.isGroup?.() ? 'group' : 'channel';
}
