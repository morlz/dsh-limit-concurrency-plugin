# TypeScript source policy

- The user requires **strict TypeScript for source code** — no plain `.js`
  hand-written sources in this repo.
- DSH bundles keep a compiled layout: sources in `bundle/src/**/*.ts`,
  `tsc` (`strict`, `erasableSyntaxOnly`, `verbatimModuleSyntax`,
  `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) emits `dist/`,
  `package.json` exports point at `dist/`, and `prepack` builds before
  `pnpm pack`. `pnpm test` builds first, then runs the compiled suites.
  `dist/` is gitignored; the tarball carries it via `prepack`.
- The `dsh.client` entry is a second build target: `esbuild --bundle
  --format=esm --external:react` inlines the plugin's own modules and the
  client locale JSON (imported with `with { type: 'json' }`, so it lives
  under `src/`) into one self-contained `dist/client.js`.
- Compiling (not Node type-stripping) is mandatory: Node refuses to strip
  types for files inside `node_modules`, and the profile installs the
  bundle into the profile's `node_modules`; the browser `dsh.client`
  artifact cannot execute TS at all.
- `@Remote` decorators are unusable: TS decorators are compile-time syntax
  and Node 26's V8 parses no decorators — mark the service prototype with
  the protocol's frozen `{ version: 1, methods: [...] }` descriptor.
