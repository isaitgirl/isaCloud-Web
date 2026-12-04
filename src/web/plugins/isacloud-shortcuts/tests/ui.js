import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const { u } = converse.env;

const SETTINGS = {
    view_mode: 'fullscreen',
    show_recent_list: true,
    whitelisted_plugins: ['converse-isacloud-shortcuts', 'converse-isacloud-appearance'],
};

describe('isaCloud keyboard shortcuts settings', function () {
    it(
        'opens the shortcuts modal from Settings → About',
        mock.initConverse(converse, [], SETTINGS, async function (_converse) {
            await mock.openControlBox(_converse);

            const settings = await _converse.api.modal.show('converse-user-settings-modal');
            const section = await u.waitUntil(() => settings.querySelector('converse-isacloud-shortcuts'));
            const appearance = await u.waitUntil(() => settings.querySelector('converse-isacloud-appearance'));

            // The shortcuts section sits immediately before the appearance one.
            expect(section.nextElementSibling).toBe(appearance);

            const title = await u.waitUntil(() => section.querySelector('.isacloud-shortcuts__title'));
            expect(title.textContent.trim()).toBe('Keyboard shortcuts');
            expect(section.querySelector('.isacloud-shortcuts__text').textContent.trim()).toBe(
                'Check the main shortcuts of the app, including the new ones.',
            );

            const open = section.querySelector('.isacloud-shortcuts__open');
            expect(open.textContent.trim()).toBe('See keyboard shortcuts');
            open.click();

            // The settings modal is gone instead of waiting behind the new one.
            await u.waitUntil(() => !_converse.api.modal.get('converse-user-settings-modal'));

            const modal = await u.waitUntil(() => _converse.api.modal.get('converse-keyboard-shortcuts-modal'));
            await u.waitUntil(() => u.isVisible(modal));

            const labels = await u.waitUntil(() => {
                const found = Array.from(modal.querySelectorAll('kbd')).map((el) => el.textContent);
                return found.length ? found : null;
            });
            expect(labels).toContain('Esc');
            expect(labels).toContain('Enter');
            expect(labels).toContain('Shift+Enter');
            expect(labels).toContain('Alt+Shift+C');
            expect(labels).toContain('Alt+Shift+L');
        }),
    );

    it(
        'translates the section into pt-BR',
        mock.initConverse(converse, [], { ...SETTINGS, i18n: 'pt_BR' }, async function (_converse) {
            await mock.openControlBox(_converse);

            const settings = await _converse.api.modal.show('converse-user-settings-modal');
            const section = await u.waitUntil(() => settings.querySelector('converse-isacloud-shortcuts'));
            const title = await u.waitUntil(() => section.querySelector('.isacloud-shortcuts__title'));
            expect(title.textContent.trim()).toBe('Atalhos do teclado');
            expect(section.querySelector('.isacloud-shortcuts__open').textContent.trim()).toBe(
                'Ver atalhos do teclado',
            );

            // The modal descriptions come from the .po file, so the pt-BR
            // build must show them translated too, not just the section.
            section.querySelector('.isacloud-shortcuts__open').click();
            const modal = await u.waitUntil(() => _converse.api.modal.get('converse-keyboard-shortcuts-modal'));
            await u.waitUntil(() => u.isVisible(modal));
            const items = Array.from(modal.querySelectorAll('.list-group-item')).map((el) =>
                el.textContent.replace(/\s+/g, ' ').trim(),
            );
            expect(items).toContain('Focar o campo de mensagem Alt+Shift+C');
            expect(items).toContain('Alternar entre as listas de conversas e contatos Alt+Shift+L');
            expect(items).toContain('Fechar a conversa ou voltar para a lista de conversas Esc');
        }),
    );
});
