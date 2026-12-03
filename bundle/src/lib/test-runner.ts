/**
 * Shared runner for the assertion suites.
 *
 * `scripts/run-tests.ts` imports every suite into the parent to enumerate
 * cases, then spawns one child per case with `--only <name>`. Without the
 * flag an imported module must not execute anything; with it the chosen
 * case runs and a failure sets a non-zero exit code.
 */

/** A named test case. */
export type TestCase = () => void | Promise<void>

/** Run the `--only` selected case in the spawned child, if any. */
export function runChosen(tests: Record<string, TestCase>): void {
  const index = process.argv.indexOf('--only')
  if (index === -1) return
  const name = process.argv[index + 1]
  const test = name === undefined ? undefined : tests[name]
  if (test === undefined) {
    console.error(`unknown test case '${name ?? '(missing)'}'`)
    process.exitCode = 1
    return
  }
  let settled = false
  void Promise.resolve().then(test).then(
    () => {
      settled = true
    },
    (error: unknown) => {
      settled = true
      console.error(error)
      process.exitCode = 1
    },
  )
  // Pending promises do not keep Node alive: a case stuck on a hung await
  // would otherwise exit zero as a vacuous pass. Fail loudly instead.
  process.on('beforeExit', () => {
    if (settled) return
    console.error(`test case '${name}' did not settle before the event loop drained`)
    process.exitCode = 1
  })
}
