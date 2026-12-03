/** Assertion suite for the llm/stream concurrency bridge (plain async functions). */

import assert from 'node:assert/strict'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import { createSemaphoreRegistry } from './semaphore.js'
import { createHoldTracker } from './holds.js'
import { createStreamListener } from './stream.js'
import { runChosen, type TestCase } from './test-runner.js'

/** @param values chunk values to yield. */
async function* chunks(values: number[]): AsyncIterable<StreamChunk> {
  for (const value of values) {
    yield { type: 'text', text: String(value) } as unknown as StreamChunk
  }
}

/** Stream that throws mid-flight. */
async function* failingChunks(values: number[]): AsyncIterable<StreamChunk> {
  for (const value of values) {
    yield { type: 'text', text: String(value) } as unknown as StreamChunk
  }
  throw new Error('stream failed')
}

/** Minimal route options for the listener (no session: per-request permits). */
const options = (provider: string, signal?: AbortSignal): GenerateOptions =>
  ({ provider, signal }) as GenerateOptions

/** Named test cases run in order by scripts/run-tests.ts. */
export const tests: Record<string, TestCase> = {
  'takes the permit on first iteration and releases it on completion': async () => {
    const registry = createSemaphoreRegistry(1, {})
    const listener = createStreamListener(createHoldTracker(registry.of))
    const stream = listener(options('mock'), () => chunks([1, 2]))

    assert.equal(registry.stats().mock, undefined, 'no permit before iteration begins')
    const seen: string[] = []
    for await (const chunk of stream) {
      seen.push(String((chunk as { text: string }).text))
      if (seen.at(-1) === '1') assert.equal(registry.stats().mock?.active, 1, 'permit held during streaming')
    }
    assert.deepEqual(seen, ['1', '2'])
    assert.equal(registry.stats().mock?.active, 0, 'permit released after the stream settles')
  },

  'releases the permit when the consumer closes the stream early': async () => {
    const registry = createSemaphoreRegistry(1, {})
    const listener = createStreamListener(createHoldTracker(registry.of))
    for await (const chunk of listener(options('mock'), () => chunks([1, 2, 3]))) {
      if ((chunk as { text: string }).text === '2') break
    }
    assert.equal(registry.stats().mock?.active, 0)
  },

  'releases the permit when the stream throws': async () => {
    const registry = createSemaphoreRegistry(1, {})
    const listener = createStreamListener(createHoldTracker(registry.of))
    let caught: unknown
    try {
      for await (const chunk of listener(options('mock'), () => failingChunks([1]))) {
        void chunk
      }
    } catch (error) {
      caught = error
    }
    assert.match(String((caught as Error)?.message), /stream failed/)
    assert.equal(registry.stats().mock?.active, 0)
  },

  'ten callers with four slots: four run, six wait, all complete': async () => {
    const registry = createSemaphoreRegistry(4, {})
    const listener = createStreamListener(createHoldTracker(registry.of))
    const running: number[] = []
    const done: number[] = []

    const streams = Array.from({ length: 10 }, (_unused, index) => {
      const tag = index
      return listener(options('mock'), () => (async function* () {
        running.push(tag)
        await new Promise((resolve) => setTimeout(resolve, 5))
        yield 'x' as unknown as StreamChunk
        done.push(tag)
      })())
    })

    // Start iteration of every call; the first four acquires resolve immediately.
    const readers = streams.map(async (stream) => {
      for await (const chunk of stream) void chunk
      return true
    })

    await new Promise((resolve) => setTimeout(resolve, 1))
    assert.equal(registry.stats().mock?.active, 4, 'exactly four streams hold permits')
    assert.equal(registry.stats().mock?.queued, 6, 'six callers wait for a free slot')
    assert.equal(running.length, 4, 'only slot holders reached the adapter stream')

    await Promise.all(readers)
    assert.equal(done.length, 10)
    assert.equal(registry.stats().mock?.active, 0)
    assert.equal(registry.stats().mock?.queued, 0)
  },
}

runChosen(tests)
