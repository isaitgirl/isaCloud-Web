/**
 * @description
 *  Strings of the conversation search, in pt-BR without touching the `.po`
 *  files (as in the other isaCloud plugins).
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { i18n } from '@converse/headless';
import { __ } from 'i18n';

/** @type {Record<string, string>} */
const PT_BR = {
    'Search conversations': 'Buscar nas conversas',
    'Ctrl/Cmd + K for a new conversation or search': 'Ctrl/Cmd + K para nova conversa ou buscar',
    'Clear search': 'Limpar busca',
    'Search scopes': 'Onde buscar',
    'Conversations': 'Conversas',
    'Messages': 'Mensagens',
    'Search results': 'Resultados da busca',
    'Message results': 'Resultados em mensagens',
    'No conversations found': 'Nenhuma conversa encontrada',
    'No messages found': 'Nenhuma mensagem encontrada',
    'Searching…': 'Buscando…',
    'Type at least %1$s characters to search messages': 'Digite pelo menos %1$s letras para buscar mensagens',
    'Message unavailable': 'Mensagem indisponível',
    'Could not show this message': 'Não foi possível mostrar esta mensagem',
    'Focus the conversation search': 'Focar a busca nas conversas',
};

/**
 * Replace `%1$s`, `%2$s`, … in a pt-BR string without pulling sprintf in.
 * @param {string} template
 * @param {(string|number)[]} args
 * @returns {string}
 */
function format(template, args) {
    return template.replace(/%(\d+)\$s/g, (match, index) => {
        const value = args[Number(index) - 1];
        return value === undefined ? match : String(value);
    });
}

/**
 * @param {string} english - The English source text, which is also the key.
 * @param {...(string|number)} args
 * @returns {string}
 */
export function t(english, ...args) {
    const { getLocale } = /** @type {{ getLocale?: () => string }} */ (/** @type {any} */ (i18n));
    if ((getLocale?.() ?? 'en') === 'pt_BR') return format(PT_BR[english] ?? english, args);
    return __(english, ...args);
}
