# AgentDb prototype-readiness assessment

Assessed checkout: `e900eb3` (PR #261), 2026-09-08.

**Later evidence (2026-09-10):** Gate 1 (`000084`) and Gate 2 (PR #264 / `2b424f8`,
schema head `000096`) are on `main`. Live tracker:
`docs/proposals/agentdb-cogit-integration-remaining-work.md` (29 / 73). This
document remains the 2026-09-08 prototype interpretation except where later
merges are noted.

Scope: explain the distance to an AgentDb prototype using the named specifications, current implementation, focused tests, and a read-only spot-check of the local Cogit consumer. This is not a release certification or comprehensive security audit.

## 1. Repository overview

AgentDb is a PostgreSQL-backed coordination service, not an agent loop. Cogit supplies the runtime/agent integration. The coding Factory is a separate development tool.

Stack: TypeScript, Node 22, pnpm 10.28.0, PostgreSQL 17, pg-boss, S3/MinIO, generated Python and TypeScript clients, Vitest, Docker Compose, GitHub Actions. Root package.json has one direct production dependency and eleven development dependencies; workspace packages declare additional dependencies.

```text
agent-db/
  migrations/core/          Canonical schema and transactional commands
  packages/
    contracts/              Runtime schemas and operation catalog
    database/               Role-scoped SQL command/query adapters
    db-core/                Migrations, roles, integrity verification
    deployment/             Configuration, authentication, deployment commands
    artifact-store/         Local and S3-compatible artifact adapters
    queue-pgboss/           Queue transport adapter
    observability/          Metrics and redacted logging
    sdk/                    Current generated TypeScript client
    ...                     Supporting workspace boundaries
  services/
    agentdb/                Packaged CLI and production process wiring
    api/                    HTTP handlers and legacy probe shell
    coordinator/            Scheduler, reconciliation, legacy probe shell
  clients/python/           Interim custom Python client
  scripts/                  Generation, validation, operations, restore
  infra/                    PostgreSQL/service images and Compose profiles
  tests/workspace/          Unit, contract, PostgreSQL, object-store, stack tests
  docs/
    agentdb-build-spec.md   Active release authority
    proposals/             Cogit plan, active remaining-work tracker, evidence
    sprints/014-.../        Production-readiness scope
    runbooks/              Standalone installation and operation
```

At the original assessment there were 77 SQL migration files, with head
`000083__event_timeline_projection`. After PR #264 the head is
`000096__case_graph_queries`. Sparse migration numbers are allocation
identities, not a progress percentage.

### Document map

| Document                                                                            | Meaning today                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/agentdb-build-spec.md`                                                        | Controls scope, locked decisions, and release definition. Version 2.3 explicitly admits Cogit integration.                                                                                                            |
| `docs/sprints/014-agentdb-production-readiness/014-agentdb-production-readiness.md` | Owns packaging, auth, storage, scheduler, operations, restore, and release proof. Its problem statement is historical, not an accurate inventory of everything still missing.                                         |
| `docs/proposals/agentdb-cogit-integration-sprint.md`                                | Accepted decomposition and cross-repository sequence. "Completed" means planning complete, not implementation complete.                                                                                               |
| `docs/proposals/agentdb-cogit-integration-remaining-work.md`                        | Active implementation tracker. Its fixed baseline of 18 completed tasks excludes the subsequently completed WS1-T05 and WS1-T06.                                                                                      |
| `docs/setup-factory-upgrade-spec.md`                                                | Upgrade to development automation in osnova-skillplane. Not part of AgentDb runtime or a prerequisite for a manually developed prototype. Its boundary-enforcement warning matters if autonomous publication is used. |

The archived Sprint 001 corpus must not be counted as remaining product work. See build-spec sections 1, 4, and 5.

## 2. Fitness scores

These are judgment-based scores for prototype delivery, not measured coverage percentages.

| Dimension               | Score / 10 | Evidence                                                                                                                                                               |
| ----------------------- | ---------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code quality            |          7 | Build/lint and focused tests pass; meaningful transactional behavior exists. Several integration semantics remain intentionally incomplete.                            |
| Architecture            |          8 | SQL authority, RLS, separate queue transport, fenced workers, object-store commitments, and explicit contracts. Cross-system composition still needs end-to-end proof. |
| Documentation           |          5 | Detailed authority and remaining-work documents; stale milestone boxes, historic gaps, and two kinds of process entry point make readiness confusing.                  |
| Repository organization |          7 | Clear workspaces and progressive test suites; packaged acceptance is substantially narrower than the release definition.                                               |

## 3. Critical analysis

### The backend is already substantially implemented

Evidence includes:

- Tenant/principal/RLS/idempotency foundation: `migrations/core/000008__identity_and_context.sql` onward and the identity/role tests.
- Query to grant-protected result: `tests/workspace/publication-runs.postgres.test.ts` exercises real PostgreSQL, pg-boss publication, HTTP claim, execution, stale-worker rejection, completion, and result reads. All four tests passed during this assessment.
- Cases and manual long-wait resume: `tests/workspace/query-wait-resume.postgres.test.ts` passed. It proves parked work holds no active attempt and can resume through an explicit client command.
- Multi-stream attributed history: migrations `000069`, `000076`-`000078`, and `000083`; all three authorized-timeline tests passed.
- Finalized artifact evidence and exact compiled context: migrations `000072` and `000073`, with focused contract/PostgreSQL tests in the repository.
- Real packaged process wiring: `services/agentdb/src/bin.ts` and `services/agentdb/src/wiring/{api-runtime,coordinator-runtime}.ts`.
- OIDC and worker/callback auth: `packages/deployment/src/auth/`; S3 and standalone composition: `packages/artifact-store/src/s3-store.ts`, `infra/compose/standalone.yaml`.
- Scheduler, metrics, and restore tooling exist: `services/coordinator/src/scheduler/index.ts`, `packages/observability/src/`, `scripts/backup-restore.mjs`, and `tests/workspace/recovery-freeze-backup.postgres.test.ts`.

These files contradict a literal reading of Sprint 014's original assertion that none of those production components exist. They do not prove every Sprint 014 acceptance gate is complete.

### Implemented components do not yet form the entire promised product

1. **Manual resume is not automatic continuation.** The six-month test explicitly invokes `POST /v1/tasks/{taskId}/resume`. Signal matching and race-safe coordinator-created continuation are still WS4 work.
2. **Claim replay is deliberately incomplete.** `000075__claim_materialization.sql` rejects replay requiring credential rotation. `claim-materialization.rejections.postgres.test.ts` expects 409 on repeated claim. Plaintext token removal is already implemented; fresh replay-token issuance is not.
3. **Complete claim shape does not mean all references are durable.** Migration `000075` explicitly calls its inline context IDs ephemeral until WS5-T08. Checkpoint v2 appears in the contract enum, but the full persisted resume protocol remains outstanding.
4. **Storage is not an intake workflow.** Migration `000071` creates intake storage; tests explicitly distinguish it from resolution and case creation. Acceptance/quarantine, pre-case admission, attach-or-create, and compound startup remain open.
5. **Event read projection is not projection rebuild.** `000083` supplies authorized timelines; declared shadow rebuild and swap proof remain WS1-T07/T08.
6. **Model/tool traces are not implemented by artifact support alone.** Normalized intent/result commands, checkpoint v2, and runtime trace binding remain open.
7. **Cogit is not yet a canonical AgentDb consumer.** The inspected `C:/cogit/cogit-core/cogit-runtime/pyproject.toml` still has an editable pin to `../packages/agentdb-client-python`. Its adapter uses provisional generated APIs. `app.py` still selects an in-memory store in the AgentDb profile and constructs `CaseService` from that store; the one-writer migration is not proven. Its AgentDb worker settlement has no dedicated waiting-to-park branch.
8. **Packaged release proof is narrow.** `scripts/validate-packaged-runtime.mjs` declares only `trusted-edge`, `runtime-ddl-denial`, and `artifact-upload`. It uses test bearer mappings rather than proving the full live OIDC/generated-client/Cogit query-and-restart vertical. The packaged API wiring also supplies a no-op queue port; end-to-end transport lifecycle needs explicit verification rather than assumption.

### Progress interpretation

The integration proposal contains 73 tasks. Current evidence supports 20 completed tasks, including five planning/control tasks, leaving 53 incomplete. Thus roughly 27% of integration task units are complete, or 15 of 68 non-WS0 units. This is not a time estimate, not a whole-product completion percentage, and not a claim that the remaining tasks are all equally sized or entirely unstarted.

Gate 0 has documentary evidence. No evidence establishes closure of integration Gates 1-8. Detailed item classifications are in `docs/proposals/sprint-assessment.md`.

## 4. Risk assessment

| Risk                                                                         | Significance                                                                                                                                    |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Treating the full integration/release backlog as a prerequisite for any demo | Delays useful feedback even though the backend vertical already works in focused tests.                                                         |
| Treating green component tests as a finished Cogit product                   | Misses incompatible clients, local state, automatic continuation, and packaged restart behavior.                                                |
| Retrying lost claims before WS3-T03                                          | Current rejection behavior prevents transparent same-worker recovery of a lost claim response.                                                  |
| Using incomplete lifecycle automation for unattended multi-task work         | Task completion, dependency activation, exhaustion, cancellation, and continuation are not yet the accepted target.                             |
| Treating old status prose as live evidence                                   | Understates implemented Sprint 014 work and can overstate completed integration planning.                                                       |
| Completing the factory before testing product use                            | Confuses delivery tooling with runtime requirements. Autonomous publication nevertheless needs its own security boundaries.                     |
| Claiming production readiness from this assessment                           | Full PostgreSQL, object-store, packaged stack, restore, Cogit, and pristine release suites were not all rerun. No load benchmark was performed. |

## 5. Improvement recommendations

Recommendations select from existing scope; they do not create a new ticket graph or alter release commitments.

| Priority | Action                                                                                                                                                                                                           | Why / impact                                                                                                                                                                                             | Effort                                         |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 1        | Demonstrate the existing query-to-result path with packaged services, public artifact transfer, and a worker using only HTTP. Include a restart and Tenant B negative read.                                      | High: turns substantial backend work into a repeatable prototype and exposes composition gaps immediately.                                                                                               | Small-medium, subject to integration findings. |
| 2        | For a Cogit demo, explicitly approve a bounded query-only consumer slice and pin a client derived from AgentDb's current contract. Reconcile auth, claim, input fetch, result artifacts, finish, and settlement. | High: proves compatibility rather than another mock demonstration. Current full client-release sequencing depends on Gates 1-5, so an early development demo must not be mislabeled Gate 6/7 completion. | Medium-large.                                  |
| 3        | Complete WS3-T03 before promising transparent retries; complete WS5-T05/08, WS3-T05, and WS4 continuation behavior before promising durable automatic resume.                                                    | High: these are core durable-worker guarantees, not cosmetic hardening. Respect their existing dependencies.                                                                                             | Large for the full continuation chain.         |
| 4        | Keep intake/triage, transcript search, projection rebuild, full cutover, and broad operational proof outside the first narrow demonstration unless that is the use case being demonstrated.                      | High: gets feedback sooner without weakening tenancy, fencing, or artifact integrity. All remain required by the accepted release scope.                                                                 | Small scope decision; implementation varies.   |
| 5        | Reconcile Sprint 014 and build-spec status prose against evidence when explicitly authorized.                                                                                                                    | Medium: makes future estimates trustworthy. Do not change status based on code presence alone.                                                                                                           | Small.                                         |

### Distance to prototype

- **Backend demonstrator:** implementation already exists at component/integration-test level. The next step is a bounded packaged, public-API-only demonstration, not a database rebuild.
- **Useful Cogit query prototype:** a real integration milestone remains. Existing adapters are reusable, but incompatible contracts cannot be solved by changing only the base URL.
- **Durable long-running Cogit case prototype:** several dependency-linked lifecycle, checkpoint, continuation, and consumer outcomes remain; this is materially larger than a happy-path demo.
- **Full accepted release:** 53 incomplete integration tasks plus unclosed Sprint 014 release proof. It is not one final polish pass. Calendar estimates require a chosen prototype scope and staffing/throughput assumptions.

## Verification performed

| Check                                                                                  | Result                                                                                                                                        |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm build`                                                                           | Passed. Host pnpm emitted its Node 24 engine warning.                                                                                         |
| `pnpm check:generated-contracts`                                                       | Passed; OpenAPI and current interim clients match source.                                                                                     |
| `node node_modules/eslint/bin/eslint.js .`                                             | Passed.                                                                                                                                       |
| `node node_modules/vitest/vitest.mjs run --project unit`                               | 180 passed, 30 files; no failures/skips.                                                                                                      |
| Focused PostgreSQL run: publication-runs, query-wait-resume, event-timeline-projection | 8 passed, 3 files; no failures/skips. Real Docker PostgreSQL/pg-boss, but in-process API/test authentication rather than a real Cogit worker. |

Direct `node` was v22.22.3; host pnpm reported its own Node 24.16.0 runtime. The direct-node lint/Vitest runs used Node 22. Full formatting, contract test suite, full database suite, object-store suite, packaged stack, Cogit tests, and `verify:pristine` were not run. Test-created containers for the three focused PostgreSQL projects were absent after cleanup.

No product source, ticket status, or existing documentation was edited. The pre-existing modification to `docs/setup-factory-upgrade-spec.md` was preserved. Only assessment outputs were added; nothing was committed.
