/**
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */

/**
 * Namespace of the isaCloud server module that schedules messages.
 * It is a fork-specific namespace, not an `urn:xmpp:` one.
 */
export const SCHEDULE_NS = 'urn:isacloud:schedule:0';

/**
 * How far ahead a message may be scheduled, in seconds, when the server
 * doesn't advertise its own limit in its disco#info form.
 */
export const DEFAULT_MAX_DELAY = 259200;

/**
 * How many messages may be pending per account, when the server doesn't
 * advertise its own limit in its disco#info form.
 */
export const DEFAULT_MAX_PENDING = 50;
