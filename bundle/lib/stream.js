/** Waterfall bridge that binds one llm/stream call to a provider permit. */

/**
 * Build the `llm/stream` waterfall listener.
 *
 * The permit is taken when iteration of the returned stream begins, so a
 * call that is prepared but never consumed never occupies a slot. The
 * permit is returned when the stream settles, throws, is aborted, or is
 * closed early by the consumer, because the generator's finally block runs
 * on every completion path of the async iteration protocol.
 *
 * @param {(provider: string) => { acquire: (signal?: AbortSignal) => Promise<void>, release: () => void }} of
 *   resolves the semaphore that owns one provider route.
 * @returns {import('@deepseek-ai/cordis').EventListener<'llm/stream'>} waterfall listener.
 */
export function createStreamListener(of) {
  return async function* llmConcurrencyLimitStream(options, next) {
    const semaphore = of(options.provider)
    await semaphore.acquire(options.signal)
    try {
      yield* next()
    } finally {
      semaphore.release()
    }
  }
}
