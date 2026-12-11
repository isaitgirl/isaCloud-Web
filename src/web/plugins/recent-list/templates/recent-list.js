/**
 * @typedef {import('../view').RecentList} RecentList
 */
import { html } from 'lit';
import { __ } from 'i18n';
import { hasChangelogItem, tplChangelogRow } from 'plugins/isacloud-changelog/row.js';
import tplBoxArchiveIcon from 'shared/components/templates/box-archive-icon.js';
import '../styles/recent-list.scss';
import { tplContactResults, tplMessageResults, tplSearch } from '../search/templates.js';
import tplRecentRow from './row.js';

/** @param {RecentList} el */
function tplHeader(el) {
    if (el.model.get('view') === 'contacts') {
        return html`<div class="recent-list__header">
            <button
                type="button"
                class="recent-list__icon-btn recent-list__icon-btn--neutral recent-list__back"
                title="${__('Back to conversations')}"
                aria-label="${__('Back to conversations')}"
                @click=${() => el.showRecent()}
            >
                <converse-icon class="fa fa-arrow-left" size="1em" aria-hidden="true"></converse-icon>
            </button>
            <h2 class="recent-list__title">${__('Contacts')}</h2>
        </div>`;
    }
    return html`<div class="recent-list__header">
        <h2 class="recent-list__title">${__('Conversations')}</h2>
        <button
            type="button"
            class="recent-list__icon-btn recent-list__contacts-btn"
            title="${__('Contacts')}"
            aria-label="${__('Contacts')}"
            @click=${() => el.showContacts()}
        >
            <converse-icon class="fa fa-address-book" size="1em" color="#fff" aria-hidden="true"></converse-icon>
        </button>
    </div>`;
}

/** @param {RecentList} el */
function tplFilters(el) {
    const active = el.model.get('filter');
    const filters = [
        ['unread', __('Unread chats')],
        ['contacts', __('Contacts')],
        ['groups', __('Groups')],
        ['channels', __('Channels')],
    ];
    // "All" is an icon, so the chips fit on one line: a list while nothing is
    // filtered, a cross that clears the filter otherwise.
    const is_all = active === 'all';
    const all_label = is_all ? __('All') : __('Clear filters');
    return html`<div class="recent-list__filters" role="group" aria-label="${__('Conversations')}">
        <button
            type="button"
            class="recent-list__chip recent-list__chip--all ${is_all ? 'active' : ''}"
            aria-pressed="${is_all ? 'true' : 'false'}"
            title="${all_label}"
            aria-label="${all_label}"
            @click=${() => el.setFilter('all')}
        >
            <converse-icon
                class="fa ${is_all ? 'fa-list-ul' : 'fa-times'}"
                size="0.85em"
                color="currentColor"
                aria-hidden="true"
            ></converse-icon>
        </button>
        ${filters.map(
            ([id, label]) =>
                html`<button
                    type="button"
                    class="recent-list__chip ${active === id ? 'active' : ''}"
                    aria-pressed="${active === id ? 'true' : 'false'}"
                    @click=${() => el.setFilter(id)}
                >
                    ${label}
                </button>`,
        )}
        <button
            type="button"
            class="recent-list__chip recent-list__chip--icon ${active === 'archived' ? 'active' : ''}"
            aria-pressed="${active === 'archived' ? 'true' : 'false'}"
            title="${__('Archived')}"
            aria-label="${__('Archived')}"
            @click=${() => el.setFilter('archived')}
        >
            ${tplBoxArchiveIcon(13)}
        </button>
    </div>`;
}

/** @param {RecentList} el */
function tplEmpty(el) {
    const archived = el.model.get('filter') === 'archived';
    return html`<div class="recent-list__empty">
        <p class="recent-list__empty-text">
            ${archived ? __('No archived conversations') : __('No conversations yet')}
        </p>
        <button type="button" class="btn btn-primary btn-sm" @click=${() => el.showContacts()}>
            ${__('Contacts')}
        </button>
    </div>`;
}

/** @param {RecentList} el */
function tplRecentBody(el) {
    const items = el.getItems();
    const has_changelog = hasChangelogItem(el);
    const contacts_scope = el.search_active && el.search_scope === 'contacts';
    const messages_scope = el.search_active && el.search_scope === 'messages';
    return html`${tplSearch(el)} ${el.search_active ? '' : tplFilters(el)}
        <div class="recent-list__body ${el.search_active ? 'recent-list__body--search' : ''}">
            ${
                contacts_scope
                    ? tplContactResults(el)
                    : messages_scope
                      ? tplMessageResults(el)
                      : items.length || has_changelog
                        ? html`<ul class="recent-list__items">
                              ${tplChangelogRow(el)} ${items.map((item) => tplRecentRow(el, item))}
                          </ul>`
                        : tplEmpty(el)
            }
        </div>`;
}

/**
 * The sidebar: the conversation list, or the original contacts lists
 * (rooms and roster) when the contacts view is open.
 * @param {RecentList} el
 */
export default (el) => {
    const is_contacts = el.model.get('view') === 'contacts';
    return html`<div
        class="recent-list ${is_contacts ? 'recent-list--contacts' : ''}"
        @focusout=${(/** @type {FocusEvent} */ ev) => el.onSearchFocusOut(ev)}
        @keydown=${(/** @type {KeyboardEvent} */ ev) => el.onSearchAreaKeyDown(ev)}
        @pointerdown=${(/** @type {PointerEvent} */ ev) => el.onSearchPointerDown(ev)}
        @pointerup=${() => el.onSearchPointerUp()}
    >
        ${tplHeader(el)}
        ${
            is_contacts
                ? html`<div class="recent-list__body recent-list__body--contacts">${el.renderContacts?.()}</div>`
                : tplRecentBody(el)
        }
    </div>`;
};
