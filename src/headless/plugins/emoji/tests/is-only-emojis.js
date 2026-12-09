import mock from '../../../tests/mock.js';
import converse from '../../../dist/converse-headless.js';

const { Strophe, u } = converse.env;

/**
 * @param {string} body
 * @param {string} quote - The part of `body` covered by the reply fallback.
 * @param {string} [reply_to_id]
 */
function replyAttrs(body, quote, reply_to_id = 'reply-1') {
    return {
        body,
        reply_to_id,
        fallback: { [Strophe.NS.REPLY]: { start: 0, end: [...quote].length } },
    };
}

describe('isOnlyEmojis', function () {
    it(
        'recognizes emojis newer than the bundled Twemoji data',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await _converse.api.emojis.initialize();
            for (const emoji of ['🫠', '🥹', '🪿', '🩷', '🫶']) {
                expect(u.emojis.isOnlyEmojis(emoji)).toBe(true);
            }
        }),
    );

    it(
        'recognizes one, two and three emojis but not four',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await _converse.api.emojis.initialize();
            expect(u.emojis.isOnlyEmojis('😇')).toBe(true);
            expect(u.emojis.isOnlyEmojis('😇 😄')).toBe(true);
            expect(u.emojis.isOnlyEmojis('😇  😄   👿')).toBe(true);
            expect(u.emojis.isOnlyEmojis('😇 😄 👿 🫠')).toBe(false);
        }),
    );

    it(
        'recognizes shortnames, flags, ZWJ sequences and skin tones',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await _converse.api.emojis.initialize();
            expect(u.emojis.isOnlyEmojis(':smile:')).toBe(true);
            expect(u.emojis.isOnlyEmojis(':heart:')).toBe(true);
            expect(u.emojis.isOnlyEmojis(':smile: :heart:')).toBe(true);
            expect(u.emojis.isOnlyEmojis('🇧🇷')).toBe(true);
            expect(u.emojis.isOnlyEmojis('👨‍👩‍👧‍👦')).toBe(true);
            expect(u.emojis.isOnlyEmojis('👍🏽')).toBe(true);
            expect(u.emojis.isOnlyEmojis('1️⃣')).toBe(true);
            expect(u.emojis.isOnlyEmojis('❤️')).toBe(true);
        }),
    );

    it(
        'rejects text, ASCII emoticons and numbers',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await _converse.api.emojis.initialize();
            expect(u.emojis.isOnlyEmojis('🫠 hello')).toBe(false);
            expect(u.emojis.isOnlyEmojis('hello 😇')).toBe(false);
            expect(u.emojis.isOnlyEmojis(':)')).toBe(false);
            expect(u.emojis.isOnlyEmojis('1')).toBe(false);
            expect(u.emojis.isOnlyEmojis('')).toBe(false);
        }),
    );

    it(
        'marks an outgoing one-to-one message with a single emoji',
        mock.initConverse(converse, ['rosterInitialized', 'chatBoxesInitialized'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            const chatbox = await mock.openChatBoxFor(_converse, contact_jid);

            // The 1:1 send path fills `body` but not `original_text`.
            const emoji_attrs = await chatbox.getOutgoingMessageAttributes({ body: '😇' });
            expect(emoji_attrs.is_only_emojis).toBe(true);

            const text_attrs = await chatbox.getOutgoingMessageAttributes({ body: '😇 oi' });
            expect(text_attrs.is_only_emojis).toBe(false);
        }),
    );
});

describe('getVisibleText', function () {
    it(
        'removes the XEP-0461 fallback from the body in code points',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await _converse.api.emojis.initialize();
            const quote = '> Alice:\n> oi 😇\n';
            const attrs = replyAttrs(quote + '🫠', quote);
            expect(u.emojis.getVisibleText(attrs)).toBe('🫠');
            expect(u.emojis.isOnlyEmojis(u.emojis.getVisibleText(attrs))).toBe(true);
        }),
    );

    it(
        'removes a leading > quote when no fallback was synthesized yet',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await _converse.api.emojis.initialize();
            const attrs = { body: '> Alice:\n> oi 😇\n🫠' };
            expect(u.emojis.getVisibleText(attrs)).toBe('🫠');
            expect(u.emojis.isOnlyEmojis(u.emojis.getVisibleText(attrs))).toBe(true);
        }),
    );

    it(
        'keeps a leading > quote when a reply id exists but has no fallback',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await _converse.api.emojis.initialize();
            // The UI still shows the quote in this case, so it is not hidden text.
            const attrs = { body: '> Alice:\n> oi 😇\n🫠', reply_to_id: 'reply-1' };
            expect(u.emojis.getVisibleText(attrs)).toBe('> Alice:\n> oi 😇\n🫠');
        }),
    );

    it(
        'prefers the decrypted plaintext of an encrypted message',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await _converse.api.emojis.initialize();
            const attrs = { body: 'ciphertext', plaintext: '🫠', is_encrypted: true };
            expect(u.emojis.getVisibleText(attrs)).toBe('🫠');
            expect(u.emojis.isOnlyEmojis(u.emojis.getVisibleText(attrs))).toBe(true);
        }),
    );
});

describe('beforeMessageCreated', function () {
    it(
        'recomputes the flag from the decrypted plaintext',
        mock.initConverse(converse, [], {}, async function (_converse) {
            // The `parseMessage` hook runs before OMEMO decrypts, so this is
            // where an encrypted message gets its `plaintext`.
            const attrs = { body: 'ciphertext', is_encrypted: true, plaintext: '🫠' };
            const data = await _converse.api.hook('beforeMessageCreated', null, attrs, { handled: false });
            expect(attrs.is_only_emojis).toBe(true);
            expect(data.handled).toBe(false);
        }),
    );
});
