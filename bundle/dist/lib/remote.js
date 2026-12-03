/** Host service exposing the plugin's limits to the Client UI over Typert Remote. */
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
/** Versioned prototype marker read by the Gateway's `remoteMethods()` discovery. */
const REMOTE_METHOD_DESCRIPTOR = '@deepseek-ai/dsh-typert-protocol/remote-methods';
/**
 * Mark public instance methods as direct Remote invocations without the
 * TypeScript-only `@Remote` decorator syntax: the identical frozen
 * version-1 descriptor a decorator would store on the prototype.
 * @param prototype service class prototype.
 * @param methods public method names in declaration order.
 */
function markRemoteMethods(prototype, methods) {
    Object.defineProperty(prototype, REMOTE_METHOD_DESCRIPTOR, {
        configurable: true,
        value: Object.freeze({
            version: 1,
            methods: Object.freeze(methods.map((method) => Object.freeze({ method, invocation: Object.freeze({ kind: 'direct' }) }))),
        }),
    });
}
/**
 * @param raw provider overrides snapshot.
 * @returns plain mutable copy for the config patch layer.
 */
function plainProviders(raw) {
    return Object.fromEntries(Object.entries(raw));
}
export class LlmConcurrencyRemoteService extends TypertRemoteService {
    registry;
    config;
    editor;
    constructor(ctx, registry, config, editor) {
        super(ctx, 'llmConcurrency');
        this.registry = registry;
        this.config = config;
        this.editor = editor;
    }
    /**
     * Read the current default limit and per-provider overrides.
     * @returns the effective limits.
     */
    async getLimits() {
        return {
            defaultLimit: this.config.defaultLimit.get(),
            providers: plainProviders(this.config.providers.get()),
        };
    }
    /**
     * Persist a new default limit and per-provider overrides through the
     * profile config editor. Volatile fields apply to the running plugin
     * without a restart; active permits and queue positions survive.
     * @param input complete validated limit set.
     * @returns confirmation that the limits were saved.
     */
    async saveLimits(input) {
        const entry = this.ctx.fiber.entry;
        if (entry === undefined) {
            throw new Error('llm-concurrency-limit: configuration cannot be saved in this profile');
        }
        const providers = Object.fromEntries(Object.entries(input.providers).map(([provider, value]) => [provider, Number(value)]));
        await this.editor.edit(entry, (current) => ({
            ...current,
            defaultLimit: Number(input.defaultLimit),
            providers,
        }));
        return { saved: true };
    }
    /**
     * Read live per-provider permit counts.
     * @returns running and queued counts per provider route.
     */
    async stats() {
        return this.registry.stats();
    }
}
markRemoteMethods(LlmConcurrencyRemoteService.prototype, ['getLimits', 'saveLimits', 'stats']);
