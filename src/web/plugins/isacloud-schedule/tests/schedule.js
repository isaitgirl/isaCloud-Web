import { vi } from 'vitest';
import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const { u } = converse.env;

const SETTINGS = { 'whitelisted_plugins': ['converse-isacloud-schedule-views'] };
const CONTACT_JID = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
const MUC_JID = 'lounge@montague.lit';

/**
 * Replaces the headless plugin's API with a stub, so the UI is tested on its
 * own: the specs here are about the clock, the banner and the list.
 * @param {any} _converse
 * @param {Record<string, any>} [overrides]
 * @returns {Record<string, any>}
 */
function stubSchedule(_converse, overrides = {}) {
    const schedule = {
        'supported': vi.fn().mockResolvedValue(true),
        'limits': vi.fn().mockResolvedValue({ 'max_delay': 259200, 'max_pending': 50 }),
        'create': vi
            .fn()
            .mockResolvedValue({ 'scheduled_id': 's1', 'message_id': 'm1', 'at': new Date().toISOString() }),
        'get': vi.fn().mockResolvedValue([]),
        'cancel': vi.fn().mockResolvedValue(undefined),
        ...overrides,
    };
    _converse.api.schedule = schedule;
    return schedule;
}

/**
 * @param {any} _converse
 * @returns {Promise<any>} The chat view.
 */
async function openChat(_converse) {
    await mock.waitForRoster(_converse, 'current', 1);
    await mock.openChatBoxFor(_converse, CONTACT_JID);
    return _converse.chatboxviews.get(CONTACT_JID);
}

/**
 * The clock, once it is visible.
 * @param {any} view
 * @returns {Promise<HTMLButtonElement>}
 */
function waitForClock(view) {
    return u.waitUntil(() => {
        const button = view.querySelector('.isacloud-schedule-button');
        return button && !button.hidden ? button : null;
    });
}

/**
 * A scheduled message as `api.schedule.get` returns it.
 * @param {string} id
 * @param {Object} [attrs]
 * @returns {any}
 */
function scheduled(id, attrs = {}) {
    return {
        'scheduled_id': id,
        'at': new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        'to': CONTACT_JID,
        'message_id': `message-${id}`,
        'created': new Date().toISOString(),
        'body': 'Bom dia',
        'encrypted': false,
        'local': true,
        ...attrs,
    };
}

describe('Scheduled messages in a one-to-one chat', function () {
    it(
        'offers the clock only with the feature, a connection and some text',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            stubSchedule(_converse);
            const view = await openChat(_converse);

            const button = await u.waitUntil(() => view.querySelector('.isacloud-schedule-button'));
            expect(button.hidden).toBe(true);

            await mock.setComposerText(view, 'Até amanhã');
            await u.waitUntil(() => !button.hidden);

            view.model.save('reply_to_id', 'some-message-id');
            await u.waitUntil(() => button.hidden);
            view.model.save({ 'reply_to_id': undefined });
            await u.waitUntil(() => !button.hidden);

            view.model.save('correcting', true);
            await u.waitUntil(() => button.hidden);
            view.model.save({ 'correcting': false });
            await u.waitUntil(() => !button.hidden);

            await mock.setComposerText(view, '');
            await u.waitUntil(() => button.hidden);
        }),
    );

    it(
        'keeps the clock hidden until the server confirms the feature',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            const supported = vi.fn().mockResolvedValue(false);
            stubSchedule(_converse, { supported });
            const view = await openChat(_converse);
            await mock.setComposerText(view, 'Bom dia');

            const menu = await u.waitUntil(() => view.querySelector('converse-isacloud-schedule-menu'));
            await menu.initialized;
            const button = menu.querySelector('.isacloud-schedule-button');
            expect(button.hidden).toBe(true);

            // Discovery lands after the chat is drawn, and the toolbar is only
            // rendered once: the element has to pick the feature up by itself.
            supported.mockResolvedValue(true);
            await _converse.api.trigger('discoInitialized');
            await u.waitUntil(() => !button.hidden);
        }),
    );

    it(
        'does not add the clock or the banner to a groupchat',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            const schedule = stubSchedule(_converse);
            await mock.waitForRoster(_converse, 'current', 1);
            await mock.openAndEnterMUC(_converse, MUC_JID, 'romeo');
            const view = await u.waitUntil(() => _converse.chatboxviews.get(MUC_JID));

            // The composer and its panels are drawn, so both hooks have run.
            await u.waitUntil(() => view.querySelector('converse-muc-message-form'));
            expect(schedule.supported).not.toHaveBeenCalled();
            expect(view.querySelector('converse-isacloud-schedule-menu')).toBeNull();
            expect(view.querySelector('converse-isacloud-schedule-banner')).toBeNull();
        }),
    );

    it(
        'schedules the composer text from the menu',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            const schedule = stubSchedule(_converse);
            const view = await openChat(_converse);
            await mock.setComposerText(view, 'Bom dia');

            const button = await waitForClock(view);
            button.click();

            const menu = await u.waitUntil(() => view.querySelector('.isacloud-schedule-menu.show'));
            const item = [...menu.querySelectorAll('.dropdown-item')].find(
                (el) => el.textContent.trim() === 'In 5 minutes',
            );
            expect(item).toBeDefined();
            item.click();

            await u.waitUntil(() => schedule.create.mock.calls.length === 1);
            const [chat, body, at] = schedule.create.mock.calls[0];
            expect(chat).toBe(view.model);
            expect(body).toBe('Bom dia');
            expect(at).toBeInstanceOf(Date);
            expect(Math.round((at.getTime() - Date.now()) / 60000)).toBe(5);

            const form = view.querySelector('converse-message-form');
            await u.waitUntil(() => form.getInputText() === '');
            expect(view.model.get('draft')).toBe('');
        }),
    );

    it(
        'shows the next scheduled message in the banner and hides it when none are left',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            const scheduled_messages = [
                scheduled('old', { 'at': new Date(Date.now() - 60 * 60 * 1000).toISOString() }),
                scheduled('s1'),
            ];
            const schedule = stubSchedule(_converse, { 'get': vi.fn().mockResolvedValue(scheduled_messages) });
            const view = await openChat(_converse);

            const banner = await u.waitUntil(() => view.querySelector('.isacloud-schedule-banner'));
            // The one whose time has passed is not counted.
            expect(banner.textContent).toContain('🕐');
            expect(banner.textContent).toContain('1 scheduled message');
            expect(banner.textContent).not.toContain('2 scheduled');

            schedule.get.mockResolvedValue([scheduled('s1'), scheduled('s2'), scheduled('s3')]);
            await _converse.api.trigger('scheduledMessagesChanged', { 'jid': CONTACT_JID });
            await u.waitUntil(() => {
                const el = view.querySelector('.isacloud-schedule-banner');
                return el?.textContent.includes('3 scheduled messages');
            });

            schedule.get.mockResolvedValue([]);
            await _converse.api.trigger('scheduledMessagesChanged', { 'jid': CONTACT_JID });
            await u.waitUntil(() => !view.querySelector('.isacloud-schedule-banner'));
        }),
    );

    it(
        'lists the pending messages, marks the remote ones and returns the text when cancelling',
        mock.initConverse(converse, ['chatBoxesFetched'], SETTINGS, async function (_converse) {
            const schedule = stubSchedule(_converse, {
                'get': vi
                    .fn()
                    .mockResolvedValue([scheduled('s1'), scheduled('s2', { 'body': undefined, 'local': false })]),
            });
            const view = await openChat(_converse);

            const banner = await u.waitUntil(() => view.querySelector('.isacloud-schedule-banner'));
            banner.click();

            const modal = await u.waitUntil(() => document.querySelector('converse-isacloud-schedule-list'));
            const rows = await u.waitUntil(() => {
                const els = modal.querySelectorAll('.isacloud-schedule-list__item');
                return els.length === 2 ? els : null;
            });
            expect(rows[0].textContent).toContain('Bom dia');
            expect(rows[1].textContent).toContain('Scheduled on another device');
            expect(rows[0].textContent).toContain('Cancel sending');

            rows[0].querySelector('.isacloud-schedule-list__cancel').click();
            await u.waitUntil(() => schedule.cancel.mock.calls.length === 1);
            expect(schedule.cancel).toHaveBeenCalledWith('s1');

            // The composer was empty, so the text goes back to it.
            await u.waitUntil(() => view.model.get('draft') === 'Bom dia');
            await u.waitUntil(() => modal.querySelectorAll('.isacloud-schedule-list__item').length === 1);
        }),
    );
});
