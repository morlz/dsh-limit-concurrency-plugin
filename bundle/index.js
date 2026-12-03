/**
 * Host plugin that caps concurrent LLM requests per provider route.
 *
 * Every streaming model call in this Host process passes the `llm/stream`
 * waterfall. This plugin reserves one permit per provider before the call
 * reaches the adapter and returns it when the stream settles, so sessions
 * and subagents sharing a provider run at most `defaultLimit` (or the
 * per-provider override) requests at a time while the rest wait in a FIFO
 * queue.
 */

import z from '@deepseek-ai/schemastery'
import { createSemaphoreRegistry } from './lib/semaphore.js'
import { createStreamListener } from './lib/stream.js'

export const name = 'llm-concurrency-limit'
export const inject = ['llm']

/** Validated plugin configuration. */
export const Config = z.object({
  /** Concurrent requests allowed for providers without an override. */
  defaultLimit: z.number().integer().min(1).max(1000).default(4),
  /** Per-provider route overrides keyed by exact provider id. */
  providers: z.dict(z.number().integer().min(1).max(1000)).default({}),
})

/**
 * Register the provider concurrency gate.
 * @param {import('@deepseek-ai/cordis').Context} ctx Host context.
 * @param {{ defaultLimit: number, providers: Record<string, number> }} config validated configuration.
 */
export function apply(ctx, config) {
  const registry = createSemaphoreRegistry(config.defaultLimit, config.providers)
  ctx.effect('llm-concurrency-limit', () => {
    ctx.on('llm/stream', createStreamListener(registry.of))
  })
}
