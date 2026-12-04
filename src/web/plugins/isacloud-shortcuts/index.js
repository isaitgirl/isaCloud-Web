/**
 * @description
 *  isaCloud: Settings → About gains a keyboard shortcuts section, which opens
 *  the modal listing the shortcuts registered by the loaded plugins, plus the
 *  built-in ones. The shortcuts themselves live in the rootview plugin and in
 *  the apps, so this plugin only provides the entry point.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { api, converse } from '@converse/headless';
import ShortcutsSection from './element.js';
import './styles/shortcuts.scss';

converse.plugins.add('converse-isacloud-shortcuts', {
    dependencies: ['converse-rootview', 'converse-profile'],

    initialize() {
        api.settings.extend({
            /** Whether the keyboard shortcuts section in Settings → About is on. */
            isacloud_shortcuts: true,
        });

        api.elements.define('converse-isacloud-shortcuts', ShortcutsSection);
    },
});
