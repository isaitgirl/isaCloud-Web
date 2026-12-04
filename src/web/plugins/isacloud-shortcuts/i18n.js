/**
 * @description
 *  isaCloud: strings of the keyboard shortcuts plugin, in pt-BR without
 *  touching the `.po` files (as in the appearance and diagnostics plugins).
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { i18n } from '@converse/headless';
import { __ } from 'i18n';

/** @type {Record<string, string>} */
const PT_BR = {
    'Keyboard shortcuts': 'Atalhos do teclado',
    'Check the main shortcuts of the app, including the new ones.':
        'Confira os principais atalhos da aplicação, incluindo os novos.',
    'See keyboard shortcuts': 'Ver atalhos do teclado',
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
