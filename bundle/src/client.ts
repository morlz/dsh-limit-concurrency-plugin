/**
 * Client half of the llm-concurrency-limit bundle: mounts the Remote
 * contribution and registers the plugin's Settings section.
 *
 * The compiled artifact is the browser entry: it registers a lazy factory
 * into the host module table; React and the plugin's own modules come from
 * that table through the factory's `require`.
 */

import type { Context, Plugin } from '@deepseek-ai/cordis'
import type { TypertRemoteContribution, TypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol'
import type { LimitsRemote } from './lib/client/page.js'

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
    const { TYPERT_REMOTE } = require('./lib/remote-spec.js') as { TYPERT_REMOTE: TypertRemoteInfo }
    const { createLimitsPage } = require('./lib/client/page.js') as { createLimitsPage: typeof import('./lib/client/page.js').createLimitsPage }
    const en = require('./locale/client.json') as Record<string, string>

    const LimitsPage = createLimitsPage(React)

    return {
      inject: ['remote', 'slots', 'locale'],
      apply(ctx: ClientContext) {
        ctx.effect(async () => {
          const unmount = await ctx.remote.$mount(TYPERT_REMOTE)
          const unregisterLocale = ctx.locale.register('llm-concurrency-limit', { en })
          const t = ctx.locale.bind('llm-concurrency-limit')
          const eject = ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section',
            id: 'llm-concurrency-limit',
            order: 60,
            label: () => t('section-title'),
          }, () => React.createElement(LimitsPage, { t, remote: ctx.remote.llmConcurrency })))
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
