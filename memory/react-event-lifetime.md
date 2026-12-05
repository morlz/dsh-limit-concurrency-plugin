# React event object lifetime in plugin UI

- User report (2026-12-05): typing a limit (e.g. `4`) into the Settings →
  LLM concurrency page crashed the pane with `LLM concurrency page failed
  to render: TypeError: Cannot read properties of null (reading 'value')`.
- Root cause: react-dom's `executeDispatch` assigns `event.currentTarget`
  before calling the listener and sets it back to `null` immediately after
  the listener returns (react-dom 19.3.1,
  `cjs/react-dom-client.development.js`, `executeDispatch`). React state
  updater closures run in a later render pass, so any handler that reads
  `event.currentTarget.value` **inside** the `setState` updater dereferences
  null once React skips its eager-state shortcut (fiber with pending lanes —
  the live Settings shell hits this; a plain jsdom probe does not, because
  the eager path reuses the eagerly computed state and hides the bug).
- Rules for this repo's client code:
  - Capture DOM values into a local `const` synchronously in the handler;
    never touch the event object (or `event.currentTarget`) inside a state
    updater, timeout, or other deferred callback.
  - Keep `setState` updaters null-safe on `prev === undefined`; the page's
    error branch renders the form while `limits` is still undefined.
  - The `safety.ts` render guard prints the failure plus up to seven stack
    lines and `console.error`s the error: keep it, it is the only diagnosis
    surface when the Settings shell shows no DevTools.
- Fixed in v1.2.2 (branch `fix-concurrency-input-crash`): all three input
  handlers capture `event.currentTarget.value` synchronously; remove/add
  provider updaters check `prev === undefined`.