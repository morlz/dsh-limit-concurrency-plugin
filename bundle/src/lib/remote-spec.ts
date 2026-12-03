/**
 * Shared Typert Remote contribution describing the plugin's Host methods.
 *
 * The Host service marks the same method names on its prototype, and the
 * Client half mounts this contribution with `ctx.remote.$mount()` to get
 * typed `ctx.remote.llmConcurrency.*` methods. Keep endpoint names,
 * parameters, and result shapes in sync with `remote.ts`.
 */

import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol'
import type { TypertRemoteCodecSpec, TypertRemoteMethodSpec, TypertRemoteParameterSpec, TypertRemoteSpec } from '@deepseek-ai/dsh-typert-protocol'
import { z } from 'zod'

/** Provider id as it appears on the wire. */
const providerId = z.string().min(1).max(200)

/** One concurrency limit: integer within the plugin's validated bounds. */
const limit = z.number().int().min(1).max(1000)

const providerLimits = z.record(providerId, limit)

/** @returns the strict codec pair for one parameter, with lazy JSON Schema. */
const param = (name: string, schema: z.ZodType, description: string): TypertRemoteParameterSpec => {
  let projection: Record<string, unknown> | undefined
  const codec: TypertRemoteCodecSpec = {
    mode: 'strict',
    typeSymbol: 'Object',
    create: () => schema,
    get jsonSchema() {
      projection ??= schema.toJSONSchema() as unknown as Record<string, unknown>
      return projection
    },
  }
  return {
    name,
    description,
    source: 'json',
    codec,
    strictCodec: codec,
  }
}

/** @returns the strict result codec with documentation and lazy JSON Schema. */
const result = (schema: z.ZodType, description: string): TypertRemoteCodecSpec => {
  let projection: Record<string, unknown> | undefined
  return {
    mode: 'strict',
    typeSymbol: 'Object',
    description,
    create: () => schema,
    get jsonSchema() {
      projection ??= schema.toJSONSchema() as unknown as Record<string, unknown>
      return projection
    },
  }
}

const method = (service: string, description: string, spec: Omit<TypertRemoteMethodSpec, 'service' | 'description' | 'invocation'>): TypertRemoteMethodSpec => ({
  service,
  description,
  invocation: { kind: 'direct' },
  ...spec,
})

/** Mountable Remote definition shared by the Host service and the Client page. */
export const TYPERT_REMOTE = createTypertRemoteInfo(
  {
    package: '@local/llm-concurrency-limit',
    methods: {
      'llmConcurrency/getLimits': method('llmConcurrency', 'Read the current default limit and per-provider overrides.', {
        parameters: [],
        result: result(z.object({ defaultLimit: limit, providers: providerLimits }), 'Current effective plugin limits.'),
      }),
      'llmConcurrency/saveLimits': method('llmConcurrency', 'Persist a new default limit and per-provider overrides.', {
        parameters: [
          param('input', z.object({ defaultLimit: limit, providers: providerLimits }), 'Complete validated limit set to save.'),
        ],
        result: result(z.object({ saved: z.literal(true) }), 'Confirmation that the limits were persisted.'),
      }),
      'llmConcurrency/stats': method('llmConcurrency', 'Read live per-provider concurrency.', {
        parameters: [],
        result: result(
          z.record(providerId, z.object({
            active: z.number().int().min(0),
            queued: z.number().int().min(0),
            holders: z.array(z.string().min(1).max(300)),
            waiting: z.array(z.string().min(1).max(300)),
          })),
          'Live per-provider concurrency: held permits, queue depth, holder labels, and waiting labels.',
        ),
      }),
    },
  } satisfies TypertRemoteSpec,
  z,
)
