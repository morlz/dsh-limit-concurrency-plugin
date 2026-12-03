# Testing

Run the bundle's assertion suites from the repository root:

```sh
node bundle/scripts/run-tests.mjs
```

- `bundle/lib/semaphore.test.js` — semaphore and registry behavior:
  limit validation, immediate grants, FIFO order, early and queued abort
  cancellation, permit transfer on release (including the grant-then-abort
  regression), release misuse, and config-driven limit rebinding.
- `bundle/lib/stream.test.js` — waterfall bridge behavior: permit taken on
  first iteration, released on completion, early close, and mid-stream
  throws, plus the ten-callers/four-slots scenario.

Each suite module exports a named `tests` object and supports
`node bundle/lib/<suite>.test.js --only '<test name>'` to run a single
case. `scripts/run-tests.mjs` spawns one child process per case and
aggregates the results, because this machine's Node 26 sandboxed shell
starves its timer/microtask queues after a handled promise rejection
(see `memory/node26-sandbox-testing.md`).

The runner exits non-zero when any case fails; there are no external test
framework dependencies.
