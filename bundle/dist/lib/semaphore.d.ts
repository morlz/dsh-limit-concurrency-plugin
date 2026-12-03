/** FIFO counting semaphore shared by all sessions of one provider route. */
/** One queued caller awaiting a permit grant. */
interface PermitWaiter {
    resolve: () => void;
    reject: (reason: unknown) => void;
    settled: boolean;
}
/** Live permit counts of one provider route. */
export interface SemaphoreStats {
    active: number;
    queued: number;
}
/** Error thrown when an abort cancels a queued acquisition. */
export declare class AbortedError extends Error {
    /** Provider route whose request was cancelled while queued. */
    readonly provider: string;
    constructor(provider: string);
}
/**
 * Counting semaphore with a strict FIFO queue.
 *
 * `active` tracks current holders; queued callers resolve in arrival order.
 * The grant synchronously increments `active` so the limit invariant holds
 * the moment the promise settles, and `#cancel` guards with `settled` so a
 * grant and an abort can never both settle one waiter.
 */
export declare class ProviderSemaphore {
    #private;
    /** Maximum concurrent permits; rebound by the registry on config edits. */
    limit: number;
    /** Number of permits currently held. */
    active: number;
    /** FIFO queue of waiting callers (read-only in spirit). */
    queue: PermitWaiter[];
    /** Label used in abort diagnostics. */
    providerLabel: string;
    /** @param limit maximum concurrent permits, positive integer. */
    constructor(limit: number);
    /**
     * Reserve one permit. Resolves immediately while the limit has free slots;
     * otherwise the call joins the FIFO queue and resolves only when an active
     * holder releases its permit.
     * @param signal cancels the queue wait with an AbortError.
     * @returns resolves once the permit is held.
     */
    acquire(signal?: AbortSignal): Promise<void>;
    /**
     * Return one held permit and hand it straight to the longest-waiting
     * queued caller. The transfer increments the queue's active count
     * synchronously, so the limit invariant holds the moment the grant
     * resolves, and a later abort of that granted caller finds
     * {@link PermitWaiter.settled} and cannot leak the permit.
     * @throws {RangeError} when releasing a permit the semaphore never granted.
     */
    release(): void;
}
/** A limit, or a getter re-read on every route access (volatile config). */
export type LimitSource = number | (() => number);
/** Per-provider overrides, or a getter re-read on every route access. */
export type OverridesSource = Record<string, number> | (() => Record<string, number>);
/** Per-provider registry of lazily created semaphores. */
export interface SemaphoreRegistry {
    /** Semaphore for one provider route, created on first use. */
    of: (provider: string) => ProviderSemaphore;
    /** Live per-provider permit counts of all created routes. */
    stats: () => Record<string, SemaphoreStats>;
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
export declare function createSemaphoreRegistry(defaultLimit: LimitSource, overrides: OverridesSource): SemaphoreRegistry;
export {};
