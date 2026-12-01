/**
 * @description
 *  Formatting of the page (tab) title. Kept free of imports so that it can be
 *  unit tested on its own, with any base title a deployment may have.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */

/**
 * Prefix the page's base title with the unread message count.
 * A count of zero returns the base title unchanged, so no `(0)` is ever shown.
 * @param {string} base_title - The page title as defined by the deployment
 * @param {number} count - The total number of unread messages
 * @returns {string}
 */
export function getTitleWithUnreadCount(base_title, count) {
    return count > 0 ? `(${count}) ${base_title}` : base_title;
}
