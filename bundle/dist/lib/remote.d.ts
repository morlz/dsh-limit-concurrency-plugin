/** Host service exposing the plugin's limits to the Client UI over Typert Remote. */
import type { Context, Volatile } from '@deepseek-ai/cordis';
import type ConfigEditor from '@deepseek-ai/dsh-config-editor';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type { SemaphoreStats, SemaphoreRegistry } from './semaphore.js';
/** Current effective limits as a plain JSON value. */
export interface LimitsSnapshot {
    defaultLimit: number;
    providers: Record<string, number>;
}
export declare class LlmConcurrencyRemoteService extends TypertRemoteService {
    private readonly registry;
    private readonly config;
    private readonly editor;
    constructor(ctx: Context, registry: SemaphoreRegistry, config: {
        defaultLimit: Volatile<number>;
        providers: Volatile<Readonly<Record<string, number>>>;
    }, editor: ConfigEditor);
    /**
     * Read the current default limit and per-provider overrides.
     * @returns the effective limits.
     */
    getLimits(): Promise<LimitsSnapshot>;
    /**
     * Persist a new default limit and per-provider overrides through the
     * profile config editor. Volatile fields apply to the running plugin
     * without a restart; active permits and queue positions survive.
     * @param input complete validated limit set.
     * @returns confirmation that the limits were saved.
     */
    saveLimits(input: LimitsSnapshot): Promise<{
        saved: true;
    }>;
    /**
     * Read live per-provider permit counts.
     * @returns running and queued counts per provider route.
     */
    stats(): Promise<Record<string, SemaphoreStats>>;
}
