/**
 * @description
 *  isaCloud: resolve the quote shown inside a message bubble.
 *
 *  A reply may be linked to a loaded message (XEP-0461), or it may only carry
 *  the quote in its XEP-0393 compatibility fallback / leading `>` block. The
 *  reply card and the message body both read this module: the card renders the
 *  quote, and the body hides exactly the same text, even when the original
 *  cannot be loaded.
 *
 *  `BaseMessage.getMessageText()` keeps the fallback when the original is not
 *  held (XEP-0428 §2.2, so the fallback stays the only copy of the context).
 *  That rule is still what search, copy and the CLI use. The display path is
 *  different: once the card shows the quote, the body must not show it again,
 *  so this module strips the fallback unconditionally.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { converse } from '@converse/headless';

const { Strophe } = converse.env;

/** Maximum quoted length, in code points, as in the XEP-0461 fallback. */
const MAX_QUOTE_LENGTH = 80;

/**
 * @typedef {Object} ReplyQuote
 * @property {boolean} has_quote - Whether a card should be rendered.
 * @property {boolean} linked - Whether the quoted message is loaded and linked.
 * @property {boolean} can_jump - Whether a tap can try to reach the original.
 * @property {boolean} show_info - Whether to show the "not linked" info button.
 * @property {boolean} unavailable - The original is known but cannot be resolved.
 * @property {boolean} citation - A `>` citation with no `reply_to_id`.
 * @property {string} [sender] - Display name of the linked original.
 * @property {string} [text] - Quoted text, or undefined for a generic card.
 * @property {string} visible_text - The body text to display, without the quote.
 * @property {number} text_offset - UTF-16 units removed from the raw body.
 */

/**
 * A card-less result: the message is not a reply and has no leading citation.
 * @param {any} model
 * @returns {ReplyQuote}
 */
function noQuote(model) {
    const text = model?.getMessageText?.() ?? '';
    return {
        has_quote: false,
        linked: false,
        can_jump: false,
        show_info: false,
        unavailable: false,
        citation: false,
        visible_text: text,
        text_offset: 0,
    };
}

/**
 * Turns a `>`-quoted block into the plain text shown in the card: one marker
 * per line is removed, as in the Android card.
 * @param {string} quote
 * @returns {string}
 */
function plainQuote(quote) {
    return (quote ?? '')
        .split('\n')
        .map((line) => line.replace(/^>\s?/, ''))
        .join('\n')
        .trim();
}

/**
 * The quoted block and the visible body of a message that carries a XEP-0428
 * fallback range.
 * @param {string} raw
 * @param {{start: number, end: number}|undefined} fallback
 * @returns {{text: string, visible_text: string, text_offset: number}|undefined}
 */
function fromFallback(raw, fallback) {
    if (!raw || !fallback) return undefined;
    const { start, end } = fallback;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) return undefined;

    const chars = [...raw];
    const text = plainQuote(chars.slice(start, end).join(''));
    if (!text) return undefined;

    const visible_text = chars.slice(0, start).join('') + chars.slice(end).join('');
    return { text, visible_text, text_offset: raw.length - visible_text.length };
}

/**
 * The leading run of `>` lines of a body, with its text and the body left
 * afterwards. This covers old clients that sent a citation without a
 * `reply_to_id` or a fallback range.
 * @param {string} raw
 * @returns {{text: string, visible_text: string, text_offset: number}|undefined}
 */
function fromLeadingQuote(raw) {
    if (!raw?.startsWith('>')) return undefined;

    const lines = raw.split('\n');
    let count = 0;
    while (count < lines.length && lines[count].startsWith('>')) count++;
    if (!count) return undefined;

    const text = plainQuote(lines.slice(0, count).join('\n'));
    if (!text) return undefined;

    const visible_text = lines.slice(count).join('\n');
    return { text, visible_text, text_offset: raw.length - visible_text.length };
}

/**
 * Resolves what the reply card shows and what text the bubble keeps.
 * @param {any} model - The message with the reply/citation.
 * @param {any} [model_with_messages] - Its conversation, for `getReferencedMessage`.
 * @returns {ReplyQuote}
 */
export function getReplyQuote(model, model_with_messages) {
    if (!model) return noQuote(model);
    if (model.isRetracted?.()) return noQuote(model);

    const raw = model.getRawMessageText?.() ?? '';
    const reply_to_id = model.get('reply_to_id');
    const referenced = reply_to_id ? model_with_messages?.getReferencedMessage?.(reply_to_id) : undefined;

    if (reply_to_id && referenced) {
        const quoted = referenced.getReplyQuoteText?.() ?? referenced.getMessageText?.() ?? '';
        const chars = [...quoted];
        const text = chars.length > MAX_QUOTE_LENGTH ? chars.slice(0, MAX_QUOTE_LENGTH).join('') + '...' : quoted;
        const stripped = model.stripReplyFallback?.(raw, { keep_if_unresolved: false }) ?? raw;

        return {
            has_quote: true,
            linked: true,
            can_jump: true,
            show_info: false,
            unavailable: false,
            citation: false,
            sender: referenced.getDisplayName?.(),
            text,
            visible_text: stripped,
            text_offset: raw.length - stripped.length,
        };
    }

    const fallback = model.get('fallback')?.[Strophe.NS.REPLY];
    let quote = fromFallback(raw, fallback);
    let citation = false;

    if (!quote && !reply_to_id) {
        quote = fromLeadingQuote(raw);
        citation = !!quote;
    }

    if (!quote) {
        if (!reply_to_id) return noQuote(model);
        // The id is known but neither the original nor its fallback is: keep a
        // generic card so the message still says that it replies to something.
        const visible_text = model.stripReplyFallback?.(raw, { keep_if_unresolved: false }) ?? raw;
        return {
            has_quote: true,
            linked: false,
            can_jump: true,
            show_info: true,
            unavailable: true,
            citation: false,
            visible_text,
            text_offset: raw.length - visible_text.length,
        };
    }

    return {
        has_quote: true,
        linked: false,
        // A known id can still be reached through the archive jump; a bare
        // citation has nowhere to go.
        can_jump: !!reply_to_id,
        show_info: true,
        unavailable: !!reply_to_id,
        citation,
        text: quote.text,
        visible_text: quote.visible_text,
        text_offset: quote.text_offset,
    };
}
