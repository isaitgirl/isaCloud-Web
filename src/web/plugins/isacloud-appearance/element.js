/**
 * @description
 *  isaCloud: the Appearance section of Settings → About. It lets the user pin
 *  the light or dark theme on this device, or go back to following the system
 *  setting. The choice applies immediately through `api.theme.mode`.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { html } from 'lit';
import { _converse, api } from '@converse/headless';
import { CustomElement } from 'shared/components/element.js';
import { t } from './i18n.js';

export default class AppearanceSection extends CustomElement {
    constructor() {
        super();
        /** @type {import('plugins/rootview/theme-mode').ThemeMode} */
        this.mode = api.theme.mode.get();
    }

    initialize() {
        this.listenTo(_converse, 'themeModeChanged', (/** @type {any} */ mode) => {
            this.mode = mode;
            this.requestUpdate();
        });
    }

    /**
     * @param {import('plugins/rootview/theme-mode').ThemeMode} mode
     */
    select(mode) {
        api.theme.mode.set(mode);
        this.mode = mode;
        this.requestUpdate();
    }

    render() {
        if (!api.settings.get('isacloud_appearance')) return '';

        /** @type {{ mode: import('plugins/rootview/theme-mode').ThemeMode, label: string }[]} */
        const choices = [
            { mode: 'auto', label: t('Automatic') },
            { mode: 'light', label: t('Light') },
            { mode: 'dark', label: t('Dark') },
        ];

        return html`<section class="isacloud-appearance" aria-labelledby="isacloud-appearance-title">
            <h3 class="isacloud-appearance__title" id="isacloud-appearance-title">${t('Appearance')}</h3>
            <p class="isacloud-appearance__text">${t('Choose how isaCloud Web looks on this device.')}</p>
            <div class="isacloud-appearance__options" role="group" aria-label="${t('Theme')}">
                ${choices.map(
                    ({ mode, label }) =>
                        html`<button
                            type="button"
                            class="isacloud-appearance__option ${this.mode === mode ? 'isacloud-appearance__option--active' : ''}"
                            aria-pressed="${this.mode === mode ? 'true' : 'false'}"
                            @click=${() => this.select(mode)}
                        >
                            ${label}
                        </button>`,
                )}
            </div>
            <p class="isacloud-appearance__hint">
                ${t(
                    'Automatic follows the system setting. The theme is applied immediately and remembered on this device.',
                )}
            </p>
        </section>`;
    }
}
