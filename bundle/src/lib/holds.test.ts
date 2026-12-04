/** Assertion suite for conversation-scoped provider holds. */

import assert from 'node:assert/strict'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import { createSemaphoreRegistry, type SemaphoreRegistry } from './semaphore.js'
import { createHoldTracker, type ConversationHoldTracker } from './holds.js'
import { createStreamListener } from './stream.js'
import { runChosen, type TestCase } from './test-runner.js'

/** Resolve after the microtask queue drains, letting queued grants land. */
const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

/** Macrotask settle: lets a full grant-transfer chain of hops land. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10))

/** Route options for a session-stamped request. */
const options = (provider: string, sessionId?: string, signal?: AbortSignal): GenerateOptions =>
  ({ provider, sessionId, signal }) as unknown as GenerateOptions

/** A gated adapter stream: iteration blocks until the test opens it. */
function gated(tag: string, started: string[], finished: string[]) {
  let open = () => {}
  const gate = new Promise<void>((resolve) => {
    open = resolve
  })
  const next = async function* (): AsyncIterable<StreamChunk> {
    started.push(tag)
    await gate
    yield 'x' as unknown as StreamChunk
    finished.push(tag)
  }
  return { open, next }
}

/** Wire a fresh registry + tracker + listener triple. */
function harness(defaultLimit = 1): {
  registry: SemaphoreRegistry
  tracker: ConversationHoldTracker
  listen: ReturnType<typeof createStreamListener>
} {
  const registry = createSemaphoreRegistry(defaultLimit, {})
  const tracker = createHoldTracker(registry.of)
  return { registry, tracker, listen: createStreamListener(tracker) }
}

/** Drain a plain (non-gated) stream to completion. */
async function request(listen: ReturnType<typeof createStreamListener>, provider: string, sessionId?: string): Promise<void> {
  const next = async function* (): AsyncIterable<StreamChunk> {
    yield 'x' as unknown as StreamChunk
  }
  for await (const chunk of listen(options(provider, sessionId), next)) void chunk
}

/** Named test cases run in order by scripts/run-tests.ts. */
export const tests: Record<string, TestCase> = {
  'a running session keeps its permit between requests': async () => {
    const { registry, tracker, listen } = harness()
    tracker.markStatus('alpha-1', true)
    await request(listen, 'mock', 'alpha-1')
    assert.equal(registry.stats().mock?.active, 1, 'permit survives the gap after the first request')
    assert.deepEqual(registry.stats().mock?.holders, ['alpha-1'])
    tracker.markStatus('alpha-1', false)
    assert.equal(registry.stats().mock?.active, 0, 'turn end releases the conversation hold')
  },

  'two running conversations serialize per conversation': async () => {
    const { registry, tracker, listen } = harness()
    const started: string[] = []
    const finished: string[] = []
    tracker.markStatus('alpha-1', true)
    tracker.markStatus('beta-2', true)

    const first = gated('a', started, finished)
    const second = gated('b', started, finished)
    const readers = [
      (async () => {
        for await (const chunk of listen(options('mock', 'alpha-1'), first.next)) void chunk
      })(),
      (async () => {
        for await (const chunk of listen(options('mock', 'beta-2'), second.next)) void chunk
      })(),
    ]
    await flush()
    assert.equal(started.length, 1, 'only the first conversation generates')
    assert.equal(registry.stats().mock?.queued, 1, 'the second conversation waits in the FIFO queue')

    tracker.markStatus('alpha-1', false)
    first.open()
    await settle()
    assert.deepEqual(started, ['a', 'b'], 'the permit transfers to the queued conversation when the turn ends')
    tracker.markStatus('beta-2', false)
    second.open()
    await Promise.all(readers)
    assert.equal(registry.stats().mock?.active, 0)
  },

  'concurrent requests of one session share one permit': async () => {
    const { registry, tracker, listen } = harness()
    const started: string[] = []
    const finished: string[] = []
    tracker.markStatus('alpha-1', true)

    const first = gated('a', started, finished)
    const second = gated('b', started, finished)
    const readers = Promise.all([
      (async () => {
        for await (const chunk of listen(options('mock', 'alpha-1'), first.next)) void chunk
      })(),
      (async () => {
        for await (const chunk of listen(options('mock', 'alpha-1'), second.next)) void chunk
      })(),
    ])
    await flush()
    assert.equal(registry.stats().mock?.active, 1, 'the session joined its own hold instead of queueing twice')
    assert.equal(registry.stats().mock?.queued, 0)
    assert.deepEqual(started, ['a', 'b'], 'both streams run on the shared permit')

    tracker.markStatus('alpha-1', false)
    first.open()
    second.open()
    await readers
    assert.equal(registry.stats().mock?.active, 0)
  },

  'a session outside a turn keeps per-request permits': async () => {
    const { registry, tracker, listen } = harness()
    tracker.markStatus('alpha-1', true)
    tracker.markStatus('alpha-1', false)
    await request(listen, 'mock', 'alpha-1')
    assert.equal(registry.stats().mock?.active, 0, 'idle auxiliary calls never hold across requests')
    await request(listen, 'mock', 'alpha-1')
    assert.equal(registry.stats().mock?.active, 0)
  },

  'idle drain waits for the in-flight stream': async () => {
    const { registry, tracker, listen } = harness()
    const started: string[] = []
    const finished: string[] = []
    tracker.markStatus('alpha-1', true)

    const stream = gated('a', started, finished)
    const reading = (async () => {
      for await (const chunk of listen(options('mock', 'alpha-1'), stream.next)) void chunk
    })()
    await flush()
    assert.equal(started.length, 1)
    tracker.markStatus('alpha-1', false)
    assert.equal(registry.stats().mock?.active, 1, 'the hold drains only after the live stream settles')

    stream.open()
    await reading
    assert.equal(registry.stats().mock?.active, 0)
  },

  'an aborted queue wait leaves no phantom place or permit': async () => {
    const { registry, tracker, listen } = harness()
    const started: string[] = []
    const finished: string[] = []
    tracker.markStatus('alpha-1', true)
    tracker.markStatus('beta-2', true)
    tracker.markStatus('gamma-3', true)

    const holder = gated('a', started, finished)
    const holderReading = (async () => {
      for await (const chunk of listen(options('mock', 'alpha-1'), holder.next)) void chunk
    })()
    await flush()

    const controller = new AbortController()
    const cancelled = listen(options('mock', 'beta-2', controller.signal), gated('b', started, finished).next)
    const cancelledReading = (async () => {
      let caught: unknown
      try {
        for await (const chunk of cancelled) void chunk
      } catch (error) {
        caught = error
      }
      return caught
    })()
    await flush()
    assert.equal(registry.stats().mock?.queued, 1, 'beta-2 waits behind the holder')

    controller.abort()
    const caught = await cancelledReading
    assert.equal((caught as Error | undefined)?.name, 'AbortError')
    assert.equal(registry.stats().mock?.queued, 0, 'the cancelled conversation left the queue')

    tracker.markStatus('alpha-1', false)
    holder.open()
    await holderReading
    await request(listen, 'mock', 'gamma-3')
    assert.ok(finished.includes('a'), 'the freed permit went to live work, not the cancelled wait')
    tracker.markStatus('gamma-3', false)
    tracker.markStatus('beta-2', false)
    assert.equal(registry.stats().mock?.active, 0)
  },

  'markGone releases a quiet conversation hold': async () => {
    const { registry, tracker, listen } = harness()
    tracker.markStatus('alpha-1', true)
    await request(listen, 'mock', 'alpha-1')
    assert.equal(registry.stats().mock?.active, 1)
    tracker.markGone('alpha-1')
    assert.equal(registry.stats().mock?.active, 0, 'a disposed session never strands its permit')
  },

  'a wait_agent pause releases the quiet hold and re-holds on resume': async () => {
    const { registry, tracker, listen } = harness()
    const started: string[] = []
    const finished: string[] = []
    tracker.markStatus('alpha-1', true)
    await request(listen, 'mock', 'alpha-1')
    assert.equal(registry.stats().mock?.active, 1, 'the running conversation holds between requests')

    tracker.markStatus('beta-2', true)
    const subagent = gated('b', started, finished)
    const subagentReading = (async () => {
      for await (const chunk of listen(options('mock', 'beta-2'), subagent.next)) void chunk
    })()
    await flush()
    assert.equal(registry.stats().mock?.queued, 1, 'the subagent waits behind the parent hold')

    tracker.markWaiting('alpha-1', true)
    await settle()
    assert.deepEqual(started, ['b'], 'the paused conversation releases the slot for its subagent')
    assert.deepEqual(registry.stats().mock?.holders, ['beta-2'])

    tracker.markWaiting('alpha-1', false)
    const rehold = request(listen, 'mock', 'alpha-1')
    tracker.markStatus('beta-2', false)
    subagent.open()
    await subagentReading
    await rehold
    assert.deepEqual(registry.stats().mock?.holders, ['alpha-1'], 'the resumed conversation re-holds for the rest of its turn')
    tracker.markStatus('alpha-1', false)
    assert.equal(registry.stats().mock?.active, 0)
  },

  'a waiting conversation drains its in-flight stream first': async () => {
    const { registry, tracker, listen } = harness()
    const started: string[] = []
    const finished: string[] = []
    tracker.markStatus('alpha-1', true)

    const stream = gated('a', started, finished)
    const reading = (async () => {
      for await (const chunk of listen(options('mock', 'alpha-1'), stream.next)) void chunk
    })()
    tracker.markStatus('beta-2', true)
    const subagent = gated('b', started, finished)
    const subagentReading = (async () => {
      for await (const chunk of listen(options('mock', 'beta-2'), subagent.next)) void chunk
    })()
    await flush()
    assert.deepEqual(started, ['a'])

    tracker.markWaiting('alpha-1', true)
    assert.equal(registry.stats().mock?.active, 1, 'the hold drains only after the live stream settles')
    stream.open()
    await reading
    await settle()
    assert.deepEqual(started, ['a', 'b'], 'the freed permit transfers to the longest-waiting conversation')
    tracker.markStatus('beta-2', false)
    subagent.open()
    await subagentReading
    assert.equal(registry.stats().mock?.active, 0)
  },

  'stats label holders and waiters': async () => {
    const { registry, tracker, listen } = harness()
    const started: string[] = []
    const finished: string[] = []
    tracker.markStatus('alpha-1', true)
    tracker.markStatus('beta-2', true)

    const holder = gated('a', started, finished)
    const waiter = gated('b', started, finished)
    const readers = [
      (async () => {
        for await (const chunk of listen(options('mock', 'alpha-1'), holder.next)) void chunk
      })(),
      (async () => {
        for await (const chunk of listen(options('mock', 'beta-2'), waiter.next)) void chunk
      })(),
    ]
    await flush()
    assert.deepEqual(registry.stats().mock?.holders, ['alpha-1'])
    assert.deepEqual(registry.stats().mock?.waiting, ['beta-2'])

    tracker.markStatus('alpha-1', false)
    tracker.markStatus('beta-2', false)
    holder.open()
    waiter.open()
    await Promise.all(readers)
    assert.deepEqual(registry.stats().mock?.holders, [])
    assert.deepEqual(registry.stats().mock?.waiting, [])
  },
}

runChosen(tests)
