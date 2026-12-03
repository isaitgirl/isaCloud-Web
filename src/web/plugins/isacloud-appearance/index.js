/**
 * @description
 *  isaCloud: Settings → About gains an Appearance section, where the user can
 *  choose the light or dark theme, or go back to following the system. The
 *  preference lives in the rootview plugin (`api.theme.mode`), so this plugin
 *  only provides the UI.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { api, converse } from '@converse/headless';
import AppearanceSection from './element.js';
import './styles/appearance.scss';

converse.plugins.add('converse-isacloud-appearance', {
    dependencies: ['converse-rootview', 'converse-profile'],

    initialize() {
        api.settings.extend({
            /** Whether the Appearance section in Settings → About is on. */
            isacloud_appearance: true,
        });

        api.elements.define('converse-isacloud-appearance', AppearanceSection);
    },
});
