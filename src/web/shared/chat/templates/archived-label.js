/**
 * @description
 *  The "Archived" label shown under the name of an archived conversation in
 *  the contacts view, so an archived chat is not mistaken for a contact.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { html } from 'lit';
import { __ } from 'i18n';

export default () =>
    html`<span class="archived-label"
        ><converse-icon class="fa fa-box-archive" size="0.7em"></converse-icon>${__('Archived')}</span
    >`;
