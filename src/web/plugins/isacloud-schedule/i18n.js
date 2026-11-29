/**
 * @description
 *  isaCloud: strings of the scheduled messages plugin, in pt-BR without
 *  touching the `.po` files. When Converse's active locale is pt_BR, the
 *  Portuguese text is used; otherwise Converse's `__()` gets the English text.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { i18n } from '@converse/headless';
import { __ } from 'i18n';

/** @type {Record<string, string>} */
const PT_BR = {
    'In 5 minutes': 'Em 5 minutos',
    'In 30 minutes': 'Em 30 minutos',
    'In 1 hour': 'Em 1 hora',
    'Choose date and time…': 'Escolher data e hora…',
    'Date and time': 'Data e hora',
    'Schedule': 'Agendar',
    'Cancel': 'Cancelar',
    '%d scheduled message · %@': '%d mensagem agendada · %@',
    '%d scheduled messages · %@': '%d mensagens agendadas · %@',
    'Scheduled messages': 'Mensagens agendadas',
    'Scheduled on another device': 'Agendada em outro aparelho',
    'Cancel sending': 'Cancelar envio',
    'Could not schedule the message.': 'Não foi possível agendar a mensagem.',
    'That time is not available. Choose one in the next 72 hours.':
        'Não é possível agendar a mensagem para esse horário. Escolha um horário nas próximas 72 horas.',
    'You already have the maximum number of scheduled messages.': 'Você já tem o número máximo de mensagens agendadas.',
    'The server could not schedule the message. Try again later.':
        'O servidor não conseguiu agendar a mensagem. Tente de novo mais tarde.',
    'This message was already sent or cancelled.': 'Esta mensagem já foi enviada ou cancelada.',
    'Scheduling needs a connection.': 'É preciso estar conectado para agendar.',
};

/**
 * @returns {string} The active locale, such as `pt_BR` or `en`.
 */
function activeLocale() {
    // `getLocale` is added by the UI's i18n module, which runs before any plugin UI.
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

/**
 * The string in the active locale, without passing it through `__()`.
 *
 * The counted strings use the `%d` / `%@` placeholders of the iOS/Android
 * clients. `sprintf-js`, which sits behind `__()`, rejects `%@` and would
 * throw even when there is nothing to interpolate, so those strings are
 * picked from the map here and filled in by {@link tCount}.
 * @param {string} english
 * @returns {string}
 */
function source(english) {
    return activeLocale() === 'pt_BR' ? (PT_BR[english] ?? english) : english;
}

/**
 * Fills the `%d` (count) and `%@` (value) placeholders of a counted string.
 * @param {string} english - The English source text, which is also the key.
 * @param {number} count
 * @param {string} value
 * @returns {string}
 */
export function tCount(english, count, value = '') {
    return source(english).replace('%d', String(count)).replace('%@', value);
}
