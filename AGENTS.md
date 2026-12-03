# AGENTS.md

Each new feature should be made by the agent in a new git worktree. The agent should commit changes in the feature branch and push to origin. Before starting to implement a feature, prepare a plan, and for important issues that cannot be resolved independently or that significantly impact the outcome, the agent should ask the user how to proceed. If subagents are available, features can be made in parallel subagents (if not blocked by other work). Each completed feature should be reviewed by an agent (if possible in a new subagent); after code review and other reviews (for example, if a design exists, then a design review, etc.), if any issues exist the agent should fix them and re-review until all issues are done. After the feature is completed, the agent should squash the commits in the feature branch and merge to `dev`. When new changes appear in `dev`, the agent should auto-pull them and rebase (or merge) its own changes.

The `dev` branch should contain only working code — do not merge half-implemented features or non-working code into it. Always keep the project up to date and free of technical debt. Keep this project production ready. There is a hard cap limit of 500 lines of code for hand-written files. If a file is bigger, split it and use a better architecture.

A file approaching 350 lines MUST be reviewed for extraction by responsibility before new behavior is added.
Do not evade the cap with minification, dense one-line blocks, generated-looking handwritten code, or unrelated helper dumping grounds.
Generated code/schema, lockfiles, forward migrations, vendored assets, and opaque workflow JSON are exempt. Keep them clearly isolated and never hand-edit generated artifacts. Small modules are a design requirement, not a reason to create meaningless wrappers. Split along domain, feature, transport, policy, or presentation boundaries and retain cohesive tests beside the owning code.
If the agent sees issues or technical debt while working, it should fix them; the codebase should not contain any technical debt or architecture issues. Also, the main language of this repo is English — do not use other languages anywhere, including comments, docs, specs, and other places. The agent should write specs and docs for this project and maintain them in an actual state.

Any UI in this app, if it exists, should work with at least 60 fps. If you create or use temporary files, place them in the `/tmp` folder; after the work with them is done, clean these files up. If artifacts like build outputs or other outputs are not needed, clean them up — the project should not grow in an uncontrolled manner. Multiple agents can work on this project at the same time; do not run `git stash`, it can interrupt other agents' work. Write strict code with strong types. Secrets come only from environment/secret files. `.env` is never committed. Use the latest versions of libraries and dependencies and keep them updated.

If I write something to you, understand the issue and save it in memory (project files), so that I don't have to solve these problems again. For example, if I once wrote not to use semicolons in TS code, the agent should remember this and follow it.

## Saved memory

Lessons and preferences recorded by the user, so they never have to be repeated. Add a new bullet under this section when the user corrects or instructs you on something durable; never delete existing bullets silently.

- Install local DSH bundles from a packed `pnpm pack` tarball (`file:<path>.tgz`), never from a raw source directory: a directory install creates a `node_modules` junction and the running Host caches its realpath, so later source edits or reinstalls fail with stale-path `ENOENT`/`ERR_MODULE_NOT_FOUND` until the Host restarts. Keep the tarball in a durable gitignored `.local/artifacts/` directory, not in volatile temp.
- DSH's vendored schemastery (`@deepseek-ai/schemastery` 3.19) has no `.integer()` builder; enforce integer schemas with `z.number().step(1)`.
- On this machine's Node 26 + Windows sandboxed shell, a handled promise rejection can starve the process's timer/microtask queues, so assertion suites run one child process per test case (`scripts/run-tests.mjs` with `--only <name>`); never run several `node --test` files in one process here.
- The Host `worktrees` service can reclaim checkouts under `.agents/worktrees/` mid-session; commit early and often, and recover deleted work with `git restore --source=<last-good-commit> --worktree -- <path>` (never `git stash`).
