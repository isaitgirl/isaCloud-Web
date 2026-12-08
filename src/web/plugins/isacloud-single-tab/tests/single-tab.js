import mock from '../../../shared/tests/mock.js';
import converse from '../../../../dist/converse.js';

const { u } = converse.env;

const BASE = { auto_login: false, whitelisted_plugins: ['converse-isacloud-single-tab'] };

let counter = 0;
/** A lock name of its own per test, so that no test inherits another's lock. */
const uniqueName = () => `isacloud-single-tab-test-${Date.now()}-${counter++}`;

/**
 * Holds the lock as another tab would, until `release` is called.
 * @param {string} name
 */
function holdLock(name) {
    /** @type {() => void} */
    let release = () => {};
    /** @type {Promise<any>} */
    const request = navigator.locks
        .request(name, () => new Promise((done) => (release = () => done(undefined))))
        .catch((e) => e);
    return { release: () => release(), request };
}

/** @param {string} name */
async function isHeld(name) {
    const { held } = await navigator.locks.query();
    return held.some((l) => l.name === name);
}

describe('The isaCloud single active tab', function () {
    describe('lock', function () {
        it(
            'is acquired when no other tab holds it',
            mock.initConverse(converse, [], { ...BASE }, async (_converse) => {
                const { SingleTab } = _converse.exports.isacloud_single_tab;
                const name = uniqueName();
                const tab = new SingleTab(name, { reload: vi.fn() });

                expect(await tab.acquire({ wait_ms: 100 })).toBe(true);
                expect(tab.holding).toBe(true);
                expect(await isHeld(name)).toBe(true);

                tab.release();
                await u.waitUntil(async () => !(await isHeld(name)));
            }),
        );

        it(
            'is refused while another tab holds it',
            mock.initConverse(converse, [], { ...BASE }, async (_converse) => {
                const { SingleTab } = _converse.exports.isacloud_single_tab;
                const name = uniqueName();
                const other = holdLock(name);
                await u.waitUntil(() => isHeld(name));

                const tab = new SingleTab(name, { reload: vi.fn() });
                expect(await tab.acquire({ wait_ms: 50 })).toBe(false);
                expect(tab.holding).toBe(false);
                other.release();
            }),
        );

        it(
            'is handed over by the active tab, which reloads',
            mock.initConverse(converse, [], { ...BASE }, async (_converse) => {
                const { SingleTab } = _converse.exports.isacloud_single_tab;
                const name = uniqueName();

                // The reload frees the lock, as the old document going away does.
                const active = new SingleTab(name, { reload: vi.fn(() => active.release()) });
                expect(await active.acquire({ wait_ms: 100 })).toBe(true);

                const steal = vi.spyOn(navigator.locks, 'request');
                const newcomer = new SingleTab(name, { reload: vi.fn() });
                await newcomer.takeOver({ steal_after_ms: 2000 });

                expect(active.deps.reload).toHaveBeenCalledOnce();
                expect(newcomer.holding).toBe(true);
                // It did not need to steal the lock.
                expect(steal.mock.calls.some(([, options]) => options?.steal)).toBe(false);
                steal.mockRestore();

                newcomer.release();
                active.channel?.close();
                newcomer.channel?.close();
            }),
        );

        it(
            'is stolen from a tab that does not answer, which then reloads',
            mock.initConverse(converse, [], { ...BASE }, async (_converse) => {
                const { SingleTab } = _converse.exports.isacloud_single_tab;
                const name = uniqueName();

                // A frozen tab: it is told to reload but does not.
                const frozen = new SingleTab(name, { reload: vi.fn() });
                expect(await frozen.acquire({ wait_ms: 100 })).toBe(true);

                const newcomer = new SingleTab(name, { reload: vi.fn() });
                await newcomer.takeOver({ steal_after_ms: 50 });

                expect(newcomer.holding).toBe(true);
                // Asked once over the channel and again when the lock was stolen.
                await u.waitUntil(() => frozen.deps.reload.mock.calls.length === 2);
                expect(frozen.holding).toBe(false);

                newcomer.release();
                frozen.channel?.close();
                newcomer.channel?.close();
            }),
        );

        it(
            'lets the tab work when the browser cannot coordinate tabs',
            mock.initConverse(converse, [], { ...BASE }, async (_converse) => {
                const { SingleTab } = _converse.exports.isacloud_single_tab;
                const tab = new SingleTab(uniqueName(), { locks: undefined, reload: vi.fn() });
                expect(tab.supported).toBe(false);
                expect(await tab.acquire({ wait_ms: 50 })).toBe(true);
            }),
        );
    });

    describe('login', function () {
        /** @type {string} */
        let name;

        afterEach(() => {
            const tab = window._converse?.exports.isacloud_single_tab?.getSingleTab();
            tab?.release?.();
            tab?.channel?.close();
        });

        /** @param {any} _converse */
        function useUniqueTab(_converse) {
            name = uniqueName();
            const { SingleTab, setFactory } = _converse.exports.isacloud_single_tab;
            setFactory(() => new SingleTab(name, { reload: vi.fn() }));
        }

        it(
            'goes on and holds the lock when no other tab is active',
            mock.initConverse(
                converse,
                [],
                { ...BASE, isacloud_single_tab: true, isacloud_single_tab_wait: 50 },
                async (_converse) => {
                    useUniqueTab(_converse);
                    await _converse.api.user.login('romeo@montague.lit/orchard', 'secret');

                    expect(_converse.api.connection.connected()).toBe(true);
                    expect(await isHeld(name)).toBe(true);
                    expect(document.querySelector('converse-isacloud-single-tab-notice')).toBeNull();
                },
            ),
        );

        it(
            'waits behind the notice while another tab is active, until "Use in this tab"',
            mock.initConverse(
                converse,
                [],
                {
                    ...BASE,
                    isacloud_single_tab: true,
                    isacloud_single_tab_wait: 50,
                    isacloud_single_tab_steal_after: 50,
                },
                async (_converse) => {
                    useUniqueTab(_converse);
                    const other = holdLock(name);
                    await u.waitUntil(() => isHeld(name));

                    const login = _converse.api.user.login('romeo@montague.lit/orchard', 'secret');
                    const notice = await u.waitUntil(() =>
                        document.querySelector('converse-isacloud-single-tab-notice'),
                    );
                    const button = await u.waitUntil(() => notice.querySelector('.isacloud-single-tab__use'));
                    expect(notice.querySelector('.isacloud-single-tab__title').textContent.trim()).toBe(
                        'isaCloud is open in another tab',
                    );
                    expect(button.textContent.trim()).toBe('Use in this tab');
                    expect(_converse.api.connection.connected()).toBe(false);

                    // The other tab does not answer, so the lock is stolen from it.
                    button.click();
                    await login;

                    expect(_converse.api.connection.connected()).toBe(true);
                    expect(document.querySelector('converse-isacloud-single-tab-notice')).toBeNull();
                    expect((await other.request)?.name).toBe('AbortError');
                    other.release();
                },
            ),
        );

        it(
            'is not gated when the setting is off',
            mock.initConverse(converse, [], { ...BASE, isacloud_single_tab_wait: 50 }, async (_converse) => {
                useUniqueTab(_converse);
                const other = holdLock(name);
                await u.waitUntil(() => isHeld(name));

                await _converse.api.user.login('romeo@montague.lit/orchard', 'secret');
                expect(_converse.api.connection.connected()).toBe(true);
                expect(document.querySelector('converse-isacloud-single-tab-notice')).toBeNull();
                other.release();
            }),
        );
    });
});
