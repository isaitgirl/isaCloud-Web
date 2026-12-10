import { describe, expect, it, vi } from 'vitest';
import mock from '../../../tests/mock.js';
import converse from '../../../dist/converse-headless.js';

const { u } = converse.env;

const T = {
    older: '2026-12-01T09:00:00Z',
    old: '2026-12-01T10:00:00Z',
    new1: '2026-12-01T11:00:00Z',
    new2: '2026-12-01T12:00:00Z',
    new3: '2026-12-01T13:00:00Z',
};

const CONTACT = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
const OTHER_CONTACT = mock.cur_names[1].replace(/ /g, '.').toLowerCase() + '@montague.lit';

/**
 * Open (and load the messages of) a one-on-one chat.
 * @param {Object} _converse
 * @param {string} [jid]
 * @param {boolean} [hidden]
 */
async function openChat(_converse, jid = CONTACT, hidden = true) {
    await mock.waitForRoster(_converse, 'current');
    const chat = await _converse.api.chats.get(jid, {}, true);
    await chat.messages.fetched;
    chat.save({ hidden });
    return chat;
}

/**
 * Add a message to a conversation, archived as if it had come from MAM.
 * @param {Object} _converse
 * @param {import('../../chat/model').default|import('../../muc/muc').default} chat
 * @param {Object} options
 */
function addMessage(
    _converse,
    chat,
    { id, time, sender = 'them', body = 'Hello', archive_id = `${id}-archive`, extra = {} },
) {
    const jid = chat.get('jid');
    const bare = _converse.session.get('bare_jid');
    const is_muc = chat.get('type') === 'chatroom';
    const archive_by = is_muc ? jid : bare;

    return chat.messages.create({
        id,
        'type': is_muc ? 'groupchat' : 'chat',
        body,
        sender,
        'from': sender === 'me' ? (is_muc ? `${jid}/romeo` : bare) : is_muc ? `${jid}/someone` : jid,
        'to': bare,
        time,
        'is_archived': true,
        'is_delayed': true,
        [`stanza_id ${archive_by}`]: archive_id,
        ...(is_muc ? { nick: sender === 'me' ? 'romeo' : 'someone', references: [] } : {}),
        ...extra,
    });
}

/**
 * Store a reading watermark on a conversation.
 * @param {Object} _converse
 * @param {import('../../chat/model').default|import('../../muc/muc').default} chat
 */
function setWatermark(_converse, chat, { id, at, initialized = true }) {
    const is_muc = chat.get('type') === 'chatroom';
    chat.save({
        'last_displayed_id': id,
        'last_displayed_by': is_muc ? chat.get('jid') : _converse.session.get('bare_jid'),
        'last_displayed_at': at,
        ...(initialized ? { 'mam_unread_initialized': true } : {}),
    });
}

/**
 * Clear the watermark and adoption flag, as on a conversation that was never
 * reconciled before.
 * @param {import('../../chat/model').default|import('../../muc/muc').default} chat
 */
function resetWatermark(chat) {
    chat.save({
        'last_displayed_id': undefined,
        'last_displayed_by': undefined,
        'last_displayed_at': undefined,
        'mam_unread_initialized': undefined,
    });
}

describe('Reconciling the unread counters with the reading watermark', function () {
    it(
        'counts archived messages after the watermark of a hidden conversation',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const { api } = _converse;
            api.settings.set('mam_unread', true);
            const chat = await openChat(_converse);

            addMessage(_converse, chat, { id: 'older', time: T.older });
            addMessage(_converse, chat, { id: 'old', time: T.old });
            setWatermark(_converse, chat, { id: 'old-archive', at: T.old });
            chat.save({ num_unread: 0 });

            addMessage(_converse, chat, { id: 'new-1', time: T.new1 });
            addMessage(_converse, chat, { id: 'mine', time: T.new1, sender: 'me' });
            addMessage(_converse, chat, { id: 'info', time: T.new1, extra: { type: 'info' } });
            addMessage(_converse, chat, { id: 'retracted', time: T.new1, extra: { retracted: T.new1 } });
            addMessage(_converse, chat, { id: 'reaction', time: T.new1, extra: { reaction_to_id: 'new-1' } });
            addMessage(_converse, chat, { id: 'empty', time: T.new1, extra: { body: undefined } });
            addMessage(_converse, chat, { id: 'key', time: T.new1, extra: { body: undefined, is_only_key: true } });
            addMessage(_converse, chat, { id: 'new-2', time: T.new2 });

            await api.unread.reconcile(chat);

            expect(chat.get('num_unread')).toBe(2);
            expect(chat.get('first_unread_id')).toBe('new-1');

            // Reconciling again doesn't duplicate the count.
            await api.unread.reconcile(chat);
            expect(chat.get('num_unread')).toBe(2);
            expect(chat.get('first_unread_id')).toBe('new-1');
        }),
    );

    it(
        'adopts the newest message instead of counting an old conversation on its first run',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const { api } = _converse;
            api.settings.set('mam_unread', true);
            const chat = await openChat(_converse);
            resetWatermark(chat);

            addMessage(_converse, chat, { id: 'a', time: T.old });
            addMessage(_converse, chat, { id: 'b', time: T.new1 });
            addMessage(_converse, chat, { id: 'c', time: T.new2 });
            chat.save({ num_unread: 0 });

            await api.unread.reconcile(chat);

            expect(chat.get('num_unread')).toBe(0);
            expect(chat.get('last_displayed_id')).toBe('c-archive');
            expect(chat.get('last_displayed_at')).toBe(T.new2);
            expect(chat.get('mam_unread_initialized')).toBe(true);
        }),
    );

    it(
        'preserves the live unread counters when adopting a conversation',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const { api } = _converse;
            api.settings.set('mam_unread', true);
            const chat = await openChat(_converse, OTHER_CONTACT);
            resetWatermark(chat);

            addMessage(_converse, chat, { id: 'a', time: T.old });
            addMessage(_converse, chat, { id: 'b', time: T.new1 });
            chat.save({ num_unread: 2, first_unread_id: 'live' });

            await api.unread.reconcile(chat);

            expect(chat.get('num_unread')).toBe(2);
            expect(chat.get('first_unread_id')).toBe('live');
            expect(chat.get('last_displayed_id')).toBeUndefined();
            expect(chat.get('mam_unread_initialized')).toBe(true);
        }),
    );

    it(
        'zeroes a visible conversation, advances the watermark and publishes it',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const { api } = _converse;
            api.settings.set('mam_unread', true);
            const chat = await openChat(_converse, CONTACT, false);

            addMessage(_converse, chat, { id: 'old', time: T.old });
            setWatermark(_converse, chat, { id: 'old-archive', at: T.old });
            addMessage(_converse, chat, { id: 'new', time: T.new1 });
            chat.save({ num_unread: 3, first_unread_id: 'new' });

            const mark_displayed = vi.spyOn(api.mds, 'markDisplayed').mockImplementation(() => {});

            await api.unread.reconcile(chat);

            expect(chat.get('num_unread')).toBe(0);
            expect(chat.get('num_unread_general')).toBeUndefined();
            expect(chat.get('first_unread_id')).toBeUndefined();
            expect(chat.get('last_displayed_id')).toBe('new-archive');
            expect(chat.get('last_displayed_at')).toBe(T.new1);
            expect(mark_displayed).toHaveBeenCalledWith(chat);
        }),
    );

    it(
        'applies a reading announced by another device and stops counting there',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const { api } = _converse;
            api.settings.set('mam_unread', true);
            const chat = await openChat(_converse);

            addMessage(_converse, chat, { id: 'old', time: T.old });
            setWatermark(_converse, chat, { id: 'old-archive', at: T.old });
            addMessage(_converse, chat, { id: 'mid', time: T.new1 });
            addMessage(_converse, chat, { id: 'new', time: T.new2 });
            chat.save({ num_unread: 2, first_unread_id: 'mid' });

            vi.spyOn(api.mds, 'getDisplayed').mockReturnValue({
                'by': _converse.session.get('bare_jid'),
                'id': 'new-archive',
            });

            await api.unread.reconcile(chat);

            expect(chat.get('last_displayed_id')).toBe('new-archive');
            expect(chat.get('last_displayed_at')).toBe(T.new2);
            expect(chat.get('num_unread')).toBe(0);
            expect(chat.get('first_unread_id')).toBeUndefined();
        }),
    );

    it(
        'reconciles when a MAM result has been processed',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const { api } = _converse;
            api.settings.set('mam_unread', true);
            const chat = await openChat(_converse);

            addMessage(_converse, chat, { id: 'old', time: T.old });
            setWatermark(_converse, chat, { id: 'old-archive', at: T.old });
            addMessage(_converse, chat, { id: 'new', time: T.new1 });
            chat.save({ num_unread: 0 });

            api.trigger('mamMessagesProcessed', chat);

            await u.waitUntil(() => chat.get('num_unread') === 1);
            expect(chat.get('first_unread_id')).toBe('new');
        }),
    );

    it(
        'counts general messages and mentions differently in a MUC',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const { api } = _converse;
            api.settings.set('mam_unread', true);
            const muc = await mock.openAndEnterMUC(_converse, 'lounge@montague.lit', 'romeo');
            muc.save({ hidden: true });

            addMessage(_converse, muc, { id: 'old', time: T.old });
            setWatermark(_converse, muc, { id: 'old-archive', at: T.old });
            muc.save({ num_unread: 0, num_unread_general: 0 });

            addMessage(_converse, muc, { id: 'm1', time: T.new1 });
            addMessage(_converse, muc, { id: 'm2', time: T.new2, body: 'hello romeo' });
            addMessage(_converse, muc, {
                id: 'm3',
                time: T.new3,
                extra: { references: [{ type: 'mention', 'value': 'romeo' }] },
            });

            await api.unread.reconcile(muc);

            expect(muc.get('num_unread_general')).toBe(3);
            expect(muc.get('num_unread')).toBe(2);
            expect(muc.get('first_unread_id')).toBe('m1');
        }),
    );

    it(
        'does not break on a MUC message without a references field',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const { api } = _converse;
            api.settings.set('mam_unread', true);
            const muc = await mock.openAndEnterMUC(_converse, 'lounge@montague.lit', 'romeo');
            muc.save({ hidden: true });

            addMessage(_converse, muc, { id: 'old', time: T.old });
            setWatermark(_converse, muc, { id: 'old-archive', at: T.old });
            muc.save({ num_unread: 0, num_unread_general: 0 });

            // An old or cached message with no `references` field at all.
            const legacy = addMessage(_converse, muc, {
                id: 'legacy',
                time: T.new1,
                body: 'no mention here',
                extra: { references: undefined },
            });
            expect(legacy.get('references')).toBeUndefined();

            addMessage(_converse, muc, {
                id: 'mention',
                time: T.new2,
                extra: { references: [{ type: 'mention', 'value': 'romeo' }] },
            });

            await api.unread.reconcile(muc);

            expect(muc.get('num_unread_general')).toBe(2);
            expect(muc.get('num_unread')).toBe(1);
        }),
    );

    it(
        'advances the watermark and publishes it when the conversation is displayed',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const { api } = _converse;
            api.settings.set('mam_unread', true);
            const chat = await openChat(_converse, CONTACT, false);

            addMessage(_converse, chat, { id: 'old', time: T.old });
            setWatermark(_converse, chat, { id: 'old-archive', at: T.old });
            addMessage(_converse, chat, { id: 'new', time: T.new1 });
            chat.save({ num_unread: 2, first_unread_id: 'new' });

            const mark_displayed = vi.spyOn(api.mds, 'markDisplayed').mockImplementation(() => {});

            chat.clearUnreadMsgCounter();

            await u.waitUntil(() => chat.get('last_displayed_id') === 'new-archive');
            expect(chat.get('last_displayed_at')).toBe(T.new1);
            expect(chat.get('first_unread_id')).toBeUndefined();
            expect(mark_displayed).toHaveBeenCalledWith(chat);
        }),
    );
});
