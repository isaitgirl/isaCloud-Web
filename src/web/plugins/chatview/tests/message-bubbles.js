import { page, userEvent } from 'vitest/browser';
import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const { stx, u } = converse.env;

describe('isaCloud message bubbles', function () {
    it(
        'bubbles the text only and offers reply and reaction shortcuts',
        mock.initConverse(
            converse,
            ['chatBoxesFetched'],
            { theme: 'isacloud', dark_theme: 'isacloud-dark', view_mode: 'fullscreen' },
            async function (_converse) {
                await page.viewport(900, 700);
                await u.waitUntil(() => window.innerHeight === 700);

                await mock.waitForRoster(_converse, 'current', 1);
                const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
                await mock.openChatBoxFor(_converse, contact_jid);
                const view = _converse.chatboxviews.get(contact_jid);
                const chatbox = view.model;

                // A single long word: the bubble must clamp at its maximum width
                // instead of running into the action rail.
                const long_text = `OwnMessage${'x'.repeat(220)}`;
                await mock.sendMessage(_converse, view, long_text);
                await mock.sendMessage(_converse, view, 'Second own message');
                await mock.sendMessage(_converse, view, 'Third own message');

                await _converse.handleMessageStanza(
                    stx`<message xmlns="jabber:client"
                            from="${contact_jid}"
                            to="${_converse.jid}"
                            type="chat"
                            id="incoming-bubble-msg">
                        <body>An incoming message</body>
                    </message>`,
                );
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 4);

                const own_articles = Array.from(view.querySelectorAll('.chat-msg.chat-msg--self'));
                expect(own_articles.length).toBe(3);
                const own_article = own_articles[0];
                const own_bubble = own_article.querySelector('.chat-msg__message');
                const incoming_article = view.querySelector(`.chat-msg[data-from="${contact_jid}"]`);
                const incoming_bubble = incoming_article.querySelector('.chat-msg__message');
                // The action buttons resolve asynchronously after the message
                // itself has rendered.
                await u.waitUntil(() => incoming_article.querySelector('.chat-msg__quick-actions'));

                // The bubble carries the softer isaCloud palette.
                expect(getComputedStyle(own_bubble).backgroundColor).toBe('rgb(255, 217, 232)');
                expect(getComputedStyle(own_bubble.querySelector('.chat-msg__text')).color).toBe('rgb(92, 0, 36)');
                expect(getComputedStyle(incoming_bubble).backgroundColor).toBe('rgb(240, 240, 240)');
                expect(getComputedStyle(incoming_bubble.querySelector('.chat-msg__text')).color).toBe(
                    'rgb(26, 28, 30)',
                );

                // The time is inside the bubble, in HH:MM, on its own line and
                // aligned to the right.
                const bubble_time = own_bubble.querySelector('.chat-msg__bubble-time');
                expect(own_bubble.contains(bubble_time)).toBeTrue();
                expect(bubble_time.textContent.trim()).toMatch(/^\d{2}:\d{2}$/);
                expect(['end', 'right']).toContain(getComputedStyle(bubble_time).textAlign);
                expect(parseFloat(getComputedStyle(bubble_time).marginTop)).toBeGreaterThan(0);
                expect(own_article.querySelector('.chat-msg__heading .chat-msg__time')).toBeNull();

                // The row and the avatar stay on the conversation background.
                expect(getComputedStyle(own_article).backgroundColor).toBe('rgba(0, 0, 0, 0)');
                expect(getComputedStyle(incoming_article).backgroundColor).toBe('rgba(0, 0, 0, 0)');
                const own_avatar = own_article.querySelector('converse-avatar');
                expect(own_avatar).not.toBeNull();
                expect(getComputedStyle(own_avatar).backgroundColor).not.toBe('rgb(255, 0, 111)');

                // The bubble fits its text and keeps clear of the action rail.
                const body = own_article.querySelector('.chat-msg__body');
                const bubble_rect = own_bubble.getBoundingClientRect();
                const body_rect = body.getBoundingClientRect();
                expect(bubble_rect.width).toBeLessThan(body_rect.width);
                // A sent message ends at the right edge of the row.
                expect(Math.abs(bubble_rect.right - body_rect.right)).toBeLessThanOrEqual(1);

                // Its avatar is on the right, past the bubble, aligned with the
                // top of the author name.
                const own_avatar_rect = own_article.querySelector('converse-avatar').getBoundingClientRect();
                expect(own_avatar_rect.left).toBeGreaterThan(bubble_rect.right);
                const heading_rect = own_article.querySelector('.chat-msg__heading').getBoundingClientRect();
                expect(Math.abs(own_avatar_rect.top - heading_rect.top)).toBeLessThanOrEqual(1);
                const own_author = own_article.querySelector('.chat-msg__heading .chat-msg__author button');
                expect(own_author.getBoundingClientRect().right).toBeGreaterThanOrEqual(heading_rect.right - 10);

                const menu = own_article.querySelector('.chat-msg__actions');
                expect(own_bubble.contains(menu)).toBeTrue();
                // The menu toggle heads the action rail, rather than sitting in
                // the bubble's corner, and comes before reply and reaction.
                const menu_rail = own_article.querySelector('.chat-msg__quick-actions');
                expect(menu_rail.firstElementChild).toBe(menu);
                const menu_rect = menu.getBoundingClientRect();
                expect(menu_rect.right).toBeLessThanOrEqual(bubble_rect.left);
                const reply_rect = own_article.querySelector('.chat-msg__quick-action--reply').getBoundingClientRect();
                expect(menu_rect.bottom).toBeLessThanOrEqual(reply_rect.top);

                // A sent message keeps the shortcuts to the left of the bubble.
                const quick_rect = own_article.querySelector('.chat-msg__quick-actions').getBoundingClientRect();
                expect(quick_rect.right).toBeLessThanOrEqual(bubble_rect.left);

                // Received messages stay on the left, with the avatar before
                // the bubble and the shortcuts to its right.
                const incoming_bubble_rect = incoming_bubble.getBoundingClientRect();
                const incoming_quick_rect = incoming_article
                    .querySelector('.chat-msg__quick-actions')
                    .getBoundingClientRect();
                expect(incoming_quick_rect.left).toBeGreaterThanOrEqual(incoming_bubble_rect.right);
                const incoming_avatar_rect = incoming_article.querySelector('converse-avatar').getBoundingClientRect();
                expect(incoming_avatar_rect.right).toBeLessThan(incoming_bubble_rect.left);

                // A different sender starts a new block, with more air than the
                // 1-2px between two bubbles from the same person.
                const other_person_gap =
                    incoming_article.getBoundingClientRect().top - own_articles[2].getBoundingClientRect().bottom;
                expect(other_person_gap).toBeGreaterThanOrEqual(12);

                // A short message gets a short bubble, rather than a full row.
                const short_bubble_rect = own_articles[1].querySelector('.chat-msg__message').getBoundingClientRect();
                expect(short_bubble_rect.width).toBeLessThan(bubble_rect.width);

                // Consecutive short own bubbles keep the 2px of row padding
                // between them plus the 8px follow-up margin, and the action
                // rail does not stretch their rows.
                const first_rect = own_articles[1].querySelector('.chat-msg__message').getBoundingClientRect();
                const second_rect = own_articles[2].querySelector('.chat-msg__message').getBoundingClientRect();
                const gap = second_rect.top - first_rect.bottom;
                expect(gap).toBeGreaterThanOrEqual(9);
                expect(gap).toBeLessThanOrEqual(11);

                // The menu toggle is a grey circle with a pink caret, while the
                // other dropdowns keep the hamburger.
                const toggle = own_article.querySelector('converse-message-actions converse-dropdown .dropdown-toggle');
                const icon = toggle.querySelector('converse-icon');
                expect(icon.classList.contains('fa-caret-down')).toBeTrue();
                const toggle_style = getComputedStyle(toggle);
                expect(toggle_style.borderRadius).toBe('50%');
                expect(toggle_style.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
                expect(toggle_style.backgroundColor).not.toBe('rgb(255, 0, 111)');

                // The shortcuts are real buttons with the menu's labels.
                const reply_btn = own_article.querySelector('.chat-msg__quick-action--reply');
                const reaction_btn = own_article.querySelector('.chat-msg__quick-action--reaction');
                expect(reply_btn).not.toBeNull();
                expect(reaction_btn).not.toBeNull();
                expect(reply_btn.getAttribute('type')).toBe('button');
                expect(reply_btn.getAttribute('aria-label')).toBeTruthy();
                expect(reaction_btn.getAttribute('aria-label')).toBeTruthy();

                // While hidden they must not swallow clicks meant for a
                // neighbouring message; hovering the row reveals them.
                const quick_actions = own_article.querySelector('.chat-msg__quick-actions');
                expect(getComputedStyle(quick_actions).pointerEvents).toBe('none');
                await userEvent.hover(own_article);
                await u.waitUntil(() => getComputedStyle(quick_actions).pointerEvents === 'auto');
                await u.waitUntil(() => getComputedStyle(quick_actions).opacity === '1');

                // An open menu must not be painted under the next message. The
                // rail translates and fades, which makes it a stacking context,
                // so it is raised to the top of the chat while the menu is open,
                // and only while it is.
                const menu_toggle = own_article.querySelector('.chat-msg__actions .dropdown-toggle');
                menu_toggle.click();
                await u.waitUntil(() => own_article.querySelector('.dropdown-menu.show'));
                expect(getComputedStyle(quick_actions).zIndex).toBe('1050');
                // A real click: the browser's light dismiss closes the popover.
                await userEvent.click(document.body);
                await u.waitUntil(() => !own_article.querySelector('.dropdown-menu.show'));
                expect(getComputedStyle(quick_actions).zIndex).toBe('auto');
                // isaCloud no longer paints a coloured row under the pointer.
                expect(getComputedStyle(own_article).backgroundColor).toBe('rgba(0, 0, 0, 0)');
                // The menu keeps its own items; the shortcuts are additions.
                expect(own_article.querySelector('.chat-msg__action-reply')).not.toBeNull();
                expect(own_article.querySelector('.chat-msg__action-reaction')).not.toBeNull();

                // Reply sets the same state as the menu item (XEP-0461).
                const own_model = chatbox.messages.findWhere({ msgid: own_article.dataset.msgid });
                expect(chatbox.get('reply_to_id')).toBeFalsy();
                reply_btn.click();
                await u.waitUntil(() => chatbox.get('reply_to_id') === own_model.getReferenceID());
                expect(chatbox.get('reply_to')).toBe(own_model.get('from'));

                // Reaction opens the existing picker for this message.
                reaction_btn.click();
                const picker = await u.waitUntil(() => own_article.querySelector('converse-reaction-picker'));
                await u.waitUntil(() => picker.opened);
                expect(picker.model).toBe(own_model);
            },
        ),
    );

    it(
        'keeps the message menu on action messages, which have no bubble rail',
        mock.initConverse(
            converse,
            ['chatBoxesFetched'],
            { theme: 'isacloud', dark_theme: 'isacloud-dark' },
            async function (_converse) {
                await mock.waitForRoster(_converse, 'current', 1);
                const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
                await mock.openChatBoxFor(_converse, contact_jid);
                const view = _converse.chatboxviews.get(contact_jid);

                await _converse.handleMessageStanza(
                    stx`<message xmlns="jabber:client"
                            from="${contact_jid}"
                            to="${_converse.jid}"
                            type="chat"
                            id="action-menu-msg">
                        <body>/me waves</body>
                    </message>`,
                );
                await u.waitUntil(() => view.querySelector('.chat-msg--action .chat-msg__text'));

                // The rail is only for bubbles: an action message keeps the
                // menu inline, not inside the hidden shortcut container.
                const actions = await u.waitUntil(() => view.querySelector('.chat-msg--action .chat-msg__actions'));
                expect(actions.closest('.chat-msg__quick-actions')).toBeNull();
                expect(actions.getBoundingClientRect().width).toBeGreaterThan(0);
            },
        ),
    );

    it(
        'uses the dark bubble palette',
        mock.initConverse(
            converse,
            ['chatBoxesFetched'],
            { theme: 'isacloud-dark', dark_theme: 'isacloud-dark', view_mode: 'fullscreen' },
            async function (_converse) {
                await page.viewport(900, 700);
                await u.waitUntil(() => window.innerHeight === 700);

                await mock.waitForRoster(_converse, 'current', 1);
                const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
                await mock.openChatBoxFor(_converse, contact_jid);
                const view = _converse.chatboxviews.get(contact_jid);

                await mock.sendMessage(_converse, view, 'A dark own message');
                await _converse.handleMessageStanza(
                    stx`<message xmlns="jabber:client"
                            from="${contact_jid}"
                            to="${_converse.jid}"
                            type="chat"
                            id="dark-incoming-bubble-msg">
                        <body>A dark incoming message</body>
                    </message>`,
                );
                await u.waitUntil(() => view.querySelectorAll('.chat-msg__text').length === 2);

                const own_bubble = view.querySelector('.chat-msg--self .chat-msg__message');
                const own_text = own_bubble.querySelector('.chat-msg__text');
                expect(getComputedStyle(own_bubble).backgroundColor).toBe('rgb(255, 217, 232)');
                expect(getComputedStyle(own_text).color).toBe('rgb(92, 0, 36)');

                const incoming_bubble = view.querySelector(`.chat-msg[data-from="${contact_jid}"] .chat-msg__message`);
                const incoming_text = incoming_bubble.querySelector('.chat-msg__text');
                expect(getComputedStyle(incoming_bubble).backgroundColor).toBe('rgb(57, 67, 77)');
                expect(getComputedStyle(incoming_text).color).toBe('rgb(238, 242, 245)');
            },
        ),
    );
});
