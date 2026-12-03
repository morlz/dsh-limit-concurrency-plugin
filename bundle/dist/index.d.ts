/**
 * Host plugin that caps concurrent LLM requests per provider route and
 * exposes the limits to the Web UI's Settings page.
 *
 * Every streaming model call in this Host process passes the `llm/stream`
 * waterfall. This plugin reserves one permit per provider before the call
 * reaches the adapter and returns it when the stream settles, so sessions
 * and subagents sharing a provider run at most `defaultLimit` (or the
 * per-provider override) requests at a time while the rest wait in a FIFO
 * queue.
 */
import type { Context, Volatile } from '@deepseek-ai/cordis';
export declare const name = "llm-concurrency-limit";
export declare const inject: string[];
/** Parsed configuration: volatile fields arrive as stable references. */
export interface PluginConfig {
    defaultLimit: Volatile<number>;
    providers: Volatile<Record<string, number>>;
}
/** Raw row config accepted before defaults are applied. */
export interface RawConfig {
    defaultLimit?: number;
    providers?: Record<string, number>;
}
/** Validated plugin configuration; volatile fields apply live from the UI. */
export declare const Config: Schemastery<RawConfig, PluginConfig>;
/**
 * Register the provider concurrency gate and its UI service.
 * @param ctx Host context.
 * @param config validated volatile configuration.
 */
export declare function apply(ctx: Context, config: PluginConfig): void;
