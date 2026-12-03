/** Assertion suite for the FIFO provider semaphore (plain async functions). */
/** A named test case. */
export type TestCase = () => void | Promise<void>;
/** Named test cases run in order by scripts/run-tests.ts. */
export declare const tests: Record<string, TestCase>;
