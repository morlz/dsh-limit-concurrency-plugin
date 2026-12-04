/**
 * Conversation-scoped provider holds.
 *
 * A running conversation keeps one provider permit for its whole turn —
 * across tool calls and between model requests — so its next request hits
 * the provider prompt cache instead of interleaving with other
 * conversations. The Host's `api-session/status` event (the signal behind
 * the Stop square) marks the end of a turn; the permit then drains with
 * the session's in-flight streams and transfers to the longest-waiting
 * conversation. A turn paused in `wait_agent` is no longer generating:
 * `markWaiting(true)` releases its quiet hold so its own subagents can
 * generate, and the conversation re-holds on its next request. Subagents
 * are ordinary sessions: separate conversations that queue independently.
 */

import { AbortedError, type ProviderSemaphore } from './semaphore.js'

/** One session's permit on one provider route and its joined streams. */
interface ConversationHold {
  /** Streams that entered through this hold and have not finished. */
  inFlight: number
  /** The leader's acquire resolved: the semaphore permit is held. */
  granted: boolean
  /** Shared grant promise; streams that join the hold await the same grant. */
  grant: Promise<void>
  /** The leader's acquire failed; no further stream may join. */
  discarded: boolean
  /** The session ended its turn while streams were still in flight. */
  draining: boolean
  /** Semaphore label naming the owning session. */
  label: string
}

/** One routed model call the stream listener wants to protect. */
export interface HoldRequest {
  /** Provider route of the request. */
  provider: string
  /** Session that stamped the request, if the agent loop provided one. */
  sessionId: string | undefined
  /** Request abort signal, used for queue waits. */
  signal?: AbortSignal | undefined
}

/** Tracks which conversations hold which provider permits. */
export interface ConversationHoldTracker {
  /** Reserve the slot for one request; resolves to its release callback. */
  enter(request: HoldRequest): Promise<() => void>
  /** The session's turn started (`true`) or fully concluded (`false`). */
  markStatus(sessionId: string, running: boolean): void
  /** The session paused in `wait_agent` (`true`) or resumed from it (`false`). */
  markWaiting(sessionId: string, waiting: boolean): void
  /** The session left the live Host registry; its holds drain. */
  markGone(sessionId: string): void
}

/** Short stable display label for a session id. */
const short = (sessionId: string): string => sessionId.slice(0, 8)

/** Await the shared grant, rejecting early when this stream's signal aborts. */
const joined = (grant: Promise<void>, signal: AbortSignal | undefined, provider: string): Promise<void> => {
  if (signal === undefined) return grant
  return new Promise<void>((resolve, reject) => {
    const abort = (): void => reject(new AbortedError(provider))
    if (signal.aborted) {
      reject(new AbortedError(provider))
      return
    }
    signal.addEventListener('abort', abort, { once: true })
    grant.then(
      () => {
        signal.removeEventListener('abort', abort)
        resolve()
      },
      (error: unknown) => {
        signal.removeEventListener('abort', abort)
        reject(error)
      },
    )
  })
}

/**
 * Build the hold tracker in front of the provider semaphores.
 * @param of resolves the semaphore for one provider route.
 * @returns the tracker.
 */
export function createHoldTracker(of: (provider: string) => ProviderSemaphore): ConversationHoldTracker {
  const running = new Set<string>()
  const waiting = new Set<string>()
  const holds = new Map<string, Map<string, ConversationHold>>()

  const detach = (provider: string, sessionId: string, hold: ConversationHold): void => {
    const bySession = holds.get(provider)
    if (bySession?.get(sessionId) === hold) {
      bySession.delete(sessionId)
      if (bySession.size === 0) holds.delete(provider)
    }
  }

  const lookup = (provider: string, sessionId: string): ConversationHold | undefined => {
    const hold = holds.get(provider)?.get(sessionId)
    if (hold === undefined) return undefined
    if (hold.discarded) {
      if (hold.inFlight === 0) detach(provider, sessionId, hold)
      return undefined
    }
    return hold
  }

  /** Drop one hold from the index and, when granted, release its permit. */
  const forget = (provider: string, sessionId: string, hold: ConversationHold): void => {
    detach(provider, sessionId, hold)
    if (hold.granted) of(provider).release(hold.label)
  }

  const leave = (provider: string, sessionId: string, hold: ConversationHold): void => {
    hold.inFlight -= 1
    if (hold.inFlight > 0) return
    if (!hold.draining && running.has(sessionId)) return
    forget(provider, sessionId, hold)
  }

  const enter = async ({ provider, sessionId, signal }: HoldRequest): Promise<() => void> => {
    if (sessionId === undefined) {
      await of(provider).acquire(signal, 'ephemeral')
      return () => of(provider).release('ephemeral')
    }
    const label = short(sessionId)
    for (;;) {
      const held = lookup(provider, sessionId)
      if (held !== undefined) {
        held.inFlight += 1
        held.draining = false
        try {
          await joined(held.grant, signal, provider)
        } catch (error) {
          leave(provider, sessionId, held)
          if (!held.discarded) throw error
          if (signal?.aborted) throw error
          continue
        }
        return () => leave(provider, sessionId, held)
      }
      if (!running.has(sessionId) || waiting.has(sessionId)) {
        const idleLabel = `${label} idle`
        await of(provider).acquire(signal, idleLabel)
        return () => of(provider).release(idleLabel)
      }
      const hold: ConversationHold = { inFlight: 1, granted: false, grant: Promise.resolve(), discarded: false, draining: false, label }
      let bySession = holds.get(provider)
      if (bySession === undefined) {
        bySession = new Map()
        holds.set(provider, bySession)
      }
      bySession.set(sessionId, hold)
      hold.grant = of(provider).acquire(signal, label)
      try {
        await hold.grant
      } catch (error) {
        hold.discarded = true
        leave(provider, sessionId, hold)
        throw error
      }
      hold.granted = true
      hold.draining = !running.has(sessionId)
      return () => leave(provider, sessionId, hold)
    }
  }

  /** End the session's turn: release its quiet holds, drain the busy ones. */
  const idle = (sessionId: string): void => {
    running.delete(sessionId)
    waiting.delete(sessionId)
    for (const [provider, bySession] of holds) {
      const hold = bySession.get(sessionId)
      if (hold === undefined) continue
      if (hold.discarded) {
        detach(provider, sessionId, hold)
        continue
      }
      if (hold.inFlight === 0) forget(provider, sessionId, hold)
      else hold.draining = true
    }
  }

  const markStatus = (sessionId: string, isRunning: boolean): void => {
    if (!isRunning) {
      idle(sessionId)
      return
    }
    running.add(sessionId)
    waiting.delete(sessionId)
    for (const bySession of holds.values()) {
      const hold = bySession.get(sessionId)
      if (hold !== undefined && !hold.discarded) hold.draining = false
    }
  }

  /** Pause (`true`) or resume (`false`) the turn inside `wait_agent`. */
  const markWaiting = (sessionId: string, isWaiting: boolean): void => {
    if (!isWaiting) {
      waiting.delete(sessionId)
      for (const bySession of holds.values()) {
        const hold = bySession.get(sessionId)
        if (hold !== undefined && !hold.discarded) hold.draining = false
      }
      return
    }
    waiting.add(sessionId)
    for (const [provider, bySession] of holds) {
      const hold = bySession.get(sessionId)
      if (hold === undefined) continue
      if (hold.discarded) {
        if (hold.inFlight === 0) detach(provider, sessionId, hold)
        continue
      }
      if (hold.inFlight === 0) forget(provider, sessionId, hold)
      else hold.draining = true
    }
  }

  return { enter, markStatus, markWaiting, markGone: idle }
}
