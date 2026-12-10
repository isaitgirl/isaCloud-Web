/**
 * Reconciles the unread counters of conversations with their reading watermark,
 * so that archived (MAM) messages newer than the last displayed one count as
 * unread. Consumes the XEP-0490 API exposed by `converse-mds`.
 *
 * @module converse-mam-unread
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import './plugin.js';
