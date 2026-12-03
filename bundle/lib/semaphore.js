/** FIFO counting semaphore shared by all sessions of one provider route. */

/** @typedef {{ resolve: () => void, reject: (reason: unknown) => void, settled: boolean }} PermitWaiter */

export class AbortedError extends Error {
  /** @param {string} provider provider route whose request was cancelled while queued. */
  constructor(provider) {
    super(`llm-concurrency-limit: request queued for provider '${provider}' was aborted`)
    this.name = 'AbortError'
    this.provider = provider
  }
}

export class ProviderSemaphore {
  /** @param {number} limit maximum concurrent permits, positive integer. */
  constructor(limit) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError(`llm-concurrency-limit: concurrency limit must be a positive integer, got ${limit}`)
    }
    /** @type {number} */
    this.limit = limit
    /** @type {number} */
    this.active = 0
    /** @type {PermitWaiter[]} */
    this.queue = []
  }

  /**
   * Reserve one permit. Resolves immediately while the limit has free slots;
   * otherwise the call joins the FIFO queue and resolves only when an active
   * holder releases its permit.
   * @param {AbortSignal} [signal] cancels the queue wait with an AbortError.
   * @returns {Promise<void>} resolves once the permit is held.
   */
  acquire(signal) {
    if (signal?.aborted) return Promise.reject(new AbortedError(this.providerLabel))
    if (this.active < this.limit) {
      this.active += 1
      return Promise.resolve()
    }
    return new Promise((resolve, reject) => {
      /** @type {PermitWaiter} */
      const waiter = {
        resolve: () => {
          this.active += 1
          waiter.settled = true
          resolve()
        },
        reject: (reason) => {
          waiter.settled = true
          reject(reason)
        },
        settled: false,
      }
      this.queue.push(waiter)
      if (signal !== undefined) {
        signal.addEventListener('abort', () => this.#cancel(waiter, signal))
      }
    })
  }

  /**
   * Return one held permit and hand it straight to the longest-waiting
   * queued caller. The transfer increments the queue's active count
   * synchronously, so the limit invariant holds the moment the grant
   * resolves, and a later abort of that granted caller finds
   * {@link PermitWaiter.settled} and cannot leak the permit.
   */
  release() {
    if (this.active <= 0) {
      throw new RangeError('llm-concurrency-limit: release() called without a held permit')
    }
    this.active -= 1
    const next = this.queue.shift()
    if (next === undefined) return
    next.resolve()
  }

  /**
   * Drop a queued waiter cancelled by its abort signal. The synchronous
   * settled guard runs before any queued grant can race the abort event.
   * @param {PermitWaiter} waiter
   * @param {AbortSignal} signal
   */
  #cancel(waiter, signal) {
    // A queued grant runs as a microtask before the next macrotask, so this
    // synchronous settled guard always wins the race against an abort event.
    if (waiter.settled) return
    waiter.settled = true
    const index = this.queue.indexOf(waiter)
    if (index !== -1) this.queue.splice(index, 1)
    // Reject from a macrotask: some runtimes starve the microtask queue when
    // a promise is rejected synchronously inside abort-event dispatch, and a
    // one-tick delay is invisible to the queued caller. Settled is raised
    // synchronously above, so no queued grant can claim this waiter in the gap.
    setTimeout(() => waiter.reject(new AbortedError(this.providerLabel)), 0)
  }

  /** @type {string} Label used in abort diagnostics. */
  providerLabel = 'unknown'
}

/**
 * Create a per-provider registry of semaphores with hot-usable limits.
 *
 * Limits are read through getters on every route access, so a volatile
 * configuration field edited in the UI rebinds running routes without a
 * restart while active permits and queue positions survive.
 * @param {number | (() => number)} defaultLimit limit for providers without an override.
 * @param {Record<string, number> | (() => Record<string, number>)} overrides per-provider limit overrides.
 * @returns {{ of: (provider: string) => ProviderSemaphore, stats: () => Record<string, { active: number, queued: number }> }}
 */
export function createSemaphoreRegistry(defaultLimit, overrides) {
  const defaultLimitOf = typeof defaultLimit === 'function' ? defaultLimit : () => defaultLimit
  const overridesOf = typeof overrides === 'function' ? overrides : () => overrides
  /** @type {Map<string, ProviderSemaphore>} */
  const semaphores = new Map()
  const limitFor = (provider) => overridesOf()[provider] ?? defaultLimitOf()

  const of = (provider) => {
    let semaphore = semaphores.get(provider)
    if (semaphore === undefined) {
      semaphore = new ProviderSemaphore(limitFor(provider))
      semaphore.providerLabel = provider
      semaphores.set(provider, semaphore)
    } else if (semaphore.limit !== limitFor(provider)) {
      // A limit edited in configuration rebinds the route on next acquisition;
      // active holders keep their permit and queued callers keep their place.
      semaphore.limit = limitFor(provider)
    }
    return semaphore
  }

  const stats = () => {
    /** @type {Record<string, { active: number, queued: number }>} */
    const result = {}
    for (const [provider, semaphore] of semaphores) {
      result[provider] = { active: semaphore.active, queued: semaphore.queue.length }
    }
    return result
  }

  return { of, stats }
}
