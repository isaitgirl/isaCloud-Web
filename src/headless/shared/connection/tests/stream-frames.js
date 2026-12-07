import { parseStreamFrame } from '../stream-frames.js';

const CLOSE = '<close xmlns="urn:ietf:params:xml:ns:xmpp-framing" />';
const STREAM = 'http://etherx.jabber.org/streams';
const STREAM_ERRORS = 'urn:ietf:params:xml:ns:xmpp-streams';

describe('The stream framing frames of a WebSocket connection', function () {
    it('ignores a normal message', function () {
        expect(
            parseStreamFrame(
                '<message xmlns="jabber:client" from="juliet@montague.lit" type="chat"><body>hi</body></message>',
            ),
        ).toBeUndefined();
        expect(parseStreamFrame('<enabled xmlns="urn:xmpp:sm:3" id="some-long-sm-id" resume="true"/>')).toBeUndefined();
        expect(
            parseStreamFrame('<open xmlns="urn:ietf:params:xml:ns:xmpp-framing" to="montague.lit"/>'),
        ).toBeUndefined();
        expect(parseStreamFrame('')).toBeUndefined();
        expect(parseStreamFrame(undefined)).toBeUndefined();
    });

    it('recognises a close frame', function () {
        expect(parseStreamFrame(CLOSE)).toEqual({ kind: 'close' });
        expect(parseStreamFrame('<close xmlns="urn:ietf:params:xml:ns:xmpp-framing"/>')).toEqual({ kind: 'close' });
    });

    it('names the condition of a stream error', function () {
        expect(
            parseStreamFrame(
                `<stream:error xmlns:stream="${STREAM}">` +
                    `<unsupported-stanza-type xmlns="${STREAM_ERRORS}"/>` +
                    `</stream:error>`,
            ),
        ).toEqual({ kind: 'error', condition: 'unsupported-stanza-type' });

        // The `stream` prefix may be left out, since a frame is a document of
        // its own, so the stream it belongs to isn't part of it.
        expect(parseStreamFrame(`<stream:error><policy-violation xmlns="${STREAM_ERRORS}"/></stream:error>`)).toEqual({
            kind: 'error',
            condition: 'policy-violation',
        });
    });

    it('reports a stream error whose condition cannot be read', function () {
        // The `<text/>` carries the server's explanation, not the condition.
        expect(
            parseStreamFrame(
                `<stream:error xmlns:stream="${STREAM}">` +
                    `<text xmlns="${STREAM_ERRORS}">the server gave up</text>` +
                    `</stream:error>`,
            ),
        ).toEqual({ kind: 'error' });
    });

    it('leaves out everything but the kind and the condition', function () {
        const frames = [
            CLOSE,
            `<stream:error xmlns:stream="${STREAM}">` +
                `<unsupported-stanza-type xmlns="${STREAM_ERRORS}"/>` +
                `<text xmlns="${STREAM_ERRORS}">romeo@montague.lit</text>` +
                `</stream:error>`,
        ].map((data) => parseStreamFrame(data));

        expect(frames).toEqual([{ kind: 'close' }, { kind: 'error', condition: 'unsupported-stanza-type' }]);
        expect(JSON.stringify(frames)).not.toContain('romeo');
    });
});
