/**
 * Local typing for the Host's session lifecycle events.
 *
 * These mirror the declarations the app's own `dsh-session` package makes
 * on the running Host (it is not a dependency of this plugin): the names
 * and payload shapes are identical, so `ctx.on` stays type-checked without
 * importing the application. Compile-time only; nothing is emitted.
 */

export {}

declare module '@deepseek-ai/cordis' {
  interface Events {
    /** One Agent changed running state — the chat's Stop-square signal. */
    'api-session/status'(sessionId: string, running: boolean): void
    /** A Session left the live Host registry. */
    'api-session/removed'(sessionId: string): void
    /** A tool call is about to dispatch: name plus the calling agent. */
    'tools/pre-execute'(exec: { name: string; agent?: { id: string } }, next: () => Promise<unknown>): Promise<unknown>
    /** A tool call settled with its frozen outcome. */
    'tools/result'(exec: { name: string; agent?: { id: string } }, result: unknown): void
  }
}
