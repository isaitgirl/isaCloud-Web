import { userEvent } from 'vitest/browser';
import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const { Strophe, stx, u } = converse.env;

const SETTINGS = { whitelisted_plugins: ['converse-isacloud-replies'] };
const NS_ISACLOUD_QUOTE = 'urn:isacloud:quote:0';

/** @returns {string} JID of the first roster contact. */
const contactJID = () => mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';

/** @param {any} _converse */
const replies = (_converse) => _converse.exports.isacloud_replies;

/**
 * @param {Element} message
 * @param {string} local_name
 * @param {string} namespace
 * @returns {Element|undefined}
 */
const directChild = (message, local_name, namespace) =>
    Array.from(message.children).find((child) => child.localName === local_name && child.namespaceURI === namespace);

/** @param {Element} stanza */
const stanzaElement = (stanza) => /** @type {any} */ (stanza).tree();

/**
 * Opens a 1:1 chat with the first roster contact.
 * @param {any} _converse
 */
async function openChat(_converse) {
    await mock.waitForRoster(_converse, 'current', 1);
    const contact_jid = contactJID();
    const view = await mock.openChatBoxFor(_converse, contact_jid);
    return { contact_jid, chat: view.model, view };
}

/**
 * Creates an incoming message model, so that a reply can resolve it.
 * @param {any} chat
 * @param {Object} attrs
 */
async function createOriginal(chat, attrs) {
    const id = u.getUniqueId();
    return chat.createMessage({
        type: 'chat',
        sender: 'them',
        from: chat.get('jid'),
        body: 'Original message',
        message: 'Original message',
        id,
        msgid: id,
        ...attrs,
    });
}

/**
 * Builds the outgoing attributes of a reply and creates its model, as the chat
 * box would when sending.
 * @param {any} chat
 * @param {string} original_id
 * @param {string} body
 */
async function createReply(chat, original_id, body) {
    const attrs = await chat.getOutgoingMessageAttributes({ body, reply_to_id: original_id });
    const message = await chat.createMessage({ ...attrs, type: 'chat' });
    return { attrs, message };
}

/**
 * A stanza shaped like the cleartext one `createMessageStanza` builds, plus an
 * optional `<encrypted/>`.
 * @param {string} body
 * @param {string} [encryption_namespace]
 */
const stanzaWithBody = (body, encryption_namespace) =>
    stx`<message xmlns="jabber:client" type="chat" to="mercutio@montague.lit">
        <body>${body}</body>
        ${encryption_namespace ? stx`<encrypted xmlns="${encryption_namespace}"><header sid="1"/><payload>ciphertext</payload></encrypted>` : ''}
    </message>`;

describe('isaCloud replies (XEP-0461)', function () {
    describe('the synthesized fallback of an old quote', function () {
        it(
            'counts the quoted block in Unicode code points, as in the contract table',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { synthesizeQuoteFallback } = replies(_converse);
                // The table from the guide (§4). The `end` is exclusive.
                expect(synthesizeQuoteFallback('> Ana: oi\nTudo bem?')).toEqual({ start: 0, end: 10 });
                expect(synthesizeQuoteFallback('> 📷 Foto\nLindo!')).toEqual({ start: 0, end: 9 });
                expect(synthesizeQuoteFallback('> Ana: 🎞️ GIF\nKkk')).toEqual({ start: 0, end: 14 });
                expect(synthesizeQuoteFallback('> João: ação\nOk')).toEqual({ start: 0, end: 13 });
                expect(synthesizeQuoteFallback('> Ana\n> Vamos?\nBoa ideia!')).toEqual({ start: 0, end: 15 });
                // The quote is not at the start: nothing to fall back to.
                expect(synthesizeQuoteFallback('Só um texto\n> Ana: oi')).toBeUndefined();
                // Nothing but the quote: no reply text left to keep.
                expect(synthesizeQuoteFallback('> Ana: oi')).toBeUndefined();
            }),
        );

        it(
            'handles a trailing newline and a body that is only a quote',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { synthesizeQuoteFallback } = replies(_converse);
                expect(synthesizeQuoteFallback('> Ana: oi\nTudo bem?\n')).toEqual({ start: 0, end: 10 });
                expect(synthesizeQuoteFallback('> Ana: oi\n')).toBeUndefined();
                expect(synthesizeQuoteFallback('> Ana: oi\n   \n')).toBeUndefined();
            }),
        );
    });

    describe('rendering', function () {
        const VIDEO =
            'https://upload.isacloud.im/file_share/01a20953-ed37-71db-9023-2e0a6661a9fe/WhatsApp%20Video%202026-11-23%20at%2010.42.48%20AM.mp4';
        // The quoted block, as Gajim counts it (XEP-0426 code points).
        const QUOTE_END = [...`> ${VIDEO}\n`].length;

        it(
            'shows the text of a reply that quotes a media URL (Gajim)',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                // Real stanza from the Blambers channel: Gajim quotes the upload
                // URL (132 code points, newline included) instead of a label.
                const muc_jid = 'blambers@conference.isacloud.cc';
                await mock.openAndEnterMUC(_converse, muc_jid, 'romeo');
                const view = _converse.chatboxviews.get(muc_jid);
                const muc = view.model;

                await muc.handleMessageStanza(stx`<message xmlns="jabber:client" type="groupchat" from="${muc_jid}/OG" to="${_converse.jid}" id="og-video">
                    <body>${VIDEO}</body>
                    <x xmlns="jabber:x:oob"><url>${VIDEO}</url></x>
                    <stanza-id xmlns="urn:xmpp:sid:0" id="og-video" by="${muc_jid}"/>
                </message>`);
                await u.waitUntil(() => muc.messages.length >= 1);

                const body = `> ${VIDEO}\nque barbaridade hehehehehe`;
                await muc.handleMessageStanza(stx`<message xmlns="jabber:client" type="groupchat" from="${muc_jid}/isafashiondev" id="gajim-reply">
                    <body>${body}</body>
                    <origin-id xmlns="urn:xmpp:sid:0" id="gajim-reply"/>
                    <reply xmlns="urn:xmpp:reply:0" id="og-video" to="${muc_jid}/OG"/>
                    <fallback xmlns="urn:xmpp:fallback:0" for="urn:xmpp:reply:0"><body end="${QUOTE_END}" start="0"/></fallback>
                </message>`);
                await u.waitUntil(() => muc.messages.length >= 2);

                const reply = muc.messages.at(1);
                expect(reply.getMessageText()).toBe('que barbaridade hehehehehe');
                expect(reply.getReplyFallbackOffset()).toBe(`> ${VIDEO}\n`.length);

                // The URL in the hidden quote must not swallow the visible text.
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length >= 2);
                const texts = Array.from(view.querySelectorAll('.chat-msg__text')).map((el) => el.textContent.trim());
                expect(texts).toContain('que barbaridade hehehehehe');
            }),
        );

        it(
            'keeps a reply URL in place after the quote is hidden',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { chat } = await openChat(_converse);
                const original = await createOriginal(chat, {});
                const reply = await chat.sendMessage(
                    { body: 'olha https://upload.example.org/foto.jpg aqui' },
                    { replying_to: original },
                );

                expect(reply.getMessageText()).toBe('olha https://upload.example.org/foto.jpg aqui');
                const offset = reply.getReplyFallbackOffset();
                expect(offset).toBeGreaterThan(0);
                // media_urls and mentions are counted on the raw body
                const media = reply.get('media_urls')[0];
                expect(reply.get('body').substring(media.start, media.end)).toBe('https://upload.example.org/foto.jpg');
            }),
        );
    });

    describe('reading', function () {
        it(
            'takes reply_to_id from <isacloud-quote> in a 1:1 and hides the quote behind the card',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { contact_jid, view } = await openChat(_converse);
                const original_id = u.getUniqueId();
                await _converse.handleMessageStanza(stx`
                    <message xmlns="jabber:client" from="${contact_jid}" to="${_converse.api.connection.get().jid}"
                            type="chat" id="${original_id}">
                        <body>Original message</body>
                    </message>`);
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 1);

                const reply_body = '> Mercutio: Original message\nThis is a reply';
                await _converse.handleMessageStanza(stx`
                    <message xmlns="jabber:client" from="${contact_jid}" to="${_converse.api.connection.get().jid}"
                            type="chat" id="${u.getUniqueId()}">
                        <body>${reply_body}</body>
                        <isacloud-quote xmlns="${NS_ISACLOUD_QUOTE}" id="${original_id}"/>
                    </message>`);
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 2);

                const reply = view.model.messages.last();
                expect(reply.get('reply_to_id')).toBe(original_id);
                expect(reply.get('fallback')[Strophe.NS.REPLY]).toEqual({
                    start: 0,
                    end: [...reply_body.slice(0, reply_body.indexOf('This is a reply'))].length,
                });
                // The card shows the context, so the `>` quote must not show as well.
                expect(reply.getMessageText()).toBe('This is a reply');
                const text_els = view.querySelectorAll('.chat-msg__text');
                expect(text_els[text_els.length - 1].textContent.trim()).toBe('This is a reply');
            }),
        );

        it(
            'prefers <reply> over <isacloud-quote>',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { contact_jid, view } = await openChat(_converse);
                const reply_target = u.getUniqueId();
                const quote_target = u.getUniqueId();
                await _converse.handleMessageStanza(stx`
                    <message xmlns="jabber:client" from="${contact_jid}" to="${_converse.api.connection.get().jid}"
                            type="chat" id="${u.getUniqueId()}">
                        <body>This is a reply</body>
                        <reply xmlns="${Strophe.NS.REPLY}" id="${reply_target}" to="${contact_jid}"/>
                        <isacloud-quote xmlns="${NS_ISACLOUD_QUOTE}" id="${quote_target}"/>
                    </message>`);
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 1);
                expect(view.model.messages.last().get('reply_to_id')).toBe(reply_target);
            }),
        );

        it(
            'reads <isacloud-quote> in a 1:1 MAM result',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { contact_jid, view } = await openChat(_converse);
                await _converse.handleMessageStanza(stx`
                    <message xmlns="jabber:client" from="${_converse.bare_jid}" to="${_converse.bare_jid}">
                        <result xmlns="urn:xmpp:mam:2" queryid="q1" id="${u.getUniqueId()}">
                            <forwarded xmlns="urn:xmpp:forward:0">
                                <delay xmlns="urn:xmpp:delay" stamp="2026-11-01T10:00:00Z"/>
                                <message xmlns="jabber:client" to="${_converse.bare_jid}" from="${contact_jid}"
                                        type="chat" id="${u.getUniqueId()}">
                                    <body>&gt; Mercutio: earlier\nAn archived reply</body>
                                    <isacloud-quote xmlns="${NS_ISACLOUD_QUOTE}" id="archived-original"/>
                                </message>
                            </forwarded>
                        </result>
                    </message>`);
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 1);
                const reply = view.model.messages.last();
                expect(reply.get('reply_to_id')).toBe('archived-original');
                expect(reply.get('fallback')[Strophe.NS.REPLY]).toEqual({ start: 0, end: 20 });
                expect(reply.get('is_archived')).toBe(true);
            }),
        );

        it(
            'reads <isacloud-quote> in a groupchat stanza',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const muc_jid = 'lounge@montague.lit';
                await mock.openAndEnterMUC(_converse, muc_jid, 'romeo');
                const view = _converse.chatboxviews.get(muc_jid);

                const original_id = u.getUniqueId();
                await view.model.handleMessageStanza(stx`
                    <message xmlns="jabber:client" from="${muc_jid}/juliet" to="${_converse.jid}"
                            type="groupchat" id="${original_id}">
                        <body>Original message</body>
                        <stanza-id xmlns="urn:xmpp:sid:0" id="${original_id}" by="${muc_jid}"/>
                    </message>`);
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 1);

                await view.model.handleMessageStanza(stx`
                    <message xmlns="jabber:client" from="${muc_jid}/mercutio" to="${_converse.jid}"
                            type="groupchat" id="${u.getUniqueId()}">
                        <body>&gt; Juliet: Original message\nA group reply</body>
                        <isacloud-quote xmlns="${NS_ISACLOUD_QUOTE}" id="${original_id}"/>
                    </message>`);
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 2);

                const reply = view.model.messages.last();
                expect(reply.get('reply_to_id')).toBe(original_id);
                expect(reply.getMessageText()).toBe('A group reply');
            }),
        );

        it(
            'unwraps a MAM result before reading the marker in a groupchat',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { addIsacloudQuoteToMUC } = replies(_converse);
                const envelope = stx`
                    <message xmlns="jabber:client">
                        <result xmlns="urn:xmpp:mam:2" queryid="q1" id="${u.getUniqueId()}">
                            <forwarded xmlns="urn:xmpp:forward:0">
                                <message xmlns="jabber:client" type="groupchat">
                                    <body>&gt; Ana: oi\nTudo bem?</body>
                                    <isacloud-quote xmlns="${NS_ISACLOUD_QUOTE}" id="muc-archived-id"/>
                                </message>
                            </forwarded>
                        </result>
                    </message>`;
                const attrs = addIsacloudQuoteToMUC(envelope.tree(), { body: '> Ana: oi\nTudo bem?' });
                expect(attrs.reply_to_id).toBe('muc-archived-id');
                expect(attrs.fallback[Strophe.NS.REPLY]).toEqual({ start: 0, end: 10 });
            }),
        );

        it(
            'reads the marker of a legacy-OMEMO message from the decrypted text',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { addIsacloudQuote } = replies(_converse);
                // Legacy OMEMO: the cleartext stanza has no <body> (it is
                // encrypted), while the marker travels outside the encryption.
                const stanza = stx`
                    <message xmlns="jabber:client" from="mercutio@montague.lit" type="chat" id="${u.getUniqueId()}">
                        <isacloud-quote xmlns="${NS_ISACLOUD_QUOTE}" id="encrypted-original"/>
                    </message>`;
                const attrs = addIsacloudQuote(stanza.tree(), { plaintext: '> Ana: oi\nTudo bem?' });
                expect(attrs.reply_to_id).toBe('encrypted-original');
                expect(attrs.fallback[Strophe.NS.REPLY]).toEqual({ start: 0, end: 10 });
            }),
        );

        it(
            'keeps the quoted text when the original is not loaded (old Android message)',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { contact_jid, view } = await openChat(_converse);
                await _converse.handleMessageStanza(stx`
                    <message xmlns="jabber:client" from="${contact_jid}" to="${_converse.api.connection.get().jid}"
                            type="chat" id="${u.getUniqueId()}">
                        <body>&gt; Ana: oi\nTudo bem?</body>
                        <isacloud-quote xmlns="${NS_ISACLOUD_QUOTE}" id="not-loaded-original"/>
                    </message>`);
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 1);

                const reply = view.model.messages.last();
                expect(reply.get('reply_to_id')).toBe('not-loaded-original');
                expect(reply.get('fallback')[Strophe.NS.REPLY]).toEqual({ start: 0, end: 10 });
                // XEP-0428 §2.2: the fallback is the only copy of the context here.
                expect(reply.getMessageText()).toBe('> Ana: oi\nTudo bem?');
            }),
        );
    });

    describe('sending', function () {
        it(
            'adds <reply> and <fallback> as siblings of the legacy <encrypted>',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { addCleartextReply } = replies(_converse);
                const { chat } = await openChat(_converse);
                const original = await createOriginal(chat, { body: 'Ana: 📷 Foto', message: 'Ana: 📷 Foto' });
                const reply_text = 'Que lindo!';
                const { attrs, message } = await createReply(chat, original.get('msgid'), reply_text);

                // What the OMEMO handler does: the quote is computed on the plain body,
                // then the body is replaced by the undecryptable fallback text.
                const plaintext = attrs.body;
                message.save({ is_encrypted: true, plaintext, body: 'This is an OMEMO encrypted message' });

                const stanza = stanzaWithBody(message.get('body'), Strophe.NS.OMEMO);
                addCleartextReply(null, { message, stanza });

                const tree = stanzaElement(stanza);
                const reply_el = directChild(tree, 'reply', Strophe.NS.REPLY);
                expect(reply_el).toBeDefined();
                expect(reply_el.parentElement).toBe(tree);
                expect(reply_el.getAttribute('id')).toBe(original.get('msgid'));

                const fallback_el = directChild(tree, 'fallback', Strophe.NS.FALLBACK);
                expect(fallback_el.parentElement).toBe(tree);
                expect(fallback_el.getAttribute('for')).toBe(Strophe.NS.REPLY);
                const end = Number(fallback_el.querySelector('body').getAttribute('end'));

                const quote_prefix = plaintext.slice(0, plaintext.length - reply_text.length);
                expect(end).toBe([...quote_prefix].length);
                // The emoji in the quote makes code points smaller than UTF-16 units.
                expect(end).toBeLessThan(quote_prefix.length);

                // The encrypted payload is untouched.
                expect(directChild(tree, 'encrypted', Strophe.NS.OMEMO)).toBeDefined();
            }),
        );

        it(
            'adds nothing in the clear for an omemo:2-only message',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { addCleartextReply } = replies(_converse);
                const { chat } = await openChat(_converse);
                const original = await createOriginal(chat, {});
                const { message } = await createReply(chat, original.get('msgid'), 'A reply');
                message.save({ is_encrypted: true, plaintext: message.get('body'), body: 'undecryptable' });

                const stanza = stanzaWithBody(message.get('body'), 'urn:xmpp:omemo:2');
                addCleartextReply(null, { message, stanza });

                const tree = stanzaElement(stanza);
                expect(directChild(tree, 'reply', Strophe.NS.REPLY)).toBeUndefined();
                expect(directChild(tree, 'fallback', Strophe.NS.FALLBACK)).toBeUndefined();
            }),
        );

        it(
            'adds nothing in the clear for a cleartext message, which the core already handled',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { addCleartextReply } = replies(_converse);
                const { chat } = await openChat(_converse);
                const original = await createOriginal(chat, {});
                const { message } = await createReply(chat, original.get('msgid'), 'A reply');

                const stanza = stanzaWithBody(message.get('body'));
                addCleartextReply(null, { message, stanza });

                const tree = stanzaElement(stanza);
                expect(tree.querySelectorAll('reply').length).toBe(0);
                expect(tree.querySelectorAll('fallback').length).toBe(0);
            }),
        );

        it(
            'does not duplicate a <reply> that is already in the clear',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { addCleartextReply } = replies(_converse);
                const { chat } = await openChat(_converse);
                const original = await createOriginal(chat, {});
                const { message } = await createReply(chat, original.get('msgid'), 'A reply');
                message.save({ is_encrypted: true, plaintext: message.get('body'), body: 'undecryptable' });

                const stanza = stx`<message xmlns="jabber:client" type="chat">
                    <body>undecryptable</body>
                    <encrypted xmlns="${Strophe.NS.OMEMO}"><payload>x</payload></encrypted>
                    <reply xmlns="${Strophe.NS.REPLY}" id="already-there"/>
                </message>`;
                addCleartextReply(null, { message, stanza });

                const tree = stanzaElement(stanza);
                expect(tree.querySelectorAll('reply').length).toBe(1);
                expect(tree.querySelector('reply').getAttribute('id')).toBe('already-there');
            }),
        );

        it(
            'sends <reply> and the rebuilt <fallback> when correcting a reply',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { addCleartextReply } = replies(_converse);
                const { chat } = await openChat(_converse);
                const original = await createOriginal(chat, {});
                const reply = await chat.sendMessage({ body: 'A reply' }, { replying_to: original });

                // A correction rebuilds the quote for the new body, so the fallback
                // keeps describing what is in the stanza (see `sendMessage`).
                // What the composer does: the edit flag is on the message, and the form calls
                // sendMessage without the option.
                reply.save({ correcting: true });
                await chat.sendMessage({ body: 'A corrected reply' });
                await u.waitUntil(() => reply.get('edited'));
                const fallback = reply.get('fallback')[Strophe.NS.REPLY];
                expect(fallback).toBeDefined();
                expect(reply.get('body').endsWith('A corrected reply')).toBe(true);

                // What the OMEMO send does to the model: the body is encrypted.
                reply.save({ is_encrypted: true, plaintext: reply.get('body'), body: 'undecryptable' });

                const stanza = stx`<message xmlns="jabber:client" type="chat">
                    <body>undecryptable</body>
                    <encrypted xmlns="${Strophe.NS.OMEMO}"><payload>x</payload></encrypted>
                </message>`;
                addCleartextReply(null, { message: reply, stanza });

                const tree = stanzaElement(stanza);
                expect(directChild(tree, 'reply', Strophe.NS.REPLY).getAttribute('id')).toBe(original.get('msgid'));
                const fb_body = directChild(tree, 'fallback', Strophe.NS.FALLBACK)?.querySelector('body');
                expect(fb_body).toBeDefined();
                expect(Number(fb_body.getAttribute('end'))).toBe(fallback.end);
            }),
        );

        it(
            'keeps the quote and a matching <fallback> in a corrected cleartext reply',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { chat } = await openChat(_converse);
                const original = await createOriginal(chat, {});
                const reply = await chat.sendMessage({ body: 'A reply' }, { replying_to: original });

                // What the composer does: the edit flag is on the message, and the form calls
                // sendMessage without the option.
                reply.save({ correcting: true });
                await chat.sendMessage({ body: 'A corrected reply' });
                await u.waitUntil(() => reply.get('edited'));

                const stanza = await chat.createMessageStanza(reply);
                const tree = stanzaElement(stanza);
                expect(tree.querySelectorAll('reply').length).toBe(1);
                expect(tree.querySelector('replace')).not.toBeNull();

                // The body still starts with the quote (the apps draw it from
                // there), and the fallback range covers exactly that quote.
                const body = tree.querySelector('body').textContent;
                const fb_body = tree.querySelector('fallback body');
                expect(fb_body).not.toBeNull();
                expect(body.startsWith('> ')).toBe(true);
                expect(body.endsWith('A corrected reply')).toBe(true);
                expect(Number(fb_body.getAttribute('end'))).toBe([...body].length - [...'A corrected reply'].length);
            }),
        );

        it(
            'shows the corrected text of a reply instead of a blank message',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { chat } = await openChat(_converse);
                const original = await createOriginal(chat, {});
                const reply = await chat.sendMessage({ body: 'A reply' }, { replying_to: original });
                expect(reply.get('fallback')[Strophe.NS.REPLY]).toBeDefined();

                // Corrections rebuild the quote, so the display strips it again and
                // the corrected text is what is shown (not an empty message).
                reply.save({ correcting: true });
                await chat.sendMessage({ body: 'The corrected reply' });
                await u.waitUntil(() => reply.get('edited'));
                expect(reply.getMessageText()).toBe('The corrected reply');
                expect(reply.get('fallback')[Strophe.NS.REPLY]).toBeDefined();
            }),
        );

        it(
            'does not strip a stale fallback left by an older correction',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { chat } = await openChat(_converse);
                const original = await createOriginal(chat, {});
                const reply = await chat.sendMessage({ body: 'A reply' }, { replying_to: original });

                // Messages stored by the build that dropped the fallback on
                // corrections: edited, body without the quote, old range around.
                reply.save({ edited: new Date().toISOString(), body: 'Stored corrected text' });
                expect(reply.getMessageText()).toBe('Stored corrected text');
            }),
        );

        it(
            'keeps the quote in a correction when the original is not loaded',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { chat } = await openChat(_converse);
                const body = '> Ana:\n> oi\nA reply';
                const reply = await chat.createMessage({
                    type: 'chat',
                    sender: 'me',
                    from: _converse.jid,
                    body,
                    message: body,
                    id: u.getUniqueId(),
                    msgid: u.getUniqueId(),
                    origin_id: u.getUniqueId(),
                    reply_to_id: 'original-not-loaded',
                    fallback: { [Strophe.NS.REPLY]: { start: 0, end: 12 } },
                    editable: true,
                    time: new Date().toISOString(),
                });

                reply.save({ correcting: true });
                await chat.sendMessage({ body: 'Corrected' });
                await u.waitUntil(() => reply.get('edited'));
                // The quote the body already carried is kept, with a matching range.
                expect(reply.get('body')).toBe('> Ana:\n> oi\nCorrected');
                expect(reply.get('fallback')[Strophe.NS.REPLY]).toEqual({ start: 0, end: 12 });
                // The original still isn't loaded, so XEP-0428 §2.2 keeps the
                // quote visible, exactly as before the correction.
                expect(reply.getMessageText()).toBe('> Ana:\n> oi\nCorrected');
            }),
        );

        it(
            'carries the quote, the reply and the marker on a corrected sticker reply',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { addCleartextReply, addIsacloudQuoteMarker } = replies(_converse);
                const { chat } = await openChat(_converse);
                const sticker = await createOriginal(chat, {
                    body: 'https://upload.example.org/sticker.png',
                    message: 'https://upload.example.org/sticker.png',
                    isacloud_sticker: true,
                });
                const reply = await chat.sendMessage({ body: 'Nice' }, { replying_to: sticker });

                reply.save({ correcting: true });
                await chat.sendMessage({ body: 'Very nice' });
                await u.waitUntil(() => reply.get('edited'));
                // A reply sent before this build has no saved marker flag.
                reply.save({ isacloud_quote_id: undefined });
                reply.save({ is_encrypted: true, plaintext: reply.get('body'), body: 'undecryptable' });

                const stanza = stx`<message xmlns="jabber:client" type="chat">
                    <body>undecryptable</body>
                    <encrypted xmlns="${Strophe.NS.OMEMO}"><payload>x</payload></encrypted>
                </message>`;
                addIsacloudQuoteMarker(chat, addCleartextReply(chat, { message: reply, stanza }));

                const tree = stanzaElement(stanza);
                expect(directChild(tree, 'reply', Strophe.NS.REPLY).getAttribute('id')).toBe(sticker.get('msgid'));
                expect(directChild(tree, 'fallback', Strophe.NS.FALLBACK)).toBeDefined();
                expect(directChild(tree, 'isacloud-quote', NS_ISACLOUD_QUOTE).getAttribute('id')).toBe(
                    sticker.get('msgid'),
                );
                // The quote travels inside the encrypted payload for OMEMO.
                expect(reply.get('plaintext').startsWith('> ')).toBe(true);
            }),
        );

        it(
            'sends <isacloud-quote> for a photo, a GIF and a sticker, never for text',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { addIsacloudQuoteMarker, markIsacloudQuote } = replies(_converse);
                const { chat } = await openChat(_converse);

                const photo = await createOriginal(chat, {
                    body: 'https://upload.example.org/photo.jpg',
                    message: 'https://upload.example.org/photo.jpg',
                    media_urls: [{ url: 'https://upload.example.org/photo.jpg', start: 0, end: 40, is_image: true }],
                });
                const gif = await createOriginal(chat, {
                    body: 'https://upload.example.org/fun.gif',
                    message: 'https://upload.example.org/fun.gif',
                    media_urls: [{ url: 'https://upload.example.org/fun.gif', start: 0, end: 36, is_gif: true }],
                });
                const sticker = await createOriginal(chat, {
                    body: 'https://upload.example.org/sticker.png',
                    message: 'https://upload.example.org/sticker.png',
                    isacloud_sticker: true,
                });
                const text = await createOriginal(chat, { body: 'Just text', message: 'Just text' });

                for (const original of [photo, gif, sticker]) {
                    const { attrs, message } = await createReply(chat, original.get('msgid'), 'Nice');
                    expect(attrs.isacloud_quote_id).toBe(original.get('msgid'));

                    // Legacy OMEMO: the marker goes outside the encryption.
                    const stanza = stanzaWithBody(message.get('body'), Strophe.NS.OMEMO);
                    addIsacloudQuoteMarker(null, { message, stanza });
                    const tree = stanzaElement(stanza);
                    const marker = directChild(tree, 'isacloud-quote', NS_ISACLOUD_QUOTE);
                    expect(marker).toBeDefined();
                    expect(marker.parentElement).toBe(tree);
                    expect(marker.getAttribute('id')).toBe(original.get('msgid'));
                    expect(directChild(tree, 'encrypted', Strophe.NS.OMEMO)).toBeDefined();
                }

                const text_attrs = markIsacloudQuote(chat, {
                    body: 'Nice',
                    reply_to_id: text.get('msgid'),
                });
                expect(text_attrs.isacloud_quote_id).toBeUndefined();
            }),
        );

        it(
            'sends the <isacloud-quote> and the <reply> with the same id',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { addCleartextReply, addIsacloudQuoteMarker } = replies(_converse);
                const { chat } = await openChat(_converse);
                const photo = await createOriginal(chat, {
                    body: 'https://upload.example.org/photo.jpg',
                    message: 'https://upload.example.org/photo.jpg',
                    media_urls: [{ url: 'https://upload.example.org/photo.jpg', start: 0, end: 40, is_image: true }],
                });
                const { message } = await createReply(chat, photo.get('msgid'), 'Nice');
                message.save({ is_encrypted: true, plaintext: message.get('body'), body: 'undecryptable' });

                const stanza = stanzaWithBody(message.get('body'), Strophe.NS.OMEMO);
                addIsacloudQuoteMarker(null, addCleartextReply(null, { message, stanza }));

                const tree = stanzaElement(stanza);
                expect(directChild(tree, 'reply', Strophe.NS.REPLY).getAttribute('id')).toBe(photo.get('msgid'));
                expect(directChild(tree, 'isacloud-quote', NS_ISACLOUD_QUOTE).getAttribute('id')).toBe(
                    photo.get('msgid'),
                );
            }),
        );

        it(
            'does not send <isacloud-quote> for an omemo:2-only message',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { addIsacloudQuoteMarker } = replies(_converse);
                const { chat } = await openChat(_converse);
                const photo = await createOriginal(chat, {
                    body: 'https://upload.example.org/photo.jpg',
                    message: 'https://upload.example.org/photo.jpg',
                    media_urls: [{ url: 'https://upload.example.org/photo.jpg', start: 0, end: 40, is_image: true }],
                });
                const { message } = await createReply(chat, photo.get('msgid'), 'Nice');
                message.save({ is_encrypted: true, plaintext: message.get('body'), body: 'undecryptable' });

                const stanza = stanzaWithBody(message.get('body'), 'urn:xmpp:omemo:2');
                addIsacloudQuoteMarker(null, { message, stanza });
                expect(directChild(stanzaElement(stanza), 'isacloud-quote', NS_ISACLOUD_QUOTE)).toBeUndefined();
            }),
        );
    });

    describe('quoting media in the fallback', function () {
        it(
            'wraps getReplyQuoteText once and answers with a marker for media',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { isQuoteTextWrapped } = replies(_converse);
                expect(isQuoteTextWrapped()).toBe(true);

                const { chat } = await openChat(_converse);
                const photo = await createOriginal(chat, {
                    body: 'https://upload.example.org/photo.jpg',
                    message: 'https://upload.example.org/photo.jpg',
                    media_urls: [{ url: 'https://upload.example.org/photo.jpg', start: 0, end: 40, is_image: true }],
                });
                expect(photo.getReplyQuoteText()).toBe('📷 Photo');

                const gif = await createOriginal(chat, {
                    body: 'https://upload.example.org/fun.gif',
                    message: 'https://upload.example.org/fun.gif',
                    media_urls: [{ url: 'https://upload.example.org/fun.gif', start: 0, end: 36, is_gif: true }],
                });
                expect(gif.getReplyQuoteText()).toBe('🎞️ GIF');

                const video = await createOriginal(chat, {
                    body: 'https://upload.example.org/movie.mp4',
                    message: 'https://upload.example.org/movie.mp4',
                    media_urls: [{ url: 'https://upload.example.org/movie.mp4', start: 0, end: 38, is_video: true }],
                });
                expect(video.getReplyQuoteText()).toBe('🎬 Video');

                const audio = await createOriginal(chat, {
                    body: 'https://upload.example.org/song.mp3',
                    message: 'https://upload.example.org/song.mp3',
                    media_urls: [{ url: 'https://upload.example.org/song.mp3', start: 0, end: 36, is_audio: true }],
                });
                expect(audio.getReplyQuoteText()).toBe('🎵 Audio');

                const sticker = await createOriginal(chat, {
                    body: 'https://upload.example.org/sticker.png',
                    message: 'https://upload.example.org/sticker.png',
                    isacloud_sticker: true,
                });
                expect(sticker.getReplyQuoteText()).toBe('Sticker');

                // A caption is real text: it is quoted instead of a marker.
                const captioned = await createOriginal(chat, {
                    body: 'https://upload.example.org/photo.jpg Look at this',
                    message: 'https://upload.example.org/photo.jpg Look at this',
                    media_urls: [{ url: 'https://upload.example.org/photo.jpg', start: 0, end: 40, is_image: true }],
                });
                expect(captioned.getReplyQuoteText()).toBe('https://upload.example.org/photo.jpg Look at this');

                const text = await createOriginal(chat, { body: 'Just text', message: 'Just text' });
                expect(text.getReplyQuoteText()).toBe('Just text');
            }),
        );

        it(
            'quotes the media marker instead of the upload URL in the outgoing fallback',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { chat } = await openChat(_converse);
                const photo = await createOriginal(chat, {
                    body: 'https://upload.example.org/photo.jpg',
                    message: 'https://upload.example.org/photo.jpg',
                    media_urls: [{ url: 'https://upload.example.org/photo.jpg', start: 0, end: 40, is_image: true }],
                });
                const { attrs } = await createReply(chat, photo.get('msgid'), 'Nice');
                expect(attrs.body).toContain('📷 Photo');
                expect(attrs.body).not.toContain('https://upload.example.org/photo.jpg');
            }),
        );
    });

    describe('quote card inside the bubble', function () {
        /**
         * The reply card of the last message in `view`.
         * @param {Element} view
         * @returns {HTMLElement|undefined}
         */
        const lastCard = (view) => {
            const cards = view.querySelectorAll('converse-reply-context .chat-msg__reply-context');
            return /** @type {HTMLElement|undefined} */ (cards[cards.length - 1]);
        };

        /**
         * The bubble that contains `card`.
         * @param {HTMLElement} card
         * @returns {HTMLElement|null}
         */
        const bubbleOf = (card) => /** @type {HTMLElement|null} */ (card.closest('.chat-msg__message'));

        /**
         * The toast body for the active locale of the build under test.
         * @param {any} _converse
         * @returns {string}
         */
        const unlinkedText = (_converse) =>
            _converse.env.i18n.getLocale() === 'pt_BR'
                ? 'Esta citação não está ligada à mensagem original'
                : 'This quote is not linked to the original message';

        it(
            'puts a linked received reply inside the bubble and keeps the jump',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { contact_jid, chat, view } = await openChat(_converse);
                const original = await createOriginal(chat, { body: 'the original', message: 'the original' });
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 1);

                await _converse.handleMessageStanza(stx`
                    <message xmlns="jabber:client" from="${contact_jid}" to="${_converse.jid}"
                            type="chat" id="${u.getUniqueId()}">
                        <body>the reply</body>
                        <reply xmlns="${Strophe.NS.REPLY}" id="${original.get('msgid')}" to="${contact_jid}"/>
                    </message>`);
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 2);

                const card = await u.waitUntil(() => lastCard(view));
                expect(bubbleOf(card)).not.toBeNull();
                expect(card.closest('.chat-msg--self')).toBeNull();
                expect(card.querySelector('.chat-msg__reply-text').textContent.trim()).toBe('the original');
                expect(card.querySelector('.chat-msg__reply-sender').textContent.trim()).toBeTruthy();
                // A linked reply has no info button and is still a jump target.
                expect(card.querySelector('.chat-msg__reply-info')).toBeNull();
                expect(card.classList.contains('chat-msg__reply-context--unavailable')).toBe(false);
                expect(card.classList.contains('chat-msg__reply-context--jumpable')).toBe(true);

                const original_el = view.querySelector(`article[data-msgid="${original.get('msgid')}"]`);
                expect(original_el).not.toBeNull();
                card.click();
                await u.waitUntil(() => original_el.classList.contains('chat-msg--highlighted'));
            }),
        );

        it(
            'puts a linked sent reply inside the self bubble, with a darker card',
            mock.initConverse(
                converse,
                ['chatBoxesFetched'],
                { ...SETTINGS, theme: 'isacloud', dark_theme: 'isacloud-dark' },
                async function (_converse) {
                    const { chat, view } = await openChat(_converse);
                    const original = await createOriginal(chat, { body: 'the original', message: 'the original' });
                    await chat.sendMessage({ body: 'the reply' }, { replying_to: original });
                    await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 2);

                    const card = await u.waitUntil(() => lastCard(view));
                    const bubble = bubbleOf(card);
                    expect(bubble?.classList.contains('chat-msg__message')).toBe(true);
                    expect(card.closest('.chat-msg--self')).not.toBeNull();
                    expect(card.querySelector('.chat-msg__reply-text').textContent.trim()).toBe('the original');
                    expect(card.querySelector('.chat-msg__reply-info')).toBeNull();
                    expect(getComputedStyle(bubble).backgroundColor).toBe('rgb(255, 217, 232)');
                    expect(getComputedStyle(card).backgroundColor).not.toBe(getComputedStyle(bubble).backgroundColor);
                    expect(getComputedStyle(card).backgroundColor).toBe('rgb(255, 196, 221)');
                    // The card keeps the bubble's text colour readable on the darker shade.
                    expect(getComputedStyle(card).color).toBe(getComputedStyle(bubble).color);
                },
            ),
        );

        it(
            'shows the fallback quote on an unresolved reply, with the info button and no duplicate body',
            mock.initConverse(
                converse,
                ['chatBoxesFetched'],
                { ...SETTINGS, theme: 'isacloud', dark_theme: 'isacloud-dark' },
                async function (_converse) {
                    const { contact_jid, view } = await openChat(_converse);
                    const toast = vi.spyOn(_converse.api.toast, 'show').mockImplementation(() => {});
                    const body = '> Ana: oi\nTudo bem?';
                    await _converse.handleMessageStanza(stx`
                    <message xmlns="jabber:client" from="${contact_jid}" to="${_converse.jid}"
                            type="chat" id="${u.getUniqueId()}">
                        <body>${body}</body>
                        <reply xmlns="${Strophe.NS.REPLY}" id="not-loaded-original" to="${contact_jid}"/>
                        <fallback xmlns="${Strophe.NS.FALLBACK}" for="${Strophe.NS.REPLY}"><body start="0" end="10"/></fallback>
                    </message>`);
                    await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 1);

                    const reply = view.model.messages.last();
                    const card = await u.waitUntil(() => lastCard(view));
                    expect(bubbleOf(card)).not.toBeNull();
                    expect(card.querySelector('.chat-msg__reply-text').textContent.trim()).toBe('Ana: oi');
                    expect(card.classList.contains('chat-msg__reply-context--unavailable')).toBe(true);
                    expect(card.classList.contains('chat-msg__reply-context--unlinked')).toBe(true);

                    const info = card.querySelector('.chat-msg__reply-info');
                    expect(info).not.toBeNull();
                    expect(info.getAttribute('title')).toBe(unlinkedText(_converse));
                    expect(info.getAttribute('aria-label')).toBe(unlinkedText(_converse));

                    // Hovering reveals the action rail, but the menu now heads that
                    // rail outside the bubble and must not cover the info button.
                    await userEvent.hover(card.closest('.chat-msg'));
                    const info_rect = info.getBoundingClientRect();
                    const card_rect = card.getBoundingClientRect();
                    // Far right of the card, at its top corner, clear of the text.
                    // Exact top even on a one-line citation, where a bottom
                    // offset would make it look aligned to the base.
                    expect(card_rect.right - info_rect.right).toBeLessThanOrEqual(10);
                    expect(Math.abs(info_rect.top - card_rect.top - 3)).toBeLessThanOrEqual(1);
                    // The `.fa` rule would otherwise paint the info icon pink.
                    expect(getComputedStyle(info.querySelector('converse-icon')).color).toBe(
                        getComputedStyle(info).color,
                    );
                    const hit = document.elementFromPoint(
                        info_rect.left + info_rect.width / 2,
                        info_rect.top + info_rect.height / 2,
                    );
                    expect(hit === info || info.contains(hit)).toBe(true);

                    // The card shows the quote, so the body must not repeat it...
                    const text_el = view.querySelector('.chat-msg__text');
                    expect(text_el.textContent.trim()).toBe('Tudo bem?');
                    expect(text_el.textContent).not.toContain('Ana: oi');
                    // ...while the search/copy path still keeps the fallback.
                    expect(reply.getMessageText()).toBe(body);

                    info.click();
                    await u.waitUntil(() => toast.mock.calls.length === 1);
                    expect(toast).toHaveBeenCalledWith('isacloud-reply-unlinked', {
                        type: 'info',
                        body: unlinkedText(_converse),
                    });
                },
            ),
        );

        it(
            'turns a leading > quote with no reply id into an unlinked citation',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const { contact_jid, view } = await openChat(_converse);
                await _converse.handleMessageStanza(stx`
                    <message xmlns="jabber:client" from="${contact_jid}" to="${_converse.jid}"
                            type="chat" id="${u.getUniqueId()}">
                        <body>&gt; Ana: oi\nTudo bem?</body>
                    </message>`);
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 1);

                const reply = view.model.messages.last();
                expect(reply.get('reply_to_id')).toBeUndefined();
                const card = await u.waitUntil(() => lastCard(view));
                expect(bubbleOf(card)).not.toBeNull();
                expect(card.querySelector('.chat-msg__reply-text').textContent.trim()).toBe('Ana: oi');
                expect(card.querySelector('.chat-msg__reply-info')).not.toBeNull();
                expect(card.classList.contains('chat-msg__reply-context--citation')).toBe(true);
                expect(card.classList.contains('chat-msg__reply-context--unlinked')).toBe(true);
                // A bare citation has nowhere to jump.
                expect(card.classList.contains('chat-msg__reply-context--jumpable')).toBe(false);

                const text_el = view.querySelector('.chat-msg__text');
                expect(text_el.textContent.trim()).toBe('Tudo bem?');
                expect(text_el.textContent).not.toContain('Ana: oi');
                expect(reply.getMessageText()).toBe('> Ana: oi\nTudo bem?');
            }),
        );

        [
            ['isacloud', 'rgb(240, 240, 240)', 'rgb(228, 228, 228)', 'rgb(23, 128, 173)'],
            ['isacloud-dark', 'rgb(57, 67, 77)', 'rgb(47, 58, 68)', 'rgb(79, 179, 224)'],
        ].forEach(([theme, bubble_bg, card_bg, bar]) => {
            it(
                `styles the card with a darker shade of each bubble in ${theme}`,
                mock.initConverse(
                    converse,
                    ['chatBoxesFetched'],
                    { ...SETTINGS, theme, dark_theme: theme },
                    async function (_converse) {
                        const { contact_jid, chat, view } = await openChat(_converse);
                        const original = await createOriginal(chat, { body: 'the original', message: 'the original' });
                        await chat.sendMessage({ body: 'the reply' }, { replying_to: original });
                        await _converse.handleMessageStanza(stx`
                            <message xmlns="jabber:client" from="${contact_jid}" to="${_converse.jid}"
                                    type="chat" id="${u.getUniqueId()}">
                                <body>the other reply</body>
                                <reply xmlns="${Strophe.NS.REPLY}" id="${original.get('msgid')}" to="${contact_jid}"/>
                            </message>`);
                        await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 3);

                        const self_card = await u.waitUntil(() =>
                            view.querySelector('.chat-msg--self .chat-msg__reply-context'),
                        );
                        const self_bubble = bubbleOf(self_card);
                        expect(getComputedStyle(self_bubble).backgroundColor).toBe('rgb(255, 217, 232)');
                        expect(getComputedStyle(self_card).backgroundColor).toBe('rgb(255, 196, 221)');
                        expect(getComputedStyle(self_card).color).toBe(getComputedStyle(self_bubble).color);
                        // The bar is dark pink on the sent bubble, and the reply
                        // icon is gone in the isaCloud themes.
                        expect(getComputedStyle(self_card).borderLeftColor).toBe('rgb(214, 0, 92)');
                        expect(getComputedStyle(self_card.querySelector('.fa-reply')).display).toBe('none');
                        expect(getComputedStyle(self_card).whiteSpace).toBe('normal');

                        const received_card = await u.waitUntil(() =>
                            view.querySelector('.chat-msg:not(.chat-msg--self) .chat-msg__reply-context'),
                        );
                        const received_bubble = bubbleOf(received_card);
                        expect(getComputedStyle(received_bubble).backgroundColor).toBe(bubble_bg);
                        expect(getComputedStyle(received_card).backgroundColor).toBe(card_bg);
                        expect(getComputedStyle(received_card).backgroundColor).not.toBe(
                            getComputedStyle(received_bubble).backgroundColor,
                        );
                        expect(getComputedStyle(received_card).color).toBe(getComputedStyle(received_bubble).color);
                        expect(getComputedStyle(received_card).borderLeftColor).toBe(bar);
                        // The card is inside the bubble, not beside it.
                        expect(bubbleOf(received_card)).not.toBeNull();
                    },
                ),
            );
        });
    });

    describe('wiring', function () {
        it(
            'initializes after the OMEMO plugin, so the legacy <encrypted> is already in the stanza',
            mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
                const initialized = _converse.pluggable.initialized_plugins;
                expect(initialized.indexOf('converse-omemo')).toBeGreaterThan(-1);
                expect(initialized.indexOf('converse-omemo')).toBeLessThan(
                    initialized.indexOf('converse-isacloud-replies'),
                );
            }),
        );
    });
});
