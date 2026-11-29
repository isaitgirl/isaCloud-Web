/**
 * @description
 *  isaCloud: shared helpers of the scheduled messages UI.
 *
 *  The protocol, the local storage and the echo handling live in the headless
 *  plugin; this module only reads and writes what the UI needs, through `api`.
 *  Nothing here builds or parses a stanza.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { _converse, api, converse, log } from '@converse/headless';
import { t } from './i18n.js';

const { dayjs } = converse.env;

/** The values the server announces when its disco form doesn't say otherwise. */
export const DEFAULT_LIMITS = { max_delay: 259200, max_pending: 50 };

/**
 * The message shown for each `code` of a `CodedError` raised by `api.schedule`.
 * The keys are English so that `t()` can translate them; an unknown code falls
 * back to the server-failure text.
 * @type {Record<string, string>}
 */
export const ERROR_MESSAGES = {
    'no-connection': 'Scheduling needs a connection.',
    'bad-request': 'Could not schedule the message.',
    'bad-time': 'That time is not available. Choose one in the next 72 hours.',
    'limit-reached': 'You already have the maximum number of scheduled messages.',
    'not-supported': 'Could not schedule the message.',
    'failed': 'The server could not schedule the message. Try again later.',
    'already-sent': 'This message was already sent or cancelled.',
};

/**
 * Whether the account's server offers scheduled messages, and the feature is
 * enabled on this page.
 * @returns {Promise<boolean>}
 */
export async function supportsSchedule() {
    if (!api.settings.get('isacloud_schedule')) return false;
    // The headless plugin may be blacklisted out from under this one, since
    // `strict_plugin_dependencies` is off by default.
    if (!api.schedule?.supported) return false;
    try {
        return !!(await api.schedule.supported());
    } catch (e) {
        log.error('isacloud-schedule: could not check whether the server supports scheduling', e);
        return false;
    }
}

/**
 * The limits the server announced for the account.
 * @returns {Promise<{max_delay: number, max_pending: number}>}
 */
export async function getLimits() {
    try {
        const limits = await api.schedule?.limits?.();
        if (limits && Number.isFinite(limits.max_delay)) return limits;
    } catch (e) {
        log.error('isacloud-schedule: could not read the scheduling limits', e);
    }
    return DEFAULT_LIMITS;
}

/**
 * The composer of a one-to-one chat, which is where the text to schedule is.
 * @param {any} chat - The chat model.
 * @returns {any} The `converse-message-form` element, or `null` when its view
 *  isn't in the DOM.
 */
export function getChatForm(chat) {
    const view = _converse.state?.chatboxviews?.get(chat?.get('jid'));
    return /** @type {any} */ (view?.querySelector('converse-message-form, converse-muc-message-form') ?? null);
}

/**
 * The composer that contains `el`, for the toolbar button to read its text.
 * @param {Element} el
 * @returns {any}
 */
export function getComposerForm(el) {
    return /** @type {any} */ (el.closest('converse-message-form, converse-muc-message-form'));
}

/**
 * Whether an attachment is being chosen in this composer. Attachments are
 * uploaded and sent as their own message as soon as they are picked, so the
 * only state that holds the clock back is the picker being open.
 * @param {any} form
 * @returns {boolean}
 */
export function hasPendingAttachment(form) {
    if (!form) return false;
    if (form.model?.get('composing_attachment')) return true;
    return !!form.querySelector('converse-attachment-menu .dropdown-menu.show');
}

/**
 * Whether the chat is correcting a message. The flag may sit on the chat (as
 * the API sets it) or on the message itself (as the "Edit" button sets it).
 * @param {any} chat
 * @returns {boolean}
 */
export function isCorrecting(chat) {
    return !!chat?.get('correcting') || !!chat?.messages?.findWhere('correcting');
}

/**
 * The pending scheduled messages of a conversation, oldest first, without the
 * ones whose time has passed.
 * @param {Array<{at: string}>} items
 * @returns {Array<any>}
 */
export function getPending(items) {
    const now = Date.now();
    return (items ?? [])
        .filter((item) => {
            const time = new Date(item.at).getTime();
            return Number.isFinite(time) && time > now;
        })
        .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

/**
 * The scheduled messages of a conversation, from the headless plugin.
 * @param {string} jid
 * @returns {Promise<Array<any>>}
 */
export async function getScheduleList(jid) {
    if (!api.schedule?.get) return [];
    try {
        const items = await api.schedule.get(jid);
        return Array.isArray(items) ? items : [];
    } catch (e) {
        log.error('isacloud-schedule: could not list the scheduled messages', e);
        return [];
    }
}

/**
 * A scheduled time for the banner and the list: the time alone when it is
 * today, the day and the time otherwise.
 * @param {string|Date} at
 * @returns {string}
 */
export function formatScheduleTime(at) {
    const time = dayjs(at);
    if (!time.isValid()) return '';
    return time.isSame(dayjs(), 'day') ? time.format('LT') : `${time.format('D MMM')} ${time.format('LT')}`;
}

/**
 * A `Date` as the value of a `datetime-local` input, in local time.
 * @param {Date} date
 * @returns {string}
 */
export function toDateTimeLocal(date) {
    const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
    return (
        `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
        `T${pad(date.getHours())}:${pad(date.getMinutes())}`
    );
}

/**
 * The `Date` behind a `datetime-local` value, parsed in local time.
 * @param {string} value
 * @returns {Date|null}
 */
export function fromDateTimeLocal(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value ?? '');
    if (!match) return null;
    const [, year, month, day, hours, minutes] = match;
    return new Date(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes));
}

/**
 * Shows the message that belongs to an error raised by `api.schedule`.
 * @param {any} error - A `CodedError` from the headless plugin.
 * @returns {void}
 */
export function showScheduleError(error) {
    const english = ERROR_MESSAGES[error?.code] ?? ERROR_MESSAGES.failed;
    if (!ERROR_MESSAGES[error?.code]) log.error('isacloud-schedule: unexpected scheduling error', error);
    const title = t('Scheduled messages');
    const body = t(english);
    if (api.toast) {
        api.toast.show('isacloud-schedule-error', { 'type': 'danger', title, body });
    } else {
        api.alert('error', title, body);
    }
}

/**
 * Schedules the composer's text for `at`, clearing the composer afterwards
 * when it still holds the same text.
 * @param {any} chat - The chat model.
 * @param {any} form - The composer element, or `null`.
 * @param {Date|string} at
 * @returns {Promise<boolean>} Whether the message was scheduled.
 */
export async function scheduleMessage(chat, form, at) {
    const body = form?.getInputText?.() ?? '';
    if (!body || !api.schedule?.create) return false;
    try {
        await api.schedule.create(chat, body, at);
    } catch (e) {
        showScheduleError(e);
        return false;
    }
    // The user may have kept typing while the request was on its way, and the
    // conversation may even have been closed.
    if (form && form.getInputText() === body) {
        form.clearInput();
        chat.save({ 'draft': '' });
    }
    return true;
}

/**
 * Cancels a scheduled message.
 * @param {string} scheduled_id
 * @returns {Promise<void>}
 * @throws {Error} The `CodedError` of the headless plugin, such as
 *  `already-sent`, or a plain error when the feature is unavailable.
 */
export async function cancelSchedule(scheduled_id) {
    if (!api.schedule?.cancel) throw new Error('Scheduling is not available');
    return api.schedule.cancel(scheduled_id);
}
