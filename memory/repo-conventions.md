# Repository conventions

- Memories and project documentation live in the separated `memory/` and
  `docs/` folders as individual files — not inside `AGENTS.md`. `AGENTS.md`
  keeps only the ruleset and a pointer to `memory/`. (Recorded 2026-12-03.)
- The main language of this repository is English everywhere: code,
  comments, docs, memory, and specs.
- Each feature runs in its own git worktree, commits on the feature branch,
  is pushed to origin, reviewed, then squash-merged to `dev`.
