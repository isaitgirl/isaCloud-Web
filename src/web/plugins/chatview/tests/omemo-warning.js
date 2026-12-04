import { page, userEvent } from 'vitest/browser';
import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const { stx, u } = converse.env;

/**
 * A message that arrived in the clear while the conversation's encryption is
 * switched on. The isaCloud themes mark it with a slashed padlock in the
 * heading instead of painting the whole row.
 */
['isacloud', 'isacloud-dark'].forEach((theme) => {
    it(
        `uses a slashed padlock and no row background in the ${theme} theme`,
        mock.initConverse(
            converse,
            ['chatBoxesFetched'],
            { theme, dark_theme: theme, view_mode: 'fullscreen' },
            async function (_converse) {
                await page.viewport(900, 700);
                await u.waitUntil(() => window.innerHeight === 700);

                await mock.waitForRoster(_converse, 'current', 1);
                const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
                await mock.openChatBoxFor(_converse, contact_jid);
                const view = _converse.chatboxviews.get(contact_jid);
                const chatbox = view.model;

                // The conversation says it is encrypted; this message is not.
                chatbox.set('omemo_active', true);
                await _converse.handleMessageStanza(stx`
                    <message xmlns="jabber:client"
                             from="${contact_jid}"
                             to="${_converse.jid}"
                             type="chat"
                             id="plain-omemo-warning-msg">
                        <body>Arrived in the clear</body>
                    </message>`);

                const plain = await u.waitUntil(() =>
                    view.querySelector('.chat-msg[data-msgid="plain-omemo-warning-msg"]'),
                );
                expect(plain.classList.contains('chat-msg--unencrypted')).toBe(true);

                const warning_lock = await u.waitUntil(() =>
                    plain.querySelector('.chat-msg__heading .chat-msg__lock--unencrypted'),
                );
                const warning_icon = warning_lock.querySelector('converse-icon');
                expect(warning_icon.classList.contains('fa-lock')).toBe(true);
                expect(warning_icon.getAttribute('aria-label')).toBe('Unencrypted message');
                expect(warning_icon.getAttribute('title')).toBe('Unencrypted message');
                // The diagonal stroke is a pseudo-element, so no extra icon is needed.
                const expected_gray = theme === 'isacloud' ? 'rgb(74, 90, 104)' : 'rgb(138, 154, 168)';
                const slash = getComputedStyle(warning_lock, '::after');
                expect(slash.position).toBe('absolute');
                expect(slash.backgroundColor).toBe(expected_gray);
                expect(slash.transform).not.toBe('none');
                expect(getComputedStyle(warning_icon.querySelector('svg')).fill).toBe(expected_gray);

                // The warning is in the heading, not a tinted row.
                expect(getComputedStyle(plain).backgroundColor).toBe('rgba(0, 0, 0, 0)');
                await userEvent.hover(plain);
                await u.waitUntil(() => getComputedStyle(plain).backgroundColor === 'rgba(0, 0, 0, 0)');

                // An encrypted message keeps the plain padlock, without the slash.
                await _converse.handleMessageStanza(stx`
                    <message xmlns="jabber:client"
                             from="${contact_jid}"
                             to="${_converse.jid}"
                             type="chat"
                             id="encrypted-omemo-warning-msg">
                        <body>This is an encrypted message</body>
                    </message>`);

                const encrypted = await u.waitUntil(() =>
                    view.querySelector('.chat-msg[data-msgid="encrypted-omemo-warning-msg"]'),
                );
                const encrypted_model = chatbox.messages.findWhere({ msgid: 'encrypted-omemo-warning-msg' });
                encrypted_model.save({
                    is_encrypted: true,
                    plaintext: encrypted_model.get('body'),
                    body: 'This is an OMEMO encrypted message',
                });

                const encrypted_lock = await u.waitUntil(() =>
                    encrypted.querySelector('.chat-msg__heading .chat-msg__lock'),
                );
                expect(encrypted.classList.contains('chat-msg--unencrypted')).toBe(false);
                expect(encrypted_lock.classList.contains('chat-msg__lock--unencrypted')).toBe(false);
                expect(encrypted.querySelector('.chat-msg__lock--unencrypted')).toBeNull();
                const encrypted_icon = encrypted_lock.querySelector('converse-icon');
                expect(encrypted_icon.classList.contains('fa-lock')).toBe(true);
                expect(encrypted_icon.getAttribute('aria-label')).toBe('Encrypted message');
            },
        ),
    );
});
