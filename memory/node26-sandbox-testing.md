# Node 26 sandbox testing

- On this machine's Node 26 + Windows sandboxed shell, a handled promise
  rejection can starve the process's timer and microtask queues: later
  `await` continuations never resume and the process exits with
  "Warning: Detected unsettled top-level await".
- This kills long single-process assertion runs and multi-file `node --test`
  invocations (which also spawn child processes the sandbox blocks on
  piped stdio).
- Run the bundle suite through `bundle/scripts/run-tests.mjs`: it spawns one
  child process per test case via the `--only <name>` CLI filter in each
  `*.test.js` module, aggregating results in the parent.
- Identical code executed as top-level awaits in a standalone probe script
  passes — treat cross-test starvation as environmental, not a code bug.
