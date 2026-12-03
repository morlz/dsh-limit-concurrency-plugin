# Node 26 sandbox testing

- On this machine's Node 26 + Windows sandboxed shell, a handled promise
  rejection can starve the process's timer and microtask queues: later
  `await` continuations never resume and the process exits with
  "Warning: Detected unsettled top-level await".
- This kills long single-process assertion runs and multi-file `node --test`
  invocations (which also spawn child processes the sandbox blocks on
  piped stdio).
- Run the bundle suite through `pnpm test` in `bundle/` (compiles, then
  `node dist/scripts/run-tests.js`): it spawns one child process per test
  case via the `--only <name>` CLI filter shared through
  `bundle/src/lib/test-runner.ts`, aggregating results in the parent.
- The child MUST execute the chosen case and exit non-zero when it fails.
  Suites that only export a `tests` object make every child exit zero: the
  whole suite then "passes" vacuously (this silently masked two broken
  semaphore cases for the entire history of the project). The runner also
  fails a case that never settles before the event loop drains — pending
  promises alone do not keep Node alive, so a hung await would exit zero.
- Identical code executed as top-level awaits in a standalone probe script
  passes — treat cross-test starvation as environmental, not a code bug.
