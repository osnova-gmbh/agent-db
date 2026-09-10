# Sprint 015 — AgentDb–Cogit coordination integration

**Status:** In progress (Gates 0–2 closed)  
**Created:** 2026-09-09  
**Assessed baseline:** `e900eb3` (PR #261), 2026-09-08  
**Current evidence:** `2b424f8` (PR #264), 2026-09-10 — schema head `000096`  
**Owner:** Unassigned  
**Goal:** Execute the already-accepted Cogit coordination integration scope as a
current sprint, with clear authority, dependency waves, and verification gates.

## 1. What this sprint is

Sprint 015 **reorganizes** the accepted plan in
`docs/proposals/agentdb-cogit-integration-sprint.md` into sprint-local
workstream documents. It does **not**:

- add new release scope beyond build specification §1.2;
- restore, schedule, or execute the archived Sprint 001 ticket graph, factory
  manifest, or repair workflow;
- duplicate Sprint 014 production-readiness ownership.

Day-to-day task status remains in
`docs/proposals/agentdb-cogit-integration-remaining-work.md` until each
workstream document absorbs its slice. This sprint is the execution container;
the proposal remains the completed planning source.

## 2. Authority order

Read and implement in this order:

1. **`docs/agentdb-build-spec.md`** — release scope, locked decisions, delivery
   order, and definition of done.
2. **`docs/sprints/014-agentdb-production-readiness/014-agentdb-production-readiness.md`**
   — standalone packaging, authentication, object storage, process composition,
   observability, restore, and release reproducibility. Sprint 014 is a
   prerequisite for integration production gates; do not reimplement its
   deliverables inside Sprint 015.
3. **`docs/proposals/agentdb-cogit-integration-sprint.md`** — accepted task
   decomposition, gates, resource locks, and cross-repository cutover
   sequencing for admitted Cogit scope.
4. **`docs/normative/agent.db -- full spec.md`** — product meaning only when the
   build specification is silent.

Sprint 015 workstream documents explain _how this sprint executes_ the accepted
plan. They do not override the chain above.

## 3. Assessed progress

Point-in-time assessment at `e900eb3` is in `assessment.md` and
`docs/proposals/sprint-assessment.md`. Live tracker:
`docs/proposals/agentdb-cogit-integration-remaining-work.md`.

| Metric                           | Baseline `e900eb3` | Current `2b424f8` |
| -------------------------------- | ------------------ | ----------------- |
| Integration tasks complete       | **20 / 73**        | **29 / 73**       |
| Integration tasks incomplete     | **53**             | **44**            |
| Approximate task-unit completion | ~27%               | ~40%              |
| Closed gates                     | Gate 0             | Gates 0, 1, 2     |

Interpretation rules:

- Task count is **not** effort, calendar time, or whole-product completion.
- Five completed units are WS0 planning/control tasks; the rest are
  implementation units.
- Reusable baseline code exists for several incomplete tasks; "incomplete" means
  the named accepted outcome or gate proof is missing, not necessarily zero code.
- Gate 0: [WS0-authority-and-controls.md](./WS0-authority-and-controls.md).
- Gate 1: [WS1-events-and-reconstruction.md](./WS1-events-and-reconstruction.md)
  (WS1-T07/T08, `000084`).
- Gate 2: [WS2-intake-cases-graph.md](./WS2-intake-cases-graph.md) (PR #264).
- Gates 3–8 remain open.

## 4. Workstreams

| Workstream | Document                                                                 | Scope (summary)                                                                                |
| ---------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| WS0        | [WS0-authority-and-controls.md](./WS0-authority-and-controls.md)         | Authority, operation matrix, lifecycle, package ownership, migration allocation — **complete** |
| WS1        | [WS1-events-and-reconstruction.md](./WS1-events-and-reconstruction.md)   | Immutable events, attribution, authorized timelines, projection rebuild — **Gate 1 closed**    |
| WS2        | [WS2-intake-cases-graph.md](./WS2-intake-cases-graph.md)                 | Intake, triage, resolution, case graph — **Gate 2 closed**                                     |
| WS3        | [WS3-queue-attempts-settlement.md](./WS3-queue-attempts-settlement.md)   | Claim, attempts, park, task/work settlement                                                    |
| WS4        | [WS4-signals-waits-continuation.md](./WS4-signals-waits-continuation.md) | Signals, wait matching, continuation                                                           |
| WS5        | [WS5-artifacts-context-traces.md](./WS5-artifacts-context-traces.md)     | Artifacts, exact context, model/tool traces                                                    |
| WS6        | [WS6-contracts-clients.md](./WS6-contracts-clients.md)                   | Canonical contract and generated clients                                                       |
| WS7        | [WS7-cogit-migration.md](./WS7-cogit-migration.md)                       | Cogit SDK/runtime consumer migration                                                           |
| WS8        | [WS8-real-stack-cutover.md](./WS8-real-stack-cutover.md)                 | Real-stack proof, cutover, release evidence                                                    |

All workstream documents are present. Dispatch from their ready-frontier
sections while enforcing the shared resource locks below.

## 5. Dependency waves

Execution follows the accepted proposal waves. Do not start a wave until its
entry gate passes.

| Wave                       | Entry                     | Parallel work (where resource locks allow)                                                                                                               |
| -------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **0 — Authority**          | —                         | WS0 only; no product SQL before Gate 0                                                                                                                   |
| **1 — Foundations**        | Gate 0                    | WS1 event foundations; WS2 intake storage/design; WS3 claim foundations; WS4 signal foundations; WS5 artifact/context foundations; WS6 shadow generators |
| **2 — Vertical behavior**  | Wave 1 baselines          | Domain commands, routes, adapters, focused PostgreSQL tests in WS1–WS5; serialize shared contract/route work                                             |
| **3 — Client release**     | Gates 1–5 (per task deps) | WS6 integrate operations, generate clients, live parity, immutable candidate                                                                             |
| **4 — Cogit migration**    | Gate 6                    | WS7 refactor `cogit-agent-sdk` and `cogit-runtime` against candidate client                                                                              |
| **5 — Real-stack cutover** | Gate 7                    | WS8 restart, security, compatibility, one-writer gates; retire provisional Cogit contract after Gate 8                                                   |

Integration gates (0–8) are defined in the accepted proposal. Gates 0–2 are
closed. Gates 3–8 remain open.

## 6. Exclusive resource rules

Tasks sharing any resource below **must not run concurrently**:

`authority:build-spec`, `schema:migration-sequence`, `database:event-core`,
`database:case-core`, `database:worker-core`, `database:context-core`,
`contract:source-registry`, `contract:operation-catalog`,
`contract:generated-artifacts`, `api:route-registry`, `coordinator:scheduler`,
`artifact:storage-contract`, `release:manifest`, `cogit:agent-sdk-contracts`,
`cogit:runtime-agentdb`, `cogit:python-client`, `cogit:typescript-client`,
`stack:standalone-compose`.

Before parallel SQL work: read the actual migration head, reserve one immutable
slot per SQL-owning task, record allocation, never edit a released migration,
and forward-fix only in a new slot. See
`docs/proposals/evidence/agentdb-cogit-execution-ledger.md` (reconcile stale
head/slot prose before relying on slot numbers).

## 7. Source and generated-contract discipline

- **Source of truth:** `@agentdb/contracts` and its operation fragments.
- **Subordinate artifacts:** OpenAPI, Python client, TypeScript client, fixtures,
  release manifest digests.
- Feature tasks edit source schemas and operation fragments only.
- One integration task per wave owns regeneration of OpenAPI, both clients,
  manifest digests, and generated drift tests — preventing every feature branch
  from conflicting on generated output.
- AgentDb is the sole publisher of production HTTP client packages (build spec
  §1.4). Cogit provisional clients remain until WS8-T09 retires them.

## 8. Verification philosophy

Pre-release policy (from the active remaining-work tracker):

- No requirement to preserve intermediate migration behavior; target current
  schema head and current contract.
- A task is complete only when stated behavior, authorization, failure semantics,
  and tests exist — not when a migration or contract shape alone exists.
- Agents run focused suites while implementing; gate owners run the complete
  relevant suites before closing a gate.
- Green component tests do not substitute for gate closure, canonical client
  parity, Cogit one-writer proof, or packaged restart matrices.
- Assessments at `e900eb3` ran build, contract drift, lint, unit tests, and
  focused PostgreSQL suites; full release, Cogit, and pristine-worktree gates
  were not rerun in that assessment pass.

Representative AgentDb commands (gate owners expand as needed):

```text
pnpm build
pnpm check:generated-contracts
pnpm test:unit
pnpm test:contract
pnpm test:postgres
pnpm test:object-store
pnpm test:stack
```

## 9. Sprint definition of done

Sprint 015 is complete only when all of the following hold (condensed from the
accepted proposal §6 and remaining-work §12):

1. One authority chain defines semantics, schemas, OpenAPI, both clients, and
   runtime behavior.
2. AgentDb publishes versioned Python and TypeScript clients from that chain;
   Cogit production paths consume them with no mock or provisional contract
   authority.
3. End-to-end intake → triage → resolution → case work is proven with durable
   events, exact evidence, and authorized reads.
4. Complete claim context, checkpoint v2 resume, automatic continuation, and
   deterministic settlement/dead-work/cancellation policies match build spec
   §10.11.
5. Declared projections rebuild safely without redispatching work or effects.
6. AgentDb is the sole production writer for cases, work, attempts, executions,
   waits, checkpoints, canonical events, context, and artifacts.
7. Tenant isolation, fencing, and redaction hold under real-stack restart and
   security matrices.
8. Gates 1–8 have executable evidence recorded; WS8-T10 publishes integration
   and release documentation with immutable artifact digests.
9. Sprint 014 prerequisite gates required for integration cutover are satisfied
   (WS8-T01), without duplicating Sprint 014 work inside WS1–WS7.

## 10. Related documents

- Active tracker: `docs/proposals/agentdb-cogit-integration-remaining-work.md`
- Planning source: `docs/proposals/agentdb-cogit-integration-sprint.md`
- Evidence: `docs/proposals/evidence/`
- Assessments: `assessment.md`, `docs/proposals/sprint-assessment.md`
