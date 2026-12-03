# DSH UI plugin pattern

- A bundle ships its Web UI by adding `dsh.client` (`platform: "web"`,
  `immediately`, `inject`) to `package.json` plus a `./client` export whose
  module calls `window.__ModuleLoader__.load({ id: <package name>, factory })`.
  Inside the factory, `require()` resolves the package's own modules and
  host-provided packages (`react`, `zod`, `@deepseek-ai/dsh-typert-protocol`)
  from the browser module table — never bundle them.
  *(Superseded: only baseline externals resolve at runtime; see the
  self-contained-bundle bullet below.)*
- The Client context only exposes Client services (`slots`, `locale`,
  `theme`, `layout`, `remote`, …); `settings`, `configEditor`, and `llm`
  are Host-only. To read or write plugin config from the UI, the Host
  plugin provides a `TypertRemoteService` (`@deepseek-ai/dsh-typert-protocol`)
  with Remote-marked methods, and the Client mounts the shared
  `createTypertRemoteInfo(spec, z)` contribution via `ctx.remote.$mount()`
  to get `ctx.remote.<namespace>.<method>()`.
- The `@Remote` decorator is TypeScript-only syntax and Node 26 does not
  parse decorators in plain `.js`: mark the prototype directly with the
  identical frozen descriptor the decorator stores —
  `prototype['@deepseek-ai/dsh-typert-protocol/remote-methods'] =
  { version: 1, methods: [{ method, invocation: { kind: 'direct' } }] }` —
  which the Gateway reads via `remoteMethods(service)`.
- Hand-write the `TypertRemoteSpec` like generated output: `package`,
  endpoints `"<namespace>/<method>"`, `service` equal to the Cordis service
  key, `invocation: { kind: 'direct' }`, per-parameter `codec`/`strictCodec`
  with lazy `create: () => zodSchema` and `jsonSchema`, and a `result`
  codec. Keep the spec in one module imported by both halves.
- Register a Settings page through the `settings.section` list slot
  (`label: () => t(...)`); mount async resources inside `ctx.effect` and
  return combined disposers. Route all UI text through
  `ctx.locale.register(ns, { en })` + `ctx.locale.bind(ns)`.
- The `dsh.client` entry is served as ONE self-contained browser bundle:
  the factory may only `require` baseline externals (`react`); the plugin's
  own modules and its client locale JSON must be ESM-imported and inlined
  by a bundler (`esbuild --bundle --format=esm --external:react`) after
  `tsc`. Raw `tsc` output with relative `require`s never materializes, and
  `dsh.client.inject` naming the package's own id is a rejected
  self-request — omit it.
- `ctx.effect(execute, label)` takes the **callback first** and the label
  second (cordis `fiber.ts`); passing the label string first crashes the
  entry at startup with `runner.execute.call is not a function`.
- `settings` is a **Host** service: the page-owning plugin calls
  `settings.configure({ auto: false }, ctx.fiber)` from an optional
  `ctx.inject(['settings'], ...)` child inside Host `apply()`, never from
  the Client half; keep `settings` out of the client factory's `inject`.
- Client Remote calls resolve a `RemoteResult` envelope — check `result.ok`
  and throw `result.error`; the typed namespace object
  (`ctx.remote.<namespace>`) is what the page component receives.
- Make the edited config fields `.volatile()` in the plugin `Config`: the
  Loader commits new values into the running references (read via
  `config.field.get()`) without restarting the plugin, so limits apply live
  while runtime state (active permits, queue order) survives.
- The Settings shell keeps its `.options` scroll offset across section
  switches (`SettingsRoot.tsx` renders `{ only: active }` into the same
  scroller; no `scrollTop` reset), so a short plugin page opened after a
  long section (Built-in plugins) can paint below the viewport and read as
  blank. Fix in the plugin: on mount, `useLayoutEffect` walks up
  `parentElement` to the first `overflow-y: auto|scroll` ancestor and
  zeroes `scrollTop`.
- A plugin Settings section must never depend on async success to paint:
  render the heading/skeleton synchronously, race Remote calls against a
  timeout (a hung call otherwise locks the page in a loading state), and
  wrap the component in a React error boundary that prints the failure —
  the Settings shell renders nothing on a child render throw.
- Read `ctx.remote.<namespace>` **once, inside the effect** (after
  `$mount`), with a try/catch and a rejecting stub fallback. Accessing it
  lazily inside the registered slot component defers the throw to render
  time, where the slot renderer swallows it and the whole section paints
  blank with no console-visible trace from the plugin side.
- Diagnosing a blank DSH section live without DevTools: the Desktop
  Electron renderer exposes its DOM through the Windows UIA accessibility
  tree (cua-driver `get_window_state`) — but Chromium virtualizes it, so
  off-viewport corners (sidebar footer) may be absent; the Settings panel,
  once open, IS fully readable there (nav cells, headings, errors).
