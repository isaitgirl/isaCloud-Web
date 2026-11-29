/**
 * @description
 *  isaCloud: the list of the messages scheduled in a conversation, opened from
 *  the banner above the composer.
 *
 *  One row per pending message: its text (or a note that it was scheduled on
 *  another device, where the text was never kept), the time it goes out, and
 *  "Cancel sending". Cancelling returns the text to the composer when it is
 *  empty, so the user can edit it instead of retyping.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { api } from '@converse/headless';
import { html } from 'lit';
import BaseModal from 'plugins/modal/modal.js';
import { t } from './i18n.js';
import {
    cancelSchedule,
    formatScheduleTime,
    getChatForm,
    getPending,
    getScheduleList,
    showScheduleError,
} from './utils.js';

export default class ScheduleListModal extends BaseModal {
    constructor() {
        super();
        this.model = null;
        /** @type {Array<any>} */
        this.items = [];
        this.#listening = false;
    }

    #listening;
    /** @type {(data?: {jid?: string}) => void} */
    #onChanged;

    initialize() {
        super.initialize();
        this.#onChanged = (/** @type {{jid?: string}} */ data = {}) => {
            if (!data?.jid || data.jid === this.model?.get('jid')) this.refresh();
        };
        api.listen.on('scheduledMessagesChanged', this.#onChanged);
        this.#listening = true;
        this.refresh();
    }

    disconnectedCallback() {
        if (this.#listening) {
            api.listen.not('scheduledMessagesChanged', this.#onChanged);
            this.#listening = false;
        }
        super.disconnectedCallback();
    }

    /**
     * Fetches the conversation's scheduled messages again.
     * @returns {Promise<void>}
     */
    async refresh() {
        const jid = this.model?.get('jid');
        if (!jid) return;
        this.items = await getScheduleList(jid);
        this.requestUpdate();
    }

    /** @returns {string} */
    getModalTitle() {
        return t('Scheduled messages');
    }

    renderModal() {
        const pending = getPending(this.items);
        if (!pending.length) return '';
        return html`<div class="isacloud-schedule-list">
            ${pending.map(
                (item) =>
                    html`<div class="isacloud-schedule-list__item">
                        <div class="isacloud-schedule-list__body">
                            ${item.local && item.body ? item.body : t('Scheduled on another device')}
                        </div>
                        <div class="isacloud-schedule-list__footer">
                            <span class="isacloud-schedule-list__time">${formatScheduleTime(item.at)}</span>
                            <button
                                type="button"
                                class="btn btn-link isacloud-schedule-list__cancel"
                                @click=${(/** @type {MouseEvent} */ ev) => this.cancel(ev, item)}
                            >
                                ${t('Cancel sending')}
                            </button>
                        </div>
                    </div>`,
            )}
        </div>`;
    }

    /**
     * Cancels a scheduled message and, when the composer is empty, gives the
     * text back so it can be edited or sent right away.
     * @param {MouseEvent} ev
     * @param {any} item
     * @returns {Promise<void>}
     */
    async cancel(ev, item) {
        ev.preventDefault();
        try {
            await cancelSchedule(item.scheduled_id);
        } catch (e) {
            showScheduleError(e);
            await this.refresh();
            return;
        }
        this.items = (this.items ?? []).filter((i) => i.scheduled_id !== item.scheduled_id);
        this.requestUpdate();
        this.restoreDraft(item);
        if (!getPending(this.items).length) this.close();
    }

    /**
     * @param {any} item
     * @returns {void}
     */
    restoreDraft(item) {
        const body = item.body;
        if (!body || !this.model) return;
        const form = getChatForm(this.model);
        const typed = form ? form.getInputText() : (this.model.get('draft') ?? '');
        if (typed) return;
        this.model.save({ 'draft': body });
    }
}
