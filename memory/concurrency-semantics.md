# Concurrency semantics (user-specified)

The user's stated goal for this plugin, given when the per-request limit was
found insufficient (2026-12): interleaved conversations cause provider prompt
**cache misses** — when one conversation is mid-turn (e.g. waiting on a tool
call) and the scheduler starts generating another conversation, both prompts
evict each other from the provider cache.

- Desired behavior, verbatim intent: "a new conversation should not begin
  generating content until the current one has fully concluded." The hold is
  therefore **conversation-scoped**, not per-request: the permit spans the
  whole turn, including tool-call gaps.
- Release signal chosen by the user: the app's existing running/idle state —
  the one that shows the Stop square in the chat while a conversation runs —
  i.e. Host event `api-session/status(sessionId, running)`. Do not invent a
  timeout heuristic when this authoritative signal exists.
- Subagents are **separate conversations** that wait until the parent stops;
  the user explicitly chose this over lineage-based hold sharing. DSH
  subagents are asynchronous (the tool call returns immediately and the
  parent's turn usually ends first), so the child acquires the freed permit
  without deadlock; a parent that keeps its turn open ahead of its own child
  is accepted, user-visible behavior.
- Refinement (2026-12, after live testing): "when it wait for messages from
  subagents, stop conversation and release slot" — a parent blocked in
  `wait_agent` is not generating, so its idle hold is released at
  `tools/pre-execute('wait_agent')` and the conversation re-holds on its
  next model request (`tools/result` clears the pause).
- Requests with no session stamp or from never-running sessions (idle
  auxiliary calls) keep plain per-request permits.
- Session identity comes from `GenerateOptions.sessionId`, "stamped by the
  loop for request routing"; hand-built one-shot calls may omit it.
