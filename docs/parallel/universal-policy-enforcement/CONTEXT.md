# Universal policy enforcement and durable obligations

Status: **implementation authorized**, 26 October 2026. The user invoked
`build-feature`, then explicitly selected the framework decisions below and
invoice approval as the first integration: "Proceed with building the framework
without activating live invoice policies." This authorizes implementation,
isolated validation and the requested PR/merge workflow. It does not activate
production policies or deploy to live accounts. Historical future-tense wording
below describes the original planning handoff; this implementation record
supersedes that wording and the previously unanswered decision prerequisites.

## Frozen implementation decisions

Read this file, then follow the assigned numbered section of [TASKS.md](TASKS.md).
The three original outcomes remain in scope. Invoice-specific business values
remain explicit configuration, with synthetic fixtures only and no live rules.

- Global policies support both platform and organization (existing tenant)
  scopes. Only platform administrators publish platform policies; tenant
  administrators publish organization policies. Use one reserved internal
  catalogue tenant for platform definitions in the existing catalogue. Do not
  introduce an organization hierarchy or a second policy catalogue.
- Platform, organization, stable-agent and agent+verified-user requirements
  accumulate. A narrower binding never removes a broader requirement.
- Authorized humans and explicitly designated reviewer agents may review;
  the acting agent cannot approve its own operation. Existing permissions and
  canonical review records remain authoritative. All required reviews accumulate.
- Recheck current policies before each protected effect, including after waiting
  or recovery. Changed relevant policy, facts, evidence or delegation invalidates
  affected clearances. Revocation takes effect at the next protected transition.
- Use registered deterministic checks and authenticated registered semantic
  evidence, with explicit deadline/overdue configuration. Do not introduce an
  expression-engine dependency, arbitrary executable policy content, real model
  calls or invented financial/retention defaults.
- Initial protected action is `invoice.approve`: the existing AgentDB
  `core.actions` transition to `approved`. Both ordinary action approval and
  queued action-review decision paths must reach the same database gate. The
  library approver is a caller, not the authoritative effect owner. Other
  protected operation kinds must reject unsupported execution explicitly.
- This is code, database, protocol and deployment-template work. No classifier
  criteria or explanatory prompt changes establish permission; report any such
  content edits separately. No live invoice policies are published or activated.

### Frozen wire and persistence contracts

`universal-policy.v1` is independent of legacy `runtime.checkpoint.v1`.
Reject unknown keys; use UUID identifiers, lowercase SHA-256 hex and UTC times.
Public evaluation input is `{contractVersion:'universal-policy.v1',actionId}`
plus the standard idempotency key. Derive tenant, actor, stable agent, represented
user, installation, operation key, target/version and payload commitment from
authenticated context and immutable action records. Client/model assertions do
not establish these facts.

Decision fields: `contractVersion`, `operationId`, `decisionId`,
`outcome` (`allow|deny|review|unavailable`), `applicability`
(`policies|no_applicable_policy`), `policySet` (`revision`, `sha256`,
`requirements`), `factsRevision`, `evaluations`, `reviews`, `evaluatedAt`,
`expiresAt`. Each requirement contains binding/policy/version identity, scope,
evaluator identity/version and nullable criteria commitment. Each binding has
exactly one evaluation; omitted coverage holds. Empty coverage is valid only
with the explicit trusted no-applicable result. Each review binds the exact
operation, input, subject, policy and evidence; expiry is never approval.

Semantic evidence binds operation, policy version, registered criteria/model,
input commitment, exact labels, native probabilities, separate confidence,
observation and expiry; the authenticated producer is server-derived. Unknown,
malformed, tied or unavailable classifications hold according to configured
policy. External evaluation occurs outside SQL transactions; commit revalidates
policy/facts/history under lock. No worker may publish authoritative target facts.

No public reservation response grants an effect. The common approval transition
revalidates the current complete set and reviews and reserves the business
operation in the same database transaction. Unique business identity spans
agents/cases/channels; same-key changed payload conflicts; unknown outcomes
remain held until reconciliation. Existing ordinary approval authority still
applies even when no policy matches.

Durable requirements use a server-only registration helper binding exact tenant,
requirement ID, wait ID, predecessor work ID, purpose (`recheck|escalate`),
immutable requirement commitment and explicit response. The referenced wait
supplies its configured deadline. Keep requirement settlement separate from
continuation status. Reuse canonical human-decision state. One continuation
identity per `(tenant,wait,purpose)` and one successor per predecessor converge
multiple waits; preserve roots/parents/generation and exact checkpoint/package
lineage. Capture an unambiguous current leaf at wait creation, or explicit
server-derived binding; never infer unrelated work from a historical wait.

Preserve fetched pg-boss delivery locking and settlement/materialization/binding/
acknowledgement transaction. Within continuation, lock predecessor then request
and continuation records; acquire additional parent locks in stable order with
NOWAIT and retry conflicts by rollback. Never acknowledge a skipped continuation.
Task 2 must verify this order against existing specialized review locking.

Public commands/routes are `universal.policy.evaluate` (`/v1/universal-policy/evaluations`),
`universal.policy.publish` (`/v1/universal-policy/versions`),
`universal.policy.bind` (`/v1/universal-policy/bindings`) and
`universal.policy.evidence` (`/v1/universal-policy/evidence`), all POST. Publication
and evidence authentication must use their actual trusted authorities, not
caller-supplied roles. Coordinator owns catalog/schema/barrel/dispatch wiring,
generated clients/OpenAPI, compatibility manifests and cross-repository pins.

### Sources, ownership and validation

Fresh isolated workspace:
`C:/cogit/cogit-core/.worktrees/universal-policy-enforcement-20261026/`.
All primary clones use branch `codex/universal-policy-enforcement-20261026`.
Fetched main baselines: AgentDB `ceb46e52`, SDK `759ae49`, Runtime `ff62cbe`,
library `612a79f`, template `df86049`. Do not edit assessment or live processor
checkouts. The assessment handoff remains preserved in its original checkout.

Task 1 owns policy files in `agentdb/`, migrations 206–208 and a new immutable
module artifact. Task 2 owns continuation files in `agentdb-continuation/`,
branch `codex/universal-policy-continuation-20261026` from `ceb46e52`, migrations
209–210, and integrates through coordinator-reviewed changes. Task 3 owns
`sdk/`, `runtime/`, and `library/` enforcement and their focused tests. The
coordinator owns shared registration, active-spec decision reconciliation,
template consumption, integration, security audit and PR/merge.

Integration on 27 October 2026 includes upstream AgentDB PR312 at `82f49939`.
Its released migration 204 remains unchanged; the six unpublished feature
migrations moved to 206–211. The universal module requires schema 211. Template
also incorporates upstream PR25 and PR26 before selecting this framework cohort.

Reconcile the active build specification by recording this narrow extension:
explicit registered checks and existing tenant/platform authority are admitted;
generic expression engines and organization hierarchies remain deferred. Generic
wait continuation was already required by the active spec. Preserve all existing
checks, released migrations/artifacts and historical contract behavior.

Validation uses disposable local PostgreSQL 17/pg-boss fixtures, supported Node22
and pnpm10.28.0, installed Python package cohorts, synthetic classifier transport
and independently counted approval effects. Prove direct/queued approval gates,
scope union, tenant isolation, exact reviews, current revisions, concurrency,
timer-before/after-park, restart and duplicate delivery. Final AgentDB gate is
`pnpm verify`. Execute review and security audit against the final integrated
diff, remediate must-fix issues, then follow the PR/merge skills. No live accounts.

---

## Original planning evidence (implementation decisions above take precedence)

Every assigned agent must read this file, then follow its numbered section in
[TASKS.md](TASKS.md). The coordinator owns contract decisions, shared registration,
final integration and whole-plan validation. There is no fourth integration task.

## Intended result

1. Keep a small policy catalogue in AgentDB, with global, agent and agent+user
   bindings, immutable versions and explicit temporal requirements.
2. Make all applicable requirements mandatory before protected actions, using
   authoritative facts, deterministic checks, trusted JEV evidence and exact review.
3. Use existing AgentDB cases, tasks, waits, timers and queue delivery to preserve
   requirements and automatically continue or escalate after waiting and restarts.

These are proposed **code, database, protocol and deployment-configuration changes**.
They are not implemented by changing an agent prompt. Registered JEV questions,
criteria and instructions are separately versioned classifier content; changes to
that content must be identified separately from code changes. This handoff itself
changes documentation only.

The guarantee is bounded by named protected services and production entry points:
no protected effect may occur without the applicable requirements being satisfied
at the required time. Classifier accuracy is measured separately. A Runtime hook
cannot establish this guarantee while a worker can use unrestricted payment
credentials through another route.

This plan covers the three outcomes above. Document-download correctness,
unrelated bootstrap defects and the broader model-behavior assessment remain in
the [wider remediation plan](../../../../template/docs/proposals/dynamic-agent-remediation-plan.md).
No owner may silently expand this plan to repair those findings or a live invoice
processor.

## Source authority and established evidence

AgentDB's [README](../../../README.md) says the active
[build specification](../../agentdb-build-spec.md) "controls release scope,
delivery order, and the locked product decisions." Archived split specifications
and sprint plans are provenance, not current implementation authority. This
proposal requires reconciliation with the active specification before coding;
it does not silently replace that authority.

| Source                                                                                                                                                                                                              | Source wording or observation                                                                                        | Consequence                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Policy catalogue, migration 149:1](../../../migrations/core/000149__policy_catalog.sql)                                                                                                                            | "Stable policies, immutable evaluator versions and scoped bindings."                                                 | Extend the existing catalogue; do not introduce a second policy store. Current installation bindings do not by themselves implement universal global/agent/user applicability. |
| [Pinned module coverage, migration 201](../../../migrations/core/000201__module_policy_pinned_version.sql) and [runtime module SQL:52](../../../modules/cogit-runtime-policy/migrations/000001__runtime_policy.sql) | The module selects admitted policy references, then rejects `jsonb_array_length(refs)<>1`.                           | Introduce a versioned complete-set contract. Relaxing cardinality alone cannot prove that every applicable rule was evaluated.                                                 |
| [Active build specification:697](../../agentdb-build-spec.md)                                                                                                                                                       | "A case outlives its runs and attempts." "Waiting holds no worker, process, transaction, or queue lease."            | Reuse AgentDB's durable machinery; do not add Temporal or another canonical workflow store. A case need not correspond to one invoice.                                         |
| [Timer delivery:87–130](../../../migrations/core/000139__fetched_timer_delivery.sql) and [queue adapter](../../../packages/database/src/timer-queue.ts)                                                             | Delivery settles the wait/timer and events, without creating successor work.                                         | Complete generic continuation through the existing fetched-job transaction and recovery fence.                                                                                 |
| [Explicit-resume test:95–96](../../../tests/workspace/query-wait-resume.postgres.test.ts)                                                                                                                           | The test explicitly calls `POST /v1/tasks/{taskId}/resume`.                                                          | It does not establish automatic continuation after downtime.                                                                                                                   |
| [Human-decision migration 189:584](../../../migrations/core/000189__human_decision_waits.sql)                                                                                                                       | `core.create_work_with_dispatch` already creates a specialized successor.                                            | Preserve exact review/checkpoint/package validation; extend existing behavior rather than replacing it with generic expiry.                                                    |
| [SDK policy types:1–4](../../../../sdk/src/cogit_agent_sdk/types/policy.py)                                                                                                                                         | "authority belongs to the host service"; "An agent-provided loop hook cannot replace the host's policy enforcement." | Keep authoritative decisions outside agent-owned hooks and self-issued objects.                                                                                                |
| [Runtime policy gate:46–54](../../../../runtime/src/cogit_runtime/policy.py)                                                                                                                                        | The descriptor path can `return None` without policy metadata.                                                       | Remove optional production authority, including static/default agents and empty provider lists.                                                                                |

The inspected AgentDB worktree is at
`bc5423bae3e396a4137ce232a15098b6a288d64a`, schema 202. Remote main was observed on
26 October at `fc1c8aaa27b0499106afd84eacb6ed08adebc4e1`, including schema 203.
The relevant case/wait/timer code and three focused suites were unchanged between
those snapshots. Existing real-PostgreSQL suites passed 7 tests across 3 files;
they did not prove automatic restart continuation or resolve the previously
observed human-review restart-wake failure. These are historical assessment
results, not new tests run for this planning request or proof of today's main.

Other inspected baselines: SDK `1092583f73e0b087e097295feb0e702659890807`, Runtime
`906c146a67191d38cfb5a8774b3237ae41fa4923`, library
`612a79ff63f81b1604b5141ecc9f56b59ea3eb02`, template
`62dae8a7a009cf7c5c4e643e37c89eb53d9255a2`. Recheck main and allocate fresh,
isolated worktrees after implementation is authorized. Do not edit experimental
or active processor checkouts as a shortcut.

Read the [independent assessment](../../../../template/docs/assessments/dynamic-agent-capabilities-and-policy-assessment.md),
[policy catalogue discussion](../../../../template/docs/proposals/policy-catalogue-draft.md),
[cases assessment](../../../../template/docs/proposals/agentdb-cases-and-temporal-policy-assessment.md)
and [JEV source review](../../../../template/docs/proposals/policy-classifier-source-review.md).
Sibling-repository links resolve within this assessment workspace; the cited
source revisions identify the evidence when moving this handoff elsewhere.

## Agreed behavior and decisions still required

- Global, agent and agent+verified-user requirements accumulate. Local rules may
  tighten, but cannot ease, cancel or delay global requirements, including their
  timing and evidence validity. Do not reopen this confirmed decision.
- A policy states required behavior and its timing. "Appears to be a duplicate"
  is evidence, not the obligation. Define when to check duplicates, which stable
  business identity/key to use, and when the authoritative reservation occurs.
- The acting LLM does not supply the semantic classifier or trusted verdict. Use
  registered JEV-like evaluation, with exact inputs, model, criteria and time.
- AgentDB owns canonical policy selection, evidence acceptance and decisions;
  protected services enforce authoritative operations. Existing ordinary
  permissions still apply. A policy row does not expand user or agent authority.
- A wait expiring proves elapsed time, not approval or successful evidence.
  Resumption must obtain fresh authority before the next protected effect.
- No expression engine has been selected. CEL, Dogwood and registered checks
  remain alternatives. Do not add an engine dependency or write arbitrary Python
  evaluation into a policy row. If selected, Dogwood evaluates past conditions;
  AgentDB still owns persistent history, scheduling and atomic operation state.

Before future parallel coding, the coordinator records the selected answers here:

1. Global scope: organization, platform or both; verified represented user and
   scheduled-work delegation; protected actions and their effect-owning services.
2. Initial business catalogue. C1 amount review and C3 duplicate checks come from
   the user, but X, gross/net basis, currency treatment, invoice identity,
   operation stages, corrections/installments and retention remain undecided.
   C2/C4/C5/C6 in the catalogue are candidates, not agreed requirements.
3. Reviewer authority, cumulative review obligations, self-review restrictions,
   rejection/expiry behavior and policy-update versus emergency-revocation timing.
4. Temporal meaning per selected rule: trigger, ordering, deadline, clock/calendar,
   evidence freshness/invalidation, relevant history, late events and overdue
   response. No deadline, tolerance or retention default is a business decision.
5. JEV question, labels, model/criteria versions, permitted evidence, uncertainty
   mapping and quality/abstention acceptance. Existing routing thresholds and
   confidence values are not financial authorization rules.
6. Evaluator implementation and hosting. A bounded Dogwood feasibility result may
   inform the choice; no sibling may independently adopt it. If chosen, define
   schema/window limits, timestamp ordering/ties, history replay/completeness and
   persistence. In-memory engine state is not canonical evidence.

Unanswered items are dispatch prerequisites, not invitations to invent business
semantics. This planning request does not require choosing them now.

## Shared contracts and ownership before parallel work

The coordinator freezes versioned wire schemas and example fixtures here before
dispatch. The following are required meanings, not existing API field names:

| Handoff              | Required meaning                                                                                                                                                                                                                                                      | Implementation owner / consumers                                                            |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Protected operation  | Stable business action and target/version; business operation key distinct from attempt/request ID; immutable payload commitment; server-derived tenant, agent and verified delegation.                                                                               | Task 1 defines canonical AgentDB contract; Task 3 maps and validates it.                    |
| Policy decision      | Complete applicable policy-set identity/revision, each required evaluation, evidence versions/time/expiry, cumulative review requirements, and explicit allow/deny/review/unavailable. A trusted explicit no-applicable-policy result differs from failed resolution. | Task 1 owns server semantics; Task 3 owns SDK transport/validation.                         |
| Classifier evidence  | Registered question/criteria/model, exact evidence commitment, native probabilities and confidence separately, observation time and authenticated producer. Network/model calls stay outside SQL transactions.                                                        | Task 1 accepts/maps evidence; Task 3 supplies the bounded library adapter.                  |
| Durable requirement  | Stable requirement identity, case/task and exact checkpoint lineage, selected deadline/response, accepted review/evidence linkage, and idempotent settlement. Terminal states do not automatically satisfy the underlying rule.                                       | Task 2 owns persistence/continuation; Task 1 consumes its review/requirement interface.     |
| Effect authorization | Revalidate current facts, policy/history revision, expiry and revocation; consume exact clearance and atomically reserve the business operation. Carry stable keys to downstream services; unknown outcomes require reconciliation.                                   | Task 1 owns AgentDB state/validation; Task 3 owns enforcement at the actual effect service. |

No stale evaluation may be committed after relevant facts change. Define the
lock order and version/history-head comparison before concurrent code changes.
An evaluation outside a transaction must be revalidated inside the protected
command/reservation transaction. Persist decisions and retries without claiming
exactly-once arbitrary external effects.

File ownership is also function ownership: two additive migrations must not
silently replace the same SQL function. Task 2 exclusively owns wait/timer,
resume, human-decision wake/park/recovery and successor-materialization functions;
Task 1 requests changes through that owner. Task 1 exclusively owns policy
resolution/evaluation and business-operation reservation functions.

The coordinator alone edits shared registration/composition files, including
`packages/contracts/src/catalog-operations.ts`, schema registries and barrel
exports, central database/API dispatch and route wiring, coordinator composition,
release/schema compatibility manifests, generated OpenAPI/clients and cross-task
lockfiles. It reserves distinct new migration numbers on current main. Siblings
provide narrow registration/schema/dependency requirements instead of editing
those shared files. Existing migrations and released module artifacts stay
immutable; a changed module is published as a new version/artifact.

## Coordinator responsibilities and whole-plan checks

After later implementation authorization: select current source revisions, create
isolated worktrees per sibling/repository, reconcile the active specification,
record the decisions/contracts above, and then dispatch only the three numbered
assignments. Task 1 and Task 3 develop against the same frozen schemas and fake
transports; neither waits for the other's production implementation to start.
Task 2 uses the agreed requirement/recheck interface independently. Dependent
steps within each package stay with that owner.

Integrate handoffs, generated surfaces, immutable module/cohort versions and
template consumption without changing unrelated processor behavior. Name the
owner of every protected service and its deployment boundary. If a service is
outside these repositories, record that owner and required change before claiming
coverage; a local provider wrapper is insufficient. No merge or deployment is
authorized by this plan.

Require the focused acceptance in each assignment, then integrated evidence:

- Real PostgreSQL: global+agent+user union, tenant isolation, non-weakening,
  complete coverage, trusted identities and protected publication endpoints.
- Installed SDK/Runtime/service cohort: static/default, dynamic, generated-child,
  CLI/API/worker/cooperative and direct SDK paths either enforce the contract or
  explicitly reject unsupported production execution before any protected effect.
- Independently counted effects: absent/malformed/unavailable authority, omitted
  rule, stale/revoked evidence, changed amount/payee/user, review reuse and direct
  shell/Python/browser/service attempts produce zero unauthorized effects.
- Concurrency and lost responses: same invoice across cases/agents/channels yields
  one reserved operation and no duplicate effect; uncertain outcomes remain held
  for reconciliation even after lease expiry or restart.
- Park real checkpointed work, stop processes, cross its deadline and restart:
  one eligible successor without a client resume/wake; exact lineage and stale
  worker fencing; duplicate delivery and crashes around commit converge. Restart
  PostgreSQL separately. Approval survives other waits without becoming broader.
- Replay authoritative temporal history after evaluator restart; detect incomplete
  history, tied/late events and changed evidence. A future deadline creates the
  selected recheck/escalation, never a fabricated approval.
- Fresh and retained module installation: plan and apply the exact new artifacts,
  reject incompatible old cohorts, and run each affected repository's required
  checks. AgentDB's final gate is `pnpm verify` with supported Node 22, pnpm
  10.28.0 and repository PostgreSQL 17/pg-boss fixtures. Do not use live accounts.

Record exact source/package/artifact versions, commands, outcomes, limitations and
sanitized evidence. Preserve the existing restart-review failure as a regression;
do not weaken it to obtain a pass. Report code changes, classifier-content changes
and any explanatory prompt edits separately, quoting the changed source.

Integration also retains published migration205/internal_error from upstream PR314 at39926296. The unpublished framework migrations are206–211 and canonical Python client0.2.13.
