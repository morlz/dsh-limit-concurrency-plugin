/** Bridge between the `llm/stream` waterfall and the provider semaphores. */

import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import type { ProviderSemaphore } from './semaphore.js'

/** Continuation invoking the rest of the `llm/stream` waterfall. */
export type StreamNext = () => AsyncIterable<StreamChunk>

/** Waterfall listener shape for the `llm/stream` event. */
export type StreamListener = (this: unknown, options: GenerateOptions, next: StreamNext) => AsyncIterable<StreamChunk>

/**
 * Create the `llm/stream` listener reserving one permit per call.
 * @param of resolves the semaphore for one provider route.
 * @returns the waterfall listener.
 */
export function createStreamListener(of: (provider: string) => ProviderSemaphore): StreamListener {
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
