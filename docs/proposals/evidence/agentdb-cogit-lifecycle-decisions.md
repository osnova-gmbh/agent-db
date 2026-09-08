# WS0-T03 — AgentDb lifecycle reconciliation decisions

**Status:** Accepted (recorded in build specification §10.11)
**Date:** 2026-09-04 (must-fix review applied same date)
**Authority:** `docs/agentdb-build-spec.md` §10.11 (binding); this document is the
evidence ledger and transition registry.
**Prerequisite:** WS0-T01 committed at `bc74aef`; WS0-T04 §1.4 package policy
is orthogonal and preserved separately.
**Branch:** `feature/agentdb-cogit-integration`

## Purpose

Record binding lifecycle decisions so Cogit integration implementation tasks do
not invent transitions, projection rules, or settlement semantics. Distinguish
**accepted target** from **current implementation gaps** without claiming
unimplemented behavior already exists.

## Policy decisions (summary)

| Topic                    | Accepted target                                                             | New columns/tables      |
| ------------------------ | --------------------------------------------------------------------------- | ----------------------- |
| Projection rebuild       | Declared set + `event_objects` in truth; schema cutline                     | Registry only           |
| Work lineage             | `root_work_item_id`, `supersedes_work_item_id`, `settlement_kind` (WS3-T04) | Columns on `work_items` |
| Task settlement          | Lineage-aware; failure/dead/cancelled beats success                         | Uses lineage columns    |
| Case completion          | Explicit command + policy v1 (unchanged)                                    | No                      |
| Wait continuation        | Case/wait lock + idempotency identity; predecessor settled                  | Lineage successor       |
| Dead work / redrive      | Server policy v1 budget; redrive = new lineage                              | No                      |
| Claim replay             | Random token; rotate on replay; no token in idempotency store               | No                      |
| Dependency unblocking    | Typed `completed` vs `terminal` condition                                   | Column on edge          |
| Cancellation propagation | Compound case cancel                                                        | No                      |
| Uncertain actions        | `unknown` / reconcile; never false cancel                                   | No                      |
| Case granularity         | Caller-chosen; no domain schema                                             | No                      |

---

## 1. Projection rebuild set

### Accepted target

**Immutable truth (never rebuilt; source of record):**

- `events`, **`event_objects`** (immutable multi-object links), `event_stream_entries`
- `artifacts`, `checkpoints`, `action_intents`, `context_manifests`,
  `compiled_context_snapshots`

**Rebuildable projections (declared v1):**

- `cases`, `tasks`, `case_participants`, `task_assignments`, `task_dependencies`
- `runs` (lifecycle and result pointer only)
- `waits`, `attention_items`, `timers` (lifecycle fields only)
- Authorized timeline/read models

**Not rebuildable:** work items, dispatches, attempts, executions, actions,
outbox, inbox, idempotency records, maintenance claims.

**Cutline:** Rebuild requires stream/event schema versions at or above registered
minimum. History below cutline fails explicitly; unsupported old history is not
silently skipped.

### Rebuild command (target)

| Field              | Value                                                               |
| ------------------ | ------------------------------------------------------------------- |
| Authority          | `agentdb_coordinator` + fenced `maintenance_claims`                 |
| Command            | `core.cmd_rebuild_projection(projection_key, tenant_id, scope_id?)` |
| Events             | `projection.rebuild.started`, `.completed`, `.failed`               |
| Projection updates | Shadow compare by commitment hash; swap on match                    |
| Idempotent replay  | Same maintenance claim token + generation                           |
| Tenant/fencing     | Per-tenant scope; blocks dispatch during rebuild                    |
| Compatibility      | Registers minimum event schema version; fails below cutline         |

### Current implementation gap

- No rebuild registry or command; multi-stream append incomplete.

**Evidence:** `migrations/core/000012__event_hashes.sql`, `000022__m2_events_and_rls.sql`,
`000037__m3_events_and_rls.sql`

---

## 2. Work lineage (WS3-T04)

### Accepted target

Fields on `work_items` (WS3-T04 migration):

| SQL field                 | Wire field             | Required  | Meaning                                                       |
| ------------------------- | ---------------------- | --------- | ------------------------------------------------------------- |
| `root_work_item_id`       | `rootWorkItemId`       | yes       | Stable logical lineage identity                               |
| `supersedes_work_item_id` | `supersedesWorkItemId` | no        | Immediate predecessor in lineage                              |
| `settlement_kind`         | `settlementKind`       | on settle | `succeeded`, `failed`, `cancelled`, `superseded`, `continued` |

Lifecycle **`settled`** covers all terminal semantic outcomes; `settlement_kind`
disambiguates cancellation, supersession, and continuation. This is the smallest
model compatible with existing `settled` enum usage.

Redrive and continuation create **new** `work_item_id` rows sharing
`root_work_item_id` with updated `supersedes_work_item_id`.

### Current implementation gap

- Columns not present; resume creates new rows without lineage fields.

**Evidence:** `migrations/core/000035__work_parent_shapes.sql`, `000045__resume_and_query.sql`

---

## 3. Task settlement

### Accepted target

**Policy v1** (`task_settlement_policy_version = 1`):

Evaluate **all required logical work lineages** for the task (by
`root_work_item_id`) when any linked work settles:

1. Every distinct root lineage linked to a task is required in v1. Optional
   lineages require a later explicit, versioned task policy.
2. Evaluate the **current leaf** of each lineage (the row not superseded by a
   successor). Historical terminal rows remain evidence but do not override an
   authorized redrive successor.
3. **Precedence:** if any required current leaf is terminal with `failed`,
   `settlement_kind = cancelled`, or work `dead`, task → `failed` **even if another lineage
   succeeded**.
4. **Success:** task → `completed` only when every required lineage's current
   leaf has `settlement_kind = succeeded`.
5. Retryable non-terminal work: no task terminalization.
6. Emit `task.settled`; invoke dependency unblocking (§8).

### Transition: work settle → task evaluate

| Field      | Value                                                      |
| ---------- | ---------------------------------------------------------- |
| Authority  | Worker settle triggers evaluation                          |
| Commands   | `cmd_complete_attempt`, `cmd_fail_attempt`                 |
| Event      | `task.settled`                                             |
| Projection | `tasks.lifecycle`, `tasks.version`                         |
| Replay     | Work settle idempotency; evaluation no-op if task terminal |
| Fence      | `require_current_attempt`; case lock                       |

### Current implementation gap

- Manual task transitions only; no lineage columns; no `task.settled`.

**Evidence:** `000047__claim_execution_m3.sql`, `000041__participant_task_commands.sql`

---

## 4. Explicit case completion

Unchanged. Only `cmd_complete_case`; policy v1 via `core.completion_unmet`.

**Implemented:** `000040`, `000054`; tests in `query-wait-cases.postgres.test.ts`,
`external-actions.postgres.test.ts`.

---

## 5. Wait continuation

### Accepted target

Coordinator `core.materialize_wait_continuation(wait_id)` under **wait row +
case lock**:

1. **Dedupe:** deterministic source identity `(tenant_id, wait_id,
'wait.continuation')` with idempotency or row-level continuation marker —
   **not** post-hoc event lookup alone (race-unsafe).
2. Set predecessor **parked** work → `settled`, `settlement_kind = continued`.
3. Create **exactly one** successor work item: same `root_work_item_id`, higher
   generation, `supersedes_work_item_id`, new dispatch + outbox.
4. Obsolete predecessor dispatch; never revive old attempt.

Client `cmd_finish_wait` / timer expiry only terminalize wait.

### Transition: materialize continuation

| Field      | Value                                                     |
| ---------- | --------------------------------------------------------- |
| Authority  | `agentdb_coordinator`                                     |
| Event      | `wait.continuation.created`                               |
| Projection | predecessor settled; successor queued                     |
| Replay     | Idempotent source identity returns existing successor ids |
| Fence      | Wait + case lock; maintenance claim optional second fence |

### Current implementation gap

- No materialization; no predecessor settle on continue.

**Evidence:** `000043__wait_attention_commands.sql`, `000068` timers, `000044` park

---

## 6. Dead work and redrive

### Accepted target

**Retry budget — server policy v1:**

- Default maximum **five** expired attempts per `root_work_item_id` lineage.
- Fixed in deployment/coordinator configuration; **not** caller- or
  tenant-configurable without a new **versioned retry policy** object.
- Non-retryable fail may mark `dead` immediately.

On dead: `work.lifecycle = dead`, dispatch `obsolete`, attention `dead_work`,
event `work.dead`.

**Redrive:** `cmd_redrive_work` creates a higher-generation successor with the
same `root_work_item_id` and `supersedes_work_item_id` pointing at the dead
current leaf. The dead row remains immutable; settlement subsequently evaluates
the new current leaf.

### Current implementation gap

- Expiry requeues forever; no dead transition.

**Evidence:** `000021__runs_and_work.sql`, `000068` `cmd_expire_stale_work_attempts`

---

## 7. Same-worker claim replay and attempt credentials

### Accepted target

Established by `000068__scheduler_security_hardening.sql` (random secret model;
target completion in WS3-T03):

| Step               | Behavior                                                                      |
| ------------------ | ----------------------------------------------------------------------------- |
| First claim        | Random 256-bit secret; store `hash_attempt_token(secret)`; return secret once |
| Verify             | `core.verify_attempt_credential` hashes presented token                       |
| Idempotency store  | **Must not** persist token plaintext — metadata only                          |
| Same-worker replay | Same `attemptId` + `generation`; **rotate** secret/hash; invalidate old token |
| Reject             | Other worker; stale dispatch; invalid lease                                   |

**Intentional idempotency exception (§11):** claim idempotency replay does **not**
return byte-identical bodies when a token is involved; it returns stored metadata
plus a **fresh rotated token**.

Obsolete model (rejected): deterministic
`attempt_token_hash(attempt_id, generation, worker)` from `000023`.

### Transition: claim work

| Field              | Value                                              |
| ------------------ | -------------------------------------------------- |
| Authority          | Pool worker                                        |
| Command            | `core.cmd_claim_work` (`000068`)                   |
| Event              | `work.claimed`                                     |
| First claim replay | 201 + token once                                   |
| Same-worker replay | 200 + new token; old token stale                   |
| Idempotency replay | Stored body without token + fresh token issue path |

### Current implementation gap

- `000068` stores full result including token in idempotency record.
- Same-worker without idempotency key fails (`active attempt requires idempotency
replay`) instead of rotating token.
- WS3-T03 closes both gaps.

**Evidence:** `000068` (`hash_attempt_token`, `cmd_claim_work`, `verify_attempt_credential`)

---

## 8. Dependency unblocking

### Accepted target

`task_dependencies.condition_kind` (wire `condition`, bounded):

| Value       | Satisfied when predecessor is                          |
| ----------- | ------------------------------------------------------ |
| `completed` | `completed`                                            |
| `terminal`  | `completed` or `cancelled` (default for compatibility) |

On predecessor terminalization, under case lock:

- If condition satisfied → successor `blocked` → `ready`, event `task.unblocked`.
- If unsatisfied (e.g. `cancelled` predecessor but edge requires `completed`) →
  **attention item**, no silent unblock.

### Current implementation gap

- No `condition` column; block-on-insert only (`000042`).

---

## 9. Cancellation propagation

Compound `cmd_cancel_case` (target): waits, work, attempts, tasks, actions per
§10.11; uncertain actions → reconciliation not cancel.

**Gap:** case row only today (`000040`).

---

## 10. Uncertain actions

Unchanged §10.8/§15. Completion guard implemented; cancel propagation gap remains.

---

## 11. Arbitrary case granularity

Caller-defined case scope; no domain schema; cross-case deps deferred.

---

## 12. M6 / WS8 sequencing

| Phase      | Rule                                                                         |
| ---------- | ---------------------------------------------------------------------------- |
| Gate 0     | Authority, lifecycle (this doc), package §1.4, migration map                 |
| WS1–WS6    | May execute in parallel after Gate 0 when resource locks allow               |
| Sprint 014 | Gates only **consuming** tasks (runtime composition, auth, storage, restore) |
| WS8        | All production proof and cutover gates                                       |

---

## Transition registry (accepted target)

See build specification §10.11 for binding summary. Key replay rules:

| Transition                      | Idempotent replay                            |
| ------------------------------- | -------------------------------------------- |
| `worker.claims` (first)         | 201; token once; idempotency stores no token |
| `worker.claims` (same-worker)   | 200; rotate token; same attemptId/generation |
| `worker.complete` / `fail`      | Exact stored body                            |
| `materialize_wait_continuation` | Source identity → same successor ids         |
| `cases.complete`                | Exact stored body                            |

---

## Implementation gap index

| Gap                                    | Evidence        | Proposal WS |
| -------------------------------------- | --------------- | ----------- |
| Token in idempotency + no rotation     | `000068` claim  | WS3-T03     |
| Lineage columns                        | `000035`        | WS3-T04     |
| Task settlement                        | `000047`        | WS3-T06     |
| Wait continuation + predecessor settle | `000043`        | WS4-T05     |
| Dead work                              | `000068` expire | WS3-T08     |
| Cancel propagation                     | `000040`        | WS3-T09     |
| Dependency condition                   | `000042`        | WS3-T07     |
| Projection rebuild + cutline           | —               | WS1-T07     |
| `event_objects` in rebuild             | partial         | WS1-T02     |

---

## Gate 0 WS0-T03 acceptance

- [x] No implementation task must invent a lifecycle transition listed above.
- [x] Each transition names command authority, event, projection updates, and
      idempotent replay result (including secret exception for claims).
- [x] Current gaps explicitly separated from accepted target.
- [x] Binding decisions recorded in `docs/agentdb-build-spec.md` §10.11.
- [x] Attempt credential model aligned with `000068` target (not obsolete
      deterministic derivation).
