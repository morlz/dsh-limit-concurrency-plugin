/**
 * Bridge between the `llm/stream` waterfall and the conversation holds.
 *
 * Loop-built requests carry `sessionId`; the tracker turns those into
 * conversation-scoped permits that survive the tool-call gaps inside one
 * turn. Requests without a session keep a plain per-request permit.
 */

import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import type { ConversationHoldTracker } from './holds.js'

/** Continuation invoking the rest of the `llm/stream` waterfall. */
export type StreamNext = () => AsyncIterable<StreamChunk>

/** Waterfall listener shape for the `llm/stream` event. */
export type StreamListener = (this: unknown, options: GenerateOptions, next: StreamNext) => AsyncIterable<StreamChunk>

/**
 * Create the `llm/stream` listener that runs every call through the hold
 * tracker, so one conversation keeps its provider slot between requests.
 * @param tracker conversation hold tracker in front of the semaphores.
 * @returns the waterfall listener.
 */
export function createStreamListener(tracker: ConversationHoldTracker): StreamListener {
  return async function* llmConcurrencyLimitStream(options, next) {
    const leave = await tracker.enter({
      provider: options.provider,
      sessionId: options.sessionId,
      signal: options.signal,
    })
    try {
      yield* next()
    } finally {
      leave()
    }
  }
}
