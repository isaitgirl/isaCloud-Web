import mock from '../../../tests/mock.js';
import converse, { errors } from '../../../dist/converse-headless.js';

const SCHEDULE_NS = 'urn:isacloud:schedule:0';
const { Strophe, Stanza, sizzle, stx, u } = converse.env;

const CONTACT = 'mercutio@montague.lit';

/**
 * This is a fork-only plugin, so it's initialized only when whitelisted. The
 * isaCloud page does that; the tests do it here.
 */
const init = (func) =>
    mock.initConverse(converse, [], { whitelisted_plugins: ['converse-isacloud-schedule'] }, async (_converse) => {
        // `connected` is a synchronous event; the collection is made then.
        await u.waitUntil(() => _converse.state.scheduled_messages);
        await func(_converse);
    });

/**
 * Answers the disco#info query for the account's domain, as the isaCloud
 * server would: the feature, and the form with its limits when given.
 * @param {import('../../../shared/_converse.js').ConversePrivateGlobal} _converse
 * @param {{ supported?: boolean, max_delay?: number, max_pending?: number }} [options]
 */
async function answerDomainDisco(_converse, { supported = true, max_delay, max_pending } = {}) {
    const conn = _converse.api.connection.get();
    const selector = `iq[to="${_converse.domain}"] query[xmlns="${Strophe.NS.DISCO_INFO}"]`;
    const iq = await u.waitUntil(() => conn.IQ_stanzas.filter((s) => sizzle(selector, s).length).pop());

    const form =
        max_delay !== undefined || max_pending !== undefined
            ? stx`
                <x xmlns="${Strophe.NS.XFORM}" type="result">
                    <field var="FORM_TYPE" type="hidden"><value>${SCHEDULE_NS}</value></field>
                    ${max_delay !== undefined ? stx`<field var="max-delay"><value>${max_delay}</value></field>` : ''}
                    ${max_pending !== undefined ? stx`<field var="max-pending"><value>${max_pending}</value></field>` : ''}
                </x>`
            : '';

    conn._dataRecv(
        mock.createRequest(
            _converse,
            stx`
            <iq type="result"
                from="${_converse.domain}"
                to="${_converse.jid}"
                id="${iq.getAttribute('id')}"
                xmlns="jabber:client">
                <query xmlns="${Strophe.NS.DISCO_INFO}">
                    ${supported ? stx`<feature var="${SCHEDULE_NS}"/>` : ''}
                </query>
                ${form}
            </iq>`,
        ),
    );
    const entity = _converse.state.disco_entities.get(_converse.domain);
    await entity.waitUntilFeaturesDiscovered;
    return entity;
}

/**
 * @param {import('../../../shared/_converse.js').ConversePrivateGlobal} _converse
 * @param {string} selector
 * @returns {Promise<Element>}
 */
function waitForIQ(_converse, selector) {
    const conn = _converse.api.connection.get();
    return u.waitUntil(() => conn.IQ_stanzas.filter((s) => sizzle(selector, s).length).pop());
}

/**
 * @param {import('../../../shared/_converse.js').ConversePrivateGlobal} _converse
 * @param {Element} stanza
 */
function receive(_converse, stanza) {
    _converse.api.connection.get()._dataRecv(mock.createRequest(_converse, stanza));
}

/**
 * @param {import('../../../shared/_converse.js').ConversePrivateGlobal} _converse
 * @param {Element} iq
 * @param {string} condition
 * @param {string} [type='modify']
 */
function receiveIQError(_converse, iq, condition, type = 'modify') {
    receive(
        _converse,
        stx`
        <iq type="error" id="${iq.getAttribute('id')}" from="${_converse.domain}" to="${_converse.jid}" xmlns="jabber:client">
            <error type="${type}">
                ${Stanza.unsafeXML(`<${condition} xmlns="${Strophe.NS.STANZAS}"/>`)}
            </error>
        </iq>`,
    );
}

/**
 * @param {import('../../../shared/_converse.js').ConversePrivateGlobal} _converse
 * @param {Object} options
 * @param {string} options.id - The id of the scheduled `<message>`, preserved by the server.
 * @param {string} options.body - The text on the wire (the fallback, when encrypted).
 * @param {boolean} [options.encrypted]
 * @param {string} [options.to=CONTACT]
 */
function carbonSent(_converse, { id, body, encrypted = false, to = CONTACT }) {
    return stx`
        <message from="${_converse.bare_jid}" to="${_converse.jid}" xmlns="jabber:client">
            <sent xmlns="${Strophe.NS.CARBONS}">
                <forwarded xmlns="${Strophe.NS.FORWARD}">
                    <message from="${_converse.jid}" to="${to}" type="chat" id="${id}" xmlns="jabber:client">
                        <body>${body}</body>
                        <origin-id xmlns="${Strophe.NS.SID}" id="${id}"/>
                        ${
                            encrypted
                                ? stx`
                                <encrypted xmlns="${Strophe.NS.OMEMO2}">
                                    <header sid="999"><keys jid="${CONTACT}"><key rid="123"/></keys></header>
                                    <payload>AAAA</payload>
                                </encrypted>
                                <encryption xmlns="${Strophe.NS.EME}" namespace="${Strophe.NS.OMEMO2}"/>`
                                : ''
                        }
                    </message>
                </forwarded>
            </sent>
        </message>`;
}

/**
 * A message as it arrives in a XEP-0313 result, forwarded with a delay.
 * @param {import('../../../shared/_converse.js').ConversePrivateGlobal} _converse
 * @param {Object} options
 */
function mamResult(_converse, { id, body, encrypted = false, to = CONTACT, queryid = 'q1', archive_id = 'arc1' }) {
    return stx`
        <message from="${_converse.bare_jid}" to="${_converse.jid}" xmlns="jabber:client">
            <result xmlns="${Strophe.NS.MAM}" queryid="${queryid}" id="${archive_id}">
                <forwarded xmlns="${Strophe.NS.FORWARD}">
                    <delay xmlns="${Strophe.NS.DELAY}" stamp="2026-11-27T21:00:00Z"/>
                    <message from="${_converse.jid}" to="${to}" type="chat" id="${id}" xmlns="jabber:client">
                        <body>${body}</body>
                        <origin-id xmlns="${Strophe.NS.SID}" id="${id}"/>
                        ${
                            encrypted
                                ? stx`
                                <encrypted xmlns="${Strophe.NS.OMEMO2}">
                                    <header sid="999"><keys jid="${CONTACT}"><key rid="123"/></keys></header>
                                    <payload>AAAA</payload>
                                </encrypted>
                                <encryption xmlns="${Strophe.NS.EME}" namespace="${Strophe.NS.OMEMO2}"/>`
                                : ''
                        }
                    </message>
                </forwarded>
            </result>
        </message>`;
}

/**
 * Opens the chat with the contact and returns it once its messages are loaded.
 * @param {import('../../../shared/_converse.js').ConversePrivateGlobal} _converse
 */
async function openContactChat(_converse) {
    // The contact must be in the roster, or the chat's contact lookup waits for
    // the roster that this test environment never fetches on its own.
    await mock.waitForRoster(_converse, 'current');
    const chat = await _converse.api.chats.get(CONTACT, {}, true);
    await chat.messages.fetched;
    return chat;
}

/**
 * Stores the text of a scheduled message, as `api.schedule.create` does.
 * @param {import('../../../shared/_converse.js').ConversePrivateGlobal} _converse
 * @param {Object} [overrides]
 */
async function storeRecord(_converse, overrides = {}) {
    const collection = _converse.state.scheduled_messages;
    await collection.fetched;
    return collection.create(
        {
            message_id: 'scheduled-1',
            scheduled_id: 'k1',
            jid: CONTACT,
            body: 'Até logo!',
            encrypted: false,
            at: '2026-11-27T21:00:00.000Z',
            created: '2026-11-27T20:00:00.000Z',
            ...overrides,
        },
        { promise: true },
    );
}

describe('Scheduled messages (urn:isacloud:schedule:0)', function () {
    describe('Discovery', function () {
        it(
            'reports the feature and the limits of the disco#info form',
            init(async function (_converse) {
                await answerDomainDisco(_converse, { supported: true, max_delay: 3600, max_pending: 10 });

                expect(_converse.api.schedule.supported()).toBe(true);
                expect(_converse.api.schedule.limits()).toEqual({ max_delay: 3600, max_pending: 10 });
            }),
        );

        it(
            'reports the documented defaults when the form is absent',
            init(async function (_converse) {
                await answerDomainDisco(_converse, { supported: true });

                expect(_converse.api.schedule.supported()).toBe(true);
                expect(_converse.api.schedule.limits()).toEqual({ max_delay: 259200, max_pending: 50 });
            }),
        );

        it(
            'is unsupported when the domain does not advertise the feature',
            init(async function (_converse) {
                await answerDomainDisco(_converse, { supported: false });

                expect(_converse.api.schedule.supported()).toBe(false);
            }),
        );
    });

    describe('api.schedule.create', function () {
        it(
            'sends the message inside <schedule><forwarded> and stores its text',
            init(async function (_converse) {
                const { api } = _converse;
                const chat = await openContactChat(_converse);
                const changed = vi.fn();
                api.listen.on('scheduledMessagesChanged', changed);
                const at = new Date('2026-11-27T21:00:00.123Z');

                const promise = api.schedule.create(chat, 'Até logo!', at);

                const iq = await waitForIQ(_converse, `schedule[xmlns="${SCHEDULE_NS}"]`);
                const message_el = iq.querySelector('forwarded > message');
                const message_id = message_el.getAttribute('id');

                expect(iq).toEqualStanza(stx`
                    <iq type="set" id="${iq.getAttribute('id')}" xmlns="jabber:client">
                        <schedule xmlns="${SCHEDULE_NS}" at="2026-11-27T21:00:00Z">
                            <forwarded xmlns="${Strophe.NS.FORWARD}">
                                <message xmlns="jabber:client"
                                        from="${_converse.jid}"
                                        to="${CONTACT}"
                                        type="chat"
                                        id="${message_id}">
                                    <body>Até logo!</body>
                                    <active xmlns="${Strophe.NS.CHATSTATES}"/>
                                    <request xmlns="${Strophe.NS.RECEIPTS}"></request>
                                    <origin-id xmlns="${Strophe.NS.SID}" id="${message_id}"></origin-id>
                                </message>
                            </forwarded>
                        </schedule>
                    </iq>`);

                expect(chat.messages.length).toBe(0);

                receive(
                    _converse,
                    stx`
                    <iq type="result" id="${iq.getAttribute('id')}" xmlns="jabber:client">
                        <scheduled xmlns="${SCHEDULE_NS}" id="k7" at="2026-11-27T21:00:00Z"/>
                    </iq>`,
                );

                const result = await promise;
                expect(result).toEqual({
                    scheduled_id: 'k7',
                    message_id,
                    at: '2026-11-27T21:00:00.000Z',
                });

                const record = _converse.state.scheduled_messages.get(message_id);
                expect(record.get('scheduled_id')).toBe('k7');
                expect(record.get('jid')).toBe(CONTACT);
                expect(record.get('body')).toBe('Até logo!');
                expect(record.get('encrypted')).toBe(false);
                expect(changed).toHaveBeenCalledWith({ jid: CONTACT });
                expect(chat.messages.length).toBe(0);
            }),
        );

        it(
            'keeps what plugins add to the message stanza, such as OMEMO encryption',
            init(async function (_converse) {
                const { api } = _converse;
                const chat = await openContactChat(_converse);
                api.listen.on('createMessageStanza', (c, data) => {
                    data.stanza
                        .cnode(stx`<encrypted xmlns="urn:xmpp:omemo:2"><payload>AAAA</payload></encrypted>`)
                        .root();
                    data.stanza.cnode(stx`<store xmlns="urn:xmpp:hints"/>`).root();
                    data.stanza
                        .cnode(stx`<encryption xmlns="urn:xmpp:eme:0" namespace="urn:xmpp:omemo:2"/>`)
                        .root();
                    return data;
                });

                const conn = api.connection.get();
                const promise = api.schedule.create(chat, 'Cifrada', new Date(Date.now() + 60000));
                const iq = await u.waitUntil(() =>
                    conn.IQ_stanzas
                        .filter(
                            (s) =>
                                s.querySelector('schedule forwarded > message > body')?.textContent === 'Cifrada',
                        )
                        .pop(),
                );

                // The IQ carries the stanza that was actually built, with the
                // children a plugin appended through `cnode`. Interpolating the
                // Stanza straight into `stx` would re-serialise its template and
                // drop them — an encrypted message would go out as the fallback
                // `<body>` alone.
                const message_el = iq.querySelector('forwarded > message');
                expect(message_el.querySelector('body').textContent).toBe('Cifrada');
                expect(message_el.querySelector('encrypted').namespaceURI).toBe('urn:xmpp:omemo:2');
                expect(message_el.querySelector('store').namespaceURI).toBe(Strophe.NS.HINTS);
                expect(message_el.querySelector('encryption').namespaceURI).toBe('urn:xmpp:eme:0');

                receive(
                    _converse,
                    stx`
                    <iq type="result" id="${iq.getAttribute('id')}" xmlns="jabber:client">
                        <scheduled xmlns="${SCHEDULE_NS}" id="k8" at="2026-11-27T21:00:00Z"/>
                    </iq>`,
                );
                await promise;
            }),
        );

        it(
            'reports a server bad-request',
            init(async function (_converse) {
                const chat = await openContactChat(_converse);
                const promise = _converse.api.schedule.create(chat, 'Oi', '2026-11-27T21:00:00Z');
                const iq = await waitForIQ(_converse, `schedule[xmlns="${SCHEDULE_NS}"]`);
                receiveIQError(_converse, iq, 'bad-request');

                const error = await promise.then(
                    () => null,
                    (e) => e,
                );
                expect(error).toBeInstanceOf(errors.CodedError);
                expect(error.code).toBe('bad-request');
            }),
        );

        it(
            'reports a server without the feature as not-supported',
            init(async function (_converse) {
                const chat = await openContactChat(_converse);
                const promise = _converse.api.schedule.create(chat, 'Oi', '2026-11-27T21:00:00Z');
                const iq = await waitForIQ(_converse, `schedule[xmlns="${SCHEDULE_NS}"]`);
                receiveIQError(_converse, iq, 'feature-not-implemented');

                const error = await promise.then(
                    () => null,
                    (e) => e,
                );
                expect(error).toBeInstanceOf(errors.CodedError);
                expect(error.code).toBe('not-supported');
            }),
        );

        it(
            'reports a time the server does not accept as bad-time',
            init(async function (_converse) {
                const chat = await openContactChat(_converse);
                const promise = _converse.api.schedule.create(chat, 'Oi', '2026-11-27T21:00:00Z');
                const iq = await waitForIQ(_converse, `schedule[xmlns="${SCHEDULE_NS}"]`);
                receiveIQError(_converse, iq, 'not-acceptable');

                const error = await promise.then(
                    () => null,
                    (e) => e,
                );
                expect(error).toBeInstanceOf(errors.CodedError);
                expect(error.code).toBe('bad-time');
            }),
        );

        it(
            'reports the limit of pending messages as limit-reached',
            init(async function (_converse) {
                const chat = await openContactChat(_converse);
                const promise = _converse.api.schedule.create(chat, 'Oi', '2026-11-27T21:00:00Z');
                const iq = await waitForIQ(_converse, `schedule[xmlns="${SCHEDULE_NS}"]`);
                receiveIQError(_converse, iq, 'resource-constraint', 'wait');

                const error = await promise.then(
                    () => null,
                    (e) => e,
                );
                expect(error).toBeInstanceOf(errors.CodedError);
                expect(error.code).toBe('limit-reached');
            }),
        );

        it(
            'reports no-connection without a session',
            init(async function (_converse) {
                await _converse.api.user.logout();

                const error = await _converse.api.schedule
                    .create({ get: () => 'chatbox' }, 'Oi', '2026-11-27T21:00:00Z')
                    .catch((e) => e);
                expect(error.code).toBe('no-connection');
            }),
        );

        it(
            'refuses invalid input before sending anything',
            init(async function (_converse) {
                const { api } = _converse;
                const chat = await openContactChat(_converse);

                const no_text = await api.schedule.create(chat, '  ', '2026-11-27T21:00:00Z').catch((e) => e);
                expect(no_text.code).toBe('bad-request');

                const no_time = await api.schedule.create(chat, 'Oi', 'not a date').catch((e) => e);
                expect(no_time.code).toBe('bad-time');

                const wrong_chat = await api.schedule
                    .create({ get: () => 'chatroom' }, 'Oi', '2026-11-27T21:00:00Z')
                    .catch((e) => e);
                expect(wrong_chat.code).toBe('bad-request');
            }),
        );
    });

    describe('api.schedule.get', function () {
        it(
            'joins the server list with the texts kept by this device',
            init(async function (_converse) {
                const { api } = _converse;
                await storeRecord(_converse);

                const promise = api.schedule.get(CONTACT);
                const iq = await waitForIQ(_converse, `list[xmlns="${SCHEDULE_NS}"]`);
                expect(iq).toEqualStanza(stx`
                    <iq type="get" id="${iq.getAttribute('id')}" xmlns="jabber:client">
                        <list xmlns="${SCHEDULE_NS}" with="${CONTACT}"/>
                    </iq>`);

                receive(
                    _converse,
                    stx`
                    <iq type="result" id="${iq.getAttribute('id')}" xmlns="jabber:client">
                        <list xmlns="${SCHEDULE_NS}">
                            <item id="k1"
                                  at="2026-11-27T21:00:00Z"
                                  to="${CONTACT}"
                                  message-id="scheduled-1"
                                  created="2026-11-27T20:00:00Z"/>
                            <item id="k2"
                                  at="2026-11-28T09:00:00Z"
                                  to="${CONTACT}"
                                  message-id="scheduled-2"
                                  created="2026-11-27T20:05:00Z"/>
                        </list>
                    </iq>`,
                );

                expect(await promise).toEqual([
                    {
                        scheduled_id: 'k1',
                        at: '2026-11-27T21:00:00.000Z',
                        to: CONTACT,
                        message_id: 'scheduled-1',
                        created: '2026-11-27T20:00:00.000Z',
                        body: 'Até logo!',
                        encrypted: false,
                        local: true,
                    },
                    {
                        scheduled_id: 'k2',
                        at: '2026-11-28T09:00:00.000Z',
                        to: CONTACT,
                        message_id: 'scheduled-2',
                        created: '2026-11-27T20:05:00.000Z',
                        local: false,
                    },
                ]);
            }),
        );
    });

    describe('api.schedule.cancel', function () {
        it(
            'cancels it on the server, drops the local text and notifies listeners',
            init(async function (_converse) {
                const { api } = _converse;
                const record = await storeRecord(_converse);
                const changed = vi.fn();
                api.listen.on('scheduledMessagesChanged', changed);

                const promise = api.schedule.cancel('k1');
                const iq = await waitForIQ(_converse, `cancel[xmlns="${SCHEDULE_NS}"]`);
                expect(iq).toEqualStanza(stx`
                    <iq type="set" id="${iq.getAttribute('id')}" xmlns="jabber:client">
                        <cancel xmlns="${SCHEDULE_NS}" id="k1"/>
                    </iq>`);

                receive(_converse, stx`<iq type="result" id="${iq.getAttribute('id')}" xmlns="jabber:client"/>`);
                await promise;

                expect(_converse.state.scheduled_messages.get(record.id)).toBeUndefined();
                expect(changed).toHaveBeenCalledWith({ jid: CONTACT });
            }),
        );

        it(
            'reports a message that was already sent as already-sent',
            init(async function (_converse) {
                const { api } = _converse;
                const promise = api.schedule.cancel('k1');
                const iq = await waitForIQ(_converse, `cancel[xmlns="${SCHEDULE_NS}"]`);
                receiveIQError(_converse, iq, 'item-not-found', 'cancel');

                const error = await promise.then(
                    () => null,
                    (e) => e,
                );
                expect(error).toBeInstanceOf(errors.CodedError);
                expect(error.code).toBe('already-sent');
            }),
        );
    });

    describe('The echo of a delivered scheduled message', function () {
        it(
            'shows a carbon <sent> with the kept text and the scheduled time',
            init(async function (_converse) {
                const chat = await openContactChat(_converse);
                await storeRecord(_converse);
                const changed = vi.fn();
                _converse.api.listen.on('scheduledMessagesChanged', changed);

                receive(_converse, carbonSent(_converse, { id: 'scheduled-1', body: 'Até logo!' }));
                await u.waitUntil(() => chat.messages.length === 1);

                const message = chat.messages.at(0);
                expect(message.get('body')).toBe('Até logo!');
                expect(message.getMessageText()).toBe('Até logo!');
                expect(message.get('time')).toBe('2026-11-27T21:00:00.000Z');
                expect(message.get('sender')).toBe('me');
                expect(message.get('error_condition')).toBeUndefined();
                expect(message.get('is_error')).toBeFalsy();
                expect(_converse.state.scheduled_messages.get('scheduled-1')).toBeUndefined();
                expect(changed).toHaveBeenCalledWith({ jid: CONTACT });
            }),
        );

        it(
            'shows a MAM result with the kept text, without duplicating the carbon',
            init(async function (_converse) {
                const chat = await openContactChat(_converse);
                await storeRecord(_converse);

                receive(_converse, carbonSent(_converse, { id: 'scheduled-1', body: 'Até logo!' }));
                await u.waitUntil(() => chat.messages.length === 1);

                await _converse.exports.handleMessageStanza(
                    mamResult(_converse, { id: 'scheduled-1', body: 'Até logo!' }),
                );
                await chat.msg_chain;

                expect(chat.messages.length).toBe(1);
                const message = chat.messages.at(0);
                expect(message.getMessageText()).toBe('Até logo!');
                expect(message.get('time')).toBe('2026-11-27T21:00:00.000Z');
                expect(message.get('is_archived')).toBe(true);
            }),
        );

        it(
            'shows an OMEMO echo with the kept text instead of an undecryptable error',
            init(async function (_converse) {
                const chat = await openContactChat(_converse);
                await storeRecord(_converse, { encrypted: true, body: 'Segredo agendado' });
                vi.spyOn(_converse.api.omemo, 'getDeviceID').mockResolvedValue('999');

                receive(
                    _converse,
                    carbonSent(_converse, {
                        id: 'scheduled-1',
                        body: 'This is an OMEMO encrypted message which your client doesn’t seem to support.',
                        encrypted: true,
                    }),
                );
                await u.waitUntil(() => chat.messages.length === 1);

                const message = chat.messages.at(0);
                expect(message.get('is_encrypted')).toBe(true);
                expect(message.get('plaintext')).toBe('Segredo agendado');
                expect(message.getMessageText()).toBe('Segredo agendado');
                expect(message.get('error_condition')).toBeUndefined();
                expect(message.get('is_error')).toBeFalsy();
                expect(message.get('type')).toBe('chat');
                expect(message.get('time')).toBe('2026-11-27T21:00:00.000Z');
                expect(chat.get('omemo_undecryptable')).toBeUndefined();
                expect(_converse.state.scheduled_messages.get('scheduled-1')).toBeUndefined();

                // The archive copy arrives after the carbon, now without a local
                // record. It must not be shown again, nor replace the text.
                await _converse.exports.handleMessageStanza(
                    mamResult(_converse, {
                        id: 'scheduled-1',
                        body: 'This is an OMEMO encrypted message which your client doesn’t seem to support.',
                        encrypted: true,
                    }),
                );
                await chat.msg_chain;
                expect(chat.messages.length).toBe(1);
                expect(chat.messages.at(0).getMessageText()).toBe('Segredo agendado');
                expect(chat.get('omemo_undecryptable')).toBeUndefined();
            }),
        );

        it(
            'leaves a message scheduled on another device untouched',
            init(async function (_converse) {
                const chat = await openContactChat(_converse);
                await storeRecord(_converse, { message_id: 'scheduled-1' });

                receive(_converse, carbonSent(_converse, { id: 'another-device', body: 'Oi de outro aparelho' }));
                await u.waitUntil(() => chat.messages.length === 1);

                const message = chat.messages.at(0);
                expect(message.get('body')).toBe('Oi de outro aparelho');
                expect(message.getMessageText()).toBe('Oi de outro aparelho');
                expect(message.get('is_encrypted')).toBeFalsy();
                expect(message.get('time')).not.toBe('2026-11-27T21:00:00.000Z');
                expect(_converse.state.scheduled_messages.get('scheduled-1')).toBeDefined();
            }),
        );
    });
});
