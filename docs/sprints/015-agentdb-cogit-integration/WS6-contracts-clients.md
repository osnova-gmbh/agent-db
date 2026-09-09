# Sprint 015 — WS6: Canonical OpenAPI and generated clients

**Status:** Planning  
**Authority:** `docs/proposals/agentdb-cogit-integration-sprint.md` (task definitions)  
**Evidence:** `docs/proposals/sprint-assessment.md`, `assessment.md`, `docs/proposals/agentdb-cogit-integration-remaining-work.md`  
**Release policy:** `docs/agentdb-build-spec.md` §1.4

This document plans execution for WS6 only. It does not authorize scope changes, restore archived Sprint 001, or weaken acceptance criteria from the accepted proposal.

---

## Workstream summary

| Done | Partial | Not started | Total |
| ---: | ------: | ----------: | ----: |
|    1 |       4 |           1 |     6 |

**Gate 6** closes only when **WS6-T06** completes. **WS6-T02 waits on Gates 1–5** before full admitted-operation integration.

---

## Client authority tiers (do not conflate)

| Tier                     | Role                                                       | Locations (AgentDb repo)                                                                                                                                       | Production use                                                                                                                   |
| ------------------------ | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Shadow**               | Deterministic standard-generator proof in disposable trees | `.shadow-clientgen/`, `vendor/shadow-clientgen/`, `scripts/shadow-clientgen/`                                                                                  | **Never** production; WS6-T01 output only                                                                                        |
| **Interim (current)**    | Drift-checked workspace clients pending canonical flip     | `packages/sdk/src/generated.ts` (`@agentdb/sdk`), `clients/python/agentdb/` (import `agentdb`)                                                                 | Workspace/dev only; `pnpm check:generated-contracts` validates against **current** OpenAPI; **must not** publish to shared index |
| **Canonical (released)** | Sole production HTTP client packages                       | Built from reconciled OpenAPI via standard generator; published as `agentdb-client` / `agentdb_client` and `@agentdb/sdk` at **`0.2.0`** with manifest digests | Gate 6 (WS6-T06) onward; Phase B/C pins per build spec §1.4                                                                      |

**Cogit provisional clients** (external, not AgentDb repo): `cogit-agentdb-client-provisional`, `@cogit/agentdb-client-provisional`, fixture `agentdb-contract` — compatibility inputs only until WS8-T09. Cogit `pyproject.toml` still path-pins provisional trees at assessed baseline.

**Semantic authority:** `@agentdb/contracts` → generated OpenAPI → generated clients. Cogit hand-written OpenAPI is evidence for generator config, not a third authority.

---

## Dependency graph (binding)

```text
Gate 0 ──► WS6-T01 (done) ──► shadow generators ready
                                    │
Gates 1–5 ──► WS6-T02 (integrate all admitted operations)
                                    │
                    ┌───────────────┴───────────────┐
                    ▼                               ▼
              WS6-T03 (Python)              WS6-T04 (TypeScript)
                    │                               │
                    └───────────────┬───────────────┘
                                    ▼
                              WS6-T05 (live parity)
                                    ▼
                              WS6-T06 (canonical flip + release metadata)
                                    ▼
                              Gate 6
```

**Gate sequencing:**

| Task             | Waits on                                                                              |
| ---------------- | ------------------------------------------------------------------------------------- |
| WS6-T01          | Gate 0 only — **complete**                                                            |
| **WS6-T02**      | **Gates 1, 2, 3, 4, 5** — all admitted server verticals represented in source catalog |
| WS6-T03, WS6-T04 | WS6-T01, WS6-T02                                                                      |
| WS6-T05          | WS6-T03, WS6-T04                                                                      |
| WS6-T06          | WS6-T05                                                                               |
| Gate 6           | WS6-T06                                                                               |

Generation → parity → release flip → Gate 6. Do not flip canonical outputs before WS6-T05 shadow/live parity passes.

---

## Generated-contract single-owner discipline

From proposal §7.6 and execution ledger §6.5:

| Actor                           | May edit                                                                                                                          | Must not edit                                                                                                                                 |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **WS1–WS5 feature subagents**   | Source schemas and operation fragments in `@agentdb/contracts`                                                                    | `docs/openapi.json`, `packages/sdk/src/generated.ts`, `clients/python/**`, release manifest digests, `pnpm check:generated-contracts` outputs |
| **Per-wave coordinating agent** | One regeneration per wave: OpenAPI, interim clients, manifest source digests, migration list parity                               | N/A — owns integration merge                                                                                                                  |
| **WS6-T03/T04**                 | Shadow trees and candidate build scripts; may update generator config/templates                                                   | Canonical output paths until T06                                                                                                              |
| **WS6-T06 exclusively**         | Flip interim → canonical trees; wheel/tarball build; `release-manifest.json` client artifact digests; package version **`0.2.0`** | Shared with any other task                                                                                                                    |

**Safe retry (client semantics — preserve in T03/T04/T06):**

- Python: timeout, cancellation, binary artifact transfer, configurable safe retry, secret redaction in errors/logs
- TypeScript: abort/timeout, stable errors, binary transfer, header/body redaction; **unsafe POST retry forbidden** without idempotency policy
- Stale attempt fence → terminal loss of authority; client must not retry writes under old bearer

---

## Ready frontier

| Priority | Task        | Why now                                                                                                                                                                                                                               |
| -------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| —        | **WS6-T02** | **Blocked** on Gates 1–5; current catalog has 71 operations with passing drift check but missing admitted verticals (intake resolution, model/tool trace, checkpoint v2 bind, queue projection, signal ingestion, continuation, etc.) |
| —        | WS6-T03–T06 | Blocked on T02 and upstream gates                                                                                                                                                                                                     |
| ✓        | **WS6-T01** | Complete — maintain shadow generators only if OpenAPI shape changes during Gate 1–5 waves                                                                                                                                             |

**Pre-T02 allowed work (non-blocking):** shadow regen smoke tests against current OpenAPI; generator template fixes; document runtime-used operation list from operation matrix — **does not** substitute for T02 integration.

---

## Safe parallelism

| May run concurrently                                                      | Must serialize                                                                                   |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| WS6-T03 and WS6-T04 after T02 (different generator outputs)               | Any task holding `contract:generated-artifacts` with another                                     |
| Shadow regen (T01) with WS1–WS5 feature work that touches **source only** | WS6-T06 with any other `contract:generated-artifacts` or `release:manifest` editor               |
| WS6-T05 fixture work split by language after T03/T04                      | Two agents regenerating OpenAPI or canonical clients                                             |
| WS5-T03/T04 contract fragments (feature agents) while WS6 idle            | T02 integration merge while feature agents still adding operation fragments without coordination |

**Resource locks:** T01/T03/T04/T05/T06 hold `contract:generated-artifacts`; T03/T04/T06 also hold `release:manifest`. Only **one** task at a time on `contract:generated-artifacts` during generation waves.

---

## Task sections

### WS6-T01 — Add standard generators in shadow output paths

| Field                          | Value                                                                                                                                                                                                                       |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **done** — `scripts/shadow-clientgen/`, `vendor/shadow-clientgen/`, shadow runtime tests; commit `d90f8c0`.                                                                                                                 |
| **Dependencies / gate**        | Gate 0                                                                                                                                                                                                                      |
| **Purpose / outcome**          | Port/adapt Cogit pinned OpenAPI Generator Python config/templates and TypeScript generator/transport; use AgentDb-generated OpenAPI as sole input; generate into disposable shadow trees without replacing current clients. |
| **Acceptance**                 | Generation deterministic and pinned; disposable containers clean up on success/failure; generated code identifies AgentDb not provisional Cogit contract.                                                                   |
| **Resources / write surfaces** | `contract:generated-artifacts` — `scripts/shadow-clientgen/**`, `vendor/shadow-clientgen/**`, `.shadow-clientgen/` (gitignored output)                                                                                      |
| **Focused verification**       | `pnpm exec vitest run tests/workspace/shadow-clientgen-runtime.unit.test.ts`; shadow generation script end-to-end                                                                                                           |
| **Current action**             | None — baseline complete. Re-run shadow gen when coordinating agent integrates a wave's contract changes.                                                                                                                   |

---

### WS6-T02 — Integrate all admitted source schemas and operations

| Field                          | Value                                                                                                                                                                                                                                                                                  |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **partial** — current source catalog/OpenAPI has 71 operations; `pnpm check:generated-contracts` passes against **interim** clients; missing operations for intake resolution, signals, queue projection, model/tool trace, checkpoint v2, claim context bind, wait continuation, etc. |
| **Dependencies / gate**        | **Gate 1, Gate 2, Gate 3, Gate 4, Gate 5** — hard gate before declaring T02 complete                                                                                                                                                                                                   |
| **Purpose / outcome**          | Integrate event, intake, case, queue, signal, wait, context, model/tool, checkpoint, artifact, and resume operations into one contract source; strict request bounds; additive response compatibility.                                                                                 |
| **Acceptance**                 | Every implemented route has exactly one operation; every operation has implementation or explicit `capability_not_installed`; auth, idempotency, generation, attempt-token requirements accurate; no drift between runtime routes and OpenAPI.                                         |
| **Resources / write surfaces** | `contract:source-registry`, `contract:operation-catalog` — `packages/contracts/src/**`, operation fragments, catalog registration (**no** canonical client tree edits in feature branches)                                                                                             |
| **Focused verification**       | `pnpm test:contract`; route↔operation inventory diff vs operation matrix; `pnpm check:generated-contracts` after coordinating-agent regeneration                                                                                                                                      |
| **Current action**             | **Blocked** — accumulate operation fragments as WS1–WS5 gates close; coordinating agent runs **one** OpenAPI regeneration per integration wave. Do not claim T02 until Gates 1–5 pass.                                                                                                 |

---

### WS6-T03 — Generate and test the Python client

| Field                          | Value                                                                                                                                                                                                                                           |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **partial** — interim custom `clients/python/agentdb/` and shadow generator exist; canonical typed `agentdb_client` release wheel and live API proof not established.                                                                           |
| **Dependencies / gate**        | WS6-T01, WS6-T02                                                                                                                                                                                                                                |
| **Purpose / outcome**          | Generate typed Pydantic models and grouped APIs from AgentDb OpenAPI; preserve stable AgentDb errors and correlation IDs; support timeout, cancellation, binary artifact transfer, and **safe retry** configuration; preserve secret redaction. |
| **Acceptance**                 | Nested request/response types do not degrade to unbounded `dict[str, Any]` where schemas known; wheel builds and imports on supported Python versions; live API tests pass.                                                                     |
| **Resources / write surfaces** | `contract:generated-artifacts`, `release:manifest` — shadow/candidate Python output, generator config; **not** canonical flip until T06                                                                                                         |
| **Focused verification**       | `python -m py_compile` on generated tree; `pnpm test:contract` (Python generation tests); live API tests via generated client against running API                                                                                               |
| **Current action**             | **Blocked** on T02. Use **shadow** output for early parity experiments; do not publish `agentdb-client` 0.2.0 before T06.                                                                                                                       |

---

### WS6-T04 — Generate and test the TypeScript client

| Field                          | Value                                                                                                                                                |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **partial** — current `@agentdb/sdk` generated SDK and shadow transport exist; full candidate publication and live-operation parity not established. |
| **Dependencies / gate**        | WS6-T01, WS6-T02                                                                                                                                     |
| **Purpose / outcome**          | Generate modular typed APIs; preserve abort/timeout behavior, stable errors, binary transfer, retries, and header/body redaction.                    |
| **Acceptance**                 | Package builds under Node 22; live API and type-level fixtures pass; unsafe POST operations not retried without idempotency policy.                  |
| **Resources / write surfaces** | `contract:generated-artifacts`, `release:manifest` — shadow/candidate TypeScript output, `vendor/shadow-clientgen/typescript/runtime.ts`             |
| **Focused verification**       | `pnpm build` (sdk workspace); `pnpm test:contract`; Node 22 type-level fixtures; live API tests                                                      |
| **Current action**             | **Blocked** on T02. May parallel T03 after T02 merge with separate `contract:generated-artifacts` lock coordination.                                 |

---

### WS6-T05 — Add fixtures and live contract parity

| Field                          | Value                                                                                                                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **partial** — contract drift fixtures exist; packaged acceptance uses direct fetch, not comprehensive runtime-used operations through both generated clients.                            |
| **Dependencies / gate**        | WS6-T03, WS6-T04                                                                                                                                                                         |
| **Purpose / outcome**          | Adapt useful Cogit fixture/Prism infrastructure to AgentDb contract; make packaged live API the release authority; test every runtime-used operation through **both** generated clients. |
| **Acceptance**                 | Mock example cannot make unimplemented route appear production-ready; request/response validation agrees across runtime schemas, OpenAPI, clients, and live server.                      |
| **Resources / write surfaces** | `contract:generated-artifacts` — fixture packages, live parity test harness, Prism config pointed at AgentDb OpenAPI                                                                     |
| **Focused verification**       | Live parity suite (both clients); `pnpm test:contract`; compare against operation matrix runtime-used set                                                                                |
| **Current action**             | **Blocked** on T03/T04. Prism/mock remains non-authoritative for production readiness.                                                                                                   |

---

### WS6-T06 — Flip canonical client outputs and release metadata

| Field                          | Value                                                                                                                                                                                                                                                                                                      |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — interim `clients/python/agentdb/` remains; canonical `0.2.0` wheel/tarball digest cutover not established.                                                                                                                                                                               |
| **Dependencies / gate**        | WS6-T05                                                                                                                                                                                                                                                                                                    |
| **Purpose / outcome**          | Replace custom external-client outputs **only after shadow parity passes**; bind OpenAPI and client digests in release manifest; build immutable wheel and npm tarball; document package/import names from WS0-T04; retain old custom clients as bounded rollback artifacts until Cogit cutover (WS8-T09). |
| **Acceptance**                 | Regeneration clean and deterministic; old custom clients available only as temporary rollback until Cogit cutover passes; semver-only client installs rejected in CI.                                                                                                                                      |
| **Resources / write surfaces** | `contract:generated-artifacts`, `release:manifest` **exclusively** — canonical output paths, `docs/release-manifest.json`, package versions, artifact SHA-256 entries                                                                                                                                      |
| **Focused verification**       | `pnpm check:generated-contracts`; `pnpm verify:clean-build`; `pnpm validate:packaged-runtime`; digest pin verification                                                                                                                                                                                     |
| **Current action**             | **Defer** until T05 passes. **Only WS6-T06** may flip interim → canonical trees and publish client digests.                                                                                                                                                                                                |

---

## Gate 6 — Client candidate ready

**Dependencies:** WS6-T06.

### Gate closure checklist

- [ ] Gates 1–5 closed (prerequisite for T02 completeness)
- [ ] WS6-T02: every admitted vertical operation in source catalog; route↔operation 1:1; auth/idempotency/generation accurate
- [ ] WS6-T03: Python shadow/candidate parity; nested typing preserved; live API tests green; safe retry and redaction verified
- [ ] WS6-T04: TypeScript builds on Node 22; live + type fixtures; no unsafe POST retry
- [ ] WS6-T05: runtime-used operations exercised through **both** clients against live API; mocks cannot fake production readiness
- [ ] WS6-T06: canonical flip complete; interim paths retired from release path; manifest binds OpenAPI + client digests
- [ ] Package identity: `agentdb-client` / `agentdb_client` and `@agentdb/sdk` at **0.2.0**; no collision with Cogit provisional `0.1.0`
- [ ] Cogit still on provisional pins until WS7-T01 — Gate 6 is AgentDb candidate, not consumer cutover
- [ ] Commands: `pnpm check:generated-contracts`, `pnpm test:contract`, `pnpm verify:clean-build`, live parity suite

---

## Risks

| Risk                                  | Impact                                                   | Mitigation                                                                                        |
| ------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Integrating contract before Gates 1–5 | OpenAPI encodes unimplemented or wrong semantics         | Hard-block WS6-T02 on all five gates                                                              |
| Feature branch regenerates clients    | Merge hell on generated trees                            | Single coordinating agent per wave; T06 sole canonical flip owner                                 |
| Treating interim clients as canonical | Cogit pins wrong artifact; INC-08 collision              | Label interim explicitly; T06 publishes 0.2.0 with digest; forbid shared-index publish of interim |
| Shadow parity pass with stale OpenAPI | False T05/T06 confidence                                 | Regenerate shadow from integrated T02 output immediately before parity                            |
| Mock/Prism as release authority       | Unimplemented routes appear ready                        | T05 requires live API; mocks for development only                                                 |
| Unsafe POST retry in TS client        | Duplicate mutations                                      | Enforce idempotency policy in generator/runtime config                                            |
| Nested schema → `dict[str, Any]`      | Cogit runtime typing regression                          | T03 acceptance explicitly rejects unbounded dicts for known schemas                               |
| WS6-T06 before WS5 Gate 5             | Client exposes checkpoint/trace ops without server proof | Gate 5 blocks T02 completion                                                                      |
| Semver-only client install            | Wrong 0.1.0 wheel selected                               | Manifest digest pins; CI rejection per build spec §1.4                                            |

---

## Ambiguities and blockers

| Item                                   | Status                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Gates 1–5 open                         | **Blocker** for WS6-T02 completion                                                                                                             |
| 71 vs admitted operation count         | **Ambiguity:** current count is baseline; T02 adds operations as WS1–WS5 land — use operation matrix as checklist, not current count as target |
| Interim vs canonical during WS7        | Gate 6 produces candidate; WS7-T01 pins digest; provisional Cogit names until WS8-T09                                                          |
| `pnpm check:generated-contracts` scope | Validates **interim** clients today; after T06 must validate **canonical** generator output                                                    |
| WS6-T06 schema milestone               | Execution ledger: no metadata-only schema bump; new migration only if real forward schema required                                             |
| Early Cogit demo                       | Assessment recommends bounded query-only slice — **not** Gate 6/7 completion; do not flip canonical prematurely                                |
| Cogit external repo                    | WS7+ owns consumer migration; WS6 delivers AgentDb-published candidate only                                                                    |
