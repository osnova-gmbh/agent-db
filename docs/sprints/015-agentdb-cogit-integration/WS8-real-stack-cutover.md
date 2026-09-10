# WS8 — Real-stack proof, cutover, and release

**Sprint:** 015 — AgentDb–Cogit integration (Wave 5)
**Status:** Planned
**Created:** 2026-09-09
**Owner:** Unassigned
**Goal:** Verify Sprint 014 prerequisites without duplicating them, prove the
full AgentDb + Cogit vertical on a real stack, execute one-writer cutover,
retire provisional authority, and close Gate 8 with operator-ready release
evidence.

## 1. Authority and scope

Read in order:

1. `docs/agentdb-build-spec.md` — M6 exit criteria, pin phase D retirement.
2. `docs/sprints/014-agentdb-production-readiness/014-agentdb-production-readiness.md` —
   Sprint 014 gates A–I (prerequisite only).
3. `docs/proposals/agentdb-cogit-integration-sprint.md` — WS8 tasks and Gate 8.
4. `docs/proposals/agentdb-cogit-integration-remaining-work.md` — active tracker.
5. `docs/proposals/sprint-assessment.md` and `assessment.md` — evidence baseline.
6. This document — WS8 execution sequencing only.

**In scope:** Real-stack integration harness, behavioral proof matrices,
one-writer cutover, release documentation and gate evidence.

**Sprint 014 relationship:** WS8-T01 **verifies** applicable Sprint 014 gates
(A, B, C, D, E, G, H, I — see task note for F). Failures are repaired in
Sprint 014 ownership, not worked around in Cogit or WS8 proofs. WS8 does **not**
reimplement packaging, OIDC, S3 adapter, scheduler families, telemetry export,
restore drill, or `verify:pristine` — it consumes them as prerequisites.

**Out of scope:** Archived Sprint 001. WS1–WS7 product implementation (except
harness wiring and evidence publication in this repo where noted).

**Write boundary:** Harness definitions, proof scripts, and release evidence may
live in `agent-db` (`infra/`, `scripts/`, `docs/sprints/015-*/evidence/`).
Cutover code changes land in `C:\cogit\cogit-core`. Do not edit Cogit or other
files outside the two Sprint 015 planning documents unless explicitly assigned
to a WS8 implementation task.

## 2. Ready frontier

WS8 is **blocked** until:

| Prerequisite                     | Owner      | WS8 unlock            |
| -------------------------------- | ---------- | --------------------- |
| Gate 6 — client candidate        | WS6        | WS8-T01 (with Gate 7) |
| Gate 7 — Cogit runtime candidate | WS7        | WS8-T01 onward        |
| Gates 1–5 — server verticals     | WS1–WS5    | WS8-T03–T07 proofs    |
| Sprint 014 gates A–I             | Sprint 014 | WS8-T01 verification  |

**Current frontier (2026-09-09 assessment):** Sprint 014 implementations exist
(partial) but named gate closure absent. No real Cogit worker in packaged
harness. WS8-T02–T09 largely `not-started`.

**First executable WS8 task when unblocked:** WS8-T01 (verify Sprint 014 + record
prerequisite evidence); parallel prep of harness design is documentation-only
until T01 passes.

## 3. Dependency order

```text
Gate 6 + Gate 7 ──► WS8-T01 (Sprint 014 verify)
                        │
                        ▼
                   WS8-T02 (real-stack harness)
                        │
        ┌───────────────┼───────────────┬───────────────┐
        ▼               ▼               ▼               ▼
   WS8-T03         WS8-T04         WS8-T05         WS8-T06
   intake          trace           long wait       fencing
        │               │               │               │
        └───────┬───────┘               │               │
                ▼                       │               │
           WS8-T07 ◄────────────────────┘               │
         reconstruction                                 │
                │                                       │
                └───────────────┬───────────────────────┘
                                ▼
                           WS8-T08 (restart matrix)
                                │
                                ▼
                           WS8-T09 (one-writer cutover)
                                │
                                ▼
                           WS8-T10 (docs + release evidence)
                                │
                                ▼
                           Gate 8
```

**Parallelism after WS8-T02:** T03, T04, T05, T06 may run in parallel if
`stack:standalone-compose` lock is coordinated (one harness owner).

**Hard sequencing:**

- WS8-T01 before any proof — do not patch Sprint 014 gaps inside Cogit proofs.
- WS8-T09 after T07 and T08 — cutover only after reconstruction and restart
  matrices pass.
- Gate 8 after T10 — documentation and immutable digests required.

## 4. Cross-repository commit boundaries

| Commit scope                           | Repository   | Typical paths                                    | Notes                            |
| -------------------------------------- | ------------ | ------------------------------------------------ | -------------------------------- |
| Sprint 014 gate fixes                  | `agent-db`   | Sprint 014 slices                                | **Not** WS8 scope; blocks T01    |
| Real-stack harness / compose overlays  | `agent-db`   | `infra/compose/`, `scripts/test-*`, WS8 evidence | Must start real Cogit worker     |
| Cogit cutover / provisional retirement | `cogit-core` | client packages, runtime imports                 | WS8-T09 only                     |
| Release manifest + gate evidence       | `agent-db`   | `release-manifest.json`, evidence appendices     | WS8-T10                          |
| Integration proof tests                | either       | prefer `agent-db` for stack orchestration        | Live stack only for gate closure |

Rules:

- Cross-repository work never in one commit.
- AgentDb authority and Gate 6/7 evidence merge before WS8-T09 cutover.
- Do not commit credentials or local MinIO data.

## 5. Real-stack harness definition (WS8-T02)

The harness is the **minimum production-faithful topology** for Gate 8 proofs.
It is not the narrow `validate-packaged-runtime.mjs` subset alone.

**Required processes (all real, no substitutes):**

| Component                 | Role                  | Substitutes forbidden                               |
| ------------------------- | --------------------- | --------------------------------------------------- |
| PostgreSQL 17             | Canonical state       | In-memory DB                                        |
| pg-boss                   | Transport             | Fake queue                                          |
| MinIO (S3-compatible)     | Artifact bytes        | Local temp dir as production stand-in               |
| AgentDb API               | Public HTTP authority | Prism mock                                          |
| AgentDb coordinator       | Scheduler/maintenance | Skipped coordinator                                 |
| OIDC fixture issuer       | Trusted identity      | Test-only `x-agentdb-*` headers as production proof |
| Cogit runtime + worker    | Consumer execution    | Stub worker, fake client                            |
| Canonical AgentDb clients | Wire protocol         | Cogit provisional clients, hand-written OpenAPI     |

**Deterministic provisioning:** tenant, principals, agent version, installation,
deployment, pool, worker — created through public API with recorded ids for
replay.

**Harness outputs:** compose/spec file reference, env template (no secrets),
seed script, teardown/cleanup with disposable project labels per Sprint 014 §4.2.

## 6. Verification policy — mocks vs gates

| Phase                   | Mocks / fakes                                                    | Rule                                                                                                                                                                |
| ----------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Development             | Focused unit tests, deterministic fakes for Cogit loop internals | Allowed; label `dev-only` in test names or markers.                                                                                                                 |
| WS8 proof tasks T03–T08 | **Banned** for gate closure                                      | Proofs run only through the WS8-T02 harness with live services.                                                                                                     |
| Gate 8 closure (T10)    | **Banned**                                                       | Published evidence must show commands, SHAs, digests, and pass/fail for each gate checklist item without Prism, in-memory AgentDb, or provisional client authority. |

Sprint 014 component tests that use test bearer mappings are **insufficient**
for WS8; WS8-T01 re-runs applicable gates through packaged processes and OIDC
fixture where required.

## 7. Rollback rules

- **Before WS8-T09:** Provisional clients remain under compatibility names;
  rollback = revert pin commits and restore provisional imports (build spec
  phase C).
- **WS8-T09 cutover window:** Document explicit no-lossy-return boundary in
  migration notes. Before boundary: provisional artifacts may be re-pinned.
  After boundary: AgentDb-only semantics written — recovery is forward-fix or
  restore, not dual-write or mock fallback.
- **After Gate 8:** Provisional packages removed from production imports; rollback
  requires release revert and restore drill, not re-enabling local mirrors.

## 8. Gate checklists

### Sprint 014 prerequisite verification (WS8-T01 checklist)

Verify applicable Sprint 014 gates pass; repair failures in Sprint 014:

- [ ] **Gate A** — clean packaged installation from empty volumes
- [ ] **Gate B** — trusted OIDC/service identity matrices
- [ ] **Gate C** — query/worker vertical through packaged processes + generated client
- [ ] **Gate D** — cases, waits, scheduler (six-month virtual wait, coordinator convergence)
- [ ] **Gate E** — artifacts and context through MinIO with restart
- [ ] **Gate G** — observability and redaction across B–F paths
- [ ] **Gate H** — isolated restore and safe unfreeze
- [ ] **Gate I** — `pnpm verify:pristine` on clean checkout
- [ ] **Gate F** — external actions: verify if Cogit proof scope includes actions;
      if not in scope, document explicit waiver with build-spec reference

Record: gate command invocations, outcomes, commit SHA, image digests — append to
Sprint 014 §12 evidence or WS8 evidence index. **Do not duplicate Sprint 014
implementation work in WS8 tasks.**

### Gate 7 prerequisite (from WS7)

- [ ] Gate 7 closed with live AgentDb test evidence before WS8-T02 proofs.

### Gate 8 — Release and integration complete (closes on WS8-T10)

- [ ] WS8-T01 through WS8-T09 acceptance met.
- [ ] Real-stack proofs T03–T08 passed on WS8-T02 harness without mocks.
- [ ] WS8-T08 restart matrix: API, coordinator, Cogit worker, PostgreSQL,
      pg-boss, MinIO — all injected boundaries recover without duplicate effects.
- [ ] WS8-T09: no production import of provisional clients or mock contract
      authority; AgentDb sole coordination authority.
- [ ] WS8-T10: operator can deploy stack and run vertical without repo knowledge;
      agent author uses portable Cogit protocols; client author uses generated SDK.
- [ ] Contract and client digests published in release manifest.
- [ ] Full gate evidence record with cross-repo SHAs.

## 9. Risks

| Risk                                     | Mitigation                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------ |
| Duplicating Sprint 014 in WS8            | T01 verify-only; failures routed to Sprint 014 owner.                    |
| Narrow packaged test mistaken for Gate 8 | T02 harness explicitly includes Cogit worker + OIDC + canonical clients. |
| Mock stack closing gates                 | §6 policy; evidence must name live services.                             |
| Cutover before proofs                    | T09 hard-depends on T07 + T08.                                           |
| Missing server verticals                 | T03–T07 blocked until WS2/WS3/WS4/WS5 gates pass; document waivers none. |
| Provisional client retirement too early  | T09 only after full matrix; phase D per build spec §1.4.                 |

---

## 10. Tasks

### WS8-T01 — Verify Sprint 014 production prerequisites

| Field                           | Value                                                                                                                                                                             |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `partial` — packaging/auth/S3/scheduler/telemetry/restore code exists; full named gate closure absent (`sprint-assessment.md`).                                                   |
| **Dependencies / gate**         | **Gate 6**, **Gate 7**.                                                                                                                                                           |
| **Repository / write boundary** | **AgentDb:** run/record Sprint 014 gates; fix gaps only under Sprint 014 ownership. **Cogit:** read-only. This doc: evidence index only.                                          |
| **Purpose / outcome**           | Confirm packaged API/coordinator, trusted auth, MinIO/S3 artifacts, scheduler families, telemetry, and restore tooling from Sprint 014 are gate-proven before integration proofs. |
| **Bounded acceptance**          | Applicable Sprint 014 Gates A, B, C, D, E, G, H, I pass; failures repaired in Sprint 014, not worked around in Cogit.                                                             |
| **Focused verification**        | Execute gate command blocks from Sprint 014 §9 and §10; append evidence record; explicit note on Gate F scope.                                                                    |
| **Current action**              | Run Gate A–I checklist; open Sprint 014 repair PRs for failures; do **not** start WS8-T02 until T01 evidence exists.                                                              |

---

### WS8-T02 — Build the real Cogit integration harness

| Field                           | Value                                                                                                                                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `not-started` — packaged harness lacks real Cogit worker, canonical clients, OIDC integration proof.                                                                                      |
| **Dependencies / gate**         | WS8-T01.                                                                                                                                                                                  |
| **Repository / write boundary** | **AgentDb:** compose overlays, seed/teardown scripts, harness docs (`stack:standalone-compose` lock). **Cogit:** worker entrypoint config only as needed for harness wiring.              |
| **Purpose / outcome**           | Start AgentDb, PostgreSQL, pg-boss, MinIO, OIDC fixture, coordinator, and real Cogit worker; provision deterministic tenant/principals/agent version/installation/deployment/pool/worker. |
| **Bounded acceptance**          | No Prism or in-memory AgentDb substitute participates in proof runs.                                                                                                                      |
| **Focused verification**        | Harness smoke: health checks all services; worker claims via HTTP with OIDC/service auth; teardown leaves no orphan labeled resources.                                                    |
| **Current action**              | Author compose overlay and seed script per §5; document env template; validate smoke after T01.                                                                                           |

---

### WS8-T03 — Prove intake, triage, and case resolution

| Field                           | Value                                                                                                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `not-started` — server Gate 2 exists (PR #264); real-stack Cogit proof and WS8 harness are still absent.                                                                                          |
| **Dependencies / gate**         | WS8-T02; server Gates 1–2.                                                                                                                                                                        |
| **Repository / write boundary** | Proof tests (prefer `agent-db` orchestration); Cogit orchestrator path from WS7-T07.                                                                                                              |
| **Purpose / outcome**           | Demonstrate real intake ingestion, pre-case triage, attach-or-create resolution, and authorized case graph queries through Cogit + AgentDb.                                                       |
| **Bounded acceptance**          | Duplicate incoming delivery → one intake and one triage commitment; orchestrator ignore/quarantine/attach/create paths; arbitrary case granularity preserved; initial work atomic when requested. |
| **Focused verification**        | End-to-end script on WS8-T02 harness; duplicate delivery injection; Tenant B denial on case graph. **No mocks.**                                                                                  |
| **Current action**              | **Blocked** on WS8-T02 and Gates 6–7. Server intake/triage/resolution/graph verticals are on `main`; draft the real-stack proof against that API.                                                 |

---

### WS8-T04 — Prove execution trace and artifacts

| Field                           | Value                                                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **Evidence status**             | `partial` — baseline evidence/artifact tests exist; real Cogit model/tool trace path absent.                                               |
| **Dependencies / gate**         | WS8-T02; Gate 5, WS7-T05.                                                                                                                  |
| **Repository / write boundary** | Proof tests + evidence; Cogit runtime reporter/router from WS7.                                                                            |
| **Purpose / outcome**           | Real Cogit execution records progress, model call, tool call, prompt, response, result, and events with exact authorized input/context.    |
| **Bounded acceptance**          | Claim delivers exact authorized input/context; byte-identical artifacts after restart; unauthorized transcript access fails.               |
| **Focused verification**        | Hash compare artifacts pre/post restart; bidirectional navigation execution↔events↔evidence↔calls↔artifacts; cross-tenant read denial. |
| **Current action**              | Wire proof to Cogit agent that exercises model+tool paths; run on live stack after WS5 trace verticals land.                               |

---

### WS8-T05 — Prove long wait and continuation

| Field                           | Value                                                                                                                                                                                              |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `partial` — manual-resume PostgreSQL test exists; automatic continuation and Cogit restore absent.                                                                                                 |
| **Dependencies / gate**         | WS8-T02; Gate 4, WS7-T08.                                                                                                                                                                          |
| **Repository / write boundary** | Proof tests with fake clock on live stack (not in-memory AgentDb).                                                                                                                                 |
| **Purpose / outcome**           | Execution checkpoints and parks; six-month virtual wait holds no worker/queue lease; timer vs external signal → one higher-generation continuation; Cogit restores loop state and current context. |
| **Bounded acceptance**          | Park releases worker; exactly one continuation; loop state matches checkpoint v2 after resume.                                                                                                     |
| **Focused verification**        | Virtual clock advance + signal race; lease inspection during wait; Cogit process restart mid-wait. **Manual resume-only tests do not close this task.**                                            |
| **Current action**              | **Blocked** on WS4 continuation + WS7-T08. Extend harness with clock control.                                                                                                                      |

---

### WS8-T06 — Prove fencing, retries, dead work, and cancellation

| Field                           | Value                                                                                                                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Evidence status**             | `partial` — stale-worker/concurrent-claim tests exist; replay rotation, dead work, propagation, Cogit matrix incomplete.                                                                         |
| **Dependencies / gate**         | WS8-T02; Gate 3, WS3-T03/T08/T09, WS7-T04.                                                                                                                                                       |
| **Repository / write boundary** | Proof tests on live stack; Cogit worker settlement from WS7.                                                                                                                                     |
| **Purpose / outcome**           | Same-worker redelivery idempotent; competing/stale workers rejected; attempt exhaustion → dead work and attention; cancellation races → one terminal commitment; redrive explicit and auditable. |
| **Bounded acceptance**          | Deterministic outcomes; no duplicated external effects under injected races.                                                                                                                     |
| **Focused verification**        | Matrix: stale worker, duplicate claim, exhausted retries, cancel race, uncertain action; audit log for redrive.                                                                                  |
| **Current action**              | Build race injection helpers on harness; execute after WS3 settlement verticals complete.                                                                                                        |

---

### WS8-T07 — Prove event reconstruction and security

| Field                           | Value                                                                                                                                                                                                      |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `partial` — multi-stream authorization tests exist; declared reconstruction and full real-stack proof absent.                                                                                              |
| **Dependencies / gate**         | WS8-T03, WS8-T04; WS1-T07/T08.                                                                                                                                                                             |
| **Repository / write boundary** | Proof tests; AgentDb projection rebuild commands.                                                                                                                                                          |
| **Purpose / outcome**           | Multi-stream timelines contain one identity per fact; shadow rebuild matches source commitments; rebuild dispatches nothing; tenant isolation across cases, events, artifacts, context, work, identifiers. |
| **Bounded acceptance**          | Tenant B cannot infer Tenant A existence; rebuild is read-only with respect to dispatch.                                                                                                                   |
| **Focused verification**        | Rebuild shadow compare; negative cross-tenant probes; redaction/classification/purpose/retention checks on reconstructed views.                                                                            |
| **Current action**              | **Blocked** on WS1-T07 projection rebuild. Prepare rebuild compare tooling for harness.                                                                                                                    |

---

### WS8-T08 — Run independent restart matrix

| Field                           | Value                                                                                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `partial` — process-restart and isolated restore tests exist; integrated Cogit/model/tool/all-service matrix absent.                                                                                    |
| **Dependencies / gate**         | WS8-T03, WS8-T04, WS8-T05, WS8-T06.                                                                                                                                                                     |
| **Repository / write boundary** | **AgentDb** harness restart orchestration (`stack:standalone-compose`); evidence logs.                                                                                                                  |
| **Purpose / outcome**           | Restart API, coordinator, Cogit worker, PostgreSQL, pg-boss, and MinIO at injected boundaries; every committed state recovered; outbox/queue/action reconciliation converges without duplicate effects. |
| **Bounded acceptance**          | Each restart boundary listed in proposal passes; post-restart idempotency holds.                                                                                                                        |
| **Focused verification**        | Parameterized restart suite on WS8-T02 harness; compare commitments before/after; queue/outbox convergence assertions.                                                                                  |
| **Current action**              | Implement restart injector per service; run full matrix after T03–T06 green.                                                                                                                            |

---

### WS8-T09 — Cut over Cogit and retire provisional authority

| Field                           | Value                                                                                                                                                                                                                                                     |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `not-started` — provisional dependency remains; upstream prerequisites incomplete.                                                                                                                                                                        |
| **Repository / write boundary** | **Cogit:** `cogit:python-client`, `cogit:typescript-client`, runtime imports. **AgentDb:** `release:manifest` reference.                                                                                                                                  |
| **Dependencies / gate**         | WS8-T07, WS8-T08.                                                                                                                                                                                                                                         |
| **Purpose / outcome**           | Make released AgentDb clients the only production dependency; replace hand-written OpenAPI with immutable AgentDb export or compatibility wrapper; remove mock-era production paths; document migration notes and rollback boundary (build spec phase D). |
| **Bounded acceptance**          | No production code imports old contract/client; rollback before no-lossy-return boundary documented; post-cutover recovery is forward-fix or restore, not dual-write.                                                                                     |
| **Focused verification**        | Import/static audit; production profile boot; grep for provisional package names; migration note review.                                                                                                                                                  |
| **Current action**              | **Blocked** until T07+T08 pass. Prepare cutover checklist and rollback doc template.                                                                                                                                                                      |

---

### WS8-T10 — Publish final documentation and release evidence

| Field                           | Value                                                                                                                                                                                                                              |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `partial` — installation/runbooks/manifests exist; integration gate results and immutable cutover evidence absent.                                                                                                                 |
| **Dependencies / gate**         | WS8-T09 → **Gate 8**.                                                                                                                                                                                                              |
| **Repository / write boundary** | **AgentDb:** integration docs, release manifest digests, gate evidence appendix. **Cogit:** SDK integration guide updates.                                                                                                         |
| **Purpose / outcome**           | Document deployment, authentication, SDK installation, Cogit integration, case/intake/queue flow, event/artifact access, waits/resume, operations, restore, migration; publish contract and client digests plus all gate evidence. |
| **Bounded acceptance**          | New operator deploys stack and runs vertical without repository knowledge; agent author uses portable protocols without AgentDb transport knowledge; client author uses generated SDK without reading SQL.                         |
| **Focused verification**        | Dry-run operator checklist; digest match manifest; Gate 8 checklist §8 complete; `pnpm verify:pristine` on release commit.                                                                                                         |
| **Current action**              | Collect gate artifacts from T01–T09; author operator runbook; close Gate 8 with evidence record.                                                                                                                                   |

---

## 11. Exclusive resource locks (WS8)

- `stack:standalone-compose` — WS8-T02 through T08 (coordinate harness mutations)
- `release:manifest` — WS8-T09/T10 (AgentDb owns writes)
- `cogit:python-client`, `cogit:typescript-client` — WS8-T09 cutover

## 12. Required verification commands

Gate owners run complete suites. Agents use focused subsets during development.

**AgentDb (from proposal §18):**

```text
pnpm build
pnpm type-check
pnpm lint
pnpm format:check
pnpm test:unit
pnpm test:contract
pnpm test:postgres
pnpm test:object-store
pnpm test:stack
pnpm check:generated-contracts
pnpm verify:clean-build
```

**Release (Gate 8):**

```text
pnpm validate:packaged-runtime
pnpm verify:pristine
```

**Cogit (Gate 7 prerequisite, not Gate 8 substitute):**

```text
uv run pytest
uv run ruff check .
uv run pyright
```

WS8 proof commands are the T02 harness entrypoints plus task-specific proof
scripts recorded in gate evidence.
