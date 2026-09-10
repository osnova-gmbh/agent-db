# WS7 — Cogit Agent SDK and Runtime migration

**Sprint:** 015 — AgentDb–Cogit integration (Wave 4)
**Status:** Planned
**Created:** 2026-09-09
**Owner:** Unassigned
**Goal:** Refactor Cogit Agent SDK and Runtime to consume the Gate 6 canonical
AgentDb client, implement portable coordination protocols in the SDK and AgentDb
transport in Runtime, remove duplicate production truth, and close Gate 7 with
real AgentDb-backed tests.

## 1. Authority and scope

Read in order:

1. `docs/agentdb-build-spec.md` — release identity, pin phases, package ownership.
2. `docs/proposals/agentdb-cogit-integration-sprint.md` — task definitions and gates.
3. `docs/proposals/agentdb-cogit-integration-remaining-work.md` — active tracker.
4. `docs/proposals/sprint-assessment.md` and `assessment.md` — evidence baseline.
5. This document — WS7 execution sequencing only.

**In scope:** Cogit consumer migration (Wave 4). AgentDb server verticals
(WS1–WS6) are prerequisites, not WS7 deliverables.

**Out of scope:** Sprint 014 production packaging/auth/S3/restore (WS8-T01
verifies; does not reimplement). Archived Sprint 001 is not active.

**Write boundary:** Implementation commits land in `C:\cogit\cogit-core`
(`cogit-agent-sdk`, `cogit-runtime`, provisional client packages). This
repository documents sequencing, gate evidence expectations, and cross-repo
boundaries only. Do not edit AgentDb product code, Cogit code, or any other
file from this sprint folder except the two WS7/WS8 planning documents owned
by Sprint 015.

## 2. Ready frontier

WS7 is **blocked** until upstream gates pass:

| Prerequisite                              | Owner         | WS7 unlock                               |
| ----------------------------------------- | ------------- | ---------------------------------------- |
| Gate 6 — client candidate ready           | WS6 (AgentDb) | WS7-T01                                  |
| Gate 4 — durable continuation ready       | WS4 (AgentDb) | WS7-T04, WS7-T06                         |
| Gate 5 — exact evidence and context ready | WS5 (AgentDb) | WS7-T05                                  |
| WS3-T03 — same-worker claim replay        | WS3 (AgentDb) | WS7-T03                                  |
| WS2-T06 — attach-or-create resolution     | WS2 (AgentDb) | WS7-T07 — **server side done** (PR #264) |

**Current frontier (2026-09-10):** Gates 0–2 are closed. Gates 3–6 remain open.
Cogit still has provisional adapters (`agentdb/client.py`, `session.py`,
`translate.py`, `worker.py`) but no Gate 6 pin, no portable SDK protocols, and
`app.py` still selects `InMemoryRuntimeStore` in the AgentDb profile.

**First executable WS7 task when unblocked:** WS7-T01 (after Gate 6 evidence
exists in `release-manifest.json`).

## 3. Dependency order

```text
Gate 6 ─────────────────────────────────────────────► WS7-T01
                                                          │
WS7-T01 ──► WS7-T02 ──┬──► WS7-T03 (also WS3-T03) ──┬──► WS7-T04 (Gate 4)
                      │                              ├──► WS7-T05 (Gate 5)
Gate 2, Gate 4 ──► WS7-T06 (SDK protocols only)       │
                      │                              │
WS7-T06 + WS7-T02 ──► WS7-T07                         │
WS7-T04 + WS7-T05 ──► WS7-T08                         │
WS7-T07 + WS7-T08 ──► WS7-T09                         │
WS7-T09 ──► WS7-T10 ──► Gate 7
```

**Parallelism allowed after WS7-T02:**

- WS7-T03, WS7-T04, WS7-T05 may proceed in parallel if resource lock
  `cogit:runtime-agentdb` is not contended.
- WS7-T06 may start once Gates 2 and 4 pass, **in parallel with WS7-T03–T05**,
  on resource lock `cogit:agent-sdk-contracts` (separate from runtime).

**Hard sequencing:**

- WS7-T01 requires Gate 6; no canonical pin or production cutover before it.
- WS7-T07 requires WS7-T06 (protocols) **and** WS7-T02 (transport); SDK defines
  contracts; Runtime implements them — never merge these into one task.
- WS7-T09 removes duplicate truth only after orchestration (T07) and loop
  restore (T08) exist.
- Gate 7 closes only on WS7-T10 with **real AgentDb** participation.

## 4. Cross-repository commit boundaries

| Commit scope                                | Repository                   | Typical paths                              | Merge before |
| ------------------------------------------- | ---------------------------- | ------------------------------------------ | ------------ |
| Canonical client release + manifest digests | `agent-db`                   | WS6, `release-manifest.json`               | WS7-T01      |
| SDK portable protocols                      | `cogit-core/cogit-agent-sdk` | `contracts.py`, `seam_hooks.py`            | WS7-T07      |
| Runtime AgentDb transport + adapters        | `cogit-core/cogit-runtime`   | `agentdb/*`, `loop_host.py`, `reporter.py` | WS7-T09      |
| Client pin / lockfile digest                | `cogit-core`                 | `pyproject.toml`, `uv.lock`, npm lockfiles | WS7-T01      |
| Gate 7 evidence record                      | either repo                  | append to sprint evidence; reference SHAs  | Gate 7       |

Rules:

- Never combine AgentDb authority changes and Cogit consumer changes in one commit.
- AgentDb WS6 merges and Gate 6 evidence must land before WS7-T01 pin merges.
- Generated client consumption merges with the digest that produced it.
- Do not commit credentials, `.env`, caches, or local object-store data.

## 5. Verification policy — mocks vs gates

| Phase                      | Mocks / fakes                                     | Rule                                                                                                                                                                                                                                                                                                     |
| -------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Development (WS7-T02–T09)  | Unit fakes, protocol stubs, focused adapter tests | Allowed to iterate quickly; must not be labeled gate evidence.                                                                                                                                                                                                                                           |
| Gate 7 closure (WS7-T10)   | **Banned**                                        | `uv run pytest`, Ruff, Pyright in `cogit-agent-sdk` and `cogit-runtime` must exercise canonical clients against a **live AgentDb** stack (PostgreSQL + API + coordinator + MinIO as required by the test). Prism, in-memory AgentDb substitutes, and hand-written OpenAPI mocks do **not** close Gate 7. |
| Sprint 014 packaging proof | Owned by WS8-T01                                  | WS7 does not duplicate Sprint 014 gates.                                                                                                                                                                                                                                                                 |

## 6. Rollback rules

- **Before WS7-T01:** Cogit remains on editable/path provisional clients; rollback
  is reverting the pin commit.
- **WS7-T01 through WS7-T08:** Provisional packages stay under compatibility
  names (`cogit-agentdb-client-provisional`, `@cogit/agentdb-client-provisional`)
  per build spec §1.4; rollback pin documented in lockfiles.
- **After WS7-T09 (AgentDb-only production truth):** Downgrade to in-memory/SQL
  mirrors is **unsafe** once canonical case resolution, parked continuation, or
  trace artifacts are written. Recovery is forward-fix or restore from backup,
  not dual-write.
- Contract mismatch blocks migration; no untyped dict coercion or silent API
  surface drift.

## 7. Gate checklists

### Gate 6 prerequisite (AgentDb — must pass before WS7-T01)

- [ ] WS6-T06 complete; canonical Python wheel and npm tarball published at `0.2.0`.
- [ ] `release-manifest.json` records immutable client digests.
- [ ] CI rejects semver-only client resolution without matching SHA-256.
- [ ] Live parity proof for both clients against packaged AgentDb API exists.

### Gate 7 — Cogit runtime candidate ready (closes on WS7-T10)

- [ ] WS7-T01 through WS7-T09 acceptance criteria met.
- [ ] `uv run pytest` passes in `cogit-agent-sdk` and `cogit-runtime`.
- [ ] `uv run ruff check .` and `uv run pyright` pass in both packages.
- [ ] Tests cover retry, stale fence, redaction, wait/park, resume, authority
      separation against **real AgentDb** (not mocks).
- [ ] SDK public contracts import no `agentdb_client` and expose no AgentDb
      token/header/path types.
- [ ] Production profile fails closed without AgentDb; no dual-write to local
      SQL/in-memory mirrors.
- [ ] Evidence record: commit SHAs (AgentDb + Cogit), client digests, command
      invocations, test inventory proving live stack participation.

## 8. Risks

| Risk                                    | Mitigation                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Pinning before Gate 6                   | WS7-T01 hard-blocked on Gate 6; semver `0.1.0` collision documented in build spec §1.4.           |
| SDK/runtime conflation                  | WS7-T06 (protocols) and WS7-T07 (implementation) are separate tasks with separate resource locks. |
| Mock tests mistaken for migration proof | Gate 7 explicitly requires live AgentDb; development mocks labeled non-gating.                    |
| Duplicate production truth              | WS7-T09 fails closed; partial removal before T07/T08 risks split-brain.                           |
| Upstream verticals absent               | WS7-T07/T08 blocked until WS2 intake resolution and WS5 checkpoint v2 exist on server.            |
| Cross-repo merge ordering               | AgentDb authority merges before Cogit cutover commits.                                            |

---

## 9. Tasks

### WS7-T01 — Pin the AgentDb client candidate in Cogit

| Field                           | Value                                                                                                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `not-started` — `pyproject.toml` still pins editable `../packages/agentdb-client-python`; Gate 6 candidate absent (`sprint-assessment.md`).                         |
| **Dependencies / gate**         | **Gate 6** (WS6-T06). No canonical pin before Gate 6 evidence.                                                                                                      |
| **Repository / write boundary** | **Cogit:** `packages/agentdb-client-python`, `packages/agentdb-client-ts`, runtime/sdk lockfiles. **AgentDb:** read-only — consume `release-manifest.json` digests. |
| **Purpose / outcome**           | Consume AgentDb release artifact by immutable version and digest; rename provisional packages to compatibility names; retain bounded rollback pin.                  |
| **Bounded acceptance**          | No manually edited copied generated tree; dependency resolution cannot silently select incompatible old `0.1.0`; digest pin recorded in lockfiles.                  |
| **Focused verification**        | Lockfile audit: coordinate + SHA-256 match manifest; import smoke from canonical package names; CI rejects missing digest.                                          |
| **Current action**              | **Blocked.** Wait for Gate 6 evidence, then rename provisional distributions and pin candidate wheel/tarball by digest.                                             |

---

### WS7-T02 — Refactor runtime client construction and authentication

| Field                           | Value                                                                                                                                                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `partial` — `agentdb/client.py` and config build provisional grouped APIs; no canonical cutover.                                                                                                                  |
| **Dependencies / gate**         | WS7-T01.                                                                                                                                                                                                          |
| **Repository / write boundary** | **Cogit:** `cogit-runtime/src/cogit_runtime/agentdb/config.py`, `client.py`.                                                                                                                                      |
| **Purpose / outcome**           | Construct principal/service, pool-worker, attempt, and artifact-transfer clients; implement token refresh, timeout, retry, version compatibility, error translation; keep credentials out of exceptions and logs. |
| **Bounded acceptance**          | Runtime refuses incompatible API/SDK surfaces; worker claim cannot supply tenant identity.                                                                                                                        |
| **Focused verification**        | Unit tests for auth scopes and error mapping; negative test for incompatible SDK version; log/redaction sentinel scan.                                                                                            |
| **Current action**              | Refactor client factory to canonical generated clients once T01 pin lands; preserve provisional rollback import path behind explicit profile flag until T09.                                                      |

---

### WS7-T03 — Refactor claim translation and active attempt session

| Field                           | Value                                                                                                                                                                                                            |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `partial` — `session.py`, `translate.py`, `worker.py` exist but consume provisional claim models.                                                                                                                |
| **Dependencies / gate**         | WS7-T02, **WS3-T03** (same-worker claim replay on server).                                                                                                                                                       |
| **Repository / write boundary** | **Cogit:** `cogit-runtime/src/cogit_runtime/agentdb/session.py`, `translate.py`, `worker.py`.                                                                                                                    |
| **Purpose / outcome**           | Translate complete canonical claims into SDK execution inputs; retain attempt token/generation only in active session; expose case/task/run/intake/context/checkpoint identity to authorized runtime components. |
| **Bounded acceptance**          | All parent shapes execute; no agent receives raw worker service credentials.                                                                                                                                     |
| **Focused verification**        | Parametric tests per claim parent shape; attempt token absent from agent context and logs; same-worker replay against live AgentDb when WS3-T03 available.                                                       |
| **Current action**              | Switch translate/session to canonical `ClaimResource` types; keep attempt bearer inside bounded session object.                                                                                                  |

---

### WS7-T04 — Refactor heartbeat, park, settlement, and reconciliation

| Field                           | Value                                                                                                                                                                                                                                                            |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `partial` — coordinator calls provisional operations; `worker.py` lacks waiting-to-park settlement branch.                                                                                                                                                       |
| **Dependencies / gate**         | WS7-T03, **Gate 4** (durable continuation on server).                                                                                                                                                                                                            |
| **Repository / write boundary** | **Cogit:** `cogit-runtime/src/cogit_runtime/agentdb/worker.py` and settlement helpers.                                                                                                                                                                           |
| **Purpose / outcome**           | Map heartbeat, evidence, checkpoint, park, complete, fail, cancel to canonical AgentDb operations; treat waiting as checkpoint + wait + park; handle stale fences as terminal loss of authority; reconcile ambiguous network outcomes via idempotency and reads. |
| **Bounded acceptance**          | Runtime never reports success it cannot prove; transient transport failure cannot duplicate settlement.                                                                                                                                                          |
| **Focused verification**        | Tests: stale fence rejection; idempotent complete; waiting→park branch; ambiguous timeout reconciliation. Dev mocks OK; gate subset requires live AgentDb.                                                                                                       |
| **Current action**              | Implement waiting-to-park branch; align operation names and error codes with operation matrix evidence.                                                                                                                                                          |

---

### WS7-T05 — Connect artifact, context, model, tool, and event seams

| Field                           | Value                                                                                                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `partial` — provisional artifact/router seams exist; canonical model/tool trace and exact context integration incomplete.                                         |
| **Dependencies / gate**         | WS7-T03, **Gate 5** (exact evidence and context on server).                                                                                                       |
| **Repository / write boundary** | **Cogit:** `cogit-runtime/src/cogit_runtime/agentdb/router.py`, `reporter.py`, `loop_host.py`.                                                                    |
| **Purpose / outcome**           | Upload/finalize exact artifacts; create context manifests/snapshots; record model and tool traces; emit typed progress and evidence events; apply capture policy. |
| **Bounded acceptance**          | Large content never falls back to hash-only evidence; operational logs remain separate from canonical events.                                                     |
| **Focused verification**        | Artifact round-trip byte identity; context snapshot immutability; model/tool trace linked under attempt fence; capture policy negative cases.                     |
| **Current action**              | Wire router/reporter to canonical artifact and trace operations once WS5-T03/T04/T08 land.                                                                        |

---

### WS7-T06 — Add portable coordination protocols to Cogit Agent SDK

| Field                           | Value                                                                                                                                                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `partial` — `RunHandle` reusable; full intake/case/wait/checkpoint orchestration protocol not established.                                                                                                                                        |
| **Dependencies / gate**         | **Gate 2**, **Gate 4**. Independent of WS7-T01 pin (protocol design) but implementation consumers need server verticals.                                                                                                                          |
| **Repository / write boundary** | **Cogit Agent SDK only:** `cogit-agent-sdk/src/cogit_agent_sdk/contracts.py`, `seam_hooks.py`. **Must not** edit runtime or import `agentdb_client`.                                                                                              |
| **Purpose / outcome**           | Define storage-neutral typed protocols for intake resolution, case lookup/creation, task/work creation, artifacts, progress, attention, waits, checkpoint, and park; preserve existing agents via additive defaults or explicit SDK version bump. |
| **Bounded acceptance**          | SDK does not import `agentdb_client`; no AgentDb token/header/path type in public agent contracts.                                                                                                                                                |
| **Focused verification**        | `pyright` on public API surface; import-lint forbids agentdb_client; protocol stub tests without transport.                                                                                                                                       |
| **Current action**              | Define protocol interfaces and default no-op/advisory implementations; document SDK version bump policy. **Do not** implement AgentDb calls here — that is WS7-T07.                                                                               |

---

### WS7-T07 — Implement the coordination protocols in Cogit Runtime

| Field                           | Value                                                                                                                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `not-started` — no canonical Cogit intake/attach-or-create consumer. AgentDb server verticals (WS2-T03–T08) are on `main`.                                                          |
| **Dependencies / gate**         | WS7-T06, WS7-T02; server: WS2-T06 attach-or-create, intake/triage verticals.                                                                                                        |
| **Repository / write boundary** | **Cogit Runtime:** implement WS7-T06 protocols using canonical AgentDb clients. **Not** Agent SDK.                                                                                  |
| **Purpose / outcome**           | Implement orchestrator-authority operations through AgentDb; separate principal/coordinator authority from attempt authority; support pre-case triage and attach/create resolution. |
| **Bounded acceptance**          | Orchestrator resolves intake without raw AgentDb credentials; executor agents cannot create unrelated cases unless explicitly authorized.                                           |
| **Focused verification**        | Orchestrator vs executor authority tests; attach-or-create flows against live AgentDb when server verticals exist; credential scope negative tests.                                 |
| **Current action**              | **Blocked** on WS2 intake/resolution verticals. Prepare runtime adapter skeleton implementing SDK protocol interfaces.                                                              |

---

### WS7-T08 — Persist and restore Cogit loop state

| Field                           | Value                                                                                                                                                                                                           |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `not-started` — no canonical checkpoint-v2 restore; server WS5-T05 incomplete.                                                                                                                                  |
| **Dependencies / gate**         | WS7-T04, WS7-T05; server: WS5-T05 checkpoint v2.                                                                                                                                                                |
| **Repository / write boundary** | **Cogit Runtime:** loop state serialization, checkpoint v2 artifact writer/reader, resume linkage.                                                                                                              |
| **Purpose / outcome**           | Serialize `AgentLoopState` and pipeline state into checkpoint v2 artifacts; restore from canonical case/task/policy/action state and recorded checkpoint; link new execution to prior execution and checkpoint. |
| **Bounded acceptance**          | Process restart loses no canonical continuation state; resume does not reuse stale attempt or promise identical model output.                                                                                   |
| **Focused verification**        | Serialize/deserialize round-trip; restart resume test against live AgentDb; stale attempt rejection on resume.                                                                                                  |
| **Current action**              | **Blocked** on WS5-T05. Define checkpoint v2 payload mapping from `AgentLoopState`.                                                                                                                             |

---

### WS7-T09 — Remove duplicate production truth

| Field                           | Value                                                                                                                                                                                                                        |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `partial` — production AgentDb profile rejects simultaneous SQL store, but `app.py` still selects `InMemoryRuntimeStore` and constructs `CaseService` from it.                                                               |
| **Dependencies / gate**         | WS7-T07, WS7-T08.                                                                                                                                                                                                            |
| **Repository / write boundary** | **Cogit Runtime:** `app.py`, store selection, legacy platform execution mirror, production profile config.                                                                                                                   |
| **Purpose / outcome**           | Disable runtime SQL/in-memory case, event, execution, wait, and checkpoint ownership in AgentDb production profile; disable legacy platform execution mirror; retain local SQL only as explicitly named development profile. |
| **Bounded acceptance**          | Production startup fails closed if AgentDb authority unavailable; no dual write occurs.                                                                                                                                      |
| **Focused verification**        | Production profile boot without AgentDb → fail closed; dev profile still runs locally; grep/import audit for forbidden mirror writes.                                                                                        |
| **Current action**              | After T07/T08, switch production profile to AgentDb-only path; gate `InMemoryRuntimeStore` behind dev profile name.                                                                                                          |

---

### WS7-T10 — Complete Cogit unit, type, and adapter tests (Gate 7)

| Field                           | Value                                                                                                                                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**             | `partial` — provisional adapter test infrastructure exists; no canonical-client/live-AgentDb migration gate.                                                                                             |
| **Dependencies / gate**         | WS7-T09 → **Gate 7**.                                                                                                                                                                                    |
| **Repository / write boundary** | **Cogit:** `cogit-agent-sdk`, `cogit-runtime` test suites. Evidence may reference AgentDb stack coordinates from `agent-db` compose.                                                                     |
| **Purpose / outcome**           | Close Gate 7 with full quality gates and live AgentDb-backed adapter proof.                                                                                                                              |
| **Bounded acceptance**          | `uv run pytest` passes both packages; Ruff and Pyright pass; tests cover retry, stale fence, redaction, wait/park, resume, authority separation **against real AgentDb** — mocks cannot close this gate. |
| **Focused verification**        | Full command block in §7; test inventory lists live-stack cases; append Gate 7 evidence record with SHAs and digests.                                                                                    |
| **Current action**              | Expand adapter tests from provisional to canonical; add live-stack pytest module; run gate owner suite and record evidence.                                                                              |

---

## 10. Exclusive resource locks (WS7)

Tasks sharing a lock must not run concurrently:

- `cogit:agent-sdk-contracts` — WS7-T06
- `cogit:runtime-agentdb` — WS7-T02 through WS7-T09
- `cogit:python-client`, `cogit:typescript-client` — WS7-T01
- `release:manifest` — read during T01; AgentDb WS6 owns writes
