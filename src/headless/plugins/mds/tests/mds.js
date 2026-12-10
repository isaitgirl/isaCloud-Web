/**
 * XEP-0490: Message Displayed Synchronization
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { describe, expect, it, vi } from 'vitest';
import mock from '../../../tests/mock.js';
import converse from '../../../dist/converse-headless.js';

const { Strophe, stx, u } = converse.env;

const MDS_NODE = 'urn:xmpp:mds:displayed:0';
const PUBSUB_EVENT = `${Strophe.NS.PUBSUB}#event`;
const DEBOUNCE_WAIT = 650;

/**
 * A `<displayed>` PubSub item, keyed by conversation JID.
 * @param {string} jid
 * @param {string} by
 * @param {string} id
 */
function displayedItem(jid, by, id) {
    return stx`<item id="${jid}"><displayed xmlns="${MDS_NODE}"><stanza-id xmlns="${Strophe.NS.SID}" by="${by}" id="${id}"/></displayed></item>`;
}

/**
 * A headline PEP event carrying MDS items.
 * @param {string} from
 * @param {...import('strophe.js').Builder} items
 */
function pepEvent(from, ...items) {
    return stx`
        <message xmlns="jabber:client" from="${from}" to="${from}" type="headline">
          <event xmlns="${PUBSUB_EVENT}">
            <items node="${MDS_NODE}">${items}</items>
          </event>
        </message>`;
}

/**
 * Inject a stanza as if it had just been received from the server.
 * @param {any} _converse
 * @param {Element|import('strophe.js').Builder} stanza
 */
function receive(_converse, stanza) {
    _converse.api.connection.get()._dataRecv(mock.createRequest(_converse, stanza));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A minimal chat stand-in exposing the attrs `markDisplayed` reads.
 * @param {Record<string, any>} attrs
 */
function makeChat(attrs) {
    return { get: (/** @type {string} */ key) => attrs[key] };
}

describe('The MDS plugin', function () {
    it(
        'fills the displayed-state map from the PEP node during catch-up',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            const { api } = _converse;
            api.settings.set('mds_enabled', true);

            const get = vi.spyOn(api.pubsub.items, 'get').mockResolvedValue({
                items: [
                    displayedItem('juliet@montague.lit', 'montague.lit', 'juliet-1').tree(),
                    displayedItem('mercutio@montague.lit', 'montague.lit', 'mercutio-1').tree(),
                ],
            });
            const on_ready = vi.fn();
            api.listen.on('mdsReady', on_ready);

            const catch_up = api.mds.catchUp();
            // `catchUp` replaces the resolved ready promise with a pending one.
            await catch_up;
            await api.mds.ready;

            expect(get).toHaveBeenCalledWith(null, MDS_NODE, { timeout: 10000 });
            expect(on_ready).toHaveBeenCalled();
            expect(api.mds.getDisplayed('juliet@montague.lit')).toEqual({ by: 'montague.lit', id: 'juliet-1' });
            expect(api.mds.getDisplayed('mercutio@montague.lit')).toEqual({ by: 'montague.lit', id: 'mercutio-1' });
            expect(api.mds.getDisplayed('nobody@montague.lit')).toBeUndefined();
        }),
    );

    it(
        'resolves the ready promise even when the fetch fails',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            const { api } = _converse;
            api.settings.set('mds_enabled', true);
            vi.spyOn(api.pubsub.items, 'get').mockRejectedValue(new Error('item-not-found'));

            const catch_up = api.mds.catchUp();
            await expect(catch_up).resolves.toBeUndefined();
            await expect(api.mds.ready).resolves.toBeUndefined();
            expect(api.mds.getDisplayed('juliet@montague.lit')).toBeUndefined();
        }),
    );

    it(
        'publishes the chat displayed state and does not republish the same state',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            const { api } = _converse;
            api.settings.set('mds_enabled', true);

            const attrs = {
                jid: 'juliet@montague.lit',
                last_displayed_by: 'montague.lit',
                last_displayed_id: 'msg-1',
            };
            const chat = makeChat(attrs);
            const publish = vi.spyOn(api.pubsub, 'publish').mockResolvedValue(undefined);
            api.mds.markDisplayed(chat);

            await u.waitUntil(() => publish.mock.calls.length === 1);
            const [jid, node, item, options, strict_options] = publish.mock.calls[0];
            expect(jid).toBe(null);
            expect(node).toBe(MDS_NODE);
            expect(item).toEqualStanza(displayedItem(chat.get('jid'), 'montague.lit', 'msg-1'));
            expect(options).toEqual({
                persist_items: true,
                max_items: 'max',
                send_last_published_item: 'never',
                access_model: 'whitelist',
            });
            expect(strict_options).toBe(false);

            // Marking the same state again doesn't schedule another publish.
            api.mds.markDisplayed(chat);
            await sleep(DEBOUNCE_WAIT);
            expect(publish).toHaveBeenCalledTimes(1);

            // A newer displayed id is published.
            attrs.last_displayed_id = 'msg-2';
            api.mds.markDisplayed(chat);
            await u.waitUntil(() => publish.mock.calls.length === 2);
            expect(publish.mock.calls[1][2]).toEqualStanza(displayedItem(chat.get('jid'), 'montague.lit', 'msg-2'));
        }),
    );

    it(
        'does not publish when the feature is disabled',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            const { api } = _converse;
            const chat = makeChat({
                jid: 'juliet@montague.lit',
                last_displayed_by: 'montague.lit',
                last_displayed_id: 'msg-1',
            });
            const publish = vi.spyOn(api.pubsub, 'publish').mockResolvedValue(undefined);

            api.mds.markDisplayed(chat);
            await sleep(DEBOUNCE_WAIT);
            expect(publish).not.toHaveBeenCalled();
        }),
    );

    it(
        'applies a PEP item and triggers displayedStateSynced',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            const { api } = _converse;
            const bare_jid = _converse.session.get('bare_jid');
            api.settings.set('mds_enabled', true);

            // Enabling at runtime means the `connected` hook already ran while
            // disabled; a reconnect registers the PEP handler.
            vi.spyOn(api.pubsub.items, 'get').mockResolvedValue({ items: [] });
            api.trigger('reconnected');
            await api.mds.ready;

            const synced = vi.fn();
            api.listen.on('displayedStateSynced', synced);

            receive(_converse, pepEvent(bare_jid, displayedItem('juliet@montague.lit', 'montague.lit', 'msg-1')));

            expect(synced).toHaveBeenCalledWith({
                jid: 'juliet@montague.lit',
                by: 'montague.lit',
                id: 'msg-1',
            });
            expect(api.mds.getDisplayed('juliet@montague.lit')).toEqual({ by: 'montague.lit', id: 'msg-1' });

            // An event from a third party must not move our watermark.
            receive(
                _converse,
                pepEvent('juliet@montague.lit', displayedItem('juliet@montague.lit', 'montague.lit', 'msg-2')),
            );
            expect(synced).toHaveBeenCalledTimes(1);
            expect(api.mds.getDisplayed('juliet@montague.lit')).toEqual({ by: 'montague.lit', id: 'msg-1' });
        }),
    );

    it(
        'resolves notification-only items from a PEP event',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            const { api } = _converse;
            const bare_jid = _converse.session.get('bare_jid');
            api.settings.set('mds_enabled', true);

            vi.spyOn(api.pubsub.items, 'get').mockResolvedValue({ items: [] });
            api.trigger('reconnected');
            await api.mds.ready;

            vi.spyOn(api.pubsub.items, 'resolve').mockResolvedValue([
                displayedItem('juliet@montague.lit', 'montague.lit', 'msg-1').tree(),
            ]);

            receive(_converse, pepEvent(bare_jid, stx`<item id="juliet@montague.lit"/>`));
            await u.waitUntil(() => api.mds.getDisplayed('juliet@montague.lit') !== undefined);
            expect(api.mds.getDisplayed('juliet@montague.lit')).toEqual({ by: 'montague.lit', id: 'msg-1' });
        }),
    );

    it(
        'registers the PEP handler once and again after a connection reset',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            const { api } = _converse;
            const bare_jid = _converse.session.get('bare_jid');
            api.settings.set('mds_enabled', true);

            vi.spyOn(api.pubsub.items, 'get').mockResolvedValue({ items: [] });

            // Two reconnects on the same connection must leave a single handler.
            api.trigger('reconnected');
            api.trigger('reconnected');
            await api.mds.ready;

            const synced = vi.fn();
            api.listen.on('displayedStateSynced', synced);

            receive(_converse, pepEvent(bare_jid, displayedItem('juliet@montague.lit', 'montague.lit', 'msg-1')));
            expect(synced).toHaveBeenCalledTimes(1);
            expect(api.mds.getDisplayed('juliet@montague.lit')).toEqual({ by: 'montague.lit', id: 'msg-1' });

            // A reconnect without resume resets the connection, which empties
            // its handlers while keeping the same connection object. Registering
            // again must restore PEP delivery.
            api.connection.get().handlers = [];
            api.trigger('reconnected');
            await api.mds.ready;

            receive(_converse, pepEvent(bare_jid, displayedItem('juliet@montague.lit', 'montague.lit', 'msg-2')));
            expect(synced).toHaveBeenCalledTimes(2);
            expect(api.mds.getDisplayed('juliet@montague.lit')).toEqual({ by: 'montague.lit', id: 'msg-2' });
        }),
    );

    it(
        'advertises the +notify feature only when enabled',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            const { api } = _converse;

            api.trigger('addClientFeatures');
            expect(api.disco.own.features.get()).not.toContain(`${MDS_NODE}+notify`);

            api.settings.set('mds_enabled', true);
            api.trigger('addClientFeatures');
            expect(api.disco.own.features.get()).toContain(`${MDS_NODE}+notify`);
        }),
    );

    it(
        'does not query PEP during catch-up when disabled',
        mock.initConverse(converse, [], {}, async function (_converse) {
            await mock.waitForRoster(_converse, 'current', 0);
            const { api } = _converse;
            const get = vi.spyOn(api.pubsub.items, 'get');

            await api.mds.catchUp();
            await api.mds.ready;
            expect(get).not.toHaveBeenCalled();
        }),
    );
});

describe('parseDisplayedItem', function () {
    it(
        'reads the conversation JID and stanza id from an item',
        mock.initConverse(converse, [], {}, async function (_converse) {
            const { parseDisplayedItem } = _converse.exports;

            const item = displayedItem('juliet@montague.lit', 'montague.lit', 'msg-1').tree();
            expect(parseDisplayedItem(item)).toEqual({
                jid: 'juliet@montague.lit',
                by: 'montague.lit',
                id: 'msg-1',
            });

            expect(parseDisplayedItem(stx`<item id="juliet@montague.lit"/>`.tree())).toBeUndefined();
            expect(
                parseDisplayedItem(stx`<item id="juliet@montague.lit"><displayed xmlns="${MDS_NODE}"/></item>`.tree()),
            ).toBeUndefined();
            expect(
                parseDisplayedItem(
                    stx`<item id="juliet@montague.lit"><displayed xmlns="${MDS_NODE}"><stanza-id xmlns="${Strophe.NS.SID}" by="montague.lit"/></displayed></item>`.tree(),
                ),
            ).toBeUndefined();
        }),
    );
});
