/**
 * Host plugin that caps concurrent LLM requests per provider route and
 * exposes the limits to the Web UI's Settings page.
 *
 * Every streaming model call in this Host process passes the `llm/stream`
 * waterfall. This plugin reserves one permit per provider before the call
 * reaches the adapter and returns it when the stream settles, so sessions
 * and subagents sharing a provider run at most `defaultLimit` (or the
 * per-provider override) requests at a time while the rest wait in a FIFO
 * queue.
 */

import type { Context, Volatile } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-settings'
import z from '@deepseek-ai/schemastery'
import { createSemaphoreRegistry } from './lib/semaphore.js'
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
  const editor = ctx.get('configEditor')!
  ctx.effect(() => {
    ctx.on('llm/stream', createStreamListener(registry.of))
    new LlmConcurrencyRemoteService(ctx, registry, config, editor)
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
