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

The plugin registers one waterfall listener on the `llm/stream` event and
subscribes to the session lifecycle events `api-session/status` (a
conversation's turn starting/ending — the chat Stop-square signal) and
`api-session/removed`. A running conversation keeps one permit per provider
for its whole turn — across tool calls and between model requests — so its
prompt cache stays warm and conversations never interleave; the permit
transfers to the longest-waiting conversation when the turn ends. Requests
belonging to no running conversation keep plain per-request permits.

- `bundle/src/lib/semaphore.ts` — `ProviderSemaphore` is a FIFO counting
  semaphore: `active` holders (labeled) plus a queue of
  `{ resolve, reject, settled, label }` waiters. `release()` decrements
  `active` and grants the slot to the longest-waiting queued caller,
  incrementing `active` synchronously so the limit invariant holds the
  moment the grant resolves. `#cancel()` removes a waiter cancelled by its
  abort signal; the synchronous `settled` guard wins the race against a
  queued microtask grant, and the rejection is deferred one macrotask so it
  never runs inside abort-event dispatch. `stats()` exposes holder and
  waiter labels for the live UI.
- `bundle/src/lib/holds.ts` — the conversation-hold tracker between the
  waterfall and the semaphores. Loop-built requests carry `sessionId`; the
  first request of a running session reserves the provider permit and later
  concurrent requests of the same session join the same hold (refcounted,
  sharing the leader's grant promise). `markStatus(id, false)` releases
  quiet holds and drains busy ones; `markWaiting(id, true)` (a turn paused
  in `wait_agent`) releases quiet holds so the session's own subagents can
  generate and `markWaiting(id, false)` re-arms the hold for the next
  request; `markGone(id)` covers disposed sessions; failed leader
  acquires discard the hold so joined streams re-elect a leader instead
  of deadlocking.
- `bundle/src/lib/stream.ts` — thin waterfall bridge: enters the hold
  tracker with the request's provider, session, and abort signal, and runs
  the rest of the waterfall inside the reservation.
- `bundle/src/lib/host-events.d.ts` — compile-time module augmentation
  typing the Host session and tool-dispatch events this plugin subscribes
  to (the app's declaring packages are not plugin dependencies).
- `bundle/src/lib/remote-spec.ts` — the shared Typert Remote contribution:
  `getLimits`, `saveLimits`, and `stats` endpoints with strict Zod codecs,
  mounted by the Client via `ctx.remote.$mount()`.
- `bundle/src/lib/remote.ts` — Host service (`llmConcurrency`) implementing
  the Remote methods (prototype carries the protocol's frozen version-1
  method marker; Node 26 parses no decorators): reads volatile config
  references and persists edits through the `configEditor` service. The
  plugin's loader entry is captured at construction and passed in from
  `apply()`: a Gateway-extended service instance carries the caller's
  context, so reading `this.ctx.fiber.entry` at call time would name the
  wrong entry and save into another plugin's configuration.
- `bundle/src/lib/client/page.ts` — the Settings → LLM concurrency React
  page: limit form with per-provider rows, client-side validation, save
  through the captured `remote.saveLimits()` handle, and a live table of
  held permits, queue depth, and holding/waiting conversation labels from
  `stats()`. Rendered through the `safety.ts` guard so a render error or
  slow Remote never paints a blank Settings pane. Input handlers capture
  DOM values synchronously into locals: React releases
  `event.currentTarget` when the listener returns, so an updater closure
  that reads the event would crash on its next render pass.
- `bundle/src/lib/client/safety.ts` — defensive helpers: `resetScrollAncestor`
  (zeroes the nearest scroll ancestor on mount so the Settings shell's retained
  scroll offset never parks a short page out of view), `withTimeout` (a hung
  Remote resolves to a visible error instead of a stuck loading state), and
  `createRenderGuard` (a React error boundary that prints render failures
  and their stack frames as text instead of letting the slot renderer
  swallow them into a blank pane).
- `bundle/src/lib/test-runner.ts` — one child process per assertion case:
  the parent imports suites only to enumerate names; the `--only` child
  runs the chosen case, fails on a rejected case, and fails on a case that
  never settles before the event loop drains (a hung await would otherwise
  exit zero as a vacuous pass).
- `bundle/src/index.ts` — `apply()` builds the `createSemaphoreRegistry`
  from volatile config references (read through getters on every route
  access), wraps it in the hold tracker, registers the stream listener, the
  session lifecycle subscriptions (`api-session/status`,
  `api-session/removed`), the `wait_agent` bracket
  (`tools/pre-execute` → `markWaiting(true)`, `tools/result` →
  `markWaiting(false)`), and the Remote service inside a named
  `ctx.effect` scope, and opts the plugin out of generated Settings forms
  via `settings.configure({ auto: false }, ctx.fiber)`.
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
  and subagents of the Host process; one conversation hold per
  (provider, session) pair on top.
- `defaultLimit` and `providers` are `.volatile()` schema fields: a UI save
  commits new values into the running references without restarting the
  plugin fiber, and the registry rebinds each route's limit on next
  acquisition, so active permits and queue positions survive.
- Limits are validated to integers 1–1000 with `z.number().step(1)`
  (DSH's vendored schemastery 3.19 has no `.integer()`); the Remote codecs
  mirror the bounds with `z.number().int()`.
- The limit is process-scoped: separate `dsh` processes enforce their own
  limits independently.
