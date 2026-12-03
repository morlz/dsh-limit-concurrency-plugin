/** Settings page component: edit limits and watch live permit counts. */
import type { FC } from 'react';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { LimitsSnapshot } from '../remote.js';
import type { SemaphoreStats } from '../semaphore.js';
/** Client-side view of the mounted `llmConcurrency` Remote namespace. */
export interface LimitsRemote {
    getLimits(): Promise<RemoteResult<LimitsSnapshot>>;
    saveLimits(input: LimitsSnapshot): Promise<RemoteResult<{
        saved: true;
    }>>;
    stats(): Promise<RemoteResult<Record<string, SemaphoreStats>>>;
}
/** Locale translator bound to the plugin namespace. */
type Translator = (key: string) => string;
/**
 * Build the Settings page component for a React runtime.
 * @param React React namespace from the browser module table.
 * @returns the page component.
 */
export declare function createLimitsPage(React: typeof import('react')): FC<{
    t: Translator;
    remote: LimitsRemote;
}>;
export {};
