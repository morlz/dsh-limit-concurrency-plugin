/**
 * Host plugin that caps concurrent LLM conversations per provider route
 * and exposes the limits to the Web UI's Settings page.
 *
 * Every streaming model call in this Host process passes the `llm/stream`
 * waterfall. Loop-built requests carry their session id: one RUNNING
 * conversation holds one permit per provider for its whole turn — across
 * tool calls and between model requests — so its prompt cache stays warm
 * and no other conversation interleaves. `api-session/status` (the signal
 * behind the chat's Stop square) ends the hold when the turn concludes,
 * and the permit transfers to the longest-waiting conversation in the
 * FIFO queue. A turn paused inside `wait_agent` (`tools/pre-execute` …
 * `tools/result`) releases its quiet hold so its own subagents can
 * generate, then re-holds on its next request. Sessions outside a turn
 * keep plain per-request permits.
 */

import type { Context, Volatile } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-settings'
import z from '@deepseek-ai/schemastery'
import { createSemaphoreRegistry } from './lib/semaphore.js'
import { createHoldTracker } from './lib/holds.js'
import { createStreamListener } from './lib/stream.js'
import { LlmConcurrencyRemoteService } from './lib/remote.js'

export const name = 'llm-concurrency-limit'
export const inject = ['llm', 'configEditor']

/** Parsed configuration: volatile fields arrive as stable references. */
export interface PluginConfig {
  defaultLimit: Volatile<number>
  providers: Volatile<Record<string, number>>
}

/** Raw row config accepted before defaults are applied. */
export interface RawConfig {
  defaultLimit?: number
  providers?: Record<string, number>
}

/** Validated plugin configuration; volatile fields apply live from the UI. */
export const Config: Schemastery<RawConfig, PluginConfig> = z.object({
  /** Concurrent requests allowed for providers without an override. */
  defaultLimit: z.number().step(1).min(1).max(1000).default(1).volatile(),
  /** Per-provider route overrides keyed by exact provider id. */
  providers: z.dict(z.number().step(1).min(1).max(1000)).default({}).volatile(),
})

/**
 * Register the provider concurrency gate and its UI service.
 * @param ctx Host context.
 * @param config validated volatile configuration.
 */
export function apply(ctx: Context, config: PluginConfig): void {
  const registry = createSemaphoreRegistry(
    () => config.defaultLimit.get(),
    () => config.providers.get(),
  )
  const tracker = createHoldTracker(registry.of)
  const editor = ctx.get('configEditor')!
  ctx.effect(() => {
    ctx.on('llm/stream', createStreamListener(tracker))
    // The stop-square signal: a turn's end releases its conversation holds.
    ctx.on('api-session/status', (sessionId: string, running: boolean) => tracker.markStatus(sessionId, running))
    ctx.on('api-session/removed', (sessionId: string) => tracker.markGone(sessionId))
    // A `wait_agent` pause releases the quiet hold so subagents can run;
    // the outcome marks the turn active again for its next request.
    ctx.on('tools/pre-execute', (exec, next) => {
      if (exec.name === 'wait_agent' && exec.agent !== undefined) tracker.markWaiting(exec.agent.id, true)
      return next()
    })
    ctx.on('tools/result', (exec) => {
      if (exec.name === 'wait_agent' && exec.agent !== undefined) tracker.markWaiting(exec.agent.id, false)
    })
    // The entry is captured here, where ctx is this plugin's fiber context:
    // remote calls may arrive on a Gateway-extended instance whose ctx
    // belongs to the caller (see lib/remote.ts).
    new LlmConcurrencyRemoteService(ctx, registry, config, editor, ctx.fiber.entry)
    return () => {}
  }, 'llm-concurrency-limit')
  // The plugin ships its own Settings page, so opt out of generated forms.
  ctx.inject(['settings'], (settingsCtx) => {
    settingsCtx.effect(() => {
      settingsCtx.settings.configure({ auto: false }, ctx.fiber)
      return () => {}
    }, 'llm-concurrency-limit-settings')
  })
}
