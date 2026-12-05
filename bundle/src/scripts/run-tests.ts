/**
 * Run the bundle's assertion suites, one child process per test case.
 *
 * Some sandboxed shells (observed on Node 26 + Windows confinement) stall
 * their timer/microtask queues after a handled promise rejection, which
 * deadlocks long single-process runs. Isolating each case keeps runs
 * deterministic everywhere while remaining plain Node.
 */

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { tests as semaphoreTests } from '../lib/semaphore.test.js'
import { tests as holdsTests } from '../lib/holds.test.js'
import { tests as streamTests } from '../lib/stream.test.js'
import { tests as remoteTests } from '../lib/remote.test.js'

const suites: Record<string, string> = {
  semaphore: '../lib/semaphore.test.js',
  holds: '../lib/holds.test.js',
  stream: '../lib/stream.test.js',
  remote: '../lib/remote.test.js',
}

const moduleOf = (suite: string): string => fileURLToPath(new URL(suites[suite]!, import.meta.url))

let failed = 0
let total = 0
const namesBySuite: Record<string, string[]> = {
  semaphore: Object.keys(semaphoreTests),
  holds: Object.keys(holdsTests),
  stream: Object.keys(streamTests),
  remote: Object.keys(remoteTests),
}

for (const [suite, names] of Object.entries(namesBySuite)) {
  for (const name of names) {
    total += 1
    const child = spawnSync(process.execPath, [moduleOf(suite), '--only', name], {
      stdio: 'inherit',
    })
    if (child.status === 0) {
      console.log(`ok ${suite}: ${name}`)
    } else {
      failed += 1
      console.error(`FAIL ${suite}: ${name} (exit ${child.status ?? 'signal'})`)
    }
  }
}

if (failed > 0) {
  console.error(`${failed}/${total} test(s) failed`)
  process.exitCode = 1
} else {
  console.log(`all ${total} tests passed`)
}
