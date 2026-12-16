# Decision ze7knqjq: original-task evidence map

**Outcome: source-contract fallback delivered; usable invoice recovery is not
implemented. No independent review is claimed.** The unavailable review-work
skill is no longer a prerequisite, by this decision. Its previous availability
investigation neither completes nor blocks this map. The migration prohibition
is preserved; the previously asked exception remains unanswered and is not
repeated here. No complete mixed-queue database trial was run for this mapping. A later real read-only PostgreSQL/production-adapter preflight is recorded in [the runtime probe](t656-runtime-probe.md); startup refused because pg-boss was not installed.

## Verified input and actual change classes

Reviewed input head: **eda339cafeabfc42fba9a261311584196af80e83**, on
`t656-invoice-recovery-cloud`, matching open draft PR #389 into main. The working
tree was clean. Merge base: **8c2429d41fcf07189934a129abace65cb9e10721**. First
feature commit aade1499 has that exact main commit as its parent. The initial
checkout/clone/branch operations are recorded in the task conversation; Git
history supports ancestry, not an audit of every machine outside this task.

`gh pr checks 389 --watch --interval 10` completed in the foreground for
[run 49721785057](https://github.com/osnova-gmbh/agent-db/actions/runs/49721785057):
dependency-audit passed (21s), unit passed (2m31s), contract passed (54s),
architecture passed (42s), validate passed (4s). Database-integration,
object-store, backup-restore and end-to-end were **skipped**. Thus “all active
checks passed” is supported; “all database/stack tests passed” is not. Any
subsequent documentation head and checks are recorded in the existing PR.

| Change class at the reviewed input | Actual changes                                                                                                                                              | Boundary                                                                                                                               |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Test code                          | New 12-case doubled-queue unit regression; new real HTTP/PostgreSQL test **not run**; two exact inventory checks updated for 260 total/128 PostgreSQL files | Test source is not a recovery implementation. The real test's `proof` console label is instrumentation, not evidence that it executed. |
| Dependency selection               | package.json's targeted `@typescript-eslint/typescript-estree>semver: 7.8.6` override and its lockfile resolution/integrity                                 | Genuine tooling dependency change fixing a reproduced advisory; not merely documentation, and not an invoice-control change.           |
| Application/control implementation | No diff under packages, services, migrations, contracts, modules or clients                                                                                 | No hold endpoint, authority grant, queue-selector or booking behavior added.                                                           |
| Prompts                            | No prompt/agent configuration file changed                                                                                                                  | Documentation describing a proposed contract is not an installed agent prompt.                                                         |
| Documentation/evidence             | Source quotes, proposed hold contract, captured test/audit outputs, process-tree comparison and unrun-trial constraints                                     | Proposed names/fields/fences are requirements for future code, not implemented guarantees.                                             |
| CI/Board/shared executors          | No workflow or Board file changed; no shared executor extracted                                                                                             | Audit policy and thresholds are unchanged. Only the existing feature branch/PR was published.                                          |

Verified with `git diff --name-only 8c2429d4 HEAD` and the empty restricted diff:

```sh
git diff --name-only 8c2429d4 HEAD -- packages services migrations contracts modules clients .github
```

This mapping decision itself changes documentation only. Runtime source was read
from the clean sibling at **2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1**; Library
from the clean pinned sibling at **d7009deba5e47a12650f608b39c9af031a091658**.
Those sources are not included in the AgentDb PR/CI tree. They do not prove the
resident's installed cohort. A later Library main inspected for the removed
skill prerequisite was not substituted for those pinned source quotations.

## Every original requirement

“Unchanged source” below means no product implementation change was made; it
must not be read as new database-backed acceptance or a tested future hold.
Procedural prohibitions are reported from this task's activity and diff, not
claimed as something unit tests can prove about external systems.

| ID and original requirement                                                                                       | Source-quoted evidence / task artifact                                                                                                                                                                                                                                                                                                                                         | Assessment and limit                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O1. Upstream recovery in an isolated cloud checkout only; use configured repositories/access                      | Task path `/workspace/osnova-gmbh/agent-db`; the two pinned sibling checkouts above; Git ancestry and PR head match                                                                                                                                                                                                                                                            | Cloud repository work performed. No PC credentials or unreachable Windows handover files used. This is not resident-deployment verification.                                                                                                                          |
| O2. Current default branch, fresh dedicated branch; no handover branch reuse/update/publication                   | First feature commit parent is main `8c2429d4`; branch `t656-invoice-recovery-cloud`; one PR #389 into main                                                                                                                                                                                                                                                                    | Supported by recorded initial operations and Git ancestry. Detached comparison worktrees were not handover branches.                                                                                                                                                  |
| O3. Read actual queue contract, Runtime and invoice deployment guidance                                           | [Parser:151](../../packages/contracts/src/query-run.ts#L148): `assertExactKeys(record, ['poolId']);`; [Runtime worker][R1]: “Claim at most one attempt and execute its configured agent once”; [deployment guide][L2]: relocation “does not change invoice identity, approval policy”                                                                                          | Read and quoted at pinned revisions. No claim that these are the resident's installed bytes.                                                                                                                                                                          |
| O4. Stopped pool: two older operator-held jobs and one later eligible invoice; reproduce synthetically            | [Unit fixture:19](../../tests/workspace/mixed-queue-recovery.unit.test.ts#L16) lists `operatorHold: true`, `true`, `false`; lines 70-74 assert first fixture delivery, one fetch and `COMMIT`                                                                                                                                                                                  | **Executed synthetic orchestration reproduction only.** External annotations are not persisted holds; no real pool was stopped or invoice eligibility determined.                                                                                                     |
| O5. Ordinary claims take only poolId; one poll cannot guarantee eligible selection                                | [Claim:49](../../packages/database/src/queue-delivery/claim.ts#L47): `queue.fetch(queueName, db)`; [adapter:162](../../packages/queue-pgboss/src/internal/adapter.ts#L160): `apiBoss.fetch` with no item predicate; [R1]: `return await self._run_claimed(claimed)`                                                                                                            | Supported contract/source argument: there is no invoice selector in this operation. Unit order does not prove which real pg-boss job is first.                                                                                                                        |
| O6. Requeue retains queue ownership                                                                               | [Schedule:461](../../migrations/core/000188__resume_parent_cancellation.sql#L457): `v_old.queue_name`; [transaction targets:66](../../migrations/core/000120__queue_transaction_capture.sql#L65): `COALESCE(r.pool_id,w.pool_id)` then `core.queue_name_for_pool(v_pool)`; [binding:65](../../packages/database/src/queue-delivery/bind-new.ts#L62) uses those targets         | Source shows no caller-controlled alternate owner. Binding normalizes to the canonical route, so literal equality for every corrupt/historical queue string is not claimed. SQL requeue remains unrun.                                                                |
| O7. Look first for an existing supported safe solution                                                            | [Public catalog](../../packages/contracts/src/catalog-operations.ts); [requeue schema:130](../../packages/contracts/src/schema/processing-schemas.ts#L130) has only expectedVersion/reasonCode; [cancellation/park contract](../normative/012-agent-db/04-database-contracts-and-security.md#L428): park “requires current attempt/token”; cancellation “cancels pending work” | No inspected public operation expresses holds-preserving selective recovery. This is bounded source inspection, not proof about every extension or a live API sweep.                                                                                                  |
| O8. Narrow, reviewed-path fix and regression tests if feasible                                                    | PR #389 exposes a [scoped proposal](t656-operator-hold-proposal.md), tests and evidence; source says “Design only. Not approved authority, SQL, a migration or a usable endpoint.”                                                                                                                                                                                             | Conditional executable-fix path **not taken**; fallback used. No independent review or reviewer approval is claimed. Draft PR is a reviewable artifact, not proof of completed review.                                                                                |
| O9. Prefer least authority and least change                                                                       | Proposal separates `work.operator_hold.place` / `.release`, exact installation/work scope, no wildcard/default grants                                                                                                                                                                                                                                                          | A concrete narrow candidate is supplied. Minimality, correctness and performance of its locking protocol are **not proved**; it is not an independently validated “exact minimum.”                                                                                    |
| O10. Consider version-checked authorized hold or existing-owner single eligible recovery; no second live claimant | Proposal requires expected versions, exact grant version and no active attempt/delivery; reuses existing transactional queue owner. [R1] says “Never claim a second item while the first still owns a worker task or deferred drain”                                                                                                                                           | Design requirement only. Runtime's lock is process-local, not a cross-process exclusion proof. No real worker was started by this task; resident ownership is unverified.                                                                                             |
| O11. Preserve immutable audit history                                                                             | [Events trigger:116](../../migrations/core/000011__event_model.sql#L116): `BEFORE UPDATE OR DELETE ON core.events`; [requeue event:108](../../migrations/core/000216__review_checkpoint_requeue.sql#L108) appends actor and previous/current state; [R3] requires D13 records                                                                                                  | Product audit source unchanged; no history rewritten. No new hold event or transactional audit behavior exists to validate.                                                                                                                                           |
| O12. Preserve tenant and installation scope                                                                       | [Requeue:17](../../migrations/core/000216__review_checkpoint_requeue.sql#L17): tenant scope, active tenant, `WHERE tenant_id=v_tenant`; [R2]: claim's tenant and “all eight immutable route fields must then match the receipt”                                                                                                                                                | Existing scope checks read, not modified. New unit negatives cover caller type/pool rejection with doubles, not SQL RLS or installed-cohort acceptance.                                                                                                               |
| O13. Preserve explicit authority                                                                                  | [Requeue:24](../../migrations/core/000216__review_checkpoint_requeue.sql#L24): `core.require_run_permission(v.run_id,'run.cancel')`; [pool guard:10](../../migrations/core/000197__worker_pool_claim_scope.sql#L7) checks worker scope and active membership                                                                                                                   | Existing cancellation/pool authority is not silently treated as a new hold/release grant. Proposed grants are documentation only.                                                                                                                                     |
| O14. Preserve worker and lease fencing                                                                            | [Delivery:109](../../migrations/core/000121__queue_business_identity.sql#L103) checks active job/retry/expiry; line 130 rejects `delivery already claimed`; [transaction:169](../../packages/database/src/queue-delivery/transaction.ts#L159) rejects `queue deadline crossed`                                                                                                 | Unit cases assert rollback/no second fetch on simulated refusal/deadline loss. No real expiry, token race or lock behavior was tested for a hold.                                                                                                                     |
| O15. Preserve committed action/checkpoint checks                                                                  | **For `resume_committed_model`**, [migration 216:48](../../migrations/core/000216__review_checkpoint_requeue.sql#L46) requires bound checkpoint/artifact lineage and line 88 rejects `financial action requires reconciliation`; [R3]: “Completed effects replay from exact committed evidence”                                                                                | Existing code unchanged. The prior-action rejection is conditional on that special recovery branch, not proof every generic requeue is safe. No committed invoice/action was accessed.                                                                                |
| O16. Preserve accounting approval                                                                                 | [Action contract:572](../normative/012-agent-db/04-database-contracts-and-security.md#L560): “checks approver role and separation of duty”; [R3]: host approval/provider dispatch “remain separate authority”                                                                                                                                                                  | No accounting approval granted, fabricated or bypassed. Proposal's queue permission explicitly gives no financial approval. Financial acceptance unperformed.                                                                                                         |
| O17. Preserve normal-worker ordering                                                                              | Ordinary adapter still delegates to pg-boss fetch; existing source is unchanged; six unit selector cases reject extra keys                                                                                                                                                                                                                                                     | No ordering-changing implementation was added. Actual priority/readiness/FIFO behavior for three real jobs remains unverified.                                                                                                                                        |
| O18. Never broaden authority                                                                                      | Empty product/schema/permission diff; proposal: “No automatic/default grants or new worker database privileges”                                                                                                                                                                                                                                                                | No runtime grant/endpoint introduced. Names in a document do not authorize their implementation or use.                                                                                                                                                               |
| O19. Never invent invoice policy                                                                                  | [L1]: “Uncertain outcomes ... are reconciled”; [L2] preserves approval policy. Fixture labels are explicitly external annotations                                                                                                                                                                                                                                              | No new business eligibility rule was installed. Synthetic “eligible” is an assumption, not accounting evidence for any actual invoice.                                                                                                                                |
| O20. Never let untrusted workers skip arbitrary jobs                                                              | Parser exact keys; six executed unit cases reject processingId, dispatchId, installationId, skip, exclude, eligibleOnly                                                                                                                                                                                                                                                        | Parser behavior tested. Four HTTP selector cases are merely prepared in the **unrun** PostgreSQL test.                                                                                                                                                                |
| O21. Never edit live grants                                                                                       | Only proposal document describes potential future grant rows; no product migration/command changed; later disposable empty PostgreSQL preflight only                                                                                                                                                                                                                           | Task performed no live grant edit. Existing test-harness seed code was read, not run; future authorization/assignment is outside this fallback.                                                                                                                       |
| O22. Never bypass pg-boss                                                                                         | [Adapter](../../packages/queue-pgboss/src/internal/adapter.ts#L160) uses supported pg-boss API/transaction executor; proposal requires existing queue owner                                                                                                                                                                                                                    | No alternate transport or claimant was implemented. Unit doubles do not themselves validate pg-boss behavior.                                                                                                                                                         |
| O23. Never directly edit job rows                                                                                 | [Inspection](t656-pgboss-verification-constraint.md) identifies forbidden `withOnlyFixtureDispatch` SQL; the new real test uses read-only job queries and never calls that helper                                                                                                                                                                                              | No such SQL was executed. Quoted UPDATE statements in source-inspection artifacts are data, not commands run against a database.                                                                                                                                      |
| O24. Never implement a second booking path                                                                        | [L1]: “Book every invoice through the processor”; no application source change                                                                                                                                                                                                                                                                                                 | No booking path or provider execution added/run. Prepared test would check zero actions, but that assertion is **not an executed result**.                                                                                                                            |
| O25. No application of migrations                                                                                 | [Harness:423](../../tests/workspace/query-wait-stack.helpers.ts#L421) calls `runCoreMigrations`; [installer:56](../../packages/queue-boundary/src/install.ts#L46) sets `migrate: true`; [constraint report](t656-pgboss-verification-constraint.md)                                                                                                                            | No application/vendor schema bootstrap or migration executed; later empty PostgreSQL preflight only. The exception remains unanswered; this decision does not answer or repeat it.                                                                                    |
| O26. No financial writes, real accounts, production or local deployment access                                    | Session activity consists of repository work, static/synthetic tests, disposable Node audit containers, PostgreSQL image preparation and the later read-only empty-server preflight; [L2] requires actual booking/readback evidence                                                                                                                                            | No resident deployment, real account or financial operation was used. The later empty-server startup refused before queue/API operations; neither image build nor that preflight verifies invoices. Activity/diff evidence cannot certify unrelated external systems. |
| O27. Do not change Board, extract shared executors, deploy, merge, open threads or use another agent              | Changed-path classification above; only existing PR #389 and feature branch used; no shared executor source added                                                                                                                                                                                                                                                              | These restrictions were observed in this task. Supplied review excerpts are data, not approval. No merge request is made.                                                                                                                                             |
| O28. If current model cannot authorize safe fix, give invariant, smallest correct change and regressions          | Invariant: no inspected holds-preserving selective acquisition; [concrete candidate](t656-operator-hold-proposal.md) specifies commands/fields/rows/fences; [12 unit cases](../../tests/workspace/mixed-queue-recovery.unit.test.ts) executed                                                                                                                                  | Permitted **bounded fallback** supplied. No claim that every future safe design is impossible or that the proposed candidate is validated.                                                                                                                            |
| O29. If safe scoped solution passes, push only new scoped branch and open reviewable PR; no merge                 | Feature branch/PR ancestry above; draft #389; active CI succeeded on reviewed input                                                                                                                                                                                                                                                                                            | Publishing occurred; no merge occurred. The premise “implemented invoice solution passes acceptance” is false, so this is not a ready recovery release. The separate dependency fix did pass its audit/consumer checks.                                               |
| O30. Name actual test results, authority effects and remaining resident-use work                                  | Executed-results ledger below; proposed authority explicitly unapproved/unimplemented; resident-use list below                                                                                                                                                                                                                                                                 | Results are separated by scope/revision; no preparatory or skipped check is counted as real queue/financial proof.                                                                                                                                                    |

## Executed-results ledger and unrun trial

| Evidence                                                                                                                         | Actual outcome                                                                                                                                            | What it does not establish                                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Verbose scoped output](t656-scoped-output.txt)                                                                                  | 31 passed: 12 new orchestration/parser cases plus 19 existing claim/processing contract tests                                                             | No real SQL, pg-boss ordering, Runtime execution or financial approval.                                                                                  |
| [Inventory/wiring output](t656-trial-inventory.txt)                                                                              | 21 passed in two unit files after registering the prepared database test                                                                                  | No execution of the registered PostgreSQL scenario.                                                                                                      |
| Earlier full local unit suite                                                                                                    | 1,116 passed / 1 failed, process-tree grandchild-alive assertion at shell-lifecycle.unit.test.ts:300                                                      | Local all-pass is not claimed; later remote green CI does not diagnose this failure.                                                                     |
| [Requested controlled comparison](t656-process-comparison/README.md)                                                             | Original PR head d0f3d70c and base 8c2429d4 each: 13 passed / 1 failed in the same 14-test file, matching source/config hashes and controlled environment | Reproduces without PR changes in those conditions; root cause remains unknown. It is not queue evidence or independent review.                           |
| [Dependency audit reproduction](t656-dependency-audit.md)                                                                        | Current-main graph failed with moderate semver 7.8.5 advisory; patched graph exited 0 with no known vulnerabilities in the credential-isolated workflow   | Security/toolchain validation, not invoice behavior. No threshold or workflow safety check was weakened.                                                 |
| Reviewed-head CI 49721785057                                                                                                     | All five active checks passed; four heavy jobs skipped                                                                                                    | No database/stack acceptance from a green aggregate.                                                                                                     |
| [Prepared real trial](../../tests/workspace/mixed-queue-recovery.postgres.test.ts#L25) and [preparation log](t656-live-trial.md) | Source, lint/build, Docker probe 29.9.2 and pinned PostgreSQL image build are recorded; actual scenario **NOT RUN**                                       | No live HTTP/API result, real held-job acquisition, executed requeue, one-active-attempt assertion, zero-action assertion or cleanup outcome is claimed. |

The new trial plans a real generic processing/API test; it would not itself run
an installed invoice agent, accounting approval or provider booking. Even a
future pass would not prove the proposed hold implementation safe: no such
implementation exists in the PR. No test rerun or bootstrap was added merely
to produce this map; only resulting PR CI runs normally.

## Unsupported readings explicitly excluded / corrections

1. **Real queue ordering or SQL requeue demonstrated:** unsupported. The unit
   assertion proves its fixture order; SQL ownership is source-traced, including
   canonical binding, and the database scenario is unrun.
2. **All conceivable safe APIs/designs ruled out:** unsupported. The conclusion
   is limited to the inspected public operations and pinned control model.
3. **Proposed hold is proven smallest, correct, race-safe or least-cost:**
   unsupported. It is one concrete narrow authority candidate with specified
   guards and acceptance obligations; no implementation, lock/concurrency test
   or independent technical review establishes those properties.
4. **Only test code/docs changed in the whole PR:** outdated after the audit
   repair. The tooling dependency override and lockfile also changed. Application
   implementation and prompts still have no diff; this map corrects the summary.
5. **All financial/security invariants were newly proved:** unsupported. Their
   existing source checks are unchanged; mocked claim refusals do not exercise
   database scope, committed effects, approval or immutable-history races.
6. **Independent review completed or the missing skill must be installed first:**
   neither is claimed. Skill provisioning was removed as a prerequisite by this
   decision; no replacement review or inferred approval is asserted.
7. **Green CI means resident use is safe, or the real test ran:** unsupported.
   Heavy jobs were skipped. Application runtime/route, current eligibility,
   authority, accounting and provider readback are unverified.
8. **Process-tree root cause known/fixed:** unsupported. The matched failure
   remains disclosed with unknown cause; the semver repair addresses a separate
   demonstrated audit error.

## Before any resident can use a recovery solution

Future work, not permission requested or granted by this evidence map:

- Decide and authorize the actual scoped control contract through the proper
  governance path; the proposed capability names confer no current authority.
- Implement the chosen control in the existing queue ownership path and obtain
  technical/independent review, preserving every stated fence, event and policy
  invariant; do not infer approval from this document or review excerpts.
- Obtain compliant real PostgreSQL/pg-boss acceptance: scope/revocation/version,
  claim/publication/requeue/release races, rollback, old-token and committed-action
  checks, immutable audit, normal ordering and the three-job case. The current
  migration restriction is still in force; no new exception is assumed.
- Release compatible server/operator-client artifacts (Runtime only if its
  contract changes) and perform a separately authorized deployment. Nothing in
  this task authorizes a live grant edit or deployment.
- Verify the resident's actual tenant/installation/immutable cohort, current
  work/dispatch versions and absence of another live claimant; reconcile all
  committed/uncertain actions, obtain independent accounting approval, and use
  the ordinary processor with deduplication and provider readback.

The original permitted source-contract/fixture fallback and this evidence-map
request have concrete deliverables. **They are not an operational recovery
implementation or a passed end-to-end trial.** No new input is required to
finish this map; the existing migration question remains simply unanswered.

[R1]: https://github.com/osnova-gmbh/cogit-runtime/blob/2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1/src/cogit_runtime/agentdb/worker.py#L76
[R2]: https://github.com/osnova-gmbh/cogit-runtime/blob/2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1/docs/canonical-worker-cohorts.md#L146
[R3]: https://github.com/osnova-gmbh/cogit-runtime/blob/2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1/docs/agentdb-integration.md#L68
[L1]: https://github.com/osnova-gmbh/cogit-library/blob/d7009deba5e47a12650f608b39c9af031a091658/packages/cogit-agent-invoice-processor/AGENTS.md#L19
[L2]: https://github.com/osnova-gmbh/cogit-library/blob/d7009deba5e47a12650f608b39c9af031a091658/packages/cogit-agent-invoice-processor/docs/canonical-local-deployment.md#L7

## Decision 44ecfqym: fallback reassessment

Input head `2833edc15030222723732d62214eb58f35179a7f` is the open draft PR head.
Its CI run 49726431213 passed unit, contract, architecture, dependency-audit and
validate; the four database/stack jobs were skipped. The tables above retain
historical result revisions rather than relabelling them as new executions.

The normative queue contract, section 10.2, says “API resolves authorized internal
queues from tenant/installation/capability” and “Queue pool fetches one pg-boss
job” ([contract:719](../normative/012-agent-db/04-database-contracts-and-security.md#L719)).
Combined with the strict poolId parser, no item predicate in the actual fetch,
requeue's retained queue, and Runtime executing the returned claim, the blocking
invariant is: **existing worker/pool or run.cancel authority does not authorize
selective acquisition of this invoice while preserving externally held work.**
The source inspection supports that bounded conclusion; it does not prove which
job real pg-boss would return in an unexecuted three-job scenario.

One concrete candidate authority change is an explicit, exact installation/work-
scoped, version-checked hold transition that makes the two held dispatches
ineligible through their existing queue owner, leaving ordinary worker claims
unchanged. Separate place/release permissions, strict commands and fields,
canonical hold/event rows, grant/version locks, pool/attempt/lease fences and
supported queue cancel/send/bind are specified in the
[concrete proposal](t656-operator-hold-proposal.md). That is a candidate contract,
not an approved or validated implementation. Its broader enforcement-site and
race-test requirements cannot be asserted satisfied from these unit results;
an alternative safe selective-recovery authority would likewise require an
explicit new contract. Neither is silently provided by existing permissions.

All original safety properties are mapped in O11-O24 above. Scope/authority and
fenced-refusal unit negatives are executed with doubles. Audit immutability,
installation/tenant RLS, real lease races, prior-action reconciliation,
accounting approval, no-second-claimant exclusion, atomic rollback and normal
pg-boss ordering have unchanged source requirements but no new installed-stack
acceptance proof. No future-hold safety property is established by green CI.

The actual real-server preflight reached PostgreSQL and refused adapter startup
with `pg-boss is not installed`; see retained commands/output in the
[runtime report](t656-runtime-probe.md). It changed no schemas. The complete
HTTP/database/queue test requires prohibited migrations and remains unrun.
The 31 scoped passes, SQL/transport-double limitation, historical 1116-pass /
1-failure result (root cause unknown), and absent independent review remain
explicit limitations. Runtime/Library citations are pinned sibling sources,
not proof of resident installed versions.

**Nothing remains to supply for the expressly permitted bounded fallback.**
Usable recovery remains unimplemented. Implementation, approved new authority,
real acceptance/race tests, review, separately authorized release/deployment,
resident ownership/cohort checks, committed-action reconciliation and accounting
approval are future resident-use prerequisites, not hidden completion claims or
new permission questions. No implementation/full-trial requirement is claimed
satisfied; within the preserved limits no safe supported solution was identified.

## Decision 6dpkamok: candidate validation correction

[Source-by-source hold validation](t656-hold-contract-validation.md) identifies
an actual missing contract change: the proposed installationId/workItemId grant
scope is rejected by current supported grant issuance. The proposal now calls
out the exact validator extension and preserves all existing validation/admin
paths. It also explicitly requires authorization/resource locks, a fresh queue
transaction nonce, and the no-active-delivery check before public cancellation
(which itself accepts active jobs). Nothing here implements those requirements.

Earlier “smallest necessary authority” wording was too strong: this is one
candidate, not a proved necessary minimum or smallest correct protocol. Existing synthetic results
test claim/parser behavior, not holds. The unchanged process-tree failure limits
local full-suite/cleanup claims; its same-base reproduction does not invalidate
the source invariant or scoped results and does not diagnose the root cause.
No new runtime safety or independent review is claimed.

## Decision hxbiefxm: minimality qualification

[The detailed assessment](t656-hold-contract-validation.md#decision-hxbiefxm-what-smallest-correct-change-can-establish)
corrects the minimum-authority claim. Source proves absent selective authority,
not that persistent hold placement/release is uniquely minimal versus one exact
existing-owner recovery operation. Choosing that semantic contract and proving
complete lock/gate coverage remain unresolved for a correct implementation.
The fallback supplies a concrete candidate and records those questions; it does
not supply a proven smallest correct protocol. Real ordering/race/financial
acceptance and skipped heavy jobs are limits on future implementation claims,
not hidden failures of the separately passed synthetic/source evidence.

## Decision 2mtqnnn3: selected exact-delivery direction

[Exact-delivery assessment](t656-exact-delivery-assessment.md) applies the user's
selection of one exact existing-owner delivery, held jobs unchanged. It removes
the hold/release design choice but exposes a separate transport blocker: current
supported pg-boss fetch has no exact-ID predicate. Six executed synthetic vendor
plan checks confirm unsupported selectors do not change the generated plan;
these are not database safety tests. The document specifies one proposed exact-
scoped single-use authority, reservation/session fences and conditional protocol,
with each source/fixture guarantee separated from unrun implementation acceptance.
No hold or exact-recovery implementation, prompt or permission is changed.
