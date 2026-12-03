# DSH bundle installation

- Install local DSH bundles from a packed `pnpm pack` tarball
  (`plugin_manager install_bundle` with `file:<path>.tgz`), never from a raw
  source directory. A directory install creates a `node_modules` junction,
  and the running Host caches the resolved realpath of the entry: later
  source edits, reinstalls, or removals then fail with stale-path `ENOENT`
  / `ERR_MODULE_NOT_FOUND` until the Host process restarts.
- Keep the tarball in a durable gitignored `.local/artifacts/` directory
  next to the bundle, not in volatile temp folders.
- After switching an existing entry's install source, a version bump plus
  `remove_bundle` → `install_bundle` re-registers the entry cleanly; if the
  live process still reports the old path, restart the Host — the on-disk
  profile state is already correct.
- `install_bundle` updates the profile's `node_modules`, but a live Host
  fiber keeps the ESM-cached module namespace; `plugin_manager set_plugin`
  `enabled: false` → `true` (exact `entryId` from `list_plugins`) restarts
  the entry and re-imports the new `dist/` without an app restart, and the
  open browser page follows the client graph through the HMR transport.
- `Service listService {service}` (Host inspect) only knows Services with
  build-time typert schema artifacts; a hand-built `TypertRemoteService`
  (runtime `createTypertRemoteInfo` spec) is a valid Cordis Service that
  never appears in that catalog — validate through the live client Slot
  tree and Remote calls instead.
