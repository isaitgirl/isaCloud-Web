import { log } from '@converse/headless';
import { CustomElement } from './element.js';
import AnchoredPopover from 'utils/anchored-popover.js';
import { isComposing } from 'utils/keyboard.js';

/**
 * A button and the menu it opens. The menu is the element with the class
 * `dropdown-menu`, and the button the first `<button>`.
 *
 * The menu is shown as a popover, in the top layer, where no scrolling
 * container can clip it, and the browser closes it on Escape, on a click
 * outside and when another menu opens. It opens below the button, or beside it
 * at its start for a dropdown with the class `dropstart`, and flips to stay in
 * the viewport.
 *
 * The menu and the button get the class `show` while the menu is open, and
 * `converse:dropdown:show` and `converse:dropdown:hide` are dispatched.
 */
export default class DropdownBase extends CustomElement {
    /** @type {AnchoredPopover|null} */
    #popover = null;

    /**
     * @param {import('lit').PropertyValues} changed
     */
    firstUpdated(changed) {
        super.firstUpdated(changed);
        this.menu = /** @type { HTMLElement|null} */ (this.querySelector('.dropdown-menu'));
        this.button = /** @type {HTMLButtonElement} */ (this.querySelector('button'));

        /** @param {MouseEvent} ev */
        this._onButtonClick = (ev) => {
            // Also stops the button's own popover toggling, so that the menu
            // is shown through show() and hide().
            ev.preventDefault();
            ev.stopPropagation();
            this.toggle();
        };
        this.button.addEventListener('click', this._onButtonClick);
    }

    connectedCallback() {
        super.connectedCallback();
        this.addEventListener('keydown', this.#onKeyDown);
        this.registerEvents();
    }

    disconnectedCallback() {
        this.removeEventListener('keydown', this.#onKeyDown);
        this.unregisterEvents();
        if (this._onButtonClick) {
            this.button?.removeEventListener('click', this._onButtonClick);
        }
        document.removeEventListener('keydown', this.#onDocumentKeyDown);
        this.#popover?.hide();
        super.disconnectedCallback();
    }

    /**
     * Override in subclass to register event listeners.
     * Called automatically from connectedCallback().
     */
    registerEvents() {}

    /**
     * Override in subclass to unregister event listeners.
     * Called automatically from disconnectedCallback().
     */
    unregisterEvents() {}

    /**
     * Caps the height of a message's actions menu to the space on the side it
     * opens on, and opens it upwards when there's more room above. A top-layer
     * menu isn't clipped by the message list, so without the cap a menu taller
     * than a short message area is drawn over the composer. Anchor positioning
     * flips the menu to stay in the viewport, not in the message list.
     * Called after show(), when the menu has its size.
     * @param {HTMLElement} menu
     */
    #capMenuHeight(menu) {
        menu.style.maxHeight = '';
        menu.style.overflowY = '';
        if (!this.classList.contains('chat-msg__actions') || !this.button) return;

        const boundary = this.closest('.chat-content__messages');
        if (!boundary) return;

        const padding = 8;
        const button = this.button.getBoundingClientRect();
        const bounds = boundary.getBoundingClientRect();
        const space_above = button.bottom - bounds.top - padding;
        const space_below = bounds.bottom - button.top - padding;
        const height = menu.offsetHeight;
        let above;
        if (height <= space_above) {
            above = true;
        } else if (height <= space_below) {
            above = false;
        } else {
            above = space_above >= space_below;
        }
        const available = above ? space_above : space_below;
        if (height > available) {
            menu.style.maxHeight = `${Math.max(80, Math.floor(available))}px`;
            menu.style.overflowY = 'auto';
        }
        // The same areas AnchoredPopover sets for `left-start`, and for `left-end`
        // when the menu opens upwards.
        menu.style.setProperty(
            'position-area',
            above ? 'inline-start span-block-start' : 'inline-start span-block-end',
        );
    }

    /**
     * Picking an action closes the menu, as in a native menu, even though the
     * action's own handler ran first.
     * @param {MouseEvent} ev
     */
    #onMenuClick = (ev) => {
        // isaCloud: upstream keeps the menu open after an item is picked.
        if (/** @type {HTMLElement} */ (ev.target).closest('.dropdown-item')) this.hide();
    };

    /**
     * Escape closes the menu wherever the focus is, even when a handler on the
     * way, such as the composer's, prevented the default and with it the
     * browser's own closing of the popover. On the document, so that it runs
     * after the editor has seen the menu still open and kept the focus.
     * @param {KeyboardEvent} ev
     */
    #onDocumentKeyDown = (ev) => {
        // isaCloud: upstream relies on the popover's light dismiss alone.
        if (ev.key === 'Escape' && !isComposing(ev)) this.hide();
    };

    /** Toggle the dropdown's visibility */
    toggle() {
        if (!this.menu) {
            log.error('DropdownBase.toggle called but this.menu is not set');
            return;
        }
        return this.menu.classList.contains('show') ? this.hide() : this.show();
    }

    /** Show the dropdown */
    show() {
        const menu = this.menu;
        if (!menu) {
            log.error('DropdownBase.show called but this.menu is not set');
            return;
        }
        if (menu.classList.contains('show')) return;

        this.button?.classList.add('show');
        this.button?.setAttribute('aria-expanded', 'true');
        menu.classList.add('show');
        menu.addEventListener('click', this.#onMenuClick);
        document.addEventListener('keydown', this.#onDocumentKeyDown);
        this.#getPopover(menu).show();
        this.#capMenuHeight(menu);

        this.dispatchEvent(new CustomEvent('converse:dropdown:show', { bubbles: true }));
    }

    /** Hide the dropdown */
    hide() {
        const menu = this.menu;
        if (!menu) {
            log.error('DropdownBase.hide called but this.menu is not set');
            return;
        }
        if (!menu.classList.contains('show')) return;

        this.button?.setAttribute('aria-expanded', 'false');
        this.button?.classList.remove('show');
        menu.classList.remove('show');
        menu.removeEventListener('click', this.#onMenuClick);
        document.removeEventListener('keydown', this.#onDocumentKeyDown);
        menu.style.maxHeight = '';
        menu.style.overflowY = '';
        this.#popover?.hide();

        this.dispatchEvent(new CustomEvent('converse:dropdown:hide', { bubbles: true }));
    }

    /**
     * What the menu is placed against. Override to place it against something
     * other than the button, and optionally to give it that element's width.
     * @returns {{ anchor: HTMLElement, match_width?: boolean }}
     */
    getMenuAnchor() {
        return { anchor: this.button };
    }

    /**
     * Made when the menu is first shown, since subclasses may draw the menu
     * late or replace it.
     * @param {HTMLElement} menu
     * @returns {AnchoredPopover}
     */
    #getPopover(menu) {
        if (this.#popover?.el !== menu) {
            const { anchor, match_width } = this.getMenuAnchor();
            this.#popover = new AnchoredPopover(menu, anchor, {
                placement: this.classList.contains('dropstart') ? 'left-start' : 'bottom-start',
                // The browser closed it: Escape, a click outside or another menu opening.
                onClose: () => menu === this.menu && this.hide(),
                invoker: this.button,
                match_width,
            });
        }
        return this.#popover;
    }

    /**
     * The Escape which cancels an IME conversion mustn't close the menu.
     * @param {KeyboardEvent} ev
     */
    #onKeyDown = (ev) => {
        if (ev.key === 'Escape' && isComposing(ev)) ev.preventDefault();
    };
}
