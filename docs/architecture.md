# Architecture

## Repository layout

- `bundle/` — the `@local/llm-concurrency-limit` DSH Cordis bundle:
  manifest (`package.json`), patch row (`cordis.patch.yml`), entry
  (`index.js`), domain modules (`lib/`), locales, icon, and the plugin's
  own detail page (`bundle/docs/DETAIL.md`).
- `memory/` — saved lessons and user preferences, one file per topic.
- `docs/` — repository-level documentation (this folder).
- `AGENTS.md` — agent ruleset plus a pointer to `memory/`.

## Runtime design

The plugin registers one waterfall listener on the `llm/stream` event of
the DSH LLM runtime. Every streaming model call resolves the semaphore for
its provider route, acquires a permit when stream iteration begins, and
releases it in a `finally` block, so the permit returns on every completion
path: settle, throw, abort, or early consumer close.

- `bundle/lib/semaphore.js` — `ProviderSemaphore` is a FIFO counting
  semaphore: `active` holders plus a queue of `{ resolve, reject, settled }`
  waiters. `release()` decrements `active` and grants the slot to the
  longest-waiting queued caller, incrementing `active` synchronously so the
  limit invariant holds the moment the grant resolves. `#cancel()` removes a
  waiter cancelled by its abort signal; the synchronous `settled` guard wins
  the race against a queued microtask grant, and the rejection is deferred
  one macrotask so it never runs inside abort-event dispatch.
- `bundle/lib/stream.js` — thin waterfall bridge binding one `llm/stream`
  call to a provider permit; kept separate from the semaphore so the
  domain logic stays free of Cordis types.
- `bundle/index.js` — `apply()` builds the `createSemaphoreRegistry` from
  validated config and registers the listener inside a named `ctx.effect`
  scope. `inject: ['llm']` declares the required service.

## Scope and lifetime

- One semaphore per provider route, created lazily, shared by all sessions
  and subagents of the Host process.
- A configuration edit restarts the plugin fiber; the registry rebinds each
  route's limit on next acquisition, and active permits survive because the
  registry is rebuilt inside the same effect scope.
- Limits are validated to integers 1–1000 with `z.number().step(1)`
  (DSH's vendored schemastery 3.19 has no `.integer()`).
- The limit is process-scoped: separate `dsh` processes enforce their own
  limits independently.
