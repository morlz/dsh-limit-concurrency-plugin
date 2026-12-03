# @local/llm-concurrency-limit

DSH bundle that caps concurrent LLM requests per provider route. Sessions and subagents sharing a provider run within the configured slots; the rest wait in a FIFO queue until a slot frees.

## Managing limits

Open **Settings → LLM concurrency** to edit the default limit and per-provider overrides and to watch live running/queued counts per provider. Saves go through the profile configuration and apply to the running plugin without a restart; active requests keep their slots.

Limits can also be set in the plugin's row config (`cordis.patch.yml`):

```yaml
- id: llm-concurrency-limit
  config:
    defaultLimit: 4
    providers:
      deepseek: 2
      openai: 6
```

- `defaultLimit` — concurrent requests allowed for every provider without an override. Default `1`.
- `providers` — per-provider overrides keyed by the exact provider id. Default `{}`.

Limits are integers from 1 to 1000. See `docs/DETAIL.md` for behaviour details and limitations.
