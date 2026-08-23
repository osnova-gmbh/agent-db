# T15 — Add Claude Code and Codex hook adapters

**Status:** Blocked
**Type:** Execution
**Effort:** L
**Repository:** `agent-event-bridge`
**Dependencies:** T14

## Goal

Map each supported coding agent's documented hook surface into T09 canonical
events and install hooks deterministically without relying on prompt compliance.

## Claude Code scope

- SessionStart/SessionEnd, UserPromptSubmit, Pre/PostCompact.
- PreToolUse, PostToolUse, PostToolUseFailure, permission events.
- Subagent lifecycle, Stop, and StopFailure where documented.
- Explicit exception/capability entries such as `EndConversation`.

## Codex scope

- SessionStart/SessionEnd, UserPromptSubmit, Pre/PostCompact.
- PreToolUse, PostToolUse, PermissionRequest.
- Subagent lifecycle and Stop.
- Managed-hook trust/configuration and documented tool-coverage exceptions.

## Acceptance criteria

- [ ] Each adapter has a versioned capability manifest.
- [ ] Managed/immutable installation is used where the vendor supports it.
- [ ] Startup preflight rejects or marks invalid missing, disabled, untrusted, or
      incompatible hooks.
- [ ] Tool request/result pairs retain vendor tool-use IDs.
- [ ] Hook timeout/failure is detectable; coverage is never silently called full.
- [ ] Raw vendor payload fixtures are retained for compatibility tests but are
      not stored as the canonical AgentDb model.
- [ ] No LLM instruction asks the coding agent to emit events.

## Verification

- Run fixture tests for every documented event and supported vendor version.
- Run real sessions covering success, failed tool, parallel tools, subagent,
  compaction, denied permission, stop, and crash.
- Record versions, capability matrices, commands, and results in
  `evidence/T15.md`.
