/**
 * Shared Typert Remote contribution describing the plugin's Host methods.
 *
 * The Host service marks the same method names with `@Remote`, and the
 * Client half mounts this contribution with `ctx.remote.$mount()` to get
 * typed `ctx.remote.llmConcurrency.*` methods. Keep endpoint names,
 * parameters, and result shapes in sync with `lib/remote.js`.
 */

import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol'
import { z } from 'zod'

/** Provider id as it appears on the wire. */
const providerId = z.string().min(1).max(200)

/** One concurrency limit: integer within the plugin's validated bounds. */
const limit = z.number().int().min(1).max(1000)

const providerLimits = z.record(providerId, limit)

/** JSON Schema projections stay lazy so startup never pays for them. */
const lazyJsonSchema = (factory) => {
  let projection
  return {
    get jsonSchema() {
      projection ??= { value: factory() }
      return projection.value
    },
    jsonSchemaError: undefined,
  }
}

/** @param {import('zod').ZodType} schema strict codec pair for one parameter. */
const param = (name, schema, description) => ({
  name,
  description,
  source: 'json',
  codec: { mode: 'strict', typeSymbol: 'Object', create: () => schema, ...lazyJsonSchema(() => schema.toJSONSchema()) },
  strictCodec: { mode: 'strict', typeSymbol: 'Object', create: () => schema, ...lazyJsonSchema(() => schema.toJSONSchema()) },
})

/** @param {import('zod').ZodType} schema strict result codec with documentation. */
const resultCodec = (schema, description) => ({
  mode: 'strict',
  typeSymbol: 'Object',
  description,
  create: () => schema,
  ...lazyJsonSchema(() => schema.toJSONSchema()),
})

const limitsResult = resultCodec(
  z.object({
    defaultLimit: limit,
    providers: providerLimits,
  }),
  'Current effective plugin limits.',
)

const saveResult = resultCodec(
  z.object({ saved: z.literal(true) }),
  'Confirmation that the limits were persisted.',
)

const statsResult = resultCodec(
  z.record(
    providerId,
    z.object({
      active: z.number().int().min(0),
      queued: z.number().int().min(0),
    }),
  ),
  'Live per-provider permit counts: running and queued.',
)

/** Mountable Remote definition shared by the Host service and the Client page. */
export const TYPERT_REMOTE = createTypertRemoteInfo(
  {
    package: '@local/llm-concurrency-limit',
    methods: {
      'llmConcurrency/getLimits': {
        service: 'llmConcurrency',
        invocation: { kind: 'direct' },
        description: 'Read the current default limit and per-provider overrides.',
        parameters: [],
        result: limitsResult,
      },
      'llmConcurrency/saveLimits': {
        service: 'llmConcurrency',
        invocation: { kind: 'direct' },
        description: 'Persist a new default limit and per-provider overrides.',
        parameters: [
          param(
            'input',
            z.object({
              defaultLimit: limit,
              providers: providerLimits,
            }),
            'Complete validated limit set to save.',
          ),
        ],
        result: saveResult,
      },
      'llmConcurrency/stats': {
        service: 'llmConcurrency',
        invocation: { kind: 'direct' },
        description: 'Read live per-provider permit counts.',
        parameters: [],
        result: statsResult,
      },
    },
  },
  z,
)
