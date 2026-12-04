# LLM concurrency limit

Caps how many conversations generate LLM output at the same time for one provider route.

## What it does

Every streaming model call passes the `llm/stream` waterfall of the LLM runtime, stamped with its session id. The plugin gives each **running conversation** one permit per provider it uses and keeps that permit for the conversation's whole turn — across tool calls and between model requests — so the conversation's next request hits the provider prompt cache instead of interleaving with other conversations.

A turn ends when the Host reports the session no longer running (`api-session/status`, the same signal that drives the chat's Stop square). The permit is then released to the longest-waiting conversation in the FIFO queue. With a limit of 1, exactly one conversation generates per provider: a second conversation (or a subagent) starts only after the current one's turn has fully concluded. With a limit of 4, four conversations generate at once and the rest wait in arrival order.

The queue is strictly FIFO: permits are handed to waiting conversations in arrival order, one at a time.

- Concurrent requests of the same session (for example an auxiliary call issued while the main stream is live) join the conversation's single permit instead of reserving another.
- Requests that belong to no running conversation — calls without a session stamp, or auxiliary calls fired while the session is idle — keep plain per-request permits, released when the stream settles.
- Subagents are ordinary sessions: separate conversations that queue independently. Because DSH subagent tool calls return immediately, the parent's turn usually ends (releasing its permit) before the child starts generating; a parent that keeps its turn open waits ahead of its own subagent by design.

## Managing limits

Open **Settings → LLM concurrency** in the Web UI to edit the default limit, add or remove per-provider overrides, and watch live per-provider counts: held permits and queue depth, plus the labels (session id prefixes) of the conversations holding and waiting. Saving writes the plugin's row config through the profile configuration editor; the new limits apply to the running plugin immediately (volatile fields), and active holds plus queue positions survive.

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

- `defaultLimit` — concurrent conversations allowed for every provider without an override. Default `1`.
- `providers` — per-provider overrides keyed by the exact provider id. Default `{}`.

Limits must be integers from 1 to 1000. The UI and volatile-field saves apply live; editing the YAML by hand restarts the plugin fiber as with any ordinary configuration change.

## Behaviour details

- A conversation's permit is taken when iteration of its first model stream begins, so a prepared call that is never consumed does not occupy a slot.
- A turn paused inside `wait_agent` is not generating: it releases its idle hold so its own subagents can start generating, and the conversation re-holds on its next model request.
- When a turn ends while one of the conversation's streams is still in flight, the hold drains as soon as that stream settles, then transfers.
- A call cancelled via its abort signal while queued fails with an abort error instead of waiting forever; a cancelled wait leaves no phantom queue place, and a conversation that still has live streams keeps its hold.
- A session disposed without going idle (`api-session/removed`) has its quiet holds released.
- Provider-side retries of a request happen inside the adapter stream and hold the same permit.

## Limitations

- The limit is scoped to one Host process. Separate `dsh` processes, and the Desktop app plus an externally launched CLI, enforce their own limits independently.
- The plugin observes only streaming calls on `llm/stream`; non-streaming internal helpers do not bypass it, because every routed model call in the Harness dispatches through this waterfall.
- A conversation holds its permit for as long as the Host reports it running. A turn stuck running (Stop square still shown) keeps holding until it is stopped from the chat UI — the same Stop square releases the hold when the turn truly ends.
