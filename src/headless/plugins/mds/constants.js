/**
 * XEP-0490: Message Displayed Synchronization - Constants
 * @copyright The Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */

// PEP node holding one item per conversation, keyed by the conversation JID.
export const MDS_NODE = 'urn:xmpp:mds:displayed:0';

// `+notify` so other resources of the same account receive our PEP updates.
export const MDS_FEATURE = `${MDS_NODE}+notify`;

// How long to coalesce displayed-state updates per conversation before
// publishing, so scrolling through a batch of messages results in one publish.
export const MDS_DEBOUNCE_MILLIS = 500;

// The catch-up query shouldn't hold up `connected`/`reconnected` for long.
export const MDS_CATCHUP_TIMEOUT = 10_000;
