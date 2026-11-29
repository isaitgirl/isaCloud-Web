/**
 * @description
 *  isaCloud: the clock in the composer toolbar and the menu it opens.
 *
 *  The clock sits beside the send button and only appears when the message can
 *  actually be scheduled: a one-to-one chat, the server announcing the feature,
 *  a connection, some text, and no reply, correction or attachment in the way.
 *  Sending normally still sends right away.
 *
 *  The menu is anchored on the clock itself, with the same machinery as the
 *  other Converse dropdowns, and it never moves the conversation.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { api, constants } from '@converse/headless';
import { html } from 'lit';
import DropdownBase from 'shared/components/dropdownbase.js';
import BaseModal from 'plugins/modal/modal.js';
import { t } from './i18n.js';
import {
    fromDateTimeLocal,
    getChatForm,
    getComposerForm,
    getLimits,
    hasPendingAttachment,
    isCorrecting,
    scheduleMessage,
    supportsSchedule,
    toDateTimeLocal,
} from './utils.js';

const { PRIVATE_CHAT_TYPE } = constants;

/** The shortcuts at the top of the menu, in minutes from now. */
const QUICK_DELAYS = [
    { minutes: 5, label: 'In 5 minutes' },
    { minutes: 30, label: 'In 30 minutes' },
    { minutes: 60, label: 'In 1 hour' },
];

export default class ScheduleMenu extends DropdownBase {
    static properties = {
        model: { type: Object },
    };

    constructor() {
        super();
        this.model = null;
        this.supported = false;
        this.#listening = false;
    }

    #listening;
    /** @type {() => void} */
    #onConnectionChange;
    /** @type {() => Promise<void>} */
    #onDiscovery;

    initialize() {
        /**
         * Resolves once the feature check has run and the listeners are in
         * place, which a spec may wait on.
         * @type {Promise<void>}
         */
        this.initialized = this.#initialize();
        return this.initialized;
    }

    /**
     * @returns {Promise<void>}
     */
    async #initialize() {
        if (!this.model || this.#listening) return;
        await this.model.initialized;
        this.supported = await supportsSchedule();
        // The editor may have been torn down while the disco query was on its
        // way; adding listeners now would leak them past `stopListening`.
        if (!this.isConnected) return;
        this.listenTo(this.model, 'event:keyup', () => this.requestUpdate());
        this.listenTo(this.model, 'change:draft', () => this.requestUpdate());
        this.listenTo(this.model, 'change:correcting', () => this.requestUpdate());
        this.listenTo(this.model, 'change:reply_to_id', () => this.requestUpdate());
        this.#listen();
        this.requestUpdate();
    }

    disconnectedCallback() {
        if (this.#listening) {
            api.listen.not('connected', this.#onConnectionChange);
            api.listen.not('reconnected', this.#onConnectionChange);
            api.listen.not('disconnected', this.#onConnectionChange);
            api.listen.not('discoInitialized', this.#onDiscovery);
            api.listen.not('serviceDiscovered', this.#onDiscovery);
            this.#listening = false;
        }
        super.disconnectedCallback();
    }

    /**
     * The clock comes and goes with the connection, so it has to be repainted
     * when the connection does. It also does with service discovery: a chat
     * rendered before the server's features arrived has to pick the feature up
     * once `discoInitialized` or `serviceDiscovered` fires.
     * @returns {void}
     */
    #listen() {
        if (this.#listening) return;
        this.#onConnectionChange = () => this.requestUpdate();
        this.#onDiscovery = async () => {
            // Once the feature is known to be there, no further discovery can
            // take it away in this session, and `serviceDiscovered` fires once
            // per feature.
            if (this.supported) return;
            this.supported = await supportsSchedule();
            if (this.supported) this.requestUpdate();
        };
        api.listen.on('connected', this.#onConnectionChange);
        api.listen.on('reconnected', this.#onConnectionChange);
        api.listen.on('disconnected', this.#onConnectionChange);
        api.listen.on('discoInitialized', this.#onDiscovery);
        api.listen.on('serviceDiscovered', this.#onDiscovery);
        this.#listening = true;
    }

    updated() {
        // The clock disappears as soon as the composer is empty (or a reply,
        // correction or attachment arrives), taking an open menu with it.
        if (this.menu?.classList.contains('show') && !this.shouldShow()) this.hide();
    }

    /**
     * Whether the message in the composer can be scheduled right now.
     * @returns {boolean}
     */
    shouldShow() {
        const model = this.model;
        if (!this.supported || !model) return false;
        if (model.get('type') !== PRIVATE_CHAT_TYPE) return false;
        if (!api.connection.authenticated()) return false;
        if (isCorrecting(model) || model.get('reply_to_id')) return false;
        const form = getComposerForm(this);
        if (!form || !form.getInputText()) return false;
        if (hasPendingAttachment(form)) return false;
        return true;
    }

    show() {
        super.show();
        // The menu is placed by CSS, right-aligned on the clock and opening
        // upwards (see styles/schedule.scss). Popper would anchor it to the
        // page instead, so far from the button that it looked detached.
        this._popper?.destroy();
        this._popper = null;
        this.menu?.removeAttribute('style');
    }

    /** @returns {void} */
    openDateModal() {
        api.modal.show('converse-isacloud-schedule-time', { model: this.model });
    }

    /**
     * Schedules the composer's text a number of minutes from now.
     * @param {number} minutes
     * @returns {void}
     */
    scheduleIn(minutes) {
        this.hide();
        const at = new Date(Date.now() + minutes * 60 * 1000);
        scheduleMessage(this.model, getComposerForm(this), at);
    }

    /**
     * @param {string} label
     * @param {(ev: MouseEvent) => void} handler
     * @returns {import('lit').TemplateResult}
     */
    #item(label, handler) {
        return html`<li role="none">
            <button type="button" class="dropdown-item" role="menuitem" @click=${handler}>${label}</button>
        </li>`;
    }

    render() {
        const labels = QUICK_DELAYS.map(({ label }) => t(label));
        return html`
            <button
                type="button"
                class="btn isacloud-schedule-button"
                title="${t('Schedule')}"
                aria-label="${t('Schedule')}"
                aria-haspopup="menu"
                aria-expanded="false"
                ?hidden=${!this.shouldShow()}
            >
                <converse-icon color="var(--toolbar-accent)" class="fa fa-clock" size="1em"></converse-icon>
            </button>
            <ul class="dropdown-menu isacloud-schedule-menu" role="menu">
                ${QUICK_DELAYS.map(({ minutes }, index) =>
                    this.#item(labels[index], (/** @type {MouseEvent} */ ev) => {
                        ev.preventDefault();
                        this.scheduleIn(minutes);
                    }),
                )}
                ${this.#item(t('Choose date and time…'), (/** @type {MouseEvent} */ ev) => {
                    ev.preventDefault();
                    this.hide();
                    this.openDateModal();
                })}
            </ul>
        `;
    }
}

/**
 * The modal that asks for a date and time, when none of the shortcuts fit.
 * Free of the 72-hour limit check: the headless plugin answers with
 * `bad-time`, which the menu shows in a toast.
 */
export class ScheduleTimeModal extends BaseModal {
    constructor() {
        super();
        this.model = null;
        this.state.set({ at: '', min: '', max: '' });
        this.addEventListener(
            'shown.bs.modal',
            () => /** @type {HTMLInputElement} */ (this.querySelector('input[type="datetime-local"]'))?.focus(),
            false,
        );
    }

    async initialize() {
        super.initialize();
        const { max_delay } = await getLimits();
        const now = Date.now();
        this.state.set({
            'min': toDateTimeLocal(new Date(now + 60 * 1000)),
            'max': toDateTimeLocal(new Date(now + max_delay * 1000)),
            'at': toDateTimeLocal(new Date(now + 60 * 60 * 1000)),
        });
    }

    /** @returns {string} */
    getModalTitle() {
        return t('Schedule');
    }

    renderModal() {
        return html`<form
            id="isacloud-schedule-time-form"
            class="converse-form isacloud-schedule-form"
            @submit=${(/** @type {SubmitEvent} */ ev) => this.onSubmit(ev)}
        >
            <div class="mb-3">
                <label class="form-label" for="isacloud-schedule-at">${t('Date and time')}:</label>
                <input
                    id="isacloud-schedule-at"
                    name="at"
                    type="datetime-local"
                    class="form-control"
                    min=${this.state.get('min')}
                    max=${this.state.get('max')}
                    .value=${this.state.get('at') ?? ''}
                    @input=${(/** @type {Event} */ ev) =>
                        this.state.set('at', /** @type {HTMLInputElement} */ (ev.target).value)}
                    required
                />
            </div>
        </form>`;
    }

    renderModalFooter() {
        return html`<div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">${t('Cancel')}</button>
            <button type="submit" class="btn btn-primary" form="isacloud-schedule-time-form">${t('Schedule')}</button>
        </div>`;
    }

    /**
     * @param {SubmitEvent} ev
     * @returns {Promise<void>}
     */
    async onSubmit(ev) {
        ev.preventDefault();
        const at = fromDateTimeLocal(this.state.get('at'));
        if (!at) return;
        const scheduled = await scheduleMessage(this.model, getChatForm(this.model), at);
        if (scheduled) this.close();
    }
}
