/**
 * @description
 *  isaCloud: the colour-theme preference chosen by the user. `auto` follows the
 *  system setting, which is the historical behaviour; `light` and `dark` pin
 *  the theme on this device. Stored in localStorage so it survives reloads,
 *  and announced on the Converse event bus so the root and the background can
 *  restyle themselves immediately.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { api } from '@converse/headless';

export const THEME_MODE_KEY = 'isacloud-theme-mode';

/** @typedef {'auto'|'light'|'dark'} ThemeMode */

/** @type {ThemeMode[]} */
export const THEME_MODES = ['auto', 'light', 'dark'];

/** @returns {ThemeMode} */
export function getThemeMode() {
    try {
        const mode = localStorage.getItem(THEME_MODE_KEY);
        return THEME_MODES.includes(/** @type {ThemeMode} */ (mode)) ? /** @type {ThemeMode} */ (mode) : 'auto';
    } catch {
        return 'auto';
    }
}

/**
 * @param {ThemeMode} mode
 * @returns {void}
 */
export function setThemeMode(mode) {
    if (!THEME_MODES.includes(mode)) return;
    try {
        if (mode === 'auto') localStorage.removeItem(THEME_MODE_KEY);
        else localStorage.setItem(THEME_MODE_KEY, mode);
    } catch {
        // A browser that refuses storage still gets the theme for this session.
    }
    api.trigger('themeModeChanged', mode);
}
