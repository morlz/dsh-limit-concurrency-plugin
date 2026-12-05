/** Assertion suite for the Host remote service's configuration-save path. */

import assert from 'node:assert/strict'
import type { Context } from '@deepseek-ai/cordis'
import type { Entry } from '@deepseek-ai/cordis-plugin-loader'
import type ConfigEditor from '@deepseek-ai/dsh-config-editor'
import { LlmConcurrencyRemoteService } from './remote.js'
import { runChosen, type TestCase } from './test-runner.js'

/** Minimal context satisfying the Cordis Service constructor (reflect.provide). */
function fakeContext(): Context {
  return { reflect: { provide: () => {} } } as unknown as Context
}

/** A context whose fiber belongs to a different plugin (the Gateway's). */
function callerContext(entry: Entry): Context {
  return { fiber: { entry } } as unknown as Context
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
      patches.push(change({}, {}))
    },
  } as unknown as ConfigEditor
  return { editor, entries, patches }
}

/** Service over doubles; `ctx` is the plugin context it is constructed with. */
function createService(entry: Entry | undefined) {
  const { editor, entries, patches } = fakeEditor()
  const service = new LlmConcurrencyRemoteService(
    fakeContext(),
    {} as never,
    { defaultLimit: { get: () => 1 }, providers: { get: () => ({}) } },
    editor,
    entry,
  )
  return { service, entries, patches }
}

export const tests: Record<string, TestCase> = {
  'saves through the loader entry captured at construction': async () => {
    const pluginEntry = { id: 'llm-concurrency-limit' } as Entry
    const { service, entries, patches } = createService(pluginEntry)
    // The Gateway reaches remote services on an extended instance whose ctx
    // belongs to the caller; the save must still target the captured entry.
    const extended = Object.create(service) as LlmConcurrencyRemoteService
    // `ctx` is protected; the cast reproduces the context override that the
    // Gateway's extension applies to the instance it invokes.
    ;(extended as unknown as { ctx: Context }).ctx = callerContext({ id: 'typert-gateway' } as Entry)
    const result = await extended.saveLimits({ defaultLimit: 4, providers: { mock: 2 } })
    assert.deepEqual(result, { saved: true })
    assert.deepEqual(entries, [pluginEntry], 'the save must target this plugin entry, not the caller ctx entry')
    assert.deepEqual(patches, [{ defaultLimit: 4, providers: { mock: 2 } }])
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