/** Assertion suite for the FIFO provider semaphore (plain async functions). */
import assert from 'node:assert/strict';
import { AbortedError, ProviderSemaphore, createSemaphoreRegistry } from './semaphore.js';
/** Resolve after the microtask queue drains, letting queued grants land. */
const flush = async () => {
    await Promise.resolve();
    await Promise.resolve();
};
/** CLI filter: keep only the test named by `--only <name>` in argv. */
function applyOnlyFilter(tests) {
    const index = process.argv.indexOf('--only');
    if (index === -1)
        return tests;
    const only = process.argv[index + 1];
    if (only === undefined || !Object.prototype.hasOwnProperty.call(tests, only)) {
        throw new Error(`semaphore.test: unknown --only test name '${only ?? '(missing)'}'`);
    }
    return { [only]: tests[only] };
}
/** Named test cases run in order by scripts/run-tests.ts. */
export const tests = applyOnlyFilter({
    'rejects a non-positive or fractional limit'() {
        assert.throws(() => new ProviderSemaphore(0), RangeError);
        assert.throws(() => new ProviderSemaphore(-1), RangeError);
        assert.throws(() => new ProviderSemaphore(1.5), RangeError);
    },
    'grants up to the limit immediately and queues the rest': async () => {
        const semaphore = new ProviderSemaphore(2);
        await semaphore.acquire();
        await semaphore.acquire();
        assert.equal(semaphore.active, 2);
        let third = false;
        const pending = semaphore.acquire().then(() => {
            third = true;
        });
        await flush();
        assert.equal(third, false, 'third caller must wait for a free slot');
        assert.equal(semaphore.queue.length, 1);
        semaphore.release();
        await pending;
        assert.equal(third, true);
        assert.equal(semaphore.active, 2, 'the released permit transfers to the queued caller');
    },
    'serves queued callers in FIFO order': async () => {
        const semaphore = new ProviderSemaphore(1);
        await semaphore.acquire();
        const order = [];
        const waits = ['a', 'b', 'c'].map((tag) => semaphore.acquire().then(() => {
            order.push(tag);
            semaphore.release();
        }));
        semaphore.release();
        await Promise.all(waits);
        assert.deepEqual(order, ['a', 'b', 'c']);
    },
    'rejects immediately when the abort signal is already aborted': async () => {
        const semaphore = new ProviderSemaphore(1);
        const controller = new AbortController();
        controller.abort();
        let caught;
        try {
            await semaphore.acquire(controller.signal);
        }
        catch (error) {
            caught = error;
        }
        assert.ok(caught instanceof AbortedError, 'early abort rejects with the plugin AbortError');
        assert.equal(semaphore.active, 0);
    },
    'cancels a queued caller when its signal aborts': async () => {
        const semaphore = new ProviderSemaphore(1);
        semaphore.providerLabel = 'mock';
        await semaphore.acquire();
        const controller = new AbortController();
        const queued = semaphore.acquire(controller.signal);
        await flush();
        controller.abort();
        let caught;
        try {
            await queued;
        }
        catch (error) {
            assert.ok(error instanceof AbortedError, 'queued abort rejects with the plugin AbortError');
            caught = error;
        }
        assert.equal(caught?.name, 'AbortError');
        assert.equal(semaphore.queue.length, 0);
        await semaphore.acquire();
        assert.equal(semaphore.active, 1, 'a cancelled waiter leaves no phantom permit');
    },
    'abort after a queued grant cannot strand the granted permit': async () => {
        const semaphore = new ProviderSemaphore(1);
        await semaphore.acquire();
        const controller = new AbortController();
        const queued = semaphore.acquire(controller.signal);
        await flush();
        semaphore.release();
        await queued;
        assert.equal(semaphore.active, 1, 'the grant owns a slot the moment it resolves');
        controller.abort();
        await flush();
        assert.equal(semaphore.active, 1, 'a late abort leaves no phantom permit and never goes negative');
        semaphore.release();
        assert.equal(semaphore.active, 0);
    },
    'release without a held permit throws'() {
        const semaphore = new ProviderSemaphore(1);
        assert.throws(() => semaphore.release(), RangeError);
    },
    'registry applies per-provider overrides and a shared default': async () => {
        const registry = createSemaphoreRegistry(2, { slow: 1 });
        const fast = registry.of('fast');
        const slow = registry.of('slow');
        assert.equal(fast.limit, 2);
        assert.equal(slow.limit, 1);
        assert.equal(registry.of('fast'), fast, 'one semaphore per provider route');
        await slow.acquire();
        let queued = false;
        const pending = slow.acquire().then(() => {
            queued = true;
        });
        await flush();
        assert.equal(queued, false);
        assert.deepEqual(registry.stats(), { fast: { active: 0, queued: 0 }, slow: { active: 1, queued: 1 } });
        slow.release();
        await pending;
    },
    'registry rebinds a limit edited in configuration'() {
        const overrides = { deepseek: 2 };
        const registry = createSemaphoreRegistry(4, overrides);
        const deepseek = registry.of('deepseek');
        assert.equal(deepseek.limit, 2);
        overrides.deepseek = 1;
        assert.equal(registry.of('deepseek').limit, 1);
        registry.of('other');
        // The default route keeps the default limit.
        assert.equal(registry.of('other').limit, 4);
        // Getter-fed routes (volatile config) rebind on next access.
        let defaultLimit = 2;
        const hot = createSemaphoreRegistry(() => defaultLimit, () => ({ mock: 5 }));
        assert.equal(hot.of('mock').limit, 5);
        defaultLimit = 7;
        assert.equal(hot.of('mock').limit, 5, 'overrides keep precedence after rebinding');
        assert.equal(hot.of('other').limit, 7);
    },
});
