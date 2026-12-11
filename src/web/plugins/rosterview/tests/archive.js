import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const { stx, u } = converse.env;

const SETTINGS = { view_mode: 'fullscreen', show_recent_list: true, allow_bookmarks: false };

/**
 * @param {any} _converse
 * @returns {Promise<Element>}
 */
async function getRecentList(_converse) {
    await mock.openControlBox(_converse);
    const controlbox = await u.waitUntil(() => _converse.chatboxviews.get('controlbox'));
    return u.waitUntil(() => controlbox.querySelector('converse-recent-list'));
}

/** @param {any} _converse */
const currentList = (_converse) => _converse.chatboxviews.get('controlbox').querySelector('converse-recent-list');

/** @param {Element} list */
const rowJIDs = (list) => Array.from(list.querySelectorAll('.recent-item')).map((el) => el.getAttribute('data-jid'));

/**
 * Archives a chatbox without going through the recent list, so that a test can
 * set up the state before the roster is rendered.
 * @param {any} chatbox
 */
const archive = (chatbox) => u.safeSave(chatbox, { archived: true, 'archived_at': Date.now() });

/** @param {any} _converse */
async function getRoster(_converse) {
    await mock.openControlBox(_converse);
    return u.waitUntil(() => document.querySelector('converse-roster'));
}

describe('Unarchiving a conversation from the contacts view', function () {
    it(
        'is not offered for a contact whose conversation is not archived',
        mock.initConverse(converse, ['connected', 'chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const jid = mock.getContactJID(0);
            await mock.openChatBoxFor(_converse, jid);

            const roster = await getRoster(_converse);
            await u.waitUntil(() => roster.querySelector(`.open-chat[data-jid="${jid}"]`));

            expect(_converse.state.chatboxes.get(jid)).toBeDefined();
            expect(roster.querySelector('.unarchive-conversation')).toBeNull();
        }),
    );

    it(
        'is not offered for a contact who was never talked to',
        mock.initConverse(converse, ['connected', 'chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const jid = mock.getContactJID(0);

            const roster = await getRoster(_converse);
            await u.waitUntil(() => roster.querySelector(`.open-chat[data-jid="${jid}"]`));

            expect(_converse.state.chatboxes.get(jid)).toBeUndefined();
            expect(roster.querySelector('.unarchive-conversation')).toBeNull();
        }),
    );

    it(
        'is offered for a contact whose conversation is archived and clears the archive state',
        mock.initConverse(converse, ['connected', 'chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const jid = mock.getContactJID(0);
            await mock.openChatBoxFor(_converse, jid);
            const chatbox = _converse.state.chatboxes.get(jid);
            archive(chatbox);

            const roster = await getRoster(_converse);
            const button = await u.waitUntil(() => roster.querySelector('.unarchive-conversation'));
            expect(button.getAttribute('title')).toBe('Unarchive');
            expect(button.textContent.trim()).toBe('Unarchive');
            expect(button.querySelector('converse-icon.fa-box-archive')).not.toBeNull();

            vi.spyOn(_converse.api, 'confirm').mockResolvedValue(true);
            button.click();
            await u.waitUntil(() => !roster.querySelector('.unarchive-conversation'));

            expect(chatbox.get('archived')).toBe(false);
            expect(chatbox.get('archived_at')).toBe(0);
        }),
    );

    it(
        'is offered for an unsaved contact whose conversation is archived',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await mock.waitUntilBlocklistInitialized(_converse);
            await mock.waitForRoster(_converse, 'current', 0);
            const sender_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await _converse.handleMessageStanza(stx`
                <message xmlns='jabber:client'
                        id='${_converse.api.connection.get().getUniqueId()}'
                        to='${_converse.bare_jid}'
                        from='${sender_jid}'
                        type='chat'>
                    <body>Hello</body>
                </message>`);
            const chatbox = _converse.state.chatboxes.get(sender_jid);
            expect(chatbox).toBeDefined();
            archive(chatbox);

            const roster = await getRoster(_converse);
            const button = await u.waitUntil(() => roster.querySelector('.unarchive-conversation'));
            expect(button.closest('converse-roster-contact').querySelector('.contact-name').textContent).toBe(
                'Mercutio',
            );

            vi.spyOn(_converse.api, 'confirm').mockResolvedValue(true);
            button.click();
            await u.waitUntil(() => !roster.querySelector('.unarchive-conversation'));
            expect(chatbox.get('archived')).toBe(false);
        }),
    );

    it(
        'is offered for a requesting contact whose conversation is archived',
        mock.initConverse(converse, ['connected', 'chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            await mock.createContacts(_converse, 'requesting', 1);
            const jid = mock.req_names.sort()[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, jid);
            const chatbox = _converse.state.chatboxes.get(jid);
            archive(chatbox);

            const roster = await getRoster(_converse);
            const button = await u.waitUntil(() => roster.querySelector('.unarchive-conversation'));
            expect(button.closest('.list-item').classList.contains('requesting-xmpp-contact')).toBe(true);

            vi.spyOn(_converse.api, 'confirm').mockResolvedValue(true);
            button.click();
            await u.waitUntil(() => !roster.querySelector('.unarchive-conversation'));
            expect(chatbox.get('archived')).toBe(false);
        }),
    );

    it(
        'brings the conversation back to the recent list',
        mock.initConverse(converse, ['connected', 'chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const jid = mock.getContactJID(0);
            await mock.openChatBoxFor(_converse, jid);
            const chatbox = _converse.state.chatboxes.get(jid);

            const list = await getRecentList(_converse);
            await u.waitUntil(() => rowJIDs(list).includes(jid));

            // Archive from the recent list, as the user does.
            const archive_btn = await u.waitUntil(() =>
                list.querySelector(`.recent-item[data-jid="${jid}"] .recent-item__archive`),
            );
            vi.spyOn(_converse.api, 'confirm').mockResolvedValue(true);
            archive_btn.click();
            await u.waitUntil(() => !rowJIDs(currentList(_converse)).includes(jid));
            expect(chatbox.get('archived')).toBe(true);

            // The contacts view is where an archived conversation is brought back.
            // The "Archived" label is gone: the archived filter in the recent
            // list is the way back now.
            currentList(_converse).querySelector('.recent-list__contacts-btn').click();
            const roster = await u.waitUntil(() => currentList(_converse).querySelector('converse-roster'));
            expect(roster.querySelector(`.open-chat[data-jid="${jid}"] .archived-label`)).toBeNull();
            const unarchive_btn = await u.waitUntil(() => roster.querySelector('.unarchive-conversation'));
            unarchive_btn.click();
            await u.waitUntil(() => chatbox.get('archived') === false);

            currentList(_converse).querySelector('.recent-list__back').click();
            await u.waitUntil(() => rowJIDs(currentList(_converse)).includes(jid));
        }),
    );
});
