/**
 * Client half of the llm-concurrency-limit bundle: mounts the Remote
 * contribution and registers the plugin's Settings section.
 *
 * The compiled artifact is a self-contained browser bundle (esbuild inlines
 * the plugin's own modules and the client locale JSON); it registers a lazy
 * factory into the host module table, and only `react` resolves through the
 * factory's `require` against the shell's baseline module table.
 */

import type { Context, Plugin } from '@deepseek-ai/cordis'
import type { TypertRemoteContribution, TypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol'
import { TYPERT_REMOTE } from './lib/remote-spec.js'
import { createLimitsPage, type LimitsRemote } from './lib/client/page.js'
import en from './locale/client.json' with { type: 'json' }

declare const window: {
  __ModuleLoader__: {
    load(definition: { id: string; factory: (require: NodeRequire) => Plugin }): void
  }
}

/** Client-context members the page uses, typed structurally. */
interface ClientContext extends Context {
  remote: LimitsRemote & {
    /** Mounted `llmConcurrency` namespace of this plugin's Remote methods. */
    llmConcurrency: LimitsRemote
    /** Mount one generated Host-for-Client contribution in the caller's fiber. */
    $mount(contribution: TypertRemoteContribution): Promise<() => Promise<void>>
  }
  slots: {
    /** Register one occupant into `key`; the callback runs while the seat is active. */
    inject(key: string, callback: () => () => void): () => void
    register(options: { name: string; id: string; order?: number; label?: () => string }, component: unknown): () => void
  }
  locale: {
    /** Register the plugin's dictionaries; returns the unregister disposer. */
    register(namespace: string, dictionaries: Record<string, Record<string, unknown>>): () => void
    /** @returns a translator bound to `namespace`. */
    bind(namespace: string): (key: string) => string
  }
}

window.__ModuleLoader__.load({
  id: '@local/llm-concurrency-limit',
  factory(require) {
    const React = require('react') as typeof import('react')
    const LimitsPage = createLimitsPage(React)

    return {
      inject: ['remote', 'slots', 'locale'],
      apply(ctx: ClientContext) {
        ctx.effect(async () => {
          const unmount = await ctx.remote.$mount(TYPERT_REMOTE)
          const unregisterLocale = ctx.locale.register('llm-concurrency-limit', { en })
          const t = ctx.locale.bind('llm-concurrency-limit')
          // Capture the namespace once, defensively: reading `ctx.remote.llmConcurrency`
          // at render time can throw through the slot renderer and blank the whole
          // section silently. A missing namespace becomes a clear visible error.
          const unavailable = (): Promise<never> =>
            Promise.reject(new Error('llmConcurrency Remote namespace is unavailable on this client'))
          const missingRemote: LimitsRemote = { getLimits: unavailable, saveLimits: unavailable, stats: unavailable }
          let remote: LimitsRemote
          try {
            const mounted = ctx.remote.llmConcurrency
            remote = typeof mounted?.getLimits === 'function' ? mounted : missingRemote
          } catch {
            remote = missingRemote
          }
          const eject = ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section',
            id: 'llm-concurrency-limit',
            order: 60,
            label: () => t('section-title'),
          }, () => React.createElement(LimitsPage, { t, remote })))
          return () => {
            eject()
            unregisterLocale()
            void unmount()
          }
        }, 'llm-concurrency-limit-client')
      },
    }
  },
})

