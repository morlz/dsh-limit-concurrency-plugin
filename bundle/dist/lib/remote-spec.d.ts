/**
 * Shared Typert Remote contribution describing the plugin's Host methods.
 *
 * The Host service marks the same method names on its prototype, and the
 * Client half mounts this contribution with `ctx.remote.$mount()` to get
 * typed `ctx.remote.llmConcurrency.*` methods. Keep endpoint names,
 * parameters, and result shapes in sync with `remote.ts`.
 */
/** Mountable Remote definition shared by the Host service and the Client page. */
export declare const TYPERT_REMOTE: import("@deepseek-ai/dsh-typert-protocol").TypertRemoteInfo<Readonly<Record<string, import("@deepseek-ai/dsh-typert-protocol").TypertRemoteMethod<object, unknown, "unary", never, unknown> | import("@deepseek-ai/dsh-typert-protocol").TypertRemoteMethod<object, unknown, "stream", unknown, unknown>>>>;
