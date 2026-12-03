# @local/llm-concurrency-limit

DSH bundle that caps concurrent LLM **conversations** per provider route. A running conversation keeps its provider slot for its whole turn — across tool calls — so prompt caches stay warm and conversations never interleave; new conversations (including subagents) wait in a FIFO queue until a turn ends.

## Managing limits

Open **Settings → LLM concurrency** to edit the default limit and per-provider overrides and to watch which conversations hold and wait per provider. Saves go through the profile configuration and apply to the running plugin without a restart; active holds keep their slots.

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
