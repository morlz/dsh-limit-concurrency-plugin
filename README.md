# dsh-limit-concurrency-plugin

A DeepSeek Harness (DSH) plugin bundle — `@local/llm-concurrency-limit` — that caps how many LLM requests run at the same time for each provider route.

## What it is

Sessions and subagents of one DSH Host process share the same provider routes. Without a cap, every active conversation streams to a provider at once, which hits provider rate limits and queues requests at the API.

This plugin inserts a FIFO counting semaphore into the `llm/stream` waterfall of the DSH LLM runtime:

- each provider route gets `limit` permits — `defaultLimit`, or a per-provider override;
- a request acquires a permit right before the stream starts and releases it when the stream settles, throws, is aborted, or is closed early;
- requests beyond the limit wait in a strict FIFO queue, and a freed slot goes to the longest-waiting one.

With `defaultLimit: 1`, exactly one request streams per provider and all others queue. Limits are integers from 1 to 1000 and apply within one Host process; separate `dsh` processes enforce their own limits.

## How to use

**Manage limits in the UI.** Open **Settings → LLM concurrency** in the DSH Web UI:

- edit the **Default limit**;
- add, change, or remove **per-provider overrides** keyed by the exact provider id;
- press **Save** — the values are written to the plugin configuration and applied to the running plugin without a restart; active requests keep their slots;
- watch the **Live activity** table: per-provider **Running** and **Queued** counts (Refresh to update).

**Configure in YAML.** The same values live in the plugin's row config (`cordis.patch.yml` inside the installed bundle, edited through the profile configuration):

```yaml
- id: llm-concurrency-limit
  config:
    defaultLimit: 4
    providers:
      deepseek: 2
      openai: 6
```

See [`bundle/docs/DETAIL.md`](bundle/docs/DETAIL.md) for full behaviour and limitations, and [`docs/architecture.md`](docs/architecture.md) for the internal design.

## How to install

Requirements: a running DSH installation and Node.js with pnpm (to build the package).

1. Clone this repository and pack the bundle (the sources are strict
   TypeScript; `pnpm pack` compiles them to `dist/` via the `prepack`
   script):

   ```sh
   git clone https://github.com/morlz/dsh-limit-concurrency-plugin.git
   cd dsh-limit-concurrency-plugin/bundle
   pnpm install
   pnpm pack --pack-destination .local/artifacts
   ```

   This produces `local-llm-concurrency-limit-<version>.tgz` under `bundle/.local/artifacts/`.

2. Install the bundle into your DSH profile:
   - in the DSH Web UI: **Plugins → Add plugin** and select the `bundle/` directory; or
   - from a DSH agent session: `plugin_manager` with `action: install_bundle` and the absolute `file:...tgz` target from step 1.

3. The plugin activates on the next DSH start. Open **Settings → LLM concurrency** to confirm the section appears and adjust the limits.

To update an installed bundle, pack the new version and install it over the existing one (remove first if the manager reports `already-installed`).

## Development

- Tests: `cd bundle && pnpm test` — builds, then runs one child process per
  case under Node (see [`memory/node26-sandbox-testing.md`](memory/node26-sandbox-testing.md)).
- Repository layout and workflow: [`docs/README.md`](docs/README.md); saved lessons: [`memory/README.md`](memory/README.md); agent rules: [`AGENTS.md`](AGENTS.md).
