/**
 * @description
 *  The conversation list shown in the sidebar of the Chat app. It mixes 1:1
 *  chats and groupchats, most recent activity first.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { _converse, api, Model, u } from '@converse/headless';
import { __ } from 'i18n';
import { CHANGELOG_EVENT, changelog_state } from 'plugins/isacloud-changelog/state.js';
import { archiveConversation, isArchived, unarchiveConversation } from 'shared/chat/archive.js';
import { CustomElement } from 'shared/components/element.js';
import tplRecentList from './templates/recent-list.js';
import { isComposing } from 'utils/keyboard.js';
import { searchNames } from './search/contacts.js';
import { jumpToMessage } from './search/jump.js';
import { searchMessages } from './search/messages.js';
import { MIN_MESSAGE_LENGTH } from './search/utils.js';
import {
    computePreview,
    getConversationKind,
    getConversations,
    getLastActivity,
    getLastDisplayableMessage,
    hasConversationContent,
    hasRevivingActivity,
    isConversation,
    isPinned,
    matchesFilter,
} from './utils.js';

/**
 * Orders conversations by display name, falling back to the JID so that
 * conversations with the same name keep a stable order.
 * @param {import('@converse/headless').Model} a
 * @param {import('@converse/headless').Model} b
 */
function compareNames(a, b) {
    const name_a = a.getDisplayName().toLowerCase();
    const name_b = b.getDisplayName().toLowerCase();
    if (name_a !== name_b) return name_a < name_b ? -1 : 1;
    return a.get('jid') < b.get('jid') ? -1 : a.get('jid') > b.get('jid') ? 1 : 0;
}

/**
 * One entry of the conversation list.
 * @typedef {Object} RecentItem
 * @property {import('@converse/headless').Model} model
 * @property {string} kind
 * @property {number} activity
 * @property {number} pinned_order The pin position, 0 when not pinned.
 */

/**
 * Pinned conversations come first, in the order they were pinned, so the
 * first pin stays on top. The rest follow by most recent activity.
 * @param {RecentItem} a
 * @param {RecentItem} b
 */
function compareItems(a, b) {
    if (a.pinned_order && b.pinned_order) {
        return a.pinned_order - b.pinned_order || compareNames(a.model, b.model);
    }
    if (a.pinned_order) return -1;
    if (b.pinned_order) return 1;
    return b.activity - a.activity || compareNames(a.model, b.model);
}

/**
 * @typedef {Object} RecentListAttrs
 * @property {string} [id]
 * @property {'recent'|'contacts'} view
 * @property {string} filter
 */

/**
 * Persisted per user: which view is shown and which filter is active.
 * @extends {Model<RecentListAttrs>}
 */
class RecentListModel extends Model {
    /** @returns {RecentListAttrs} */
    defaults() {
        return { view: 'recent', filter: 'all' };
    }
}

export class RecentList extends CustomElement {
    static get properties() {
        return {
            renderContacts: { attribute: false },
            // Search state is transient: it starts empty on every load and is
            // never saved on the model, unlike the view and the filters.
            search_active: { type: Boolean, state: true },
            search_scope: { state: true },
            search_query: { state: true },
            search_contact_results: { state: true },
            search_message_results: { state: true },
            search_selected: { state: true },
            search_loading: { state: true },
        };
    }

    constructor() {
        super();
        this.search_active = false;
        this.search_scope = 'contacts';
        this.search_query = '';
        this.search_contact_results = [];
        this.search_message_results = [];
        this.search_selected = 0;
        this.search_loading = false;
        this.search_run_id = 0;
        this.search_pointer_down = false;
    }

    initialize() {
        const bare_jid = _converse.session.get('bare_jid');
        const id = `converse.recent-list-${bare_jid}`;
        this.model = new RecentListModel({ id });
        u.initStorage(this.model, id);
        this.model.fetch();

        this.watched = new WeakSet();
        this.scheduleRefresh = u.debounce(() => this.refresh(), 50);
        this.debouncedSearchMessages = u.debounce(() => this.runMessageSearch(), 150);
        this.addEventListeners();

        // The changelog row lives in this list but its state is kept by the
        // isacloud-changelog plugin, outside the chatboxes collection.
        this.onChangelogChange = () => this.requestUpdate();
        changelog_state.addEventListener(CHANGELOG_EVENT, this.onChangelogChange);

        this.requestUpdate();
    }

    disconnectedCallback() {
        // A pending debounced search must not update a list that is gone.
        this.search_active = false;
        this.search_run_id += 1;
        if (this.onChangelogChange) {
            changelog_state.removeEventListener(CHANGELOG_EVENT, this.onChangelogChange);
        }
        super.disconnectedCallback();
    }

    addEventListeners() {
        const { chatboxes, roster } = _converse.state;
        this.listenTo(chatboxes, 'add remove destroy change vcard:add vcard:change', this.scheduleRefresh);
        if (roster) this.listenTo(roster, 'add remove change', this.scheduleRefresh);
        this.listenTo(this.model, 'change', () => this.requestUpdate());
        this.listenTo(_converse, 'bookmarksInitialized', this.onBookmarksInitialized);
        chatboxes.forEach((model) => this.watchConversation(model));
        this.listenTo(chatboxes, 'add', (model) => this.watchConversation(model));
        // Bookmarks may have been initialized before this view was created.
        this.onBookmarksInitialized(_converse.state.bookmarks);
    }

    /**
     * The name search reads bookmarks, which are fetched after the chatboxes
     * and can arrive after this list is mounted.
     * @param {import('@converse/headless').Bookmarks} [bookmarks]
     */
    onBookmarksInitialized(bookmarks) {
        if (!bookmarks) return;
        this.stopListening(bookmarks, 'add remove change', this.onBookmarksChanged);
        this.listenTo(bookmarks, 'add remove change', this.onBookmarksChanged);
        this.scheduleRefresh();
    }

    onBookmarksChanged() {
        this.scheduleRefresh();
    }

    /**
     * Re-renders (and caches the summaries) when a conversation's messages or
     * room features change.
     * @param {import('@converse/headless').Model} model
     */
    async watchConversation(model) {
        if (!isConversation(model) || this.watched.has(model)) return;
        this.watched.add(model);
        await model.initialized;
        if (model.messages) this.listenTo(model.messages, 'add change remove', this.scheduleRefresh);
        if (model.features) this.listenTo(model.features, 'change', this.scheduleRefresh);
        // A room with an empty archive disappears once its history is known to
        // be settled; a room with history appears when its messages arrive.
        if (model.session) this.listenTo(model.session, 'change:mam_initialized', this.scheduleRefresh);
        this.scheduleRefresh();
    }

    refresh() {
        const conversations = getConversations();
        // An archived conversation comes back once qualified activity arrives:
        // a new message in a 1:1 chat or a mention in a group/channel. Messages
        // trigger a refresh, so this also reconciles after a reload, when the
        // history is loaded from MAM.
        conversations
            .filter((model) => isArchived(model) && hasRevivingActivity(model))
            .forEach((model) => unarchiveConversation(model));
        conversations.forEach((model) => this.cacheSummary(model));
        if (this.search_active && this.search_scope === 'contacts') {
            this.search_contact_results = searchNames(this.search_query);
            if (this.search_selected >= this.search_contact_results.length) {
                this.search_selected = this.search_contact_results.length - 1;
            }
        }
        this.requestUpdate();
    }

    /**
     * Saves the last activity and preview on the model, only when they changed,
     * so the order survives a reload before the messages are fetched.
     * @param {import('@converse/headless').Model} model
     */
    cacheSummary(model) {
        const message = getLastDisplayableMessage(model);
        if (!message) return;
        const recent_activity = getLastActivity(model);
        const recent_preview = computePreview(model, message);
        if (
            recent_activity !== model.get('recent_activity') ||
            JSON.stringify(recent_preview) !== JSON.stringify(model.get('recent_preview'))
        ) {
            u.safeSave(model, { recent_activity, recent_preview });
        }
    }

    render() {
        return tplRecentList(this);
    }

    /**
     * The conversations shown in the list: those with something to show, plus
     * any pinned conversation (an explicit pin keeps it visible), matching the
     * active filter. Pinned conversations first, in the order they were
     * pinned, then the rest by most recent activity.
     * @returns {RecentItem[]}
     */
    getItems() {
        const filter = this.model.get('filter');
        const show_archived = filter === 'archived';
        return getConversations()
            .filter((model) => (show_archived ? isArchived(model) : !isArchived(model)))
            .filter((model) => isPinned(model) || hasConversationContent(model))
            .filter((model) => matchesFilter(model, filter))
            .map((model) => ({
                model,
                kind: getConversationKind(model),
                activity: getLastActivity(model),
                pinned_order: isPinned(model) ? Number(model.get('pinned_order')) : 0,
            }))
            .sort(compareItems);
    }

    /** Focuses the search field, bringing the recent view back if needed. */
    async focusSearch() {
        if (this.model.get('view') !== 'recent') this.model.save({ view: 'recent' });
        this.search_active = true;
        this.search_selected = 0;
        this.updateSearchResults();
        this.requestUpdate();
        await this.updateComplete;
        /** @type {HTMLInputElement|null} */ (this.querySelector('.recent-search__input'))?.focus();
    }

    /** Turns search mode on when the field gets focus. */
    onSearchFocus() {
        if (this.search_active) return;
        this.search_active = true;
        this.search_selected = 0;
        this.updateSearchResults();
    }

    /** @param {Event} ev */
    onSearchInput(ev) {
        // The field stays in the DOM when search is closed. A keystroke in it
        // must not leave text that looks like a search which isn't running.
        if (!this.search_active) return;
        this.search_query = /** @type {HTMLInputElement} */ (ev.target).value;
        this.search_selected = 0;
        this.updateSearchResults();
    }

    /** Refreshes whichever scope is active, without changing the typed query. */
    updateSearchResults() {
        if (this.search_scope === 'contacts') {
            this.search_contact_results = searchNames(this.search_query);
            this.search_selected = this.search_contact_results.length ? 0 : -1;
            this.requestUpdate();
        } else {
            this.scheduleMessageSearch();
        }
    }

    /**
     * Switches the search scope. Clicking a chip (or another programmatic
     * selection) puts focus back in the field so the user can keep typing,
     * while the arrow keys pass `focus: 'chip'` to stay on the chip.
     * @param {string} scope
     * @param {{ focus?: 'input'|'chip' }} [options]
     */
    setSearchScope(scope, options = {}) {
        if (scope === this.search_scope) {
            // Enter/Space on the already active chip should still return the
            // user to the field, as a click does.
            if (options.focus !== 'chip') this.focusSearchControl('input');
            return;
        }
        this.search_scope = scope;
        this.search_selected = 0;
        this.search_message_results = [];
        this.search_loading = false;
        this.search_run_id += 1;
        this.updateSearchResults();
        this.focusSearchControl(options.focus === 'chip' ? 'chip' : 'input');
    }

    /**
     * Focuses the search field, the active scope chip or the results list once
     * the re-render caused by a scope change has landed. With no results, the
     * reverse direction falls back to the last chip, so Shift+Tab still stays
     * inside the search.
     * @param {'input'|'chip'|'results'} target
     */
    async focusSearchControl(target) {
        await this.updateComplete;
        let selector = '.recent-search__input';
        if (target === 'chip') selector = `.recent-search__scope[data-scope="${this.search_scope}"]`;
        if (target === 'results') {
            selector = this.search_scope === 'messages' ? '#recent-search-messages' : '#recent-search-contacts';
        }
        /** @type {HTMLElement|null} */ (this.querySelector(selector))?.focus();
        if (target === 'results' && !this.querySelector(selector)) {
            /** @type {HTMLElement|null} */ (
                this.querySelector('.recent-search__scope[data-scope="messages"]')
            )?.focus();
        }
    }

    /**
     * ArrowLeft/ArrowRight switch between the scope chips, wrapping around,
     * and keep focus on the newly active chip. The caret in the field is not
     * involved because the event happens on the chip.
     * @param {KeyboardEvent} ev
     */
    onSearchScopeKeyDown(ev) {
        if (isComposing(ev)) return;
        if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
        ev.preventDefault();
        ev.stopPropagation();
        const scopes = ['contacts', 'messages'];
        const step = ev.key === 'ArrowRight' ? 1 : -1;
        const index = scopes.indexOf(this.search_scope);
        const next = scopes[(index + step + scopes.length) % scopes.length];
        this.setSearchScope(next, { focus: 'chip' });
    }

    /** Debounces the message search, and clears it below the minimum length. */
    scheduleMessageSearch() {
        const query = this.search_query.trim();
        if (query.length < MIN_MESSAGE_LENGTH) {
            this.search_run_id += 1;
            this.search_loading = false;
            this.search_message_results = [];
            this.search_selected = -1;
            this.requestUpdate();
            return;
        }
        // Show the loading state during the debounce too, and never leave the
        // previous query's results clickable under the new one.
        this.search_loading = true;
        this.search_message_results = [];
        this.search_selected = -1;
        this.requestUpdate();
        this.debouncedSearchMessages?.();
    }

    /** Runs the local message search, discarding stale answers. */
    async runMessageSearch() {
        if (!this.isConnected || !this.search_active || this.search_scope !== 'messages') return;
        const query = this.search_query;
        if (query.trim().length < MIN_MESSAGE_LENGTH) return;

        const run_id = ++this.search_run_id;
        this.search_loading = true;
        this.search_message_results = [];
        this.search_selected = -1;
        this.requestUpdate();

        const results = await searchMessages(query).catch(() => []);
        if (
            run_id !== this.search_run_id ||
            !this.search_active ||
            this.search_scope !== 'messages' ||
            this.search_query !== query
        ) {
            return;
        }
        this.search_message_results = results;
        this.search_selected = results.length ? 0 : -1;
        this.search_loading = false;
        this.requestUpdate();
    }

    /** Closes search and restores the normal conversation list. */
    closeSearch() {
        this.search_run_id += 1;
        this.search_active = false;
        this.search_scope = 'contacts';
        this.search_query = '';
        this.search_contact_results = [];
        this.search_message_results = [];
        this.search_selected = -1;
        this.search_loading = false;
        this.search_pointer_down = false;
        // Otherwise a subsequent keystroke would edit text that isn't being
        // searched (the field stays in the DOM after search closes).
        /** @type {HTMLInputElement|null} */ (this.querySelector('.recent-search__input'))?.blur();
        this.requestUpdate();
    }

    /** Clears the typed text but keeps search mode open. */
    clearSearch() {
        this.search_query = '';
        this.search_selected = -1;
        this.search_message_results = [];
        this.search_loading = false;
        this.search_run_id += 1;
        this.updateSearchResults();
        /** @type {HTMLInputElement|null} */ (this.querySelector('.recent-search__input'))?.focus();
    }

    /** @returns {any[]} */
    getActiveResults() {
        return this.search_scope === 'messages' ? this.search_message_results : this.search_contact_results;
    }

    /** @param {KeyboardEvent} ev */
    onSearchKeyDown(ev) {
        if (isComposing(ev)) return;

        // Reverse the forward cycle: field -> chips -> results -> field.
        // Shift+Tab from the field goes to the last stop inside the search.
        if (this.search_active && ev.key === 'Tab' && ev.shiftKey) {
            ev.preventDefault();
            ev.stopPropagation();
            this.focusSearchControl('results');
            return;
        }

        if (ev.key === 'Escape') {
            ev.preventDefault();
            ev.stopPropagation();
            this.closeSearch();
            return;
        }

        const results = this.getActiveResults();
        if (!results.length) return;

        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
            ev.preventDefault();
            const step = ev.key === 'ArrowDown' ? 1 : -1;
            const count = results.length;
            if (this.search_selected < 0) {
                this.search_selected = step > 0 ? 0 : count - 1;
            } else {
                this.search_selected = (this.search_selected + step + count) % count;
            }
            this.requestUpdate();
            this.updateComplete.then(() => {
                /** @type {HTMLElement|null} */ (this.querySelector('.recent-search__selected'))?.scrollIntoView?.({
                    block: 'nearest',
                });
            });
        } else if (ev.key === 'Enter') {
            const result = results[this.search_selected];
            if (!result) return;
            ev.preventDefault();
            if (this.search_scope === 'messages') {
                this.openMessageResult(ev, result);
            } else {
                this.openContactResult(ev, result);
            }
        }
    }

    /**
     * Keyboard navigation while the results list itself has the focus (reached
     * with Tab after the scope chips), so the search doesn't fall through to
     * the browser chrome.
     * @param {KeyboardEvent} ev
     */
    onSearchResultsKeyDown(ev) {
        if (isComposing(ev)) return;
        const results = this.getActiveResults();
        if (!results.length) return;
        const count = results.length;

        // Keep the keyboard inside the search: after the results, Tab cycles
        // back to the field. Shift+Tab keeps its normal reverse direction.
        if (ev.key === 'Tab' && !ev.shiftKey) {
            ev.preventDefault();
            ev.stopPropagation();
            this.focusSearchControl('input');
            return;
        }

        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
            ev.preventDefault();
            ev.stopPropagation();
            const step = ev.key === 'ArrowDown' ? 1 : -1;
            if (this.search_selected < 0) {
                this.search_selected = step > 0 ? 0 : count - 1;
            } else {
                this.search_selected = (this.search_selected + step + count) % count;
            }
            this.requestUpdate();
            this.updateComplete.then(() => {
                /** @type {HTMLElement|null} */ (this.querySelector('.recent-search__selected'))?.scrollIntoView?.({
                    block: 'nearest',
                });
            });
        } else if (ev.key === 'Enter') {
            const result = results[this.search_selected];
            if (!result) return;
            ev.preventDefault();
            ev.stopPropagation();
            if (this.search_scope === 'messages') {
                this.openMessageResult(ev, result);
            } else {
                this.openContactResult(ev, result);
            }
        }
    }

    /**
     * Escape closes the search even when the focus is on a result rather than
     * in the field.
     * @param {KeyboardEvent} ev
     */
    onSearchAreaKeyDown(ev) {
        if (!this.search_active || ev.key !== 'Escape' || isComposing(ev)) return;
        ev.preventDefault();
        this.closeSearch();
    }

    /**
     * Whether focus is still inside the field, the chips, the results or the
     * floating panel, which all belong to the search.
     * @param {Node|null} node
     * @returns {boolean}
     */
    isInsideSearchArea(node) {
        return (
            node instanceof Element &&
            this.contains(node) &&
            !!node.closest('.recent-list__search, .recent-list__body--search')
        );
    }

    /** @param {FocusEvent} ev */
    onSearchFocusOut(ev) {
        if (!this.search_active) return;
        if (this.isInsideSearchArea(/** @type {Node|null} */ (ev.relatedTarget))) return;
        setTimeout(() => {
            if (!this.isConnected || !this.search_active || this.search_pointer_down) return;
            const active = document.activeElement;
            if (active && active !== document.body && this.isInsideSearchArea(active)) return;
            this.closeSearch();
        }, 0);
    }

    /** @param {PointerEvent} ev */
    onSearchPointerDown(ev) {
        if (!this.search_active) return;
        if (!this.isInsideSearchArea(/** @type {Node|null} */ (ev.target))) {
            // A click on a non-focusable part of the page may not produce a
            // focusout that closes search, so close it here as well.
            this.closeSearch();
            return;
        }
        this.search_pointer_down = true;
        // A drag that ends outside the area never fires pointerup here.
        setTimeout(() => (this.search_pointer_down = false), 500);
    }

    onSearchPointerUp() {
        if (!this.search_active) return;
        // Keep the flag through the click that follows the pointerup: the
        // focus may have left the input just before the result's handler runs.
        setTimeout(() => (this.search_pointer_down = false), 250);
    }

    /**
     * Opens a result of the name scope: the 1:1 chat for a person, or the room
     * for a bookmarked group/channel.
     * @param {Event} ev
     * @param {import('./search/contacts.js').NameResult} result
     */
    openContactResult(ev, result) {
        ev?.preventDefault?.();
        this.closeSearch();
        /** @type {{ view: 'chat'|'room', jid: string, attrs?: { name: string } }} */
        const data = { view: result.view ?? 'chat', jid: result.jid };
        if (result.attrs) data.attrs = result.attrs;
        api.trigger('openConversation', data);
    }

    /**
     * @param {Event} ev
     * @param {{ conversation: import('@converse/headless').Model, message: import('@converse/headless').BaseMessage }} result
     */
    openMessageResult(ev, result) {
        ev?.preventDefault?.();
        const { conversation, message } = result;
        this.closeSearch();
        const view = getConversationKind(conversation) === 'chat' ? 'chat' : 'room';
        // The message search is a navigation to a place in the history, not to
        // the composer. Keep the focus out of it so the jump is what shows.
        api.trigger('openConversation', { view, jid: conversation.get('jid'), focus_composer: false });
        jumpToMessage(conversation, message);
    }

    showContacts() {
        this.closeSearch();
        this.model.save({ view: 'contacts' });
    }

    showRecent() {
        this.model.save({ view: 'recent' });
    }

    /** @param {string} filter */
    setFilter(filter) {
        this.model.save({ filter: this.model.get('filter') === filter ? 'all' : filter });
    }

    /**
     * @param {Event} ev
     * @param {import('@converse/headless').Model} model
     */
    openConversation(ev, model) {
        ev.preventDefault();
        const view = getConversationKind(model) === 'chat' ? 'chat' : 'room';
        api.trigger('openConversation', { view, jid: model.get('jid') });
    }

    /**
     * Archives a conversation, so it leaves the recent list and stays
     * reachable from the contacts view. No confirmation: the row is easy to
     * bring back and the archive state is local.
     * @param {Event} ev
     * @param {import('@converse/headless').Model} model
     */
    async archive(ev, model) {
        ev.preventDefault();
        ev.stopPropagation();
        // In the archived filter the same button brings the conversation back.
        if (isArchived(model)) {
            const confirmed = await api.confirm(__('Confirm'), __('Unarchive this conversation?'));
            if (!confirmed) return;
            unarchiveConversation(model);
            this.requestUpdate();
            return;
        }
        const confirmed = await api.confirm(__('Confirm'), __('Archive this conversation?'));
        if (!confirmed) return;
        archiveConversation(model);
        // The conversation leaves the list, so it also leaves the open area, as
        // Escape in the composer does: a 1:1 chat keeps its draft and a room is
        // only hidden, without leaving it.
        u.safeSave(model, { hidden: true });
        this.requestUpdate();
    }
}

api.elements.define('converse-recent-list', RecentList);
