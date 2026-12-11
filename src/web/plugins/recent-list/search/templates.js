/**
 * @typedef {import('../view').RecentList} RecentList
 */
import { html } from 'lit';
import { getConversationKind, getPreviewPrefix } from '../utils.js';
import { getRoomKind } from 'shared/chat/kind.js';
import { t } from './i18n.js';
import { MIN_MESSAGE_LENGTH, getWords, highlightSegments, previewSegments } from './utils.js';
import './styles/search.scss';

/**
 * @param {{ text: string, match: boolean }[]} segments
 */
function tplSegments(segments) {
    return segments.map((segment) =>
        segment.match ? html`<strong class="recent-search__match">${segment.text}</strong>` : html`${segment.text}`,
    );
}

/**
 * The text field, the scope chips (once the field is focused) and the floating
 * message panel. The contact results are rendered inline by
 * {@link tplContactResults}.
 * @param {RecentList} el
 */
export function tplSearch(el) {
    const active = el.search_active;
    const scope = el.search_scope;
    const query = el.search_query;
    const placeholder = t('Ctrl/Cmd + K for a new conversation or search');
    const results_id = scope === 'messages' ? 'recent-search-messages' : 'recent-search-contacts';
    const selected = el.search_selected;
    const scope_results = scope === 'messages' ? el.search_message_results : el.search_contact_results;
    const active_descendant =
        active && selected > -1 && scope_results.length > selected
            ? scope === 'messages'
                ? `recent-search-message-${selected}`
                : `recent-search-contact-${selected}`
            : undefined;

    return html`<div class="recent-list__search">
        <div class="recent-search__field">
            <converse-icon
                class="fa fa-search recent-search__icon"
                size="0.9em"
                color="currentColor"
                aria-hidden="true"
            ></converse-icon>
            <input
                type="search"
                class="recent-search__input"
                placeholder="${placeholder}"
                role="combobox"
                aria-label="${t('Search conversations')}"
                aria-autocomplete="list"
                aria-haspopup="listbox"
                aria-expanded="${active && scope_results.length ? 'true' : 'false'}"
                aria-controls="${results_id}"
                aria-activedescendant="${active_descendant ?? ''}"
                .value="${query}"
                @focus=${() => el.onSearchFocus()}
                @input=${(/** @type {Event} */ ev) => el.onSearchInput(ev)}
                @keydown=${(/** @type {KeyboardEvent} */ ev) => el.onSearchKeyDown(ev)}
            />
            ${
                query
                    ? html`<button
                          type="button"
                          class="recent-search__clear"
                          title="${t('Clear search')}"
                          aria-label="${t('Clear search')}"
                          tabindex="-1"
                          @click=${() => el.clearSearch()}
                      >
                          <converse-icon
                              class="fa fa-times"
                              size="0.8em"
                              color="currentColor"
                              aria-hidden="true"
                          ></converse-icon>
                      </button>`
                    : ''
            }
        </div>
        ${
            active
                ? html`<div class="recent-search__scopes" role="group" aria-label="${t('Search scopes')}">
                      ${[
                          ['contacts', t('Contacts')],
                          ['messages', t('Messages')],
                      ].map(
                          ([id, label]) =>
                              html`<button
                                  type="button"
                                  class="recent-list__chip recent-search__scope ${scope === id ? 'active' : ''}"
                                  data-scope="${id}"
                                  tabindex="0"
                                  aria-pressed="${scope === id ? 'true' : 'false'}"
                                  @click=${() => el.setSearchScope(id)}
                                  @keydown=${(/** @type {KeyboardEvent} */ ev) => el.onSearchScopeKeyDown(ev)}
                              >
                                  ${label}
                              </button>`,
                      )}
                  </div>`
                : ''
        }
    </div>`;
}

/**
 * Initials for the avatar fallback of a result whose model has no
 * `getAvatarStyle` (a room that only exists as a bookmark).
 * @param {string} name
 * @returns {string}
 */
function getInitials(name) {
    const names = name?.trim().split(/\s+/);
    if (!names?.length) return '';
    if (names.length === 1) return names[0].charAt(0).toUpperCase();
    return names[0].charAt(0).toUpperCase() + names[names.length - 1].charAt(0).toUpperCase();
}

/**
 * The inline name results: people from the roster and recent 1:1 chats, and
 * bookmarked groups/channels.
 * @param {RecentList} el
 */
export function tplContactResults(el) {
    const results = el.search_contact_results;
    const words = getWords(el.search_query);
    if (!results.length) {
        return html`<div class="recent-list__empty">
            <p class="recent-list__empty-text">${t('No conversations found')}</p>
        </div>`;
    }
    return html`<ul
        id="recent-search-contacts"
        class="recent-list__items recent-search__contacts"
        role="listbox"
        tabindex="0"
        aria-label="${t('Search results')}"
        @keydown=${(/** @type {KeyboardEvent} */ ev) => el.onSearchResultsKeyDown(ev)}
    >
        ${results.map((result, index) => {
            // A bookmark-only room has no model: `<converse-avatar>` would call
            // `getAvatarStyle` on the Bookmark and fail, so it gets initials.
            const avatar_model = result.model?.getAvatarStyle ? result.model : null;
            return html`<li
                id="recent-search-contact-${index}"
                class="recent-item recent-search__contact ${
                    el.search_selected === index ? 'selected recent-search__selected' : ''
                }"
                data-jid="${result.jid}"
                data-index="${index}"
                role="option"
                aria-selected="${el.search_selected === index ? 'true' : 'false'}"
            >
                <a
                    href="#"
                    class="recent-item__link recent-search__contact-link"
                    title="${result.jid}"
                    @click=${(/** @type {Event} */ ev) => el.openContactResult(ev, result)}
                >
                    <span class="recent-item__avatar">
                        ${
                            avatar_model
                                ? html`<converse-avatar
                                      .model=${avatar_model}
                                      class="avatar"
                                      name=${result.name}
                                      placeholder=${
                                          result.view === 'room' && getRoomKind(avatar_model) === 'channel' ? '#' : ''
                                      }
                                      nonce=${avatar_model.vcard?.get('vcard_updated')}
                                      height="44"
                                      width="44"
                                  ></converse-avatar>`
                                : html`<span class="avatar recent-search__avatar-fallback" aria-label="${result.name}"
                                      >${getInitials(result.name)}</span
                                  >`
                        }
                    </span>
                    <span class="recent-item__body">
                        <span class="recent-item__name">${tplSegments(highlightSegments(result.name, words))}</span>
                    </span>
                </a>
            </li>`;
        })}
    </ul>`;
}

/**
 * The inline message results: same body as the contacts, so the sidebar has
 * one consistent place for whatever the current scope found.
 * @param {RecentList} el
 */
export function tplMessageResults(el) {
    const query = el.search_query.trim();
    if (query.length < MIN_MESSAGE_LENGTH) {
        return html`<p class="recent-search__empty">
            ${t('Type at least %1$s characters to search messages', MIN_MESSAGE_LENGTH)}
        </p>`;
    }
    if (el.search_loading) {
        return html`<p class="recent-search__empty">${t('Searching…')}</p>`;
    }
    const results = el.search_message_results;
    if (!results.length) {
        return html`<p class="recent-search__empty">${t('No messages found')}</p>`;
    }

    const words = getWords(el.search_query);
    return html`<ul
        id="recent-search-messages"
        class="recent-search__messages"
        role="listbox"
        tabindex="0"
        aria-label="${t('Message results')}"
        @keydown=${(/** @type {KeyboardEvent} */ ev) => el.onSearchResultsKeyDown(ev)}
    >
        ${results.map((result, index) => {
            const name = result.conversation.getDisplayName();
            const prefix =
                getConversationKind(result.conversation) === 'chat'
                    ? ''
                    : getPreviewPrefix(result.conversation, result.message);
            return html`<li
                id="recent-search-message-${index}"
                class="recent-search__message ${el.search_selected === index ? 'selected recent-search__selected' : ''}"
                data-index="${index}"
                role="option"
                aria-selected="${el.search_selected === index ? 'true' : 'false'}"
                @click=${(/** @type {Event} */ ev) => el.openMessageResult(ev, result)}
            >
                <a href="#" class="recent-search__message-link">
                    <span class="recent-search__message-avatar">
                        <converse-avatar
                            .model=${result.conversation}
                            class="avatar"
                            name=${name}
                            nonce=${result.conversation.vcard?.get('vcard_updated')}
                            height="36"
                            width="36"
                        ></converse-avatar>
                    </span>
                    <span class="recent-search__message-body">
                        <span class="recent-search__name">${name}</span>
                        <span class="recent-search__preview"
                            >${
                                prefix ? html`<span class="recent-search__sender">${`${prefix}: `}</span>` : ''
                            }${tplSegments(previewSegments(result.text, words))}</span
                        >
                    </span>
                </a>
            </li>`;
        })}
    </ul>`;
}
