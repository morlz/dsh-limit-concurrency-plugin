# Saved memory

Durable lessons and user preferences for this repository. One file per topic;
never delete an existing memory silently — correct it in place and keep the
history of decisions visible in git.

Add a new file here when the user corrects or instructs you on something
durable, link it below, and keep `AGENTS.md` pointing at this folder.

## Topics

- [Concurrency semantics](concurrency-semantics.md) — the user's
  conversation-scoped hold requirement, the Stop-square release signal, and
  the subagent decision.
- [Repository conventions](repo-conventions.md) — language, layout, and
  documentation-placement rules stated by the user.
- [DSH bundle installation](dsh-bundle-install.md) — installing local DSH
  bundles from packed tarballs and the Host module-resolution cache.
- [DSH UI plugin pattern](dsh-ui-plugin.md) — Client halves, Typert Remote
  services, settings pages, and volatile config.
- [React event lifetime](react-event-lifetime.md) — why UI handlers must
  capture DOM values synchronously and never read the event inside updaters.
- [TypeScript source policy](typescript-source.md) — strict TS sources,
  compiled `dist/`, and why bundles must ship compiled JS.
- [Schemastery API](schemastery-api.md) — integer validation with DSH's
  vendored schemastery version.
- [Node 26 sandbox testing](node26-sandbox-testing.md) — event-loop
  starvation in the Windows sandboxed shell and the per-test process runner.
- [Worktree recovery](worktree-recovery.md) — recovering files reclaimed by
  the Host `worktrees` service.
