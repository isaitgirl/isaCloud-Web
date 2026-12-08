/**
 * @description
 *  isaCloud: the notice a tab shows while another tab is the active one. It
 *  covers the page, says why and offers to move the chat to this tab.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { html } from 'lit';
import { api } from '@converse/headless';
import { CustomElement } from 'shared/components/element.js';
import { t } from './i18n.js';

export default class SingleTabNotice extends CustomElement {
    static get properties() {
        return {
            switching: { type: Boolean },
        };
    }

    constructor() {
        super();
        this.switching = false;
    }

    /** @param {MouseEvent} ev */
    onUseHere(ev) {
        ev.preventDefault();
        if (this.switching) return;
        this.switching = true;
        this.dispatchEvent(new CustomEvent('isacloud-single-tab-use-here', { bubbles: true, composed: true }));
    }

    render() {
        return html`<div
            class="isacloud-single-tab"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="isacloud-single-tab-title"
        >
            <div class="isacloud-single-tab__card">
                <img
                    class="isacloud-single-tab__logo"
                    src="${api.settings.get('assets_path')}/images/isacloud/balao-im.png"
                    alt=""
                />
                <h2 id="isacloud-single-tab-title" class="isacloud-single-tab__title">
                    ${t('isaCloud is open in another tab')}
                </h2>
                <p class="isacloud-single-tab__text">
                    ${t('To keep your encrypted messages in order, isaCloud works in one tab at a time.')}
                </p>
                <button
                    type="button"
                    class="btn btn-primary isacloud-single-tab__use"
                    ?disabled=${this.switching}
                    @click=${(/** @type {MouseEvent} */ ev) => this.onUseHere(ev)}
                >
                    ${this.switching ? t('Switching tabs…') : t('Use in this tab')}
                </button>
            </div>
        </div>`;
    }
}

api.elements.define('converse-isacloud-single-tab-notice', SingleTabNotice);
