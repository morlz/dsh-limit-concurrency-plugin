/** Host service exposing the plugin's limits to the Client UI over Typert Remote. */

import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'

/** @typedef {{ get: () => number }} VolatileNumber */
/** @typedef {{ get: () => Readonly<Record<string, number>> }} VolatileLimits */

/** Versioned prototype marker read by the Gateway's `remoteMethods()` discovery. */
const REMOTE_METHOD_DESCRIPTOR = '@deepseek-ai/dsh-typert-protocol/remote-methods'

/**
 * Mark public instance methods as direct Remote invocations without the
 * TypeScript-only `@Remote` decorator syntax: the identical frozen
 * version-1 descriptor a decorator would store on the prototype.
 * @param {object} prototype service class prototype.
 * @param {string[]} methods public method names in declaration order.
 */
function markRemoteMethods(prototype, methods) {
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
 * @param {Record<string, unknown>} raw provider overrides snapshot.
 * @returns {Record<string, number>} plain mutable copy for the patch layer.
 */
function plainProviders(raw) {
  return Object.fromEntries(Object.entries(raw ?? {}))
}

export class LlmConcurrencyRemoteService extends TypertRemoteService {
  /**
   * @param {import('@deepseek-ai/cordis').Context} ctx plugin fiber context.
   * @param {{ of: (provider: string) => { limit: number }, stats: () => Record<string, { active: number, queued: number }> }} registry
   *   live semaphore registry used for stats.
   * @param {{ defaultLimit: VolatileNumber, providers: VolatileLimits }} config validated volatile config references.
   * @param {{ edit: (entry: unknown, change: (current: Record<string, unknown>) => Record<string, unknown>) => Promise<void> }} editor
   *   profile config editor service.
   */
  constructor(ctx, registry, config, editor) {
    super(ctx, 'llmConcurrency')
    this.registry = registry
    this.config = config
    this.editor = editor
  }

  /**
   * Read the current default limit and per-provider overrides.
   * @returns {Promise<{ defaultLimit: number, providers: Record<string, number> }>}
   */
  async getLimits() {
    return {
      defaultLimit: this.config.defaultLimit.get(),
      providers: plainProviders(this.config.providers.get()),
    }
  }

  /**
   * Persist a new default limit and per-provider overrides through the
   * profile config editor. Volatile fields apply to the running plugin
   * without a restart; active permits and queue positions survive.
   * @param {{ defaultLimit: number, providers: Record<string, number> }} input complete validated limit set.
   * @returns {Promise<{ saved: true }>}
   */
  async saveLimits(input) {
    const entry = this.ctx.fiber.entry
    if (entry === undefined) {
      throw new Error('llm-concurrency-limit: configuration cannot be saved in this profile')
    }
    const providers = Object.fromEntries(
      Object.entries(input.providers ?? {}).map(([provider, value]) => [provider, Number(value)]),
    )
    await this.editor.edit(entry, (current) => ({
      ...current,
      defaultLimit: Number(input.defaultLimit),
      providers,
    }))
    return { saved: true }
  }

  /**
   * Read live per-provider permit counts.
   * @returns {Promise<Record<string, { active: number, queued: number }>>}
   */
  async stats() {
    return this.registry.stats()
  }
}

markRemoteMethods(LlmConcurrencyRemoteService.prototype, ['getLimits', 'saveLimits', 'stats'])
