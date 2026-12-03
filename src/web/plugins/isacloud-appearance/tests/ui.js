import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const { u } = converse.env;

const SETTINGS = {
    theme: 'isacloud',
    dark_theme: 'isacloud-dark',
    view_mode: 'fullscreen',
    whitelisted_plugins: ['converse-isacloud-appearance'],
};

describe('isaCloud appearance settings', function () {
    it(
        'chooses the light or dark theme from Settings → About',
        mock.initConverse(converse, [], SETTINGS, async function (_converse) {
            await mock.openControlBox(_converse);

            const root = document.querySelector('converse-root');
            const modal = await _converse.api.modal.show('converse-user-settings-modal');
            const section = await u.waitUntil(() => modal.querySelector('converse-isacloud-appearance'));
            const title = await u.waitUntil(() => section.querySelector('.isacloud-appearance__title'));
            expect(title.textContent.trim()).toBe('Appearance');

            const button = (/** @type {string} */ label) =>
                Array.from(section.querySelectorAll('.isacloud-appearance__option')).find(
                    (el) => el.textContent.trim() === label,
                );

            const dark = button('Dark');
            dark.click();
            await u.waitUntil(() => _converse.api.theme.mode.get() === 'dark');
            expect(localStorage.getItem('isacloud-theme-mode')).toBe('dark');
            await u.waitUntil(() => root.classList.contains('theme-isacloud-dark'));
            expect(root.getAttribute('data-converse-theme')).toBe('isacloud-dark');
            expect(_converse.api.theme.get()).toBe('isacloud-dark');
            await u.waitUntil(() => dark.getAttribute('aria-pressed') === 'true');

            const light = button('Light');
            light.click();
            await u.waitUntil(() => _converse.api.theme.mode.get() === 'light');
            expect(localStorage.getItem('isacloud-theme-mode')).toBe('light');
            await u.waitUntil(() => root.classList.contains('theme-isacloud'));
            expect(_converse.api.theme.get()).toBe('isacloud');
            await u.waitUntil(() => light.getAttribute('aria-pressed') === 'true');

            const auto = button('Automatic');
            auto.click();
            await u.waitUntil(() => _converse.api.theme.mode.get() === 'auto');
            expect(localStorage.getItem('isacloud-theme-mode')).toBeNull();
            expect(['isacloud', 'isacloud-dark']).toContain(root.getAttribute('data-converse-theme'));

            localStorage.removeItem('isacloud-theme-mode');
        }),
    );
});
