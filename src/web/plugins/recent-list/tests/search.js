import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';
import { userEvent } from 'vitest/browser';

const { stx, u } = converse.env;

const SETTINGS = { view_mode: 'fullscreen', show_recent_list: true, allow_bookmarks: false };
const BOOKMARK_SETTINGS = { ...SETTINGS, allow_bookmarks: true };
const LOUNGE = 'lounge@montague.lit';
const OUTSIDER = 'outsider@montague.lit';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {any} _converse */
async function getRecentList(_converse) {
    await mock.openControlBox(_converse);
    const controlbox = await u.waitUntil(() => _converse.chatboxviews.get('controlbox'));
    return u.waitUntil(() => controlbox.querySelector('converse-recent-list'));
}

/** @param {any} _converse */
const currentList = (_converse) => _converse.chatboxviews.get('controlbox').querySelector('converse-recent-list');

/** @param {Element} list */
const searchInput = (list) => list.querySelector('.recent-search__input');

/** @param {Element} list */
const scopeChips = (list) => Array.from(list.querySelectorAll('.recent-search__scope'));

/** @param {Element} list */
const contactRows = (list) => Array.from(list.querySelectorAll('.recent-search__contact'));

/** @param {Element} list */
const messageRows = (list) => Array.from(list.querySelectorAll('.recent-search__message'));

/**
 * Focuses the search field, types `text` and fires the input event.
 * @param {Element} list
 * @param {string} text
 */
function typeSearch(list, text) {
    const input = searchInput(list);
    input.focus();
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return input;
}

/**
 * Types a query and switches to the message scope.
 * @param {Element} list
 * @param {string} query
 */
async function searchMessages(list, query) {
    typeSearch(list, query);
    await u.waitUntil(() => scopeChips(list).length === 2);
    scopeChips(list)[1].click();
}

/** @type {number} */
let next_time = Date.now();

/** @returns {string} A time that sorts after the previous one. */
function tick() {
    next_time += 1000;
    return new Date(next_time).toISOString();
}

/**
 * Creates a message directly on a conversation, oldest first by default.
 * @param {any} chat
 * @param {Object} attrs
 */
async function createMessage(chat, attrs = {}) {
    const id = attrs.id ?? u.getUniqueId();
    return chat.createMessage({
        type: 'chat',
        sender: 'them',
        from: chat.get('jid'),
        body: 'A message',
        time: tick(),
        ...attrs,
        id,
        msgid: attrs.msgid ?? id,
    });
}

/**
 * @param {string} muc_jid
 * @param {string} nick
 * @param {string} body
 */
const mucMessage = (muc_jid, nick, body) => stx`
    <message from="${muc_jid + '/' + nick}"
             id="${u.getUniqueId()}"
             to="romeo@montague.lit"
             type="groupchat"
             xmlns="jabber:client">
        <body>${body}</body>
    </message>`;

/** @param {Element} list @param {string} label */
const chip = (list, label) =>
    Array.from(list.querySelectorAll('.recent-list__chip')).find((el) => el.textContent.trim() === label);

/** @param {Element} list @param {string} label */
const scope = (list, label) => scopeChips(list).find((el) => el.textContent.trim() === label);

describe('Search in the conversation list', function () {
    it(
        'shows a field between the title and the filters, and focuses into search mode',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const list = await getRecentList(_converse);
            const search = list.querySelector('.recent-list__search');
            const header = list.querySelector('.recent-list__header');
            const filters = list.querySelector('.recent-list__filters');

            expect(header.nextElementSibling).toBe(search);
            expect(search.nextElementSibling).toBe(filters);
            expect(searchInput(list).value).toBe('');
            expect(searchInput(list).getAttribute('placeholder')).toBe('Ctrl/Cmd + K for a new conversation or search');
            expect(scopeChips(list)).toHaveLength(0);
            expect(filters).not.toBeNull();

            const input = searchInput(list);
            input.focus();
            await u.waitUntil(() => scopeChips(list).length === 2);
            // The existing filters are hidden while the search is active.
            expect(list.querySelector('.recent-list__filters')).toBeNull();
            expect(scope(list, 'Conversations').getAttribute('aria-pressed')).toBe('true');
            expect(scope(list, 'Messages').getAttribute('aria-pressed')).toBe('false');

            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            await u.waitUntil(() => list.querySelector('.recent-list__filters'));
            expect(scopeChips(list)).toHaveLength(0);
            expect(searchInput(list).value).toBe('');
            expect(list.querySelector('.recent-list__body--search')).toBeNull();

            // Blurring to the rest of the sidebar closes it too.
            searchInput(list).focus();
            await u.waitUntil(() => scopeChips(list).length === 2);
            list.querySelector('.recent-list__contacts-btn').focus();
            await u.waitUntil(() => list.querySelector('.recent-list__filters'));
            expect(scopeChips(list)).toHaveLength(0);
        }),
    );

    it(
        'focuses the search with Ctrl/Cmd+K, from the list or the contacts view',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const list = await getRecentList(_converse);
            const is_mac = navigator.platform.startsWith('Mac');
            const press = () => {
                const ev = new KeyboardEvent('keydown', {
                    key: 'k',
                    ctrlKey: !is_mac,
                    metaKey: is_mac,
                    bubbles: true,
                    cancelable: true,
                });
                document.dispatchEvent(ev);
                return ev;
            };

            const ev = press();
            await u.waitUntil(() => document.activeElement === searchInput(list));
            expect(ev.defaultPrevented).toBe(true);
            expect(scopeChips(list)).toHaveLength(2);

            list.querySelector('.recent-list__contacts-btn').click();
            await u.waitUntil(() => list.querySelector('converse-roster'));
            press();
            await u.waitUntil(() => document.activeElement === searchInput(list));
            expect(list.model.get('view')).toBe('recent');
            expect(scopeChips(list)).toHaveLength(2);
        }),
    );

    it(
        'searches the roster and recent 1:1 chats for people, with accents and case ignored',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 2);
            // Creating a chat with someone outside the roster checks the blocklist.
            await mock.waitUntilBlocklistInitialized(_converse);
            const mercutio = mock.getContactJID(0);
            const juliet = mock.getContactJID(1);
            const outsider = await _converse.api.chats.get(OUTSIDER, {}, true);
            await outsider.initialized;
            await mock.openAndEnterMUC(_converse, LOUNGE, 'romeo');

            const list = await getRecentList(_converse);
            typeSearch(list, 'JULIET');
            await u.waitUntil(() => contactRows(list).some((row) => row.getAttribute('data-jid') === juliet));
            const juliet_row = contactRows(list).find((row) => row.getAttribute('data-jid') === juliet);
            expect(juliet_row.querySelector('.recent-search__match').textContent).toBe('Juliet');

            typeSearch(list, 'out');
            await u.waitUntil(() => contactRows(list).some((row) => row.getAttribute('data-jid') === OUTSIDER));
            expect(contactRows(list).map((row) => row.getAttribute('data-jid'))).toContain(OUTSIDER);

            // A room that isn't bookmarked is left out of the name scope.
            typeSearch(list, 'lounge');
            await u.waitUntil(() => contactRows(list).length === 0);
            expect(list.querySelector('.recent-list__empty-text').textContent.trim()).toBe('No conversations found');

            // An empty query lists everyone, for discovery.
            typeSearch(list, '');
            await u.waitUntil(() => contactRows(list).length === 3);
            expect(
                contactRows(list)
                    .map((row) => row.getAttribute('data-jid'))
                    .sort(),
            ).toEqual([mercutio, juliet, OUTSIDER].sort());
        }),
    );

    it(
        'searches bookmarked groups and channels by name, with accents and case ignored',
        mock.initConverse(converse, ['chatBoxesFetched'], BOOKMARK_SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 2);
            await mock.waitUntilBookmarksReturned(_converse);
            const cafe = 'cafe@conference.shakespeare.lit';
            const juliet = mock.getContactJID(1);
            _converse.state.bookmarks.create({ jid: cafe, name: 'Café dos Atores', autojoin: false });

            const list = await getRecentList(_converse);
            typeSearch(list, 'CAFE');
            await u.waitUntil(() => contactRows(list).some((row) => row.getAttribute('data-jid') === cafe));
            const cafe_row = contactRows(list).find((row) => row.getAttribute('data-jid') === cafe);
            expect(cafe_row.querySelector('.recent-search__match').textContent).toBe('Café');

            // People and bookmarked rooms are mixed in the same list.
            typeSearch(list, 'ca');
            await u.waitUntil(
                () =>
                    contactRows(list).some((row) => row.getAttribute('data-jid') === cafe) &&
                    contactRows(list).some((row) => row.getAttribute('data-jid') === juliet),
            );
            const names = contactRows(list).map((row) => row.querySelector('.recent-item__name').textContent);
            expect(names).toContain('Café dos Atores');
            expect(names).toContain('Juliet Capulet');
        }),
    );

    it(
        'opens a bookmarked room with its name, and falls back to initials without an avatar',
        mock.initConverse(converse, ['chatBoxesFetched'], BOOKMARK_SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            await mock.waitUntilBookmarksReturned(_converse);
            const cafe = 'cafe@conference.shakespeare.lit';
            _converse.state.bookmarks.create({ jid: cafe, name: 'Café dos Atores', autojoin: false });

            const list = await getRecentList(_converse);
            typeSearch(list, 'cafe');
            await u.waitUntil(() => contactRows(list).length === 1);
            const row = contactRows(list)[0];
            // A bookmark has no `getAvatarStyle`, so the row must not hand it
            // to `<converse-avatar>`.
            const fallback = row.querySelector('.recent-search__avatar-fallback');
            expect(fallback).not.toBeNull();
            expect(fallback.textContent.trim()).toBe('CA');

            // Open in isolation: the app would otherwise try to join the room.
            const trigger = vi.spyOn(_converse.api, 'trigger').mockImplementation(() => {});
            row.querySelector('a').click();
            expect(trigger).toHaveBeenCalledWith('openConversation', {
                view: 'room',
                jid: cafe,
                attrs: { name: 'Café dos Atores' },
            });
        }),
    );

    it(
        'does not duplicate a bookmarked room that is already in the recent list',
        mock.initConverse(converse, ['chatBoxesFetched'], BOOKMARK_SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            await mock.waitUntilBookmarksReturned(_converse);
            _converse.state.bookmarks.create({ jid: LOUNGE, name: 'The Lounge', autojoin: false });
            const room = await mock.openAndEnterMUC(_converse, LOUNGE, 'romeo');
            await room.handleMessageStanza(mucMessage(LOUNGE, 'capulet', 'Bem-vindo'));

            const list = await getRecentList(_converse);
            typeSearch(list, 'lounge');
            await u.waitUntil(
                () => contactRows(list).filter((row) => row.getAttribute('data-jid') === LOUNGE).length === 1,
            );
            const rows = contactRows(list).filter((row) => row.getAttribute('data-jid') === LOUNGE);
            expect(rows).toHaveLength(1);
            // The open room keeps its chatbox (and therefore its avatar).
            expect(rows[0].querySelector('converse-avatar')).not.toBeNull();
            expect(rows[0].querySelector('.recent-search__avatar-fallback')).toBeNull();
        }),
    );

    it(
        'includes bookmarked rooms in the empty query, for discovery',
        mock.initConverse(converse, ['chatBoxesFetched'], BOOKMARK_SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 2);
            await mock.waitUntilBookmarksReturned(_converse);
            const cafe = 'cafe@conference.shakespeare.lit';
            _converse.state.bookmarks.create({ jid: cafe, name: 'Café dos Atores', autojoin: false });

            const list = await getRecentList(_converse);
            typeSearch(list, '');
            await u.waitUntil(() => contactRows(list).some((row) => row.getAttribute('data-jid') === cafe));
            const names = contactRows(list).map((row) => row.querySelector('.recent-item__name').textContent);
            expect(names).toContain('Café dos Atores');
            expect(names).toContain('Juliet Capulet');
        }),
    );

    it(
        'labels the name scope "Conversations", since it now covers people and rooms',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const list = await getRecentList(_converse);

            typeSearch(list, '');
            await u.waitUntil(() => scopeChips(list).length === 2);
            expect(scope(list, 'Conversations')).not.toBeUndefined();
            expect(scope(list, 'Conversations').getAttribute('aria-pressed')).toBe('true');
            expect(scope(list, 'Contacts')).toBeUndefined();
        }),
    );

    it(
        'opens a roster-only chat from a contact result and keeps it in the recent list',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 2);
            const juliet = mock.getContactJID(1);
            const list = await getRecentList(_converse);
            expect(_converse.state.chatboxes.get(juliet)).toBeUndefined();

            typeSearch(list, 'juliet');
            await u.waitUntil(() => contactRows(list).length === 1);
            const trigger = vi.spyOn(_converse.api, 'trigger');
            contactRows(list)[0].querySelector('a').click();

            expect(trigger).toHaveBeenCalledWith('openConversation', { view: 'chat', jid: juliet });
            await u.waitUntil(() => _converse.state.chatboxes.get(juliet));
            const view = await u.waitUntil(() => _converse.chatboxviews.get(juliet));
            const composer = await u.waitUntil(() => view.querySelector('.chat-textarea'));
            await u.waitUntil(() => document.activeElement === composer);
            await u.waitUntil(() => currentList(_converse).querySelector(`.recent-item[data-jid="${juliet}"]`));
            expect(searchInput(currentList(_converse)).value).toBe('');
            expect(currentList(_converse).querySelector('.recent-list__body--search')).toBeNull();
        }),
    );

    it(
        'searches cached 1:1 and group messages, all words at once, accents and case ignored',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.getContactJID(0);
            await mock.openChatBoxFor(_converse, contact_jid);
            const chat = _converse.state.chatboxes.get(contact_jid);
            await createMessage(chat, { body: 'Olá, café com leite' });
            await createMessage(chat, { body: 'Segunda mensagem' });

            const room = await mock.openAndEnterMUC(_converse, LOUNGE, 'romeo');
            room.features.set({ membersonly: true, nonanonymous: true });
            await room.handleMessageStanza(mucMessage(LOUNGE, 'capulet', 'Bem-vindo ao café'));

            const list = await getRecentList(_converse);
            await searchMessages(list, 'CAFE');
            await u.waitUntil(() => messageRows(list).length === 2);
            expect(list.querySelector('.recent-list__body--search .recent-search__messages')).not.toBeNull();
            const previews = messageRows(list).map((row) =>
                row.querySelector('.recent-search__preview').textContent.replace(/\s+/g, ' ').trim(),
            );
            expect(previews.some((text) => text.includes('Olá, café com leite'))).toBe(true);
            expect(previews.some((text) => text.includes('capulet: Bem-vindo ao café'))).toBe(true);

            typeSearch(list, 'café leite');
            await u.waitUntil(() => messageRows(list).length === 1);
            expect(messageRows(list)[0].querySelector('.recent-search__preview').textContent).toContain(
                'café com leite',
            );

            typeSearch(list, 'café ausente');
            await u.waitUntil(
                () => list.querySelector('.recent-search__empty')?.textContent.trim() === 'No messages found',
            );
            expect(messageRows(list)).toHaveLength(0);
        }),
    );

    it(
        'searches the reply text but not the quoted fallback',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.getContactJID(0);
            await mock.openChatBoxFor(_converse, contact_jid);
            const chat = _converse.state.chatboxes.get(contact_jid);
            const original = await createMessage(chat, { body: 'mensagem citada original' });
            const visible = 'resposta realmente visível';
            const quote = `> ${original.getDisplayName()}: mensagem citada original`;
            const body = `${quote}\n${visible}`;
            const fallback = {
                [converse.env.Strophe.NS.REPLY]: {
                    start: 0,
                    end: [...body].length - [...visible].length,
                },
            };
            const reply = await createMessage(chat, {
                body,
                reply_to_id: original.get('msgid'),
                fallback,
            });
            expect(reply.getMessageText()).toBe(visible);

            const list = await getRecentList(_converse);
            await searchMessages(list, 'citada');
            await u.waitUntil(() => messageRows(list).length === 0);

            typeSearch(list, 'visível');
            await u.waitUntil(
                () =>
                    messageRows(list).length === 1 &&
                    messageRows(list)[0].querySelector('.recent-search__preview').textContent.includes(visible),
            );
        }),
    );

    it(
        'does not search the quoted fallback when the original is not held',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.getContactJID(0);
            await mock.openChatBoxFor(_converse, contact_jid);
            const chat = _converse.state.chatboxes.get(contact_jid);
            const visible = 'texto visível da resposta';
            const quote = '> Alguém: trecho citado que não deve ser buscado';
            const body = `${quote}\n${visible}`;
            const fallback = {
                [converse.env.Strophe.NS.REPLY]: {
                    start: 0,
                    end: [...body].length - [...visible].length,
                },
            };
            await createMessage(chat, { body, reply_to_id: 'mensagem-ausente', fallback });

            const list = await getRecentList(_converse);
            await searchMessages(list, 'citado');
            await u.waitUntil(() => messageRows(list).length === 0);

            typeSearch(list, 'visível');
            await u.waitUntil(() => messageRows(list).length === 1);
        }),
    );

    it(
        'searches the decrypted text of an encrypted message',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.getContactJID(0);
            await mock.openChatBoxFor(_converse, contact_jid);
            const chat = _converse.state.chatboxes.get(contact_jid);
            await createMessage(chat, {
                body: 'texto cifrado no fio',
                plaintext: 'segredo decifrado',
                is_encrypted: true,
            });

            const list = await getRecentList(_converse);
            await searchMessages(list, 'decifrado');
            await u.waitUntil(() => messageRows(list).length === 1);
            expect(messageRows(list)[0].querySelector('.recent-search__preview').textContent).toContain(
                'segredo decifrado',
            );
        }),
    );

    it(
        'does not search messages below the minimum query length',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.getContactJID(0);
            await mock.openChatBoxFor(_converse, contact_jid);
            const chat = _converse.state.chatboxes.get(contact_jid);
            await createMessage(chat, { body: 'qualquer coisa' });

            const list = await getRecentList(_converse);
            await searchMessages(list, 'a');
            await u.waitUntil(
                () => list.querySelector('.recent-list__body--search .recent-search__empty')?.textContent,
            );
            expect(list.querySelector('.recent-list__body--search').textContent).toContain('at least 2');
            expect(messageRows(list)).toHaveLength(0);
        }),
    );

    it(
        'reads the local cache without asking the archive or flushing sends',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.getContactJID(0);
            await mock.openChatBoxFor(_converse, contact_jid);
            const chat = _converse.state.chatboxes.get(contact_jid);
            await createMessage(chat, { body: 'mensagem só no cache local' });
            // Simulate a conversation whose cache is not in memory yet: the
            // collection is empty and fetchMessages has not run.
            chat.messages.reset();
            chat.messages.fetched_flag = false;
            const archive_query = vi.spyOn(_converse.api.archive, 'query');
            const send_pending = vi.spyOn(chat, 'sendPendingMessages');

            const list = await getRecentList(_converse);
            await searchMessages(list, 'cache local');
            await u.waitUntil(() => messageRows(list).length === 1);
            expect(archive_query).not.toHaveBeenCalled();
            expect(send_pending).not.toHaveBeenCalled();
        }),
    );

    it(
        'leaves retracted, system, empty, dangling and undecryptable messages out',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.getContactJID(0);
            await mock.openChatBoxFor(_converse, contact_jid);
            const chat = _converse.state.chatboxes.get(contact_jid);
            await createMessage(chat, { body: 'segredo visível' });
            await createMessage(chat, { body: 'segredo retratado', retracted: new Date().toISOString() });
            await createMessage(chat, { type: 'info', message: 'segredo do sistema', body: 'segredo do sistema' });
            await createMessage(chat, { body: '' });
            await createMessage(chat, { body: 'segredo pendurado', dangling_reaction: true });
            await createMessage(chat, {
                body: 'segredo cifrado',
                is_encrypted: true,
                is_error: true,
                error_type: 'Decryption',
            });
            await createMessage(chat, { body: 'segredo certo' });

            const list = await getRecentList(_converse);
            await searchMessages(list, 'segredo');
            await u.waitUntil(() => messageRows(list).length === 2);
            const previews = messageRows(list).map((row) =>
                row.querySelector('.recent-search__preview').textContent.replace(/\s+/g, ' ').trim(),
            );
            expect(previews.sort()).toEqual(['segredo certo', 'segredo visível']);
        }),
    );

    it(
        'shows the newest 30 results first, with a preview around the match',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.getContactJID(0);
            await mock.openChatBoxFor(_converse, contact_jid);
            const chat = _converse.state.chatboxes.get(contact_jid);
            for (let n = 1; n <= 35; n += 1) {
                await createMessage(chat, { body: `resultado ${n}` });
            }
            const long_prefix = 'INICIO ' + 'palavra '.repeat(40);
            await createMessage(chat, { body: `${long_prefix}agulha no fim` });

            const list = await getRecentList(_converse);
            await searchMessages(list, 'resultado');
            await u.waitUntil(() => messageRows(list).length === 30, 5000);
            const previews = messageRows(list).map((row) =>
                row.querySelector('.recent-search__preview').textContent.replace(/\s+/g, ' ').trim(),
            );
            expect(previews[0]).toContain('resultado 35');
            expect(previews.at(-1)).toContain('resultado 6');

            typeSearch(list, 'agulha');
            await u.waitUntil(
                () =>
                    messageRows(list).length === 1 &&
                    messageRows(list)[0].querySelector('.recent-search__match')?.textContent === 'agulha',
            );
            const preview = messageRows(list)[0].querySelector('.recent-search__preview').textContent;
            expect(preview).toContain('agulha');
            expect(preview).not.toContain('INICIO');
            expect(preview.startsWith('…')).toBe(true);
        }),
    );

    it(
        'opens a message result, scrolls to the message and highlights it',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.getContactJID(0);
            const view = await mock.openChatBoxFor(_converse, contact_jid);
            const chat = _converse.state.chatboxes.get(contact_jid);
            const message = await createMessage(chat, { body: 'mensagem para pular' });
            await u.waitUntil(() => view.querySelector(`article[data-msgid="${message.get('msgid')}"]`));
            await view.close();
            await sleep(20);

            const list = await getRecentList(_converse);
            const focus = vi.spyOn(_converse.ChatBoxView.prototype, 'focus');
            await searchMessages(list, 'pular');
            await u.waitUntil(() => messageRows(list).length === 1);
            messageRows(list)[0].querySelector('a').click();

            const reopened = await u.waitUntil(() => _converse.chatboxviews.get(contact_jid), 3000);
            const highlighted = await u.waitUntil(
                () =>
                    reopened
                        .querySelector(`article[data-msgid="${message.get('msgid')}"]`)
                        ?.classList.contains('chat-msg--highlighted'),
                3000,
            );
            expect(highlighted).toBe(true);
            // A message search result lands on the history, not in the composer;
            // allow pending focus helpers time to (not) fire.
            await sleep(250);
            expect(document.activeElement).not.toBe(reopened.querySelector('.chat-textarea'));
            expect(focus).not.toHaveBeenCalled();
            expect(currentList(_converse).querySelector('.recent-list__body--search')).toBeNull();
            expect(searchInput(currentList(_converse)).value).toBe('');
        }),
    );

    it(
        'moves the selection with the arrows and opens it with Enter',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 3);
            const list = await getRecentList(_converse);
            const input = typeSearch(list, '');
            await u.waitUntil(() => contactRows(list).length === 3);

            expect(contactRows(list)[0].classList.contains('selected')).toBe(true);
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
            await u.waitUntil(() => contactRows(list)[1].classList.contains('selected'));
            expect(contactRows(list)[0].classList.contains('selected')).toBe(false);
            const selected_jid = contactRows(list)[1].getAttribute('data-jid');

            const trigger = vi.spyOn(_converse.api, 'trigger');
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            expect(trigger).toHaveBeenCalledWith('openConversation', { view: 'chat', jid: selected_jid });

            // Opening a result leaves the field blurred; typing afterwards
            // must not put text in a search that is no longer active.
            await u.waitUntil(() => document.activeElement !== input);
            input.value = 'x';
            input.dispatchEvent(new Event('input', { bubbles: true }));
            expect(list.querySelector('.recent-list__filters')).not.toBeNull();
            expect(scopeChips(list)).toHaveLength(0);
        }),
    );

    it(
        'moves Tab through the scope chips, skipping the clear button',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const list = await getRecentList(_converse);
            const input = typeSearch(list, 'mercutio');
            await u.waitUntil(() => scopeChips(list).length === 2);

            const contacts = scope(list, 'Conversations');
            const messages = scope(list, 'Messages');
            // Both chips are normal tab stops; the clear button sits after
            // the field without taking one.
            expect(contacts.getAttribute('tabindex')).toBe('0');
            expect(messages.getAttribute('tabindex')).toBe('0');
            expect(list.querySelector('.recent-search__clear').getAttribute('tabindex')).toBe('-1');

            input.focus();
            await userEvent.keyboard('{Tab}');
            await u.waitUntil(() => document.activeElement === contacts);
            expect(contacts.getAttribute('aria-pressed')).toBe('true');

            // A second Tab reaches the other chip instead of leaving the search.
            await userEvent.keyboard('{Tab}');
            await u.waitUntil(() => document.activeElement === messages);
            expect(messages.getAttribute('aria-pressed')).toBe('false');

            // A third Tab lands on the results list, not the browser chrome.
            await userEvent.keyboard('{Tab}');
            const results = await u.waitUntil(() => list.querySelector('#recent-search-contacts'));
            await u.waitUntil(() => document.activeElement === results);
            expect(results.getAttribute('tabindex')).toBe('0');

            // Tab from the results returns to the field instead of leaving the search.
            await userEvent.keyboard('{Tab}');
            await u.waitUntil(() => document.activeElement === input);
            expect(scopeChips(list)).toHaveLength(2);

            // Shift+Tab walks the cycle backwards, starting with the results.
            await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
            await u.waitUntil(() => document.activeElement === results);
            await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
            await u.waitUntil(() => document.activeElement === messages);
            await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
            await u.waitUntil(() => document.activeElement === contacts);
            await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
            await u.waitUntil(() => document.activeElement === input);
        }),
    );

    it(
        'switches scope with ArrowLeft/ArrowRight and keeps focus on the chip',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const list = await getRecentList(_converse);
            const input = typeSearch(list, '');
            await u.waitUntil(() => scopeChips(list).length === 2);

            scope(list, 'Conversations').focus();
            await userEvent.keyboard('{ArrowRight}');
            await u.waitUntil(() => scope(list, 'Messages')?.getAttribute('aria-pressed') === 'true');
            await u.waitUntil(() => document.activeElement === scope(list, 'Messages'));
            expect(document.activeElement).not.toBe(input);
            expect(scope(list, 'Conversations').getAttribute('aria-pressed')).toBe('false');
            expect(scope(list, 'Messages').getAttribute('tabindex')).toBe('0');
            expect(scope(list, 'Conversations').getAttribute('tabindex')).toBe('0');

            // ArrowLeft wraps back to the contacts scope, still focused there.
            await userEvent.keyboard('{ArrowLeft}');
            await u.waitUntil(() => scope(list, 'Conversations')?.getAttribute('aria-pressed') === 'true');
            await u.waitUntil(() => document.activeElement === scope(list, 'Conversations'));

            // Enter on the active chip is a normal button activation and
            // returns the user to the field to type.
            await userEvent.keyboard('{Enter}');
            await u.waitUntil(() => document.activeElement === input);
            expect(scope(list, 'Conversations').getAttribute('aria-pressed')).toBe('true');

            // Shift+Tab from the active chip goes back to the field as well.
            await userEvent.keyboard('{Tab}');
            await u.waitUntil(() => document.activeElement === scope(list, 'Conversations'));
            await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
            await u.waitUntil(() => document.activeElement === input);

            // Space activates the chip too, as a native button would.
            await userEvent.keyboard('{Tab}');
            await u.waitUntil(() => document.activeElement === scope(list, 'Conversations'));
            await userEvent.keyboard(' ');
            await u.waitUntil(() => document.activeElement === input);
        }),
    );

    it(
        'closes search on a pointer down outside the search area',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const list = await getRecentList(_converse);
            typeSearch(list, '');
            await u.waitUntil(() => scopeChips(list).length === 2);
            expect(list.querySelector('.recent-list__filters')).toBeNull();

            list.querySelector('.recent-list__title').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            await u.waitUntil(() => list.querySelector('.recent-list__filters'));
            expect(scopeChips(list)).toHaveLength(0);
        }),
    );

    it(
        'starts empty and leaves the persisted filter untouched',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const list = await getRecentList(_converse);
            expect(searchInput(list).value).toBe('');
            expect(scopeChips(list)).toHaveLength(0);

            chip(list, 'Groups').click();
            await u.waitUntil(() => list.model.get('filter') === 'groups');

            typeSearch(list, 'lo');
            await u.waitUntil(() => scopeChips(list).length === 2);
            expect(list.model.get('filter')).toBe('groups');
            searchInput(list).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

            await u.waitUntil(() => list.querySelector('.recent-list__filters'));
            expect(list.model.get('filter')).toBe('groups');
            expect(chip(list, 'Groups').getAttribute('aria-pressed')).toBe('true');
            expect(searchInput(list).value).toBe('');
        }),
    );
});
