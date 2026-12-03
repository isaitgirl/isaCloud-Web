/**
 * @description
 *  isaCloud: strings of the appearance plugin, in pt-BR without touching the
 *  `.po` files (as in the diagnostics and changelog plugins).
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { i18n } from '@converse/headless';
import { __ } from 'i18n';

/** @type {Record<string, string>} */
const PT_BR = {
    'Appearance': 'Aparência',
    'Choose how isaCloud Web looks on this device.': 'Escolha como o isaCloud Web aparece neste dispositivo.',
    'Automatic': 'Automático',
    'Light': 'Claro',
    'Dark': 'Escuro',
    'Theme': 'Tema',
    'Automatic follows the system setting. The theme is applied immediately and remembered on this device.':
        'O modo Automático segue a configuração do sistema. O tema é aplicado na hora e lembrado neste dispositivo.',
};

/**
 * @returns {string} The active locale, such as `pt_BR` or `en`.
 */
function activeLocale() {
    const { getLocale } = /** @type {{ getLocale?: () => string }} */ (/** @type {any} */ (i18n));
    return getLocale?.() ?? 'en';
}

/**
 * @param {string} english - The English source text, which is also the key.
 * @returns {string}
 */
export function t(english) {
    if (activeLocale() === 'pt_BR') return PT_BR[english] ?? __(english);
    return __(english);
}
