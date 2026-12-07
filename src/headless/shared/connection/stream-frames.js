/**
 * @description
 *  isaCloud: Recognises the stream framing frames that a server sends over the
 *  WebSocket. Strophe consumes a `<close/>` or a `<stream:error/>` without
 *  reporting it, so a dropped stream would otherwise only show up as a
 *  transport that closed, with no reason.
 *
 *  Only the frame's kind and, for a stream error, the name of its condition are
 *  read: never the XML, the `<text>` explanation or anything else it carries.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */

const FRAMING_NS = 'urn:ietf:params:xml:ns:xmpp-framing';
const STREAM_NS = 'http://etherx.jabber.org/streams';
const STREAM_ERRORS_NS = 'urn:ietf:params:xml:ns:xmpp-streams';

/**
 * Parses a frame inside a wrapper that declares the `stream` prefix, which the
 * frame of a WebSocket message may leave out, since each one is a document of
 * its own.
 * @param {string} data
 * @returns {Element|null} The wrapper element, or `null` if it can't be parsed.
 */
function parseFrame(data) {
    try {
        const doc = new DOMParser().parseFromString(
            `<wrapper xmlns:stream="${STREAM_NS}">${data}</wrapper>`,
            'text/xml',
        );
        const wrapper = doc.firstElementChild;
        return wrapper && wrapper.localName === 'wrapper' ? wrapper : null;
    } catch (_error) {
        return null;
    }
}

/**
 * @param {Element} error - A `<stream:error/>` element.
 * @returns {string|undefined} The name of its condition, if it has one.
 */
function getErrorCondition(error) {
    // A `<text/>` carries the server's explanation, which isn't reported; the
    // first child in the stream-errors namespace is the condition.
    const condition = Array.from(error.children).find(
        (el) => el.namespaceURI === STREAM_ERRORS_NS && el.localName !== 'text',
    );
    return condition?.localName;
}

/**
 * Reads the stream framing frame in a WebSocket message, if it is one.
 * @param {string} data - The `data` of a WebSocket message.
 * @returns {{kind: 'close'}|{kind: 'error', condition?: string}|undefined} The
 *  frame, or `undefined` for anything that isn't a framing frame.
 */
export function parseStreamFrame(data) {
    if (typeof data !== 'string' || !data) return undefined;

    // Cheap checks first: a normal stanza, which is most messages, is never
    // parsed. Both namespaces can only come from a framing frame.
    const is_close = data.includes(FRAMING_NS);
    const is_error = data.includes(STREAM_ERRORS_NS);
    if (!is_close && !is_error) return undefined;

    const wrapper = parseFrame(data);
    if (!wrapper) return undefined;

    const frames = Array.from(wrapper.children);
    if (is_close && frames.some((el) => el.localName === 'close' && el.namespaceURI === FRAMING_NS)) {
        return { kind: 'close' };
    }
    if (!is_error) return undefined;

    const error = frames.find((el) => el.localName === 'error' && el.namespaceURI === STREAM_NS);
    if (!error) return undefined;

    const condition = getErrorCondition(error);
    return condition ? { 'kind': 'error', condition } : { 'kind': 'error' };
}
