import mock from '../../../tests/mock.js';
import converse from '../../../dist/converse-headless.js';

const { stx, Strophe, u } = converse.env;

// XEP-0198 Stream Management is implemented natively by Strophe and is
// websocket-only, so these tests run the mock connection over the websocket
// transport instead of the default (mock-)BOSH one.
const SETTINGS = {
    'auto_login': false,
    'enable_smacks': true,
    'show_controlbox_by_default': true,
    'smacks_max_unacked_stanzas': 2,
    'websocket_url': 'ws://montague.lit/ws',
    'blacklisted_plugins': ['converse-blocklist', 'converse-omemo'],
};

/**
 * Stands in for Firefox's `XMLSerializer`, which drops the `xmlns` attributes
 * of elements that live in no namespace. That is how Strophe's `Builder` makes
 * elements (`createElement`, with `xmlns` as an ordinary attribute), which is
 * what corrupted the copies Strophe keeps for redelivery.
 * @param {typeof XMLSerializer} NativeXMLSerializer
 */
function makeFirefoxLikeXMLSerializer(NativeXMLSerializer) {
    return class FirefoxLikeXMLSerializer {
        /**
         * @param {Node} node
         * @returns {string}
         */
        serializeToString(node) {
            const clone = /** @type {Element} */ (node.cloneNode(true));
            for (const el of [clone, ...Array.from(clone.querySelectorAll('*'))]) {
                if (el.namespaceURI === null) el.removeAttribute('xmlns');
            }
            return new NativeXMLSerializer().serializeToString(clone);
        }
    };
}

describe('The XEP-0198 patch for Strophe', function () {
    it(
        'keeps the xmlns attributes in the copies kept for redelivery',
        mock.initConverse(converse, ['chatBoxesInitialized'], SETTINGS, async function (_converse) {
            const native_serializer = globalThis.XMLSerializer;
            vi.stubGlobal('XMLSerializer', makeFirefoxLikeXMLSerializer(native_serializer));
            try {
                await _converse.api.user.login('romeo@montague.lit/orchard', 'secret');
                const conn = _converse.api.connection.get();

                await u.waitUntil(() => conn.sent_stanzas.find((s) => s.tagName === 'enable'));
                conn._dataRecv(
                    mock.createRequest(
                        _converse,
                        stx`<enabled xmlns="urn:xmpp:sm:3" id="some-long-sm-id" resume="true"/>`,
                    ),
                );
                expect(conn.isStreamManagementEnabled()).toBe(true);

                await mock.waitUntilDiscoConfirmed(_converse, 'montague.lit', [], [Strophe.NS.CARBONS]);
                const carbons_iq = await u.waitUntil(() => conn.IQ_stanzas.find((iq) => iq.querySelector('enable')));
                const entry = await u.waitUntil(() =>
                    conn.sm.state.unacked.find((e) => e.stanza.includes(Strophe.NS.CARBONS)),
                );

                // The simulated Firefox serializer is what corrupted the copy:
                // both the IQ's and its child's `xmlns` are gone from it.
                const firefox_serialized = new globalThis.XMLSerializer().serializeToString(carbons_iq);
                expect(firefox_serialized).not.toContain('xmlns');

                // The copy Strophe keeps for redelivery is the one that goes on
                // the wire again, so it still has to carry both namespaces.
                expect(entry.stanza).toContain('xmlns="jabber:client"');
                expect(entry.stanza).toContain(`xmlns="${Strophe.NS.CARBONS}"`);
                expect(entry.stanza).toBe(Strophe.serialize(carbons_iq));
            } finally {
                vi.unstubAllGlobals();
                expect(globalThis.XMLSerializer).toBe(native_serializer);
            }
        }),
    );

    it('drops the unacked stanzas an earlier version saved without a namespace', function () {
        // A storage backend of our own, whose contents stand in for what an
        // earlier version left in sessionStorage.
        const storage = new Strophe.MemoryStorageBackend();
        const settings = { ...SETTINGS, 'connection_options': { 'streamManagement': { storage } } };
        return mock.initConverse(converse, ['chatBoxesInitialized'], settings, async function (_converse) {
            await _converse.api.user.login('romeo@montague.lit/orchard', 'secret');
            const conn = _converse.api.connection.get();
            const events = [];
            _converse.api.listen.on('diagnosticEvent', (data) => events.push(data));

            await u.waitUntil(() => conn.sent_stanzas.find((s) => s.tagName === 'enable'));
            conn._dataRecv(
                mock.createRequest(_converse, stx`<enabled xmlns="urn:xmpp:sm:3" id="some-long-sm-id" resume="true"/>`),
            );
            expect(conn.isStreamManagementEnabled()).toBe(true);

            conn.send(
                stx`<message to="juliet@montague.lit" type="chat" xmlns="jabber:client"><body>hello</body></message>`,
            );
            const valid = conn.sm.state.unacked.at(-1);
            expect(valid.stanza).toContain('hello');
            expect(valid.stanza).toContain('xmlns="jabber:client"');

            // What an older version saved: Firefox's XMLSerializer stripped
            // the xmlns from both the IQ and its child.
            const corrupted = {
                'name': 'iq',
                'stanza': '<iq from="romeo@montague.lit/orchard" type="set" id="sendIQ-1"><enable/></iq>',
                'queuedAt': Date.now(),
            };
            const key = 'strophe-sm:romeo@montague.lit';
            const stored = storage.load(key);
            expect(stored).toBeTruthy();
            storage.save(key, { ...stored, 'unacked': [corrupted, ...stored.unacked] });
            conn.sm.state.unacked = [corrupted, ...conn.sm.state.unacked];

            // Loading the page again initializes SM for the same account.
            conn.sm.initialize('romeo@montague.lit/orchard');

            // Only the corrupted entry was dropped, the valid stanza is
            // still queued for redelivery.
            const queued = conn.sm.state.unacked.map((entry) => entry.stanza);
            expect(queued).not.toContain(corrupted.stanza);
            expect(queued).toContain(valid.stanza);
            expect(queued.every((stanza) => stanza.includes('xmlns='))).toBe(true);

            // The pruned queue is what a later start-up loads.
            const reloaded = storage.load(key);
            expect(reloaded.unacked.map((entry) => entry.stanza)).not.toContain(corrupted.stanza);
            expect(reloaded.unacked.map((entry) => entry.stanza)).toContain(valid.stanza);
            expect(reloaded.unacked.length).toBe(conn.sm.state.unacked.length);

            // What was dropped is reported, by count only, so that a stream the
            // server keeps closing can be explained.
            expect(events.filter((e) => e.event === 'sm_queue_pruned')).toEqual([
                { event: 'sm_queue_pruned', count: 1 },
            ]);

            // Nothing left to prune says nothing.
            events.length = 0;
            conn.sm.initialize('romeo@montague.lit/orchard');
            expect(events.filter((e) => e.event === 'sm_queue_pruned')).toHaveLength(0);
        })();
    });

    it(
        'clears the unacked stanzas when it is initialized for another account',
        mock.initConverse(converse, ['chatBoxesInitialized'], SETTINGS, async function (_converse) {
            await _converse.api.user.login('romeo@montague.lit/orchard', 'secret');
            const conn = _converse.api.connection.get();

            await u.waitUntil(() => conn.sent_stanzas.find((s) => s.tagName === 'enable'));
            conn._dataRecv(
                mock.createRequest(_converse, stx`<enabled xmlns="urn:xmpp:sm:3" id="some-long-sm-id" resume="true"/>`),
            );
            expect(conn.isStreamManagementEnabled()).toBe(true);

            conn.send(
                stx`<message to="juliet@montague.lit" type="chat" xmlns="jabber:client"><body>hello</body></message>`,
            );
            expect(conn.sm.state.unacked.at(-1).stanza).toContain('hello');
            const count = conn.sm.state.unacked.length;
            expect(count).toBeGreaterThan(0);

            // Reconnecting with the same JID keeps the queue, which is what a
            // resumption re-sends.
            conn.sm.initialize('romeo@montague.lit/orchard');
            expect(conn.sm.state.unacked.length).toBe(count);
            expect(conn.sm.state.id).toBe('some-long-sm-id');

            // Switching accounts on the same Connection drops the queue, rather
            // than carrying the previous account's stanzas over.
            conn.sm.initialize('juliet@montague.lit/orchard');
            expect(conn.sm.state.unacked.length).toBe(0);
            expect(conn.sm.state.id).toBe(null);

            // The reset is in memory only, so the first account's resumable
            // state is still there when its JID is initialized again.
            conn.sm.initialize('romeo@montague.lit/orchard');
            expect(conn.sm.state.unacked.length).toBe(count);
        }),
    );
});
