# Testing

Run the bundle's assertion suites from `bundle/`:

```sh
pnpm test
```

This builds (`tsc` + esbuild) and runs `node dist/scripts/run-tests.js`.

- `bundle/src/lib/semaphore.test.ts` — semaphore and registry behavior:
  limit validation, immediate grants, FIFO order, early and queued abort
  cancellation, permit transfer on release (including the grant-then-abort
  regression), release misuse, and config-driven limit rebinding.
- `bundle/src/lib/holds.test.ts` — conversation-hold behavior: a running
  session keeps its permit between requests; two conversations serialize
  and the permit transfers at turn end; concurrent requests of one session
  share one permit; sessions outside a turn keep per-request permits; idle
  drains wait for in-flight streams; aborted queue waits leave no phantom
  place or permit; `markGone` releases quiet holds; stats label holders
  and waiters.
- `bundle/src/lib/stream.test.ts` — waterfall bridge behavior: permit taken
  on first iteration, released on completion, early close, and mid-stream
  throws, plus the ten-callers/four-slots scenario.
- `bundle/src/lib/remote.test.ts` — Host save path: the service saves through
  the loader entry captured at construction (the Gateway's extension makes
  `this.ctx` the caller's, so call-time ctx reads would target the wrong
  plugin), `apply()` hands the service the plugin fiber entry, and a missing
  entry refuses the save without editing.

Each suite module exports a named `tests` object and, via
`bundle/src/lib/test-runner.ts`, supports
`node dist/lib/<suite>.test.js --only '<test name>'` to run a single case.
`src/scripts/run-tests.ts` spawns one child process per case and
aggregates the results, because this machine's Node 26 sandboxed shell
starves its timer/microtask queues after a handled promise rejection
(see `memory/node26-sandbox-testing.md`). The runner also fails a case
that never settles before the event loop drains — a hung await would
otherwise exit zero as a vacuous pass.

The runner exits non-zero when any case fails; there are no external test
framework dependencies.
