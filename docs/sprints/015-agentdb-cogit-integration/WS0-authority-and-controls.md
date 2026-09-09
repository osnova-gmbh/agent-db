# WS0 — Authority and execution controls

**Workstream status:** Complete  
**Sprint:** 015 — AgentDb–Cogit coordination integration  
**Assessed baseline:** `e900eb3` (PR #261)

WS0 established authority, cross-repository inventory, lifecycle semantics,
package ownership, and migration/resource allocation before product SQL work.
All five tasks and Gate 0 are **done**. No WS0 task requires reimplementation;
stale ledger prose requires **documentation reconciliation only** (see §Gate 0).

---

## WS0-T01 — Accept scope and amend the active build specification

| Field               | Value                  |
| ------------------- | ---------------------- |
| **Evidence status** | Done                   |
| **Dependencies**    | None                   |
| **Resource lock**   | `authority:build-spec` |

**Purpose / outcome:** Admit Cogit integration scope (intake, normalized signals,
model/tool trace evidence, complete claim context, Cogit runtime integration) into
the active build specification; state that the accepted proposal supplements
Sprint 014 without restoring archived Sprint 001 factory execution.

**Acceptance (met):**

- No admitted feature remains simultaneously listed as deferred in build spec §1.2.
- Authority order is explicit in build spec §1.1.
- Sprint 014 and Cogit integration ownership do not duplicate the same deliverables.

**Evidence / sources:**

- `docs/agentdb-build-spec.md` §1.1–§1.2 (version 2.3)
- Commit `bc74aef` — authority amendment

**Current action:** None. Preserve authority chain in Sprint 015 README; do not
reopen Sprint 001.

---

## WS0-T02 — Build the cross-repository operation matrix

| Field               | Value   |
| ------------------- | ------- |
| **Evidence status** | Done    |
| **Dependencies**    | WS0-T01 |
| **Resource lock**   | None    |

**Purpose / outcome:** Inventory AgentDb server operations, generated OpenAPI,
both AgentDb clients, Cogit provisional OpenAPI/clients, and every
`cogit-runtime` call; classify keep/rename/add/remove/compatibility-only/deferred;
document wire incompatibilities (INC-01..INC-10).

**Acceptance (met):**

- Every runtime call maps to one target operation or explicit removal.
- Incompatible same-version surfaces are identified.
- No operation adopted solely because one generated client already contains it.

**Evidence / sources:**

- `docs/proposals/evidence/agentdb-cogit-operation-matrix.md`
- Referenced from build spec §1.4 (operation matrix)

**Current action:** None. Matrix snapshot counts are historical; refresh only when
reconciling documentation or before WS6/WS7 cutover planning — not a WS0 redo.

---

## WS0-T03 — Record schema and lifecycle reconciliation decisions

| Field               | Value                  |
| ------------------- | ---------------------- |
| **Evidence status** | Done                   |
| **Dependencies**    | WS0-T01                |
| **Resource lock**   | `authority:build-spec` |

**Purpose / outcome:** Reconcile implemented case/task/work/attempt states with
the accepted target; define task settlement, case completion, wait continuation,
dead work, claim replay, and cancellation semantics; retain arbitrary case
granularity.

**Acceptance (met):**

- Implementation tasks need not invent lifecycle transitions ad hoc.
- Each transition names command authority, event, projection updates, and idempotent
  replay result.

**Evidence / sources:**

- `docs/agentdb-build-spec.md` §1.3, §10.11
- `docs/proposals/evidence/agentdb-cogit-lifecycle-decisions.md`

**Current action:** None. Downstream WS1–WS5 tasks implement §10.11; gaps listed
in the lifecycle evidence doc are execution work, not WS0 reopening.

---

## WS0-T04 — Decide package names, import paths, and release ownership

| Field               | Value                                          |
| ------------------- | ---------------------------------------------- |
| **Evidence status** | Done                                           |
| **Dependencies**    | WS0-T02                                        |
| **Resource locks**  | `contract:source-registry`, `release:manifest` |

**Purpose / outcome:** Select canonical production package names (`agentdb-client` /
`agentdb_client`, `@agentdb/sdk`); define AgentDb as sole publisher; define
provisional Cogit names and pin/cutover phases; address `0.1.0` collision rules.

**Acceptance (met):**

- Two incompatible packages cannot present as the same production version.
- Runtime migration can proceed without manually copying generated source trees.

**Evidence / sources:**

- `docs/agentdb-build-spec.md` §1.4
- `docs/proposals/evidence/agentdb-cogit-package-ownership.md`

**Current action:** None. WS6–WS8 execute publication and cutover per §1.4.

---

## WS0-T05 — Allocate migration slots and resource ownership

| Field               | Value                       |
| ------------------- | --------------------------- |
| **Evidence status** | Done                        |
| **Dependencies**    | WS0-T03                     |
| **Resource lock**   | `schema:migration-sequence` |

**Purpose / outcome:** Reserve migration slots for WS1–WS5 SQL tasks; publish
resource-lock and branch-ownership map for parallel dispatch.

**Acceptance (met):**

- Every SQL task had a unique reserved slot at allocation time.
- Parallel tasks have non-overlapping writes or explicit serialization edges.

**Evidence / sources:**

- `docs/proposals/evidence/agentdb-cogit-execution-ledger.md`
- Accepted proposal §7.4–§7.6

**Current action:** **Reconcile documentation only** — do not re-run WS0-T05
allocation from scratch. The ledger records 2026-09-04 head `000068` and next
slot `000069`; assessed baseline `e900eb3` has head
`000083__event_timeline_projection` with sparse reserved slots still absent
(e.g. `000079`–`000082`, `000084`+). Before new SQL dispatch:

1. Read the **actual** migration head from the filesystem and release manifest.
2. Update ledger head counts, slot consumption, and any "ascending merge" wording
   that no longer matches sparse allocation.
3. Reserve remaining slots per remaining-work execution order; do not edit released
   migrations.

Merged foundation work (`000069`–`000078`, `000083`) consumed early allocations;
this is expected pre-release behavior, not a WS0 failure.

---

## Gate 0 — Baseline ready

| Field            | Value                              |
| ---------------- | ---------------------------------- |
| **Status**       | **Passed** (documentary evidence)  |
| **Dependencies** | WS0-T02, WS0-T03, WS0-T04, WS0-T05 |

**Pass conditions (all met at Gate 0 closure):**

- Authority amendment accepted (WS0-T01).
- Operation matrix complete (WS0-T02).
- Lifecycle decisions complete (WS0-T03).
- Package ownership decided (WS0-T04).
- Migration and resource map collision-free at time of allocation (WS0-T05).

**Evidence summary:**

| Artifact                               | Role                            |
| -------------------------------------- | ------------------------------- |
| Build spec §1.1–§1.4, §10.11           | Binding authority and lifecycle |
| `agentdb-cogit-operation-matrix.md`    | Wire and operation inventory    |
| `agentdb-cogit-lifecycle-decisions.md` | Transition registry and gaps    |
| `agentdb-cogit-package-ownership.md`   | Release identity                |
| `agentdb-cogit-execution-ledger.md`    | Slot and resource map           |

**Product SQL authorization:** Gate 0 authorized WS1–WS5 product work. At
baseline `e900eb3`, foundation migrations through `000078` and timeline projection
`000083` are merged; Gates 1–8 remain open.

**Stale wording requiring reconciliation (not reimplementation):**

| Location                | Stale content                                               | Reconciliation action                                                          |
| ----------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Execution ledger §1, §3 | Head `000068`, 66 files, next slot `000069`                 | Update to current head and file count when next SQL task dispatches            |
| Execution ledger §1     | "Working tree note: WS0-T03/T04 … may be uncommitted"       | Remove or mark historical; those sections are committed in build spec          |
| Execution ledger §2     | "Before spawning WS1–WS5 … commit outstanding WS0 evidence" | Mark satisfied; Gate 0 evidence is on mainline                                 |
| Remaining-work §2       | "18 completed implementation tasks" baseline                | Note 20/73 at `e900eb3` (adds WS1-T05 reconciliation + WS1-T06)                |
| Remaining-work §2       | PR `#259` as latest foundation                              | Superseded by `#260` (WS1-T05 scope) and `#261` (WS1-T06) at assessed baseline |

No WS0 artifact invalidates the authority chain or requires repeating WS0 tasks.
