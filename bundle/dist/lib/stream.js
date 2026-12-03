/** Bridge between the `llm/stream` waterfall and the provider semaphores. */
/**
 * Create the `llm/stream` listener reserving one permit per call.
 * @param of resolves the semaphore for one provider route.
 * @returns the waterfall listener.
 */
export function createStreamListener(of) {
    return async function* llmConcurrencyLimitStream(options, next) {
        const semaphore = of(options.provider);
        await semaphore.acquire(options.signal);
        try {
            yield* next();
        }
        finally {
            semaphore.release();
        }
    };
}
