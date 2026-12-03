/** FIFO counting semaphore shared by all sessions of one provider route. */
/** Error thrown when an abort cancels a queued acquisition. */
export class AbortedError extends Error {
    /** Provider route whose request was cancelled while queued. */
    provider;
    constructor(provider) {
        super(`llm-concurrency-limit: request queued for provider '${provider}' was aborted`);
        this.name = 'AbortError';
        this.provider = provider;
    }
}
/**
 * Counting semaphore with a strict FIFO queue.
 *
 * `active` tracks current holders; queued callers resolve in arrival order.
 * The grant synchronously increments `active` so the limit invariant holds
 * the moment the promise settles, and `#cancel` guards with `settled` so a
 * grant and an abort can never both settle one waiter.
 */
export class ProviderSemaphore {
    /** Maximum concurrent permits; rebound by the registry on config edits. */
    limit;
    /** Number of permits currently held. */
    active = 0;
    /** FIFO queue of waiting callers (read-only in spirit). */
    queue = [];
    /** Label used in abort diagnostics. */
    providerLabel = 'unknown';
    /** @param limit maximum concurrent permits, positive integer. */
    constructor(limit) {
        if (!Number.isInteger(limit) || limit < 1) {
            throw new RangeError(`llm-concurrency-limit: concurrency limit must be a positive integer, got ${limit}`);
        }
        this.limit = limit;
    }
    /**
     * Reserve one permit. Resolves immediately while the limit has free slots;
     * otherwise the call joins the FIFO queue and resolves only when an active
     * holder releases its permit.
     * @param signal cancels the queue wait with an AbortError.
     * @returns resolves once the permit is held.
     */
    acquire(signal) {
        if (signal?.aborted)
            return Promise.reject(new AbortedError(this.providerLabel));
        if (this.active < this.limit) {
            this.active += 1;
            return Promise.resolve();
        }
        return new Promise((resolve, reject) => {
            const waiter = {
                resolve: () => {
                    this.active += 1;
                    waiter.settled = true;
                    resolve();
                },
                reject: (reason) => {
                    waiter.settled = true;
                    reject(reason);
                },
                settled: false,
            };
            this.queue.push(waiter);
            if (signal !== undefined) {
                signal.addEventListener('abort', () => this.#cancel(waiter, signal));
            }
        });
    }
    /**
     * Return one held permit and hand it straight to the longest-waiting
     * queued caller. The transfer increments the queue's active count
     * synchronously, so the limit invariant holds the moment the grant
     * resolves, and a later abort of that granted caller finds
     * {@link PermitWaiter.settled} and cannot leak the permit.
     * @throws {RangeError} when releasing a permit the semaphore never granted.
     */
    release() {
        if (this.active <= 0) {
            throw new RangeError('llm-concurrency-limit: release() called without a held permit');
        }
        this.active -= 1;
        const next = this.queue.shift();
        if (next === undefined)
            return;
        next.resolve();
    }
    /**
     * Drop a queued waiter cancelled by its abort signal. The synchronous
     * settled guard runs before any queued grant can race the abort event.
     */
    #cancel(waiter, _signal) {
        // A queued grant runs as a microtask before the next macrotask, so this
        // synchronous settled guard always wins the race against an abort event.
        if (waiter.settled)
            return;
        waiter.settled = true;
        const index = this.queue.indexOf(waiter);
        if (index !== -1)
            this.queue.splice(index, 1);
        // Reject from a macrotask: some runtimes starve the microtask queue when
        // a promise is rejected synchronously inside abort-event dispatch, and a
        // one-tick delay is invisible to the queued caller. Settled is raised
        // synchronously above, so no queued grant can claim this waiter in the gap.
        setTimeout(() => waiter.reject(new AbortedError(this.providerLabel)), 0);
    }
}
/**
 * Create a per-provider registry of semaphores with hot-usable limits.
 *
 * Limits are read through getters on every route access, so a volatile
 * configuration field edited in the UI rebinds running routes without a
 * restart while active permits and queue positions survive.
 * @param defaultLimit limit for providers without an override.
 * @param overrides per-provider limit overrides.
 * @returns the registry.
 */
export function createSemaphoreRegistry(defaultLimit, overrides) {
    const defaultLimitOf = typeof defaultLimit === 'function' ? defaultLimit : () => defaultLimit;
    const overridesOf = typeof overrides === 'function' ? overrides : () => overrides;
    const semaphores = new Map();
    const limitFor = (provider) => overridesOf()[provider] ?? defaultLimitOf();
    const of = (provider) => {
        let semaphore = semaphores.get(provider);
        if (semaphore === undefined) {
            semaphore = new ProviderSemaphore(limitFor(provider));
            semaphore.providerLabel = provider;
            semaphores.set(provider, semaphore);
        }
        else if (semaphore.limit !== limitFor(provider)) {
            // A limit edited in configuration rebinds the route on next acquisition;
            // active holders keep their permit and queued callers keep their place.
            semaphore.limit = limitFor(provider);
        }
        return semaphore;
    };
    const stats = () => {
        const result = {};
        for (const [provider, semaphore] of semaphores) {
            result[provider] = { active: semaphore.active, queued: semaphore.queue.length };
        }
        return result;
    };
    return { of, stats };
}
