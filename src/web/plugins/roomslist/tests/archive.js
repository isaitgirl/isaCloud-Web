import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const { stx, u } = converse.env;

const ROOM = 'lounge@montague.lit';
const SETTINGS = { view_mode: 'fullscreen', show_recent_list: true, allow_bookmarks: false };

/** @param {any} _converse */
async function getRoomsList(_converse) {
    await mock.openControlBox(_converse);
    const controlbox = await u.waitUntil(() => _converse.chatboxviews.get('controlbox'));
    return u.waitUntil(() => controlbox.querySelector('converse-rooms-list'));
}

/** @param {any} _converse */
const currentList = (_converse) => _converse.chatboxviews.get('controlbox').querySelector('converse-recent-list');

/** @param {Element} list */
const rowJIDs = (list) => Array.from(list.querySelectorAll('.recent-item')).map((el) => el.getAttribute('data-jid'));

/** @param {any} _converse */
async function openRoom(_converse, muc_jid) {
    _converse.api.rooms.open(muc_jid, { nick: 'romeo' });
    await mock.waitForMUCDiscoInfo(_converse, muc_jid);
    return u.waitUntil(() => _converse.state.chatboxes.get(muc_jid));
}

/** @param {string} muc_jid */
const mucMessage = (muc_jid) => stx`
    <message from="${muc_jid}/capulet"
             id="${u.getUniqueId()}"
             to="romeo@montague.lit"
             type="groupchat"
             xmlns="jabber:client">
        <body>Bem-vindo</body>
    </message>`;

describe('Unarchiving a groupchat from the contacts view', function () {
    it(
        'is not offered when the room is not archived',
        mock.initConverse(converse, ['connected', 'chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            const list = await getRoomsList(_converse);
            await openRoom(_converse, ROOM);
            await u.waitUntil(() => list.querySelector(`.available-chatroom[data-room-jid="${ROOM}"]`));

            expect(list.querySelector('.unarchive-room')).toBeNull();
            expect(list.querySelector('.close-room')).not.toBeNull();
        }),
    );

    it(
        'is offered when the room is archived and clears the archive state',
        mock.initConverse(converse, ['connected', 'chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            const list = await getRoomsList(_converse);
            const room = await openRoom(_converse, ROOM);
            await u.waitUntil(() => list.querySelector(`.available-chatroom[data-room-jid="${ROOM}"]`));
            expect(list.querySelector('.unarchive-room')).toBeNull();

            u.safeSave(room, { archived: true, 'archived_at': Date.now() });
            const button = await u.waitUntil(() => list.querySelector(`.unarchive-room[data-room-jid="${ROOM}"]`));
            expect(button.textContent.trim()).toBe('Unarchive');
            expect(button.querySelector('converse-icon.fa-box-archive')).not.toBeNull();

            // "Unarchive" comes before "Leave".
            const leave = list.querySelector(`.close-room[data-room-jid="${ROOM}"]`);
            expect(button.compareDocumentPosition(leave) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

            button.click();
            await u.waitUntil(() => !list.querySelector('.unarchive-room'));

            expect(room.get('archived')).toBe(false);
            expect(room.get('archived_at')).toBe(0);
        }),
    );

    it(
        'brings the groupchat back to the recent list',
        mock.initConverse(converse, ['connected', 'chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            await mock.openControlBox(_converse);
            const room = await mock.openAndEnterMUC(_converse, ROOM, 'romeo');
            await room.handleMessageStanza(mucMessage(ROOM));

            const list = await u.waitUntil(() => currentList(_converse));
            await u.waitUntil(() => rowJIDs(list).includes(ROOM));
            const archive_btn = await u.waitUntil(() =>
                list.querySelector(`.recent-item[data-jid="${ROOM}"] .recent-item__archive`),
            );
            archive_btn.click();
            await u.waitUntil(() => !rowJIDs(currentList(_converse)).includes(ROOM));
            expect(room.get('archived')).toBe(true);

            currentList(_converse).querySelector('.recent-list__contacts-btn').click();
            const rooms_list = await u.waitUntil(() => currentList(_converse).querySelector('converse-rooms-list'));
            const archived_label = await u.waitUntil(() =>
                rooms_list.querySelector(`.available-chatroom[data-room-jid="${ROOM}"] .archived-label`),
            );
            expect(archived_label.textContent.trim()).toBe('Archived');
            expect(archived_label.querySelector('converse-icon.fa-box-archive')).not.toBeNull();
            const unarchive_btn = await u.waitUntil(() =>
                rooms_list.querySelector(`.unarchive-room[data-room-jid="${ROOM}"]`),
            );
            unarchive_btn.click();
            expect(room.get('archived')).toBe(false);
            await u.waitUntil(() => !rooms_list.querySelector('.archived-label'));

            currentList(_converse).querySelector('.recent-list__back').click();
            await u.waitUntil(() => rowJIDs(currentList(_converse)).includes(ROOM));
        }),
    );
});
