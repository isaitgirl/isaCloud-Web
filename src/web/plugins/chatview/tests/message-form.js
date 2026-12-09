import { vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const { u } = converse.env;

async function openChat(_converse) {
    await mock.waitForRoster(_converse, 'current', 1);
    const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
    await mock.openChatBoxFor(_converse, contact_jid);
    return _converse.chatboxviews.get(contact_jid);
}

describe('A message form', function () {
    it(
        'pastes files.',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const view = _converse.chatboxviews.get(contact_jid);
            const textarea = view.querySelector('.chat-textarea');

            const clipboardData = new DataTransfer();
            clipboardData.items.add(new File(['test'], 'test.txt', { type: 'text/plain' }));

            // Create a paste event with clipboard data
            const pasteEvent = new ClipboardEvent('paste', {
                bubbles: true,
                cancelable: true,
                clipboardData,
            });

            // Dispatch the paste event
            textarea.dispatchEvent(pasteEvent);
            expect(pasteEvent.defaultPrevented).toBe(true);
        }),
    );

    it(
        'does not paste file if shift is pressed',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const view = _converse.chatboxviews.get(contact_jid);
            const textarea = view.querySelector('.chat-textarea');

            const keyDownEvent = new KeyboardEvent('keydown', {
                key: 'Shift',
            });

            textarea.dispatchEvent(keyDownEvent);

            const clipboardData = new DataTransfer();
            clipboardData.items.add(new File(['test'], 'test.txt', { type: 'text/plain' }));

            // Create a paste event with clipboard data
            const pasteEvent = new ClipboardEvent('paste', {
                bubbles: true,
                cancelable: true,
                clipboardData,
            });

            // Dispatch the paste event
            textarea.dispatchEvent(pasteEvent);

            const keyUpEvent = new KeyboardEvent('keyup', {
                key: 'Shift',
            });

            textarea.dispatchEvent(keyUpEvent);

            expect(pasteEvent.defaultPrevented).toBe(false);
        }),
    );

    it(
        'cancels an in-progress message correction when Escape is pressed',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const view = _converse.chatboxviews.get(contact_jid);
            const message = await view.model.sendMessage({ body: 'hello world' });
            message.save('correcting', true);

            const textarea = view.querySelector('.chat-textarea');
            // The Escape that cancels an IME conversion leaves the correction alone.
            textarea.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, isComposing: true }),
            );
            expect(message.get('correcting')).toBe(true);

            const escEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
            textarea.dispatchEvent(escEvent);

            expect(message.get('correcting')).toBe(false);
            expect(escEvent.defaultPrevented).toBe(true);
            // Cancelling the correction leaves the conversation open.
            expect(view.model.get('hidden')).toBeFalsy();
        }),
    );

    it(
        'allows native paste if no files',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const view = _converse.chatboxviews.get(contact_jid);
            const textarea = view.querySelector('.chat-textarea');

            const clipboardData = new DataTransfer();
            clipboardData.setData('text/plain', 'Hello');

            // Create a paste event with clipboard data
            const pasteEvent = new ClipboardEvent('paste', {
                bubbles: true,
                cancelable: true,
                clipboardData,
            });

            // Dispatch the paste event
            textarea.dispatchEvent(pasteEvent);
            expect(pasteEvent.defaultPrevented).toBe(false);
        }),
    );
});

describe('The rich chat composer', function () {
    it(
        'replaces the textarea with a contenteditable when enabled',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const view = await openChat(_converse);
            await u.waitUntil(() => view.querySelector('.chat-rich__editable'));

            expect(view.querySelector('textarea')).toBe(null);
            // The editable keeps the chat-textarea class, so the views that focus the
            // composer by that selector go on working.
            const editable = view.querySelector('.chat-rich__editable');
            expect(editable.classList.contains('chat-textarea')).toBe(true);
            expect(editable.getAttribute('contenteditable')).toBe('true');
        }),
    );

    it(
        'keeps what was typed before the editor attached',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const view = await openChat(_converse);
            const form = view.querySelector('converse-message-form');
            const editable = await u.waitUntil(() => view.querySelector('.chat-rich__editable'));
            expect(form._handle).toBe(null);

            // Type the way the browser does while the Lexical chunk is still loading.
            editable.textContent = 'abc';
            editable.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'abc' }));
            expect(form.is_empty).toBe(false);

            await form.ensureEditor();
            expect(form.getInputText()).toBe('abc');
        }),
    );

    it(
        'sends the body as XEP-0393 styling markers',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const view = await openChat(_converse);
            await u.waitUntil(() => view.querySelector('.chat-rich__editable'));
            const form = view.querySelector('converse-message-form');

            const handle = await form.ensureEditor();
            handle.setMarkdown('*bold* _italic_');

            // What reaches headless must be a plain string a textarea user could have
            // typed: no markup, no XHTML, just the markers.
            const sendMessage = vi.spyOn(view.model, 'sendMessage').mockResolvedValue({});
            await form.onFormSubmitted();

            expect(sendMessage).toHaveBeenCalledTimes(1);
            expect(sendMessage.mock.calls[0][0].body).toBe('*bold* _italic_');
        }),
    );

    it(
        'sends characters Lexical escapes as they were typed',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const view = await openChat(_converse);
            await u.waitUntil(() => view.querySelector('.chat-rich__editable'));
            const form = view.querySelector('converse-message-form');
            const handle = await form.ensureEditor();
            const sendMessage = vi.spyOn(view.model, 'sendMessage').mockResolvedValue({});

            // Markdown export turns these into backslash escapes or numeric character
            // references. XEP-0393 has neither, so each must reach the wire as typed,
            // including text that itself looks like an escape or a reference.
            const typed = String.raw`<b> [x] a & b, a &#60; b, &amp; C:\_dir\*`;
            handle.clear();
            handle.insertText(typed);
            await form.onFormSubmitted();

            expect(sendMessage).toHaveBeenCalledTimes(1);
            expect(sendMessage.mock.calls[0][0].body).toBe(typed);
        }),
    );

    it(
        'ignores the Enter that confirms an IME composition',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const view = await openChat(_converse);
            const editable = await u.waitUntil(() => view.querySelector('.chat-rich__editable'));
            const form = view.querySelector('converse-message-form');
            const handle = await form.ensureEditor();
            handle.insertText('日本語');
            const sendMessage = vi.spyOn(view.model, 'sendMessage').mockResolvedValue({});

            // With the typeahead open, the Enter must neither pick a suggestion nor send.
            editable.focus();
            const getTriggerQuery = handle.getTriggerQuery;
            handle.getTriggerQuery = (re) => (re.source.includes(':(') ? 'smi' : null);
            await form.typeahead.update();
            expect(form.typeahead.items.length).toBeGreaterThan(0);
            const choose = vi.spyOn(form.typeahead, 'choose');

            // Chrome and Firefox flag the confirming keydown as composing; Safari has
            // already ended the composition and only reports key code 229.
            for (const init of [{ isComposing: true }, { keyCode: 229 }]) {
                editable.dispatchEvent(
                    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }),
                );
            }
            expect(choose).not.toHaveBeenCalled();
            expect(form.typeahead.items.length).toBeGreaterThan(0);
            expect(sendMessage).not.toHaveBeenCalled();
            expect(form.getInputText()).toBe('日本語');

            handle.getTriggerQuery = getTriggerQuery;
            await form.typeahead.update();
            editable.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
            await u.waitUntil(() => sendMessage.mock.calls.length);
            expect(sendMessage.mock.calls[0][0].body).toBe('日本語');
        }),
    );

    it(
        'attaches only one editor when torn down while Lexical loads',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const view = await openChat(_converse);
            await u.waitUntil(() => view.querySelector('.chat-rich__editable'));
            const form = view.querySelector('converse-message-form');

            // Lexical is loaded with a dynamic import, so the first call is still pending
            // when the composer goes away. Two editors on one host make Lexical loop.
            const pending = form.ensureEditor();
            form.remove();
            const current = form.ensureEditor();

            expect(await pending).toBe(await current);
            (await current).destroy();
        }),
    );

    it(
        'restores a draft into the editor',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const view = await openChat(_converse);
            await u.waitUntil(() => view.querySelector('.chat-rich__editable'));
            const form = view.querySelector('converse-message-form');

            // The quote action and the hide-the-chat handler both stash text in `draft`.
            view.model.set('draft', '> quoted me');
            const handle = await form.ensureEditor();

            expect(handle.getMarkdown()).toBe('> quoted me');
            expect(form.getInputText()).toBe('> quoted me');
        }),
    );

    it(
        'completes emoji shortnames from the caret',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const view = await openChat(_converse);
            await u.waitUntil(() => view.querySelector('.chat-rich__editable'));
            const form = view.querySelector('converse-message-form');
            await form.ensureEditor();

            // The menu only opens while the editor has focus, since Lexical keeps its
            // selection across a blur.
            view.querySelector('.chat-rich__editable').focus();
            // Report a `:smi` trigger under the caret. Matched on the pattern rather than
            // by identity: the spec's copy of the regex is not the bundle's.
            form._handle.getTriggerQuery = (re) => (re.source.includes(':(') ? 'smi' : null);

            await form.typeahead.update();

            expect(form.typeahead.kind).toBe('emoji');
            expect(form.typeahead.items.length).toBeGreaterThan(0);
            expect(form.typeahead.items.length).toBeLessThanOrEqual(8);
            for (const item of form.typeahead.items) {
                expect(item.label.includes('smi')).toBe(true);
                expect(item.glyph).toBeTruthy();
            }
        }),
    );

    it(
        'lets an open menu claim Enter instead of sending the message',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const view = await openChat(_converse);
            await u.waitUntil(() => view.querySelector('.chat-rich__editable'));
            const form = view.querySelector('converse-message-form');
            const handle = await form.ensureEditor();

            const replaceTrigger = vi.spyOn(handle, 'replaceTrigger').mockImplementation(() => {});
            const sendMessage = vi.spyOn(view.model, 'sendMessage').mockResolvedValue({});

            form.typeahead.kind = 'emoji';
            form.typeahead.query = 'smile';
            form.typeahead.items = [{ label: ':smile:', glyph: '\u{1F604}' }];

            form.onKeyDown({
                key: 'Enter',
                preventDefault: () => {},
                stopImmediatePropagation: () => {},
            });

            // The pick replaced the trigger, and nothing was sent.
            expect(replaceTrigger).toHaveBeenCalledWith(':smile', '\u{1F604}');
            expect(sendMessage).not.toHaveBeenCalled();
            expect(form.typeahead.items.length).toBe(0);
        }),
    );

    it(
        'inserts a line break with Shift+Enter instead of sending',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const view = await openChat(_converse);
            await u.waitUntil(() => view.querySelector('.chat-rich__editable'));
            const form = view.querySelector('converse-message-form');
            const editable = view.querySelector('.chat-rich__editable');
            const handle = await form.ensureEditor();
            const sendMessage = vi.spyOn(view.model, 'sendMessage').mockResolvedValue({});

            await userEvent.click(editable);
            await userEvent.keyboard('abc');
            await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
            await userEvent.keyboard('def');

            expect(handle.getMarkdown()).toBe('abc\ndef');
            expect(sendMessage).not.toHaveBeenCalled();
        }),
    );

    it(
        'inserts a line break with Shift+Enter in an empty composer',
        mock.initConverse(converse, ['chatBoxesFetched'], {}, async function (_converse) {
            const view = await openChat(_converse);
            await u.waitUntil(() => view.querySelector('.chat-rich__editable'));
            const form = view.querySelector('converse-message-form');
            const editable = view.querySelector('.chat-rich__editable');
            const handle = await form.ensureEditor();

            // Regression: on a composer that had never been typed in, the break was
            // dropped and the text stayed on the first line.
            await userEvent.click(editable);
            await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
            await userEvent.keyboard('abc');

            const markdown = handle.getMarkdown();
            expect(markdown.endsWith('\nabc')).toBe(true);
            // Whatever the editor keeps on the blank first line is not part of the body.
            expect(form.getInputText()).toBe('abc');
        }),
    );

    it(
        'scrolls inside the composer instead of overflowing the form',
        mock.initConverse(converse, ['chatBoxesFetched'], { view_mode: 'fullscreen' }, async function (_converse) {
            // Fullscreen applies `--fullpage-max-chat-textarea-height` (15em), which at the
            // composer's 14px font is 210px.
            await page.viewport(900, 700);
            const view = await openChat(_converse);
            const editable = await u.waitUntil(() => view.querySelector('.chat-rich__editable'));
            const el = view.querySelector('converse-message-form');
            // The custom element is inline, so the form it renders is the box that used to
            // scroll when the text ran out of the composer.
            const form = view.querySelector('.chat-message-form');
            const handle = await el.ensureEditor();

            // Twenty lines is well past the max-height.
            handle.insertText(Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n'));
            await u.waitUntil(() => editable.textContent.includes('line 20'));
            await u.waitUntil(() => editable.scrollHeight > editable.clientHeight);

            // The composer used to be a textarea, which scrolled on its own; a div has to
            // be told to.
            const style = getComputedStyle(editable);
            expect(style.overflowY).toBe('auto');
            expect(style.maxHeight).not.toBe('none');

            // The text scrolls internally and the composer keeps its max-height.
            expect(editable.scrollHeight).toBeGreaterThan(editable.clientHeight);
            expect(editable.clientHeight).toBeLessThanOrEqual(parseFloat(style.maxHeight));

            // Before this, the text ran past the editable and out through the form's
            // border, so the form scrolled instead of the composer.
            expect(form.scrollHeight).toBeLessThanOrEqual(form.clientHeight + 1);
        }),
    );
});
