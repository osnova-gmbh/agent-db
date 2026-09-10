# Sprint 015 — WS5: Artifacts, exact context, and execution trace

**Status:** Planning  
**Authority:** `docs/proposals/agentdb-cogit-integration-sprint.md` (task definitions)  
**Evidence:** `docs/proposals/sprint-assessment.md`, `assessment.md`, `docs/proposals/agentdb-cogit-integration-remaining-work.md`  
**Lifecycle binding:** `docs/agentdb-build-spec.md` §1.2, §3.8, §10.11; proposal §3.8

This document plans execution for WS5 only. It does not authorize scope changes, restore archived Sprint 001, or weaken acceptance criteria from the accepted proposal.

---

## Workstream summary

| Done | Partial | Not started | Total |
| ---: | ------: | ----------: | ----: |
|    2 |       3 |           4 |     9 |

**Gate 5** closes only when **WS5-T09** completes. All WS5 proof tasks (T07–T09) and upstream trace/checkpoint/binding work must land before Gate 5.

---

## Dependency graph (binding)

```text
Gate 0 ──► WS5-T01 (done) ──► WS5-T02 (done) ──► WS5-T05 (frontier)
                │                    │                    │
                │                    │                    ├──► WS5-T08 ──► WS5-T09 ──► Gate 5
WS1-T02 ────────┼──► WS5-T03 (frontier)                   │
                │                    │                    │
                └──► WS5-T04 (frontier)                   │
                                     │                    │
WS5-T03 ──► WS5-T06 (capture policy) ──► WS5-T07 ─────────┘
                                     │
WS3-T02 ─────────────────────────────┘ (claim materialization for T08)

WS5-T05 ──► WS3-T05 (park/checkpoint settlement — cross-workstream)
```

**Frontier cluster:** WS5-T03, WS5-T04, and WS5-T05 are the independent execution frontier after completed T01/T02 and Gate 0 / WS1-T02.

**Hard serialization edges:**

| Edge                        | Reason                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------- |
| **WS5-T05 → WS5-T08**       | Durable claim/checkpoint binding requires v2 writer and reader semantics                                |
| **WS5-T05 → WS3-T05**       | Slot `000087` before `000093`; park persists checkpoint v2 before lease release                         |
| **WS5-T06 → WS5-T07**       | Transcript search indexes only after capture levels, retention, and redaction policy are contract-bound |
| **WS5-T03/T04 + T06 → T07** | Search projections require model/tool trace tables and capture policy                                   |
| **WS5-T07 + T08 → T09**     | Restart/retention matrix needs full trace, binding, and search behavior                                 |
| **All WS5 tasks → Gate 5**  | Gate 5 depends on WS5-T09 only; T09 depends on the full vertical                                        |

---

## Semantic locks (must preserve in every task)

| Topic                   | Binding rule                                                                                                                                                                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Artifacts**           | Finalized tenant-matched bytes and SHA-256 before evidence linking; no hash-only placeholders; large bodies in object store; events carry refs/hashes/capture level only                                                                                       |
| **Exact context**       | Compiled snapshot binds manifest, rendered artifact, item/policy/binding versions, compiler/model/tokenizer versions, counts, redaction result; historical bytes never substituted from mutable state                                                          |
| **Fencing**             | Model/tool/evidence writes require current attempt fence (worker, attempt ID, token hash, generation, active state, expiry)                                                                                                                                    |
| **Trace**               | Immutable intent before provider/tool dispatch; one model-call intent across retries; failed/cancelled calls record incurred usage; credentials only as governed secret/account refs; external effects stay on action protocol                                 |
| **Checkpoint v2**       | State artifact/hash, deterministic cursor, completed/pending actions and waits, context manifest/snapshot, route/compatibility versions, prior execution, resume format; never Python stack or live transaction; v1 bounded reader or stable unsupported error |
| **Capture / retention** | Levels `none`, `metadata`, `redacted`, `full`; provider-exposed reasoning as separately classified artifact only; full capture requires explicit governed policy; no hidden-reasoning requirement; legal-hold and deletion commitments explicit                |
| **Safe retry**          | Trace replay must not cause unsafe tool/action effect retry; model-call retries reuse one intent identity                                                                                                                                                      |
| **Reconstruction**      | Rebuild never redispatches model calls, tool calls, or external actions (build spec §10.11)                                                                                                                                                                    |

---

## Ready frontier

| Priority | Task        | Why now                                                                                        |
| -------- | ----------- | ---------------------------------------------------------------------------------------------- |
| 1        | **WS5-T03** | T01 done, WS1-T02 done; normalized model-call trace unblocks T06 capture policy and T07 search |
| 1        | **WS5-T04** | Same as T03; tool trace parallel after T01 + WS1-T02                                           |
| 1        | **WS5-T05** | T01/T02 done; checkpoint v2 unblocks WS5-T08 and **WS3-T05**                                   |
| 2        | **WS5-T06** | After T03 lands — contract-only (`contract:source-registry`); no migration slot                |
| —        | **WS5-T07** | Blocked until T03, T04, T06                                                                    |
| —        | **WS5-T08** | Blocked until WS3-T02, T02, **T05**                                                            |
| —        | **WS5-T09** | Blocked until T07, T08                                                                         |

---

## Safe parallelism

| May run concurrently                                                                                                                                           | Must serialize                                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| WS5-T03 with WS5-T04 (both `database:context-core` + `contract:operation-catalog` — **coordinate branches**; prefer one writer at a time on operation catalog) | WS5-T03/T04 with WS5-T05 while both hold `database:context-core` without branch agreement                                                          |
| WS5-T05 with WS5-T03 or T04 only if **different branches** and no overlapping SQL command surfaces                                                             | Two tasks holding `schema:migration-sequence`                                                                                                      |
| WS5-T06 (registry only) with WS5-T03 after T03 contract fragments are merged                                                                                   | WS5-T02 and WS5-T06 both on `contract:source-registry`                                                                                             |
| WS4-T02, WS3-T03 in other workstreams while WS5-T03/T04/T05 run                                                                                                 | WS5-T08 with WS3-T05 (both touch park/checkpoint settlement paths)                                                                                 |
| WS5-T09 (tests only) after prerequisites                                                                                                                       | Feature agents editing `docs/openapi.json`, `packages/sdk`, or `clients/python` — **forbidden**; coordinating agent owns generated output per wave |

**Migration slots (reserved):** `000079` (T03), `000080` (T04), `000087` (T05), `000099` (T07), `000100` (T08). Read migration head (`000083` at assessed baseline) before authoring; never reuse a slot.

---

## Task sections

### WS5-T01 — Require finalized bytes for canonical evidence

| Field                          | Value                                                                                                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **done** — `000072__artifact_finalize_required.sql`, artifact-finalization rejection/settlement tests; commit `12ba8c2`.                                               |
| **Dependencies / gate**        | Gate 0                                                                                                                                                                 |
| **Purpose / outcome**          | Remove hash-only placeholder artifact creation; require finalized, tenant-matched bytes and SHA-256 before evidence linking; preserve fenced upload/finalize behavior. |
| **Acceptance**                 | No committed evidence artifact references missing bytes; hash, size, media type, classification, and storage handle agree.                                             |
| **Resources / write surfaces** | `artifact:storage-contract`, `database:context-core` — artifact finalize commands, storage contract enforcement                                                        |
| **Focused verification**       | `pnpm test:postgres -- artifact-finalize`; `pnpm test:object-store`                                                                                                    |
| **Current action**             | None — baseline complete.                                                                                                                                              |

---

### WS5-T02 — Persist exact compiled-context artifacts

| Field                          | Value                                                                                                                                                                                           |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **done** — `000073__compiled_context_exact.sql`, compiled-context exact contract/storage/immutability tests; commit `ae57710`.                                                                  |
| **Dependencies / gate**        | WS5-T01                                                                                                                                                                                         |
| **Purpose / outcome**          | Bind snapshot to manifest, execution, rendered artifact, hash, item versions, policy/binding versions, template/compiler/model/tokenizer versions, token and byte counts, and redaction result. |
| **Acceptance**                 | Retrieved bytes equal what was sent; snapshot never substitutes current mutable context for historical versions.                                                                                |
| **Resources / write surfaces** | `database:context-core`, `contract:source-registry` — compiled context commands, context manifest/snapshot schemas                                                                              |
| **Focused verification**       | `pnpm test:postgres -- compiled-context-exact`; `pnpm test:contract` (context schemas)                                                                                                          |
| **Current action**             | None — baseline complete.                                                                                                                                                                       |

---

### WS5-T03 — Add model-call intent and result trace

| Field                          | Value                                                                                                                                                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — reserved `000079` absent; no normalized model-call SQL/operation vertical.                                                                                                                                      |
| **Dependencies / gate**        | WS5-T01, WS1-T02                                                                                                                                                                                                                  |
| **Purpose / outcome**          | Record immutable intent before provider dispatch; link request/response artifacts, provider/model, timing, usage, capture level, status, errors, and budget reference when available; attribute to execution under attempt fence. |
| **Acceptance**                 | Retries reuse one model-call intent; failed/cancelled calls record incurred provider usage; no prompt or response body in ordinary event JSON.                                                                                    |
| **Resources / write surfaces** | `database:context-core`, `contract:operation-catalog` — migration `000079__model_call_trace.sql`, model-call commands, HTTP routes, contract fragments (**source only**; no client regeneration in task branch)                   |
| **Focused verification**       | `pnpm test:postgres -- model-call-trace`; fencing/idempotency/retry-intent tests                                                                                                                                                  |
| **Current action**             | **Implement** — allocate `000079`, branch `integration/ws5-t03-model-call-trace`. Edit operation fragments only; coordinating agent regenerates OpenAPI/clients in integration PR.                                                |

---

### WS5-T04 — Add tool-call intent and result trace

| Field                          | Value                                                                                                                                                                |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — reserved `000080` absent; no normalized tool-call SQL/operation vertical.                                                                          |
| **Dependencies / gate**        | WS5-T01, WS1-T02                                                                                                                                                     |
| **Purpose / outcome**          | Record tool version, grant, arguments artifact, result artifact, status, timing, and error under execution fence; keep external effects on governed action protocol. |
| **Acceptance**                 | Credentials represented only by secret/account references; unsafe effect retries cannot arise from tool-trace replay.                                                |
| **Resources / write surfaces** | `database:context-core`, `contract:operation-catalog` — migration `000080__tool_call_trace.sql`, tool-call commands, routes, contract fragments                      |
| **Focused verification**       | `pnpm test:postgres -- tool-call-trace`; replay-safe trace tests (no duplicate external effect from trace read)                                                      |
| **Current action**             | **Implement** — allocate `000080`, branch `integration/ws5-t04-tool-call-trace`. Serialize with T03 on `contract:operation-catalog` if same integration PR window.   |

---

### WS5-T05 — Introduce checkpoint format v2

| Field                          | Value                                                                                                                                                                                                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **partial** — v1 checkpoints and tables exist (`000021`, `000035`); claim contract exposes v2 enum; v2 writer, persisted resume protocol, and reserved `000087` absent.                                                                                                           |
| **Dependencies / gate**        | WS5-T01, WS5-T02                                                                                                                                                                                                                                                                  |
| **Purpose / outcome**          | Store state artifact/hash, deterministic cursor, completed actions, pending waits/actions, context manifest/snapshot, route and compatibility versions, prior execution, and resume format; retain bounded v1 compatibility reader or fail with stable unsupported-version error. |
| **Acceptance**                 | Checkpoint never stores Python stack or live transaction; incompatible agent/runtime/model/tool/policy versions fail or migrate explicitly.                                                                                                                                       |
| **Resources / write surfaces** | `database:context-core` — migration `000087__checkpoint_format_v2.sql`, checkpoint write/read commands                                                                                                                                                                            |
| **Focused verification**       | `pnpm test:postgres -- checkpoint-format-v2`; v1 read compatibility or explicit error; version-mismatch rejection                                                                                                                                                                 |
| **Current action**             | **Implement** — allocate `000087`, branch `integration/ws5-t05-checkpoint-format-v2`. **Unblocks WS3-T05 and WS5-T08.**                                                                                                                                                           |

---

### WS5-T06 — Define reasoning capture and transcript retention

| Field                          | Value                                                                                                                                                                                                                                                                      |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — general classification exists; governed reasoning/transcript capture policy and proof not found.                                                                                                                                                         |
| **Dependencies / gate**        | WS5-T03                                                                                                                                                                                                                                                                    |
| **Purpose / outcome**          | Define capture levels `none`, `metadata`, `redacted`, and `full`; store provider-exposed reasoning only as separately classified artifact; define redaction, retention, legal-hold, and deletion commitments; forbid hidden-reasoning requirements and credential capture. |
| **Acceptance**                 | Full capture is explicit governed policy decision; event and log projections never expose transcript bodies implicitly.                                                                                                                                                    |
| **Resources / write surfaces** | `contract:source-registry` only — capture-level enums, retention commitment schemas, policy references (**class C — no migration slot**)                                                                                                                                   |
| **Focused verification**       | `pnpm test:contract` (capture/retention schema tests); negative: full body in event payload rejected at schema layer                                                                                                                                                       |
| **Current action**             | **Implement** after WS5-T03 merges — branch `integration/ws5-t06-capture-retention-policy`. **Blocks WS5-T07 transcript search.**                                                                                                                                          |

---

### WS5-T07 — Add searchable transcript projections

| Field                          | Value                                                                                                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — reserved `000099` absent; no authorized extracted transcript index.                                                                                 |
| **Dependencies / gate**        | WS5-T03, WS5-T04, **WS5-T06** (capture policy)                                                                                                                        |
| **Purpose / outcome**          | Index bounded structured metadata and authorized extracted text/JSON fields; retain original bytes as artifact truth; record extractor/index version and source hash. |
| **Acceptance**                 | Reindexing never mutates source evidence; search applies tenant, classification, purpose, and retention authorization.                                                |
| **Resources / write surfaces** | `database:context-core` — migration `000099__transcript_projections.sql`, search projection tables, authorized search commands/routes                                 |
| **Focused verification**       | `pnpm test:postgres -- transcript-projections`; reindex idempotency; cross-tenant and over-classification denial without existence leakage                            |
| **Current action**             | **Blocked** — wait for T03, T04, T06. Do not index transcript bodies before capture policy is contract-bound.                                                         |

---

### WS5-T08 — Bind claim and execution to context and trace

| Field                          | Value                                                                                                                                                                                                                                                       |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **partial** — claim materialization (`000075`) returns ephemeral inline context IDs with explicit comment deferring durable binding; execution start does not yet record exact manifest/snapshot references for resume. Reserved `000100` absent.           |
| **Dependencies / gate**        | WS3-T02, WS5-T02, **WS5-T05**                                                                                                                                                                                                                               |
| **Purpose / outcome**          | Claim identifies authorized context/checkpoint inputs; execution start records exact manifest and snapshot; model/tool/evidence writes require current attempt fence; resumed execution links checkpoint, prior execution, current context, and new output. |
| **Acceptance**                 | Stale attempt cannot publish trace evidence; resumed execution links checkpoint, prior execution, current context, and new output.                                                                                                                          |
| **Resources / write surfaces** | `database:worker-core`, `database:context-core` — migration `000100__claim_context_trace_bind.sql`, claim materialization update, execution-start binding                                                                                                   |
| **Focused verification**       | `pnpm test:postgres -- claim-context-trace-bind`; stale-fence rejection on model/tool/evidence writes; resume linkage integration with checkpoint v2                                                                                                        |
| **Current action**             | **Blocked** — wait for WS5-T05. Replace ephemeral claim-local context IDs per `000075` comment. Coordinate merge order: `000087` before `000100`.                                                                                                           |

---

### WS5-T09 — Add artifact/context/transcript restart tests

| Field                          | Value                                                                                                                                                                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **partial** — artifact/context and restore tests exist; complete model/tool transcript restart and retention matrix cannot pass without T03–T08 behavior.                                                                          |
| **Dependencies / gate**        | WS5-T07, WS5-T08                                                                                                                                                                                                                   |
| **Purpose / outcome**          | Prove large prompt/response survive API/coordinator/object-store restart; byte hash and media type remain exact; cross-tenant and over-classification reads fail without existence leakage; retention/redaction behavior explicit. |
| **Acceptance**                 | Gate 5 evidence: restart-safe exact evidence, authorized transcript access, explicit retention/redaction.                                                                                                                          |
| **Resources / write surfaces** | None exclusive — tests only (`tests/workspace/*` restart/security matrix)                                                                                                                                                          |
| **Focused verification**       | `pnpm test:postgres -- artifact-context-transcript-restart`; `pnpm test:object-store`; injected API/coordinator/MinIO restart boundaries                                                                                           |
| **Current action**             | **Defer** until T07 and T08 complete. Draft test plan now; implement with real model/tool trace and search paths.                                                                                                                  |

---

## Gate 5 — Exact evidence and context ready

**Dependencies:** WS5-T09 (which requires T07, T08, and upstream T03–T06, T05).

### Gate closure checklist

- [ ] WS5-T03: model-call intent/result trace with fence, retry-intent reuse, no bodies in events
- [ ] WS5-T04: tool-call trace with secret refs only; replay cannot re-trigger external effects
- [ ] WS5-T05: checkpoint v2 writer/reader; v1 compatibility or stable error; no stack/transaction in checkpoint
- [ ] WS5-T06: capture levels and retention commitments in contract; full capture requires explicit policy
- [ ] WS5-T07: searchable projections non-mutating on reindex; authorized search only
- [ ] WS5-T08: claim returns durable context/checkpoint refs; execution start binds exact snapshot; stale fence blocks trace writes
- [ ] WS5-T09: large artifact restart matrix; cross-tenant denial; retention/redaction explicit
- [ ] Cross-workstream: **WS3-T05** can close after WS5-T05 (park + checkpoint v2)
- [ ] Focused suites: `model-call-trace`, `tool-call-trace`, `checkpoint-format-v2`, `transcript-projections`, `claim-context-trace-bind`, `artifact-context-transcript-restart`
- [ ] No regression: `artifact-finalize`, `compiled-context-exact`, `publication-runs`, stale-worker rejection
- [ ] Generated-contract discipline: feature branches touched source fragments only; wave integration regenerated OpenAPI once

---

## Risks

| Risk                                        | Impact                                          | Mitigation                                                             |
| ------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------- |
| Implementing WS3-T05 before WS5-T05         | Park persists v1 checkpoint; rework             | Hard-block WS3-T05 on WS5-T05 (`000087` before `000093`)               |
| WS5-T07 before WS5-T06                      | Search indexes violate capture/retention policy | Hard-block T07 on T06                                                  |
| Hash-only or unfinalized artifact in trace  | Breaks T01 invariant                            | T03/T04 must call finalize-before-link; reuse T01 tests                |
| Prompt/response in event JSON               | Leakage and rebuild pollution                   | Enforce artifact refs in events only; contract + SQL guards            |
| Tool trace replay triggers action retry     | Unsafe external effects                         | Keep effects on action protocol; trace is read-only evidence           |
| Claim ephemeral context IDs left in place   | Cogit cannot resume with durable refs           | T08 must replace `000075` deferral; do not close Gate 5 without T08    |
| Feature branch regenerates clients          | Merge conflicts on generated trees              | Single coordinating agent per wave; WS6 owns canonical flip            |
| Treating artifact support as trace complete | False Gate 5 closure                            | T09 requires model/tool paths and transcript search, not T01/T02 alone |
| Concurrent `database:context-core` SQL      | Migration/command conflicts                     | One branch per slot; serialize T03/T04/T05/T07/T08 merges              |

---

## Ambiguities and blockers

| Item                               | Status                                                                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| WS5-T05 not merged                 | **Blocker** for WS5-T08 and WS3-T05                                                                                               |
| WS5-T06 not merged                 | **Blocker** for WS5-T07                                                                                                           |
| WS1-T07/T08 (Gate 1) open          | Does not block WS5 frontier (T03/T04/T05); WS2-T06 and full WS6-T02 still need Gate 1                                             |
| `000075` ephemeral context comment | **Ambiguity resolved by plan:** durable binding is WS5-T08, not optional                                                          |
| Model budget / quota reservations  | Out of scope per build spec §1.2; budget reference in trace is optional metadata only                                             |
| Cogit runtime trace seams          | WS7-T05; server WS5 must land first                                                                                               |
| Migration head vs ledger           | Baseline head `000083`; slots `000079`–`000082`, `000087`, `000099`, `000100` still open — reconcile head before each slot author |
