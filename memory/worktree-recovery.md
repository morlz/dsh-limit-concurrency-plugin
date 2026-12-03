# Worktree recovery

- The Host `worktrees` service can reclaim checkouts under
  `.agents/worktrees/` mid-session, deleting tracked files while the session
  is still working in them.
- Commit early and often on the feature branch so every accepted state is
  recoverable from git.
- Recover deleted work with
  `git restore --source=<last-good-commit> --worktree -- <path>`,
  then re-commit. Never run `git stash` — it can interrupt other agents'
  work in this repository.
- Create new worktrees only from the repository root checkout; creating one
  while the session's working directory is inside another worktree nests the
  new checkout inside that worktree.
