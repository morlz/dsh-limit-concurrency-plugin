/** Host service exposing the plugin's limits to the Client UI over Typert Remote. */

import type { Context, Volatile } from '@deepseek-ai/cordis'
import type { Entry } from '@deepseek-ai/cordis-plugin-loader'
import type ConfigEditor from '@deepseek-ai/dsh-config-editor'
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { SemaphoreStats, SemaphoreRegistry } from './semaphore.js'

/** Current effective limits as a plain JSON value. */
export interface LimitsSnapshot {
  defaultLimit: number
  providers: Record<string, number>
}

/** Versioned prototype marker read by the Gateway's `remoteMethods()` discovery. */
const REMOTE_METHOD_DESCRIPTOR = '@deepseek-ai/dsh-typert-protocol/remote-methods'

/**
 * Mark public instance methods as direct Remote invocations without the
 * TypeScript-only `@Remote` decorator syntax: the identical frozen
 * version-1 descriptor a decorator would store on the prototype.
 * @param prototype service class prototype.
 * @param methods public method names in declaration order.
 */
function markRemoteMethods(prototype: object, methods: readonly string[]): void {
  Object.defineProperty(prototype, REMOTE_METHOD_DESCRIPTOR, {
    configurable: true,
    value: Object.freeze({
      version: 1,
      methods: Object.freeze(
        methods.map((method) => Object.freeze({ method, invocation: Object.freeze({ kind: 'direct' }) })),
      ),
    }),
  })
}

/**
 * @param raw provider overrides snapshot.
 * @returns plain mutable copy for the config patch layer.
 */
function plainProviders(raw: Readonly<Record<string, number>>): Record<string, number> {
  return Object.fromEntries(Object.entries(raw))
}

export class LlmConcurrencyRemoteService extends TypertRemoteService {
  private readonly registry: SemaphoreRegistry
  private readonly config: { defaultLimit: Volatile<number>; providers: Volatile<Readonly<Record<string, number>>> }
  private readonly editor: ConfigEditor
  /**
   * This plugin's own loader entry, captured at construction. A remote
   * service instance reached through the Gateway is extended with the
   * caller's context, so reading `this.ctx.fiber.entry` at call time would
   * name the Gateway's entry and save the limits into the wrong plugin's
   * configuration; the captured entry is always this plugin's.
   */
  private readonly entry: Entry | undefined

  constructor(
    ctx: Context,
    registry: SemaphoreRegistry,
    config: { defaultLimit: Volatile<number>; providers: Volatile<Readonly<Record<string, number>>> },
    editor: ConfigEditor,
    entry: Entry | undefined,
  ) {
    super(ctx, 'llmConcurrency')
    this.registry = registry
    this.config = config
    this.editor = editor
    this.entry = entry
  }

  /**
   * Read the current default limit and per-provider overrides.
   * @returns the effective limits.
   */
  async getLimits(): Promise<LimitsSnapshot> {
    return {
      defaultLimit: this.config.defaultLimit.get(),
      providers: plainProviders(this.config.providers.get()),
    }
  }

  /**
   * Persist a new default limit and per-provider overrides through the
   * profile config editor. Volatile fields apply to the running plugin
   * without a restart; active permits and queue positions survive.
   * @param input complete validated limit set.
   * @returns confirmation that the limits were saved.
   */
  async saveLimits(input: LimitsSnapshot): Promise<{ saved: true }> {
    const entry: Entry | undefined = this.entry
    if (entry === undefined) {
      throw new Error('llm-concurrency-limit: configuration cannot be saved in this profile')
    }
    const providers: Record<string, number> = Object.fromEntries(
      Object.entries(input.providers).map(([provider, value]) => [provider, Number(value)]),
    )
    await this.editor.edit(entry, (current: Record<string, unknown>) => ({
      ...current,
      defaultLimit: Number(input.defaultLimit),
      providers,
    }))
    return { saved: true }
  }

  /**
   * Read live per-provider concurrency.
   * @returns held permits, queue depth, and labels per provider route.
   */
  async stats(): Promise<Record<string, SemaphoreStats>> {
    return this.registry.stats()
  }
}

markRemoteMethods(LlmConcurrencyRemoteService.prototype, ['getLimits', 'saveLimits', 'stats'])
