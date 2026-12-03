# LLM concurrency limit

Caps how many LLM requests run at the same time for one provider route.

## What it does

Every streaming model call passes the `llm/stream` waterfall of the LLM runtime. This plugin reserves one permit for the request's provider before the call reaches the adapter and releases it when the stream settles, throws, is aborted, or is closed early. All conversations and subagents of this Host process share the same per-provider permits, so with a limit of 4 and 10 active conversations, 4 stream at once and the other 6 wait; as soon as one finishes, the longest-waiting queued request starts, and the remaining 5 keep waiting. With a limit of 1, exactly one request streams per provider and all others queue.

The queue is strictly FIFO: permits are handed to queued callers in arrival order, one at a time.

## Managing limits

Open **Settings → LLM concurrency** in the Web UI to edit the default limit, add or remove per-provider overrides, and watch live per-provider counts of running and queued requests. Saving writes the plugin's row config through the profile configuration editor; the new limits apply to the running plugin immediately (volatile fields), and active permits plus queue positions survive.

## Configuration

The same values can be set directly in the plugin's row config (`cordis.patch.yml`):

```yaml
- id: llm-concurrency-limit
  config:
    defaultLimit: 1
    providers:
      deepseek: 2
      openai: 6
```

- `defaultLimit` — concurrent requests allowed for every provider without an override. Default `1`.
- `providers` — per-provider overrides keyed by the exact provider id. Default `{}`.

Limits must be integers from 1 to 1000. The UI and volatile-field saves apply live; editing the YAML by hand restarts the plugin fiber as with any ordinary configuration change.

## Behaviour details

- The permit is taken when iteration of the model stream begins, so a prepared call that is never consumed does not occupy a slot.
- A call cancelled via its abort signal while queued fails with an abort error instead of waiting forever.
- Provider-side retries of a request happen inside the adapter stream and hold the same permit.

## Limitations

- The limit is scoped to one Host process. Separate `dsh` processes, and the Desktop app plus an externally launched CLI, enforce their own limits independently.
- The plugin observes only streaming calls on `llm/stream`; non-streaming internal helpers do not bypass it, because every routed model call in the Harness dispatches through this waterfall.
