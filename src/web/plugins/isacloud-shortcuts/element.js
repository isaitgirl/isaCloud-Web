/**
 * @description
 *  isaCloud: the keyboard shortcuts section of Settings → About. It closes the
 *  settings modal and opens the shortcuts modal, so the two dialogs don't stack
 *  on top of each other.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { html } from 'lit';
import { api } from '@converse/headless';
import { CustomElement } from 'shared/components/element.js';
import { t } from './i18n.js';

export default class ShortcutsSection extends CustomElement {
    render() {
        if (!api.settings.get('isacloud_shortcuts')) return '';

        return html`<section class="isacloud-shortcuts" aria-labelledby="isacloud-shortcuts-title">
            <h3 class="isacloud-shortcuts__title" id="isacloud-shortcuts-title">${t('Keyboard shortcuts')}</h3>
            <p class="isacloud-shortcuts__text">${t('Check the main shortcuts of the app, including the new ones.')}</p>
            <div class="isacloud-shortcuts__actions">
                <button
                    type="button"
                    class="btn btn-primary isacloud-shortcuts__open"
                    @click=${(/** @type {Event} */ ev) => {
                        ev.preventDefault();
                        // Don't leave the settings modal behind the shortcuts one.
                        /** @type {any} */ (this.closest('converse-user-settings-modal'))?.close();
                        api.modal.show('converse-keyboard-shortcuts-modal');
                    }}
                >
                    ${t('See keyboard shortcuts')}
                </button>
            </div>
        </section>`;
    }
}
