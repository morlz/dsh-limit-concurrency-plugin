# @local/llm-concurrency-limit

DSH bundle that caps concurrent LLM requests per provider route. Sessions and subagents sharing a provider run within the configured slots; the rest wait in a FIFO queue until a slot frees.

See `docs/DETAIL.md` for configuration and behaviour. Repository-level documentation lives in [`../docs/README.md`](../docs/README.md) and saved project memories in [`../memory/README.md`](../memory/README.md).
