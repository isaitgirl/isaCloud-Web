/**
 * @description
 *  isaCloud: the banner above the composer that says how many messages are
 *  scheduled in this conversation and when the next one goes out.
 *
 *  It draws nothing when there is no pending message in the future, and it
 *  follows `scheduledMessagesChanged` (creating, cancelling and the echo), so
 *  the list only has to be fetched again when the conversation opens and when
 *  the connection comes back.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { api } from '@converse/headless';
import { html, nothing } from 'lit';
import { CustomElement } from 'shared/components/element.js';
import { t, tCount } from './i18n.js';
import { formatScheduleTime, getPending, getScheduleList } from './utils.js';

export default class ScheduleBanner extends CustomElement {
    static properties = {
        model: { type: Object },
    };

    constructor() {
        super();
        this.model = null;
        /** @type {Array<any>} */
        this.items = [];
        this.#listening = false;
        /** @type {ReturnType<typeof setInterval>|null} */
        this.#timer = null;
    }

    #listening;
    #timer;
    /** @type {(data?: {jid?: string}) => void} */
    #onChanged;
    /** @type {() => void} */
    #onConnectionChange;

    async initialize() {
        if (!this.model || this.#listening) return;
        await this.model.initialized;
        // The conversation may have been closed while the chat model loaded;
        // registering the listeners now would leak them past `stopListening`.
        if (!this.isConnected) return;
        this.#listen();
        await this.refresh();
        this.#startTimer();
    }

    disconnectedCallback() {
        this.#unlisten();
        this.#stopTimer();
        super.disconnectedCallback();
    }

    /**
     * Registers the listeners that keep the banner in step with the server.
     * Kept apart from `initialize`, which runs again every time the element is
     * moved in the DOM.
     * @returns {void}
     */
    #listen() {
        this.#onChanged = (/** @type {{jid?: string}} */ data = {}) => {
            if (!data?.jid || data.jid === this.model?.get('jid')) this.refresh();
        };
        this.#onConnectionChange = () => this.refresh();
        api.listen.on('scheduledMessagesChanged', this.#onChanged);
        api.listen.on('connected', this.#onConnectionChange);
        api.listen.on('reconnected', this.#onConnectionChange);
        // A conversation opened before the server's features arrived couldn't
        // list anything yet.
        api.listen.on('discoInitialized', this.#onConnectionChange);
        this.#listening = true;
    }

    /** @returns {void} */
    #unlisten() {
        if (!this.#listening) return;
        api.listen.not('scheduledMessagesChanged', this.#onChanged);
        api.listen.not('connected', this.#onConnectionChange);
        api.listen.not('reconnected', this.#onConnectionChange);
        api.listen.not('discoInitialized', this.#onConnectionChange);
        this.#listening = false;
    }

    /**
     * Asks the headless plugin for the conversation's pending messages.
     * @returns {Promise<void>}
     */
    async refresh() {
        const jid = this.model?.get('jid');
        if (!jid || !api.connection.authenticated()) {
            this.items = [];
            this.requestUpdate();
            return;
        }
        this.items = await getScheduleList(jid);
        this.requestUpdate();
    }

    /**
     * The time alone would leave a banner up after the message went out, so it
     * ticks over on the minute and drops whatever is no longer in the future.
     * @returns {void}
     */
    #startTimer() {
        if (this.#timer) return;
        this.#timer = setInterval(() => this.requestUpdate(), 60 * 1000);
    }

    /** @returns {void} */
    #stopTimer() {
        if (this.#timer) clearInterval(this.#timer);
        this.#timer = null;
    }

    /** @returns {void} */
    openList() {
        api.modal.show('converse-isacloud-schedule-list', { model: this.model });
    }

    render() {
        const pending = getPending(this.items);
        if (!pending.length) return nothing;

        const time = formatScheduleTime(pending[0].at);
        const text =
            pending.length === 1
                ? tCount('%d scheduled message · %@', pending.length, time)
                : tCount('%d scheduled messages · %@', pending.length, time);

        return html`<button
            type="button"
            class="isacloud-schedule-banner"
            title="${t('Scheduled messages')}"
            aria-label="${t('Scheduled messages')}"
            @click=${() => this.openList()}
        >
            <span class="isacloud-schedule-banner__icon" aria-hidden="true">🕐</span>
            <span class="isacloud-schedule-banner__text">${text}</span>
        </button>`;
    }
}
