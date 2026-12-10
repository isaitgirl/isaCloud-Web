import converse from '../../../dist/converse-headless.js';
import mock from '../../../tests/mock.js';

const { stx, u } = converse.env;

// isaCloud: a reconnection that doesn't resume the stream clears the cached
// presences, which destroys the models the chatboxes were holding.
describe('A chatbox presence after a reconnection', function () {
    it(
        'is repointed at the presences collection, without listening twice',
        mock.initConverse(converse, ['rosterInitialized', 'chatBoxesInitialized'], {}, async (_converse) => {
            const { api } = _converse;
            await mock.waitForRoster(_converse, 'current', 1);
            const contact_jid = mock.cur_names[0].replace(/ /g, '.').toLowerCase() + '@montague.lit';
            await mock.openChatBoxFor(_converse, contact_jid);
            const chat = _converse.chatboxes.get(contact_jid);
            await u.waitUntil(() => chat.presence);

            const presences = _converse.state.presences;
            const cached = chat.presence;
            expect(cached.collection).toBe(presences);

            // Registered before the reconnect, so that it's the one the
            // reattached presence will call.
            const on_presence_changed = vi.spyOn(chat, 'onPresenceChanged');

            vi.spyOn(api.connection.get(), 'hasResumed').mockReturnValue(false);
            const initialized = new Promise((resolve) => api.listen.once('presencesInitialized', resolve));
            await api.trigger('reconnected');
            await initialized;

            // The listener starts the reattach synchronously but it finishes
            // after awaiting the presences, so give it that turn.
            await u.waitUntil(() => chat.presence.collection === presences);
            expect(chat.presence).not.toBe(cached);
            expect(presences.get(contact_jid)).toBe(chat.presence);
            expect(chat.presence.get('jid')).toBe(contact_jid);

            // Setting it again keeps the same model and the single listener.
            await chat.setPresence(contact_jid);
            await chat.setPresence(contact_jid);

            const stanza = stx`
                <presence xmlns="jabber:client" to="romeo@montague.lit/orchard" from="${contact_jid}/phone">
                    <show>dnd</show>
                </presence>`;
            api.connection.get()._dataRecv(mock.createRequest(_converse, stanza));

            await u.waitUntil(() => chat.presence.getStatus() === 'dnd');
            expect(on_presence_changed).toHaveBeenCalledTimes(1);
            const info_messages = () => chat.messages.filter((m) => m.get('type') === 'info');
            await u.waitUntil(() => info_messages().length === 1);
            expect(info_messages().length).toBe(1);
        }),
    );
});
