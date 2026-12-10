import converse from '../../../dist/converse-headless.js';
import mock from '../../../tests/mock.js';

const { Strophe, stx, u } = converse.env;

describe('A received chat marker', function () {
    it(
        'records the marker on the message it refers to',
        mock.initConverse(converse, ['rosterInitialized', 'chatBoxesInitialized'], {}, async (_converse) => {
            const { api } = _converse;
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const chat = _converse.chatboxes.get(contact_jid);

            const message = await chat.sendMessage({ body: 'Hello' });
            const msgid = message.get('msgid');
            expect(message.get('marker_displayed')).toBeUndefined();

            // The contact's other resource says it displayed our message.
            const stanza = stx`
                <message xmlns="jabber:client"
                         from="${contact_jid}/phone"
                         to="${_converse.session.get('bare_jid')}">
                    <displayed xmlns="${Strophe.NS.MARKERS}" id="${msgid}"/>
                </message>`;
            api.connection.get()._dataRecv(mock.createRequest(_converse, stanza));

            await u.waitUntil(() => message.get('marker_displayed'));
            // The marker is stored under its own name, not as a generic field.
            expect(message.get('field_name')).toBeUndefined();
            expect(chat.messages.findWhere({ msgid })).toBe(message);
            // The marker isn't stored as a chat message of its own.
            expect(chat.messages.findWhere({ is_marker: true })).toBeUndefined();
        }),
    );
});
