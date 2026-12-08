/**
 * @description
 *  isaCloud: one active tab per browser. Every tab of the same origin shares
 *  the IndexedDB stores, but each keeps the OMEMO sessions in memory. When two
 *  tabs are logged in at once, the one that saved last leaves the other with
 *  ratchet state its contacts have already used up, and what it then sends
 *  cannot be decrypted anywhere (isacloud-docs, analysis 2026-12-08).
 *
 *  A Web Lock held for as long as the page lives marks the active tab. A tab
 *  that wants to log in waits briefly for it (a reload of the active tab frees
 *  it as the old document goes away); if another tab keeps it, this tab stops
 *  before anything is loaded and asks. Taking over is cooperative: the active
 *  tab is told over a BroadcastChannel and reloads, which flushes its pending
 *  writes on `pagehide` before the lock is released. IndexedDB runs
 *  transactions on the same stores in the order they were created, also across
 *  tabs, so the new tab reads what the old one wrote. Only when the old tab does
 *  not answer (a frozen background tab) is the lock stolen.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */
import { log } from '@converse/headless';

/** The message the tab taking over sends to the active one. */
export const TAKEOVER = 'takeover';

/**
 * @typedef {Object} SingleTabDeps
 * @property {LockManager|undefined} locks
 * @property {(name: string) => BroadcastChannel|null} openChannel
 * @property {() => void} reload
 */

/** @type {SingleTabDeps} */
const default_deps = {
    locks: typeof navigator !== 'undefined' ? navigator.locks : undefined,
    openChannel: (name) => (typeof BroadcastChannel === 'function' ? new BroadcastChannel(name) : null),
    reload: () => window.location.reload(),
};

export class SingleTab {
    /**
     * @param {string} name - The lock and channel name.
     * @param {Partial<SingleTabDeps>} [deps] - Replaced in tests.
     */
    constructor(name, deps = {}) {
        this.name = name;
        this.deps = { ...default_deps, ...deps };
        /** Whether this tab holds the lock. */
        this.holding = false;
        /** @type {(() => void)|null} */
        this.release = null;
        /** @type {BroadcastChannel|null} */
        this.channel = null;
    }

    /** Whether the browser can coordinate tabs at all. */
    get supported() {
        return !!this.deps.locks?.request;
    }

    /**
     * Asks for the lock and keeps it until the page goes away.
     * @param {{ wait_ms?: number, steal?: boolean }} [options]
     *  `wait_ms`: give up after this long; `steal`: take it from the holder.
     * @returns {Promise<boolean>} Whether the lock is now held.
     */
    acquire({ wait_ms, steal = false } = {}) {
        if (!this.supported) return Promise.resolve(true);
        if (this.holding) return Promise.resolve(true);

        return new Promise((resolve) => {
            const controller = !steal && wait_ms !== undefined ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), wait_ms) : null;
            /** @type {LockOptions} */
            const options = steal ? { steal: true } : controller ? { signal: controller.signal } : {};

            this.deps.locks
                .request(this.name, options, () => {
                    if (timer) clearTimeout(timer);
                    this.holding = true;
                    this.listen();
                    resolve(true);
                    // Held until `release` is called or the page is unloaded.
                    return new Promise((done) => (this.release = () => done(undefined)));
                })
                .catch((e) => {
                    if (timer) clearTimeout(timer);
                    if (this.holding) {
                        // Another tab stole the lock: this one must stop.
                        this.holding = false;
                        this.yield();
                    } else if (e?.name === 'AbortError') {
                        resolve(false);
                    } else {
                        // Coordination failed: let the tab work as before.
                        log.warn(`isacloud-single-tab: lock request failed: ${e}`);
                        resolve(true);
                    }
                });
        });
    }

    /** Listens for another tab asking to take over. */
    listen() {
        if (this.channel) return;
        this.channel = this.deps.openChannel(this.name);
        if (!this.channel) return;
        this.channel.onmessage = (ev) => {
            if (ev.data?.type === TAKEOVER && this.holding) this.yield();
        };
    }

    /**
     * Gives the lock up by reloading: `pagehide` flushes the pending writes and
     * the lock is released with the old document. After the reload this tab
     * finds the lock taken and shows the notice.
     */
    yield() {
        this.deps.reload();
    }

    /**
     * Takes over from the active tab: asks it to yield, waits for the lock and,
     * if it does not come within `steal_after_ms`, steals it.
     * @param {{ steal_after_ms: number }} options
     * @returns {Promise<void>}
     */
    async takeOver({ steal_after_ms }) {
        const channel = this.deps.openChannel(this.name);
        channel?.postMessage({ type: TAKEOVER });
        channel?.close();
        const acquired = await this.acquire({ wait_ms: steal_after_ms });
        if (!acquired) await this.acquire({ steal: true });
    }
}
