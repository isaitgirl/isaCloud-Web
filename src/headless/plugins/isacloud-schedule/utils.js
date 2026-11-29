/**
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import log from '@converse/log';
import _converse from '../../shared/_converse.js';
import api from '../../shared/api/index.js';
import converse from '../../shared/api/public.js';
import { CodedError } from '../../shared/errors.js';
import { DEFAULT_MAX_DELAY, DEFAULT_MAX_PENDING, SCHEDULE_NS } from './constants.js';

const { Stanza, Strophe, stx, u } = converse.env;

/** The codes that `api.schedule` reports. */
const SCHEDULE_ERROR_CODES = ['no-connection', 'bad-request', 'bad-time', 'limit-reached', 'not-supported', 'failed'];

/**
 * @typedef {Object} ScheduleLimits
 * @property {number} max_delay - The furthest ahead a message may be scheduled, in seconds.
 * @property {number} max_pending - How many messages may be pending per account.
 */

/**
 * @typedef {Object} ScheduledItem
 * @property {string} scheduled_id
 * @property {string} at - The time it will be sent, as an ISO date.
 * @property {string} to
 * @property {string} message_id
 * @property {string} created - When it was scheduled, as an ISO date.
 * @property {string} [body] - The text, when this device kept it.
 * @property {boolean} [encrypted] - Whether it was encrypted, when this device kept it.
 * @property {boolean} local - Whether this device has the text.
 */

/**
 * The disco entity of the account's own server, if discovery has run.
 * @returns {import('../disco/entity').default|undefined}
 */
function getDomainEntity() {
    const domain = _converse.session.get('domain');
    if (!domain) return;
    return /** @type {import('../disco/entities').default|undefined} */ (_converse.state.disco_entities)?.get(domain);
}

/**
 * Whether the server advertises the scheduling feature. This reads what
 * discovery has learned so far, so callers in the UI should re-check it once
 * `discoInitialized` or `serviceDiscovered` fires.
 * @returns {boolean}
 */
export function isScheduleSupported() {
    if (!api.settings.get('isacloud_schedule')) return false;
    return !!getDomainEntity()?.features?.findWhere({ var: SCHEDULE_NS });
}

/**
 * The server's limits, with the documented defaults when it doesn't advertise
 * them (or hasn't been discovered yet).
 * @returns {ScheduleLimits}
 */
export function getScheduleLimits() {
    const fields = getDomainEntity()?.fields;
    const value = (/** @type {string} */ name) => parseInt(fields?.findWhere({ var: name })?.get('value'), 10);
    const max_delay = value('max-delay');
    const max_pending = value('max-pending');
    return {
        max_delay: Number.isFinite(max_delay) ? max_delay : DEFAULT_MAX_DELAY,
        max_pending: Number.isFinite(max_pending) ? max_pending : DEFAULT_MAX_PENDING,
    };
}

/**
 * Formats a date the way the schedule module expects it: UTC, XEP-0082, with
 * seconds and without milliseconds.
 * @param {Date} date
 * @returns {string}
 */
export function formatScheduleTime(date) {
    return date.toISOString().split('.')[0] + 'Z';
}

/**
 * Turns the `at` argument of `api.schedule.create` into a Date.
 * @param {Date|string} at
 * @returns {Date}
 * @throws {CodedError} With the code `bad-time` when it isn't a valid date.
 */
export function parseScheduleTime(at) {
    const date = at instanceof Date ? at : new Date(at);
    if (Number.isNaN(date.getTime())) {
        throw new CodedError('bad-time', 'The time to schedule the message at is not a valid date');
    }
    return date;
}

/**
 * @param {string} [value]
 * @returns {string|undefined} The value as an ISO date, when it is a date.
 */
function toISOString(value) {
    if (!value) return;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

/**
 * @param {Date} at - The time the message will be sent.
 * @param {import('strophe.js').Builder|Element} message - The message stanza, already built.
 * @returns {import('strophe.js').Builder}
 */
export function buildScheduleIQ(at, message) {
    // `stx` re-serialises an interpolated `Stanza` from its template, which drops
    // everything a plugin added with `cnode` — including OMEMO's `<encrypted>`,
    // `<store>` and `<encryption>`. The built element goes in as markup instead,
    // so an encrypted message stays encrypted when it's scheduled.
    const el = message instanceof Element ? message : message.tree();
    return stx`
        <iq type="set" id="${u.getUniqueId()}" xmlns="jabber:client">
            <schedule xmlns="${SCHEDULE_NS}" at="${formatScheduleTime(at)}">
                <forwarded xmlns="${Strophe.NS.FORWARD}">
                    ${Stanza.unsafeXML(el.outerHTML)}
                </forwarded>
            </schedule>
        </iq>`;
}

/**
 * @param {string} [jid] - Only list the messages to this conversation.
 * @returns {import('strophe.js').Stanza}
 */
export function buildListIQ(jid) {
    const list = jid ? stx`<list xmlns="${SCHEDULE_NS}" with="${jid}"/>` : stx`<list xmlns="${SCHEDULE_NS}"/>`;
    return stx`
        <iq type="get" id="${u.getUniqueId()}" xmlns="jabber:client">
            ${list}
        </iq>`;
}

/**
 * @param {string} scheduled_id
 * @returns {import('strophe.js').Stanza}
 */
export function buildCancelIQ(scheduled_id) {
    return stx`
        <iq type="set" id="${u.getUniqueId()}" xmlns="jabber:client">
            <cancel xmlns="${SCHEDULE_NS}" id="${scheduled_id}"/>
        </iq>`;
}

/**
 * Reads the `<scheduled id at>` element of a successful `<schedule>` request.
 * @param {Element} iq
 * @returns {{ scheduled_id: string, at: string|undefined }|undefined}
 */
export function parseScheduledResult(iq) {
    const el = iq.querySelector('scheduled');
    const scheduled_id = el?.getAttribute('id');
    if (!scheduled_id) return;
    return { scheduled_id, at: toISOString(el.getAttribute('at')) };
}

/**
 * Reads the `<list>` of a successful list request.
 * @param {Element} iq
 * @returns {Omit<ScheduledItem, 'local'>[]}
 */
export function parseScheduledList(iq) {
    return Array.from(iq.querySelectorAll('list item')).map((el) => ({
        scheduled_id: el.getAttribute('id'),
        at: toISOString(el.getAttribute('at')),
        to: el.getAttribute('to'),
        message_id: el.getAttribute('message-id'),
        created: toISOString(el.getAttribute('created')),
    }));
}

/**
 * Maps what `api.sendIQ` rejects with to the codes of the schedule API.
 * @param {Element|Error|null} error - An error IQ, a timeout (`null`) or an error.
 * @param {Object} [options]
 * @param {boolean} [options.cancel=false] - Whether the request was a cancellation.
 * @returns {CodedError}
 */
export function mapScheduleError(error, { cancel = false } = {}) {
    if (error instanceof CodedError) {
        const code =
            error.code === 'not-connected'
                ? 'no-connection'
                : SCHEDULE_ERROR_CODES.includes(error.code)
                  ? error.code
                  : 'failed';
        return code === error.code ? error : new CodedError(code, error.message);
    }
    if (!error) {
        return new CodedError('failed', 'The server did not answer the schedule request');
    }
    if (error instanceof Error) {
        return new CodedError('failed', error.message);
    }

    const condition = Array.from(error.querySelectorAll('error > *')).find(
        (/** @type {Element} */ el) => el.nodeName !== 'text',
    )?.nodeName;

    let code = 'failed';
    if (condition === 'bad-request') {
        code = 'bad-request';
    } else if (condition === 'not-acceptable') {
        // The server uses it for a time outside the allowed window as well as
        // for a message that isn't a chat one, which the API refuses up front.
        code = 'bad-time';
    } else if (condition === 'resource-constraint') {
        code = 'limit-reached';
    } else if (condition === 'feature-not-implemented') {
        code = 'not-supported';
    } else if (condition === 'item-not-found' && cancel) {
        code = 'already-sent';
    }

    log.debug(`Schedule request failed with ${condition || 'no condition'}; reporting it as ${code}`);
    return new CodedError(code, `The server refused the schedule request: ${condition || 'no condition'}`);
}

/**
 * Refuses the calls when the plugin is disabled for this deployment.
 * @throws {CodedError} With the code `not-supported`.
 */
export function assertScheduleEnabled() {
    if (!api.settings.get('isacloud_schedule')) {
        throw new CodedError('not-supported', 'Scheduling messages is disabled');
    }
}
