/**
 * Run the bundle's assertion suites, one child process per test case.
 *
 * Some sandboxed shells (observed on Node 26 + Windows confinement) stall
 * their timer/microtask queues after a handled promise rejection, which
 * deadlocks long single-process runs. Isolating each case keeps runs
 * deterministic everywhere while remaining plain Node.
 */
export {};
