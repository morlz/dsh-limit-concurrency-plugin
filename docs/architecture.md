# Architecture

## Repository layout

- `bundle/` — the `@local/llm-concurrency-limit` DSH Cordis bundle:
  strict TypeScript sources (`src/`), compiled to `dist/` by `tsc`, with
  the `dsh.client` entry bundled into one self-contained browser script
  by esbuild (`pnpm run build:client`); `pnpm pack` runs the full build
  via `prepack`. Manifest (`package.json`), patch row
  (`cordis.patch.yml`), locales, icon, and the plugin's detail document
  (`bundle/docs/DETAIL.md`).
- `memory/` — saved lessons and user preferences, one file per topic.
- `docs/` — repository-level documentation (this folder).
- `AGENTS.md` — agent ruleset plus a pointer to `memory/`.

## Runtime design

The plugin registers one waterfall listener on the `llm/stream` event of
the DSH LLM runtime. Every streaming model call resolves the semaphore for
its provider route, acquires a permit when stream iteration begins, and
releases it in a `finally` block, so the permit returns on every completion
path: settle, throw, abort, or early consumer close.

- `bundle/src/lib/semaphore.ts` — `ProviderSemaphore` is a FIFO counting
  semaphore: `active` holders plus a queue of `{ resolve, reject, settled }`
  waiters. `release()` decrements `active` and grants the slot to the
  longest-waiting queued caller, incrementing `active` synchronously so the
  limit invariant holds the moment the grant resolves. `#cancel()` removes a
  waiter cancelled by its abort signal; the synchronous `settled` guard wins
  the race against a queued microtask grant, and the rejection is deferred
  one macrotask so it never runs inside abort-event dispatch.
- `bundle/src/lib/stream.ts` — thin waterfall bridge binding one `llm/stream`
  call to a provider permit; kept separate from the semaphore so the
  domain logic stays free of Cordis types.
- `bundle/src/lib/remote-spec.ts` — the shared Typert Remote contribution:
  `getLimits`, `saveLimits`, and `stats` endpoints with strict Zod codecs,
  mounted by the Client via `ctx.remote.$mount()`.
- `bundle/src/lib/remote.ts` — Host service (`llmConcurrency`) implementing
  the Remote methods (prototype carries the protocol's frozen version-1
  method marker; Node 26 parses no decorators): reads volatile config
  references and persists edits through the `configEditor` service against
  the plugin's own fiber entry.
- `bundle/src/lib/client/page.ts` — the Settings → LLM concurrency React
  page: limit form with per-provider rows, client-side validation, save
  through the captured `remote.saveLimits()` handle, and a live
  running/queued table from `stats()`. Rendered through the `safety.ts`
  guard so a render error or slow Remote never paints a blank Settings pane.
- `bundle/src/lib/client/safety.ts` — defensive helpers: `resetScrollAncestor`
  (zeroes the nearest scroll ancestor on mount so the Settings shell's retained
  scroll offset never parks a short page out of view), `withTimeout` (a hung
  Remote resolves to a visible error instead of a stuck loading state), and
  `createRenderGuard` (a React error boundary that prints render failures as
  text instead of letting the slot renderer swallow them into a blank pane).
- `bundle/src/index.ts` — `apply()` builds the `createSemaphoreRegistry`
  from volatile config references (read through getters on every route
  access), registers the stream listener and the Remote service inside a
  named `ctx.effect` scope, and opts the plugin out of generated Settings
  forms via `settings.configure({ auto: false }, ctx.fiber)`.
  `inject: ['llm', 'configEditor']` declares the required services.
- `bundle/src/client.ts` — Client entry: mounts the Remote contribution,
  captures the namespace with the inject-free `ctx.get('remote.llmConcurrency')`
  read (a plugin cannot `inject` a namespace its own effect mounts, and
  property access would throw), registers the Client locale dictionary, and
  injects the `settings.section` page. Shipped as one esbuild bundle (the
  client-modules contract serves each `dsh.client` entry as a single
  script; `react` is the only runtime external).

## Scope and lifetime

- One semaphore per provider route, created lazily, shared by all sessions
  and subagents of the Host process.
- `defaultLimit` and `providers` are `.volatile()` schema fields: a UI save
  commits new values into the running references without restarting the
  plugin fiber, and the registry rebinds each route's limit on next
  acquisition, so active permits and queue positions survive.
- Limits are validated to integers 1–1000 with `z.number().step(1)`
  (DSH's vendored schemastery 3.19 has no `.integer()`); the Remote codecs
  mirror the bounds with `z.number().int()`.
- The limit is process-scoped: separate `dsh` processes enforce their own
  limits independently.
