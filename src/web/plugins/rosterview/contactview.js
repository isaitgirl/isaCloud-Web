import { _converse, api, log } from '@converse/headless';
import { ObservableElement } from 'shared/components/observable.js';
import tplRequestingContact from './templates/requesting_contact.js';
import tplRosterItem from './templates/roster_item.js';
import tplUnsavedContact from './templates/unsaved_contact.js';
import { __ } from 'i18n';
import { unarchiveConversation } from 'shared/chat/archive.js';
import { blockContact, declineContactRequest, removeContact } from './utils.js';

export default class RosterContactView extends ObservableElement {
    /**
     * @typedef {import('shared/components/types').ObservableProperty} ObservableProperty
     */

    constructor() {
        super();
        this.model = null;
        /** Whether this contact advertises a XEP-0472 social feed (resolved async). */
        this.can_follow = false;
        this.observable = /** @type {ObservableProperty} */ ('once');
    }

    static get properties() {
        return {
            ...super.properties,
            model: { type: Object },
        };
    }

    initialize() {
        this.listenTo(this.model, 'change', () => this.requestUpdate());
        this.listenTo(this.model, 'highlight', () => this.requestUpdate());
        this.listenTo(this.model, 'vcard:add', () => this.requestUpdate());
        this.listenTo(this.model, 'vcard:change', () => this.requestUpdate());
        this.listenTo(this.model, 'presence:change', () => this.requestUpdate());
        this.watchChatbox();
        this.updateFollowable();
    }

    /**
     * The archive state lives on the chatbox rather than on the contact, so the
     * menu follows the chatbox and "Unarchive" appears and disappears with it.
     * The chatbox may not exist yet when the contact row is first rendered.
     */
    watchChatbox() {
        const { chatboxes } = _converse.state;
        const jid = this.model.get('jid');
        const chatbox = chatboxes?.get(jid);
        if (chatbox) {
            this.listenTo(chatbox, 'change:archived', () => this.requestUpdate());
        } else if (chatboxes) {
            this.listenTo(chatboxes, 'add', (model) => model.get('jid') === jid && this.watchChatbox());
        }
    }

    /**
     * Resolve (asynchronously, via cached disco/caps) whether this contact has a
     * social feed that can be followed, then re-render so the Follow toggle
     * appears once known.
     */
    async updateFollowable() {
        const jid = this.model?.get('jid');
        if (!jid || !api.microblog) return;
        try {
            const can_follow = await api.microblog.canFollow(jid);
            if (can_follow !== this.can_follow) {
                this.can_follow = can_follow;
                this.requestUpdate();
            }
        } catch (e) {
            log.error(e);
        }
    }

    /**
     * Follow or unfollow this contact's social feed (XEP-0277/0472 over
     * XEP-0330), toggling on the current follow state.
     * @param {MouseEvent} ev
     */
    async toggleFollow(ev) {
        ev?.preventDefault?.();
        const jid = this.model.get('jid');
        if (api.microblog.isFollowing(jid)) {
            await api.microblog.unfollow(jid);
        } else {
            await api.microblog.follow(jid);
        }
        this.requestUpdate();
    }

    render() {
        if (this.model instanceof _converse.exports.RosterContact) {
            if (this.model.get('requesting') === true) {
                return tplRequestingContact(this);
            } else if (!this.model.get('subscription')) {
                return tplUnsavedContact(this);
            }
        }
        return tplRosterItem(this);
    }

    /**
     * @param {MouseEvent} ev
     */
    openChat(ev) {
        ev?.preventDefault?.();
        api.trigger('openConversation', { view: 'chat', jid: this.model.get('jid') });
    }

    /**
     * Brings this contact's archived conversation back to the recent list.
     * The chatbox is where the archive state lives; a contact who was never
     * talked to has none.
     * @param {MouseEvent} ev
     */
    async unarchiveChat(ev) {
        ev?.preventDefault?.();
        const chatbox = _converse.state.chatboxes?.get(this.model.get('jid'));
        if (!chatbox) return;
        const confirmed = await api.confirm(__('Confirm'), __('Unarchive this conversation?'));
        if (!confirmed) return;
        unarchiveConversation(chatbox);
        this.requestUpdate();
    }

    /**
     * @param {MouseEvent} ev
     */
    addContact(ev) {
        ev?.preventDefault?.();
        api.modal.show('converse-add-contact-modal', { contact: this.model }, ev);
    }

    /**
     * @param {MouseEvent} ev
     */
    async removeContact(ev) {
        ev?.preventDefault?.();
        await removeContact(this.model, true);
    }

    /**
     * @param {MouseEvent} ev
     */
    async showUserDetailsModal(ev) {
        ev?.preventDefault?.();
        ev.preventDefault();
        if (this.model instanceof _converse.exports.Profile) {
            api.modal.show('converse-profile-modal', { model: this.model }, ev);
        } else {
            api.modal.show('converse-user-details-modal', { model: this.model }, ev);
        }
    }

    /**
     * @param {MouseEvent} ev
     */
    async blockContact(ev) {
        ev?.preventDefault?.();
        await blockContact(this.model);
    }

    /**
     * @param {MouseEvent} ev
     */
    async acceptRequest(ev) {
        ev?.preventDefault?.();
        api.modal.show('converse-accept-contact-request-modal', { contact: this.model }, ev);
    }

    /**
     * @param {MouseEvent} ev
     */
    async declineRequest(ev) {
        ev?.preventDefault?.();
        declineContactRequest(this.model);
    }
}

api.elements.define('converse-roster-contact', RosterContactView);
