/** Assertion suite for the Host remote service's configuration-save path. */

import assert from 'node:assert/strict'
import type { Context } from '@deepseek-ai/cordis'
import type { Entry } from '@deepseek-ai/cordis-plugin-loader'
import type ConfigEditor from '@deepseek-ai/dsh-config-editor'
import { apply, type PluginConfig } from '../index.js'
import { LlmConcurrencyRemoteService } from './remote.js'
import type { SemaphoreRegistry } from './semaphore.js'
import { runChosen, type TestCase } from './test-runner.js'

/** Minimal context satisfying the Cordis Service constructor (reflect.provide). */
function fakeContext(): Context {
  return { reflect: { provide: () => {} } } as unknown as Context
}

/** A context whose fiber belongs to a different plugin (the Gateway's). */
function callerContext(entry: Entry): Context {
  return { fiber: { entry } } as unknown as Context
}

/** Registry stub: the save path must never touch permits. */
const unusedRegistry: SemaphoreRegistry = {
  of: () => {
    throw new Error('the save path must not acquire permits')
  },
  stats: () => ({}),
}

/** Editor double recording the entry and the derived patch of each edit. */
function fakeEditor(): { editor: ConfigEditor; entries: unknown[]; patches: Record<string, unknown>[] } {
  const entries: unknown[] = []
  const patches: Record<string, unknown>[] = []
  const editor = {
    edit: async (
      entry: unknown,
      change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>,
    ): Promise<void> => {
      entries.push(entry)
      // `current` carries an untouched key: the derived patch must keep it.
      patches.push(change({ untouched: 'kept' }, {}))
    },
  } as unknown as ConfigEditor
  return { editor, entries, patches }
}

/** Volatile config double reading fixed values. */
const fakeConfig: PluginConfig = {
  defaultLimit: { get: () => 1 },
  providers: { get: () => ({}) },
}

/** Service over doubles; `entry` is the loader entry handed to the service. */
function createService(entry: Entry | undefined) {
  const { editor, entries, patches } = fakeEditor()
  const service = new LlmConcurrencyRemoteService(fakeContext(), unusedRegistry, fakeConfig, editor, entry)
  return { service, entries, patches }
}

export const tests: Record<string, TestCase> = {
  'saves through the loader entry captured at construction': async () => {
    const pluginEntry = { id: 'llm-concurrency-limit' } as Entry
    const { service, entries, patches } = createService(pluginEntry)
    // The Gateway reaches remote services on an extended instance whose ctx
    // belongs to the caller; the save must still target the captured entry.
    // A plain own-property override on an Object.create copy approximates
    // cordis's proxy-based context override with the same read behavior.
    const extended = Object.create(service) as LlmConcurrencyRemoteService
    ;(extended as unknown as { ctx: Context }).ctx = callerContext({ id: 'typert-gateway' } as Entry)
    const result = await extended.saveLimits({ defaultLimit: 4, providers: { mock: 2 } })
    assert.deepEqual(result, { saved: true })
    assert.deepEqual(entries, [pluginEntry], 'the save must target this plugin entry, not the caller ctx entry')
    assert.deepEqual(patches, [{ untouched: 'kept', defaultLimit: 4, providers: { mock: 2 } }])
  },

  'apply() captures the plugin fiber entry for saves': async () => {
    const pluginEntry = { id: 'llm-concurrency-limit' } as Entry
    const { editor, entries } = fakeEditor()
    const services: object[] = []
    const host = {
      reflect: { provide: (_name: string, service: object) => { services.push(service) } },
      effect: (execute: () => () => void) => execute(),
      on: () => {},
      get: () => editor,
      inject: () => {},
      fiber: { entry: pluginEntry },
    } as unknown as Context
    apply(host, fakeConfig)
    assert.equal(services.length, 1, 'apply must register exactly one remote service')
    await (services[0] as LlmConcurrencyRemoteService).saveLimits({ defaultLimit: 7, providers: {} })
    assert.deepEqual(entries, [pluginEntry], 'apply must hand the service the plugin fiber entry')
  },

  'refuses to save without a loader entry': async () => {
    const { service, entries } = createService(undefined)
    await assert.rejects(
      () => service.saveLimits({ defaultLimit: 4, providers: {} }),
      /configuration cannot be saved/,
    )
    assert.deepEqual(entries, [], 'no edit may run without an entry')
  },
}

runChosen(tests)