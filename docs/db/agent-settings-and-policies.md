# Agent settings and deterministic policies

An installation owns a current settings pointer and immutable revisions in AgentDb.
Each admitted processing run pins one immutable settings/policy snapshot. A later
user update applies to subsequent discovery cycles and admissions; it does not
change a queued, running or awaiting-approval invoice.

## Tables and boundaries

| Table                                                  | Responsibility                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------ |
| `core.agent_settings_contracts`                        | Trusted, migration-installed strict JSON value contracts           |
| `core.agent_settings`                                  | Current revision pointer per tenant, installation and settings key |
| `core.agent_settings_versions`                         | Immutable values, digest, authenticated actor and publication time |
| `core.policies`, `core.policy_versions`                | Stable tenant policy identity and immutable evaluator versions     |
| `core.policy_bindings`, `core.policy_binding_versions` | Current installation activation and immutable CAS history          |
| `core.governance_snapshots`                            | Atomically pinned settings and active policy versions              |
| `core.governance_run_snapshots`                        | Canonical processing-run snapshot binding                          |
| `core.policy_evaluations`                              | Exact input, facts, evidence and evaluator outcome commitments     |
| `core.governance_action_preparations`                  | Action input bound to the authorized run and snapshot              |

Tenant foreign keys, forced RLS and protected commands preserve existing AgentDb
identity boundaries. API/coordinator roles cannot mutate the tables directly.
Settings readers/writers need tenant-admin membership or an explicit
`agent.settings.read` / `agent.settings.write` grant whose scope contains the exact
`installationId`. The installation agent principal may read its own settings.
Worker snapshot and evaluation routes require the current canonical attempt;
approver reads require the existing `action.approve` capability.

## Invoice settings

The registered value contract is
[`invoice.processor.v1.schema.json`](../../contracts/governance/invoice.processor.v1.schema.json).
It contains complete `discovery`, `matching.payables`, `matching.transactions` and
`financial` sections. Discovery includes polling cadence, boundary/generation,
mailbox filters and interpretation limits/model selection. Matching includes score,
margin, currencies, candidate limits, account expectations and interchangeable
transaction handling. Financial settings include accounting choices, limits and
approval identity. Monetary and score decimals are strings. Optional fields are
explicit JSON nulls, and unknown fields are rejected.

Deployment credentials, browser secrets and provider secret paths remain outside
this business settings contract. This first registered contract is invoice-specific;
additional specializations require their own trusted registered value contracts.

`poll_interval_seconds` ranges from 60 to 86400. Boundary changes must increment
`scan_generation` exactly once. Stable connection identities cannot change through
a settings update. Mailbox activation preserves the registered checkpoint key,
triage history, deduplication identity and attachment deliveries. A boundary change
waits until the scanner has no active claim or partially uploaded source, then
clears only paging progress and updates its start-boundary marker.

## Authorized changes and reads

1. `POST /v1/agent-settings/lookup` with `installationId` and `settingsKey` reads the
   current typed revision.
2. Change complete values and `POST /v1/agent-settings` with `installationId`,
   `settingsKey`, `schemaKey: "invoice.processor.v1"`, `expectedVersion` and `values`.
   Bootstrap uses version zero. A stale writer receives a version conflict.
3. `POST /v1/governance/snapshots` with `installationId`, `settingsKey` and
   `expectedSettingsVersion` pins a consistent revision plus current bindings.
4. Admit processing with that `governanceSnapshotId`; `configurationSha256` must
   equal the snapshot settings `contentSha256`. The guarded command atomically
   binds the actual run. The plain admission command cannot bypass installed governance.
5. The worker reads `/v1/worker/attempts/{attemptId}/governance-snapshot`; the
   separate approver reads `/v1/actions/{actionId}/governance-snapshot`. Legacy
   actions return explicit `{ "governed": false }` only when actually ungoverned.

Drain pending invoices before activating database governance for an existing
installation. An action associated with a governed installation but missing its
pinned snapshot fails closed; legacy financial actions are not grandfathered.

Every successful settings publication, policy publication/activation, snapshot
creation and run binding appends its event in the same database transaction.
Idempotent response-loss replay does not create extra versions or events.

## Policy execution and coverage

The trusted evaluator registry supports version one of:

- `invoice.financial_limits.v1`: positive amounts, pinned source/bookkeeping caps
  currencies and minimum/maximum source-to-bookkeeping ratios;
- `invoice.identity.v1`: pinned bank, organization, credential alias, browser alias,
  connection and mailbox identities;
- `invoice.match.v1`: an actual match, score threshold and ambiguity margin, or the
  specifically enabled interchangeable-transaction reason;
- `governance.required_evidence.v1`: finalized JSON input and evidence commitments.

Bootstrap installs the first three as required, active safeguards at
`financial.prepare`. Reserved safeguard identities cannot be replaced with weaker
evaluators or disabled. Their numerical settings are adapted through revisions.
Additional bindings may use the registered enforcement points `intake.classify`,
`invoice.match` and `financial.prepare`, with bounded operation applicability.

`POST /v1/worker/executions/{executionId}/governance/evaluations` takes generation,
enforcement point, finalized input/evidence artifact IDs and SHA-256 digests, plus
strict facts from
[`invoice.processing_facts.v1.schema.json`](../../contracts/governance/invoice.processing_facts.v1.schema.json).
The API reads finalized artifact bytes, and the database independently verifies their SHA-256 commitments. It derives and checks facts against the actual processing result and plan, including source and extraction summaries, amounts, identities and matching decisions. The database evaluates every pinned binding at that point. Callers cannot submit
outcomes, skipped policies or executable evaluators. Operation exclusions and
read-only processing produce deterministic `not_applicable` outcomes. Changing
facts/evidence under an existing input commitment fails replay validation.

The coverage route at the same execution path reports missing, denied and unknown
binding IDs, along with each exact version and outcome. Governed financial action
preparation evaluates and enforces that pinned set itself. Missing or denied
requirements prevent action creation; preparation and later approval/dispatch
transitions verify the same action-input coverage. Existing provider, worker,
approver, queue and attempt authorization remains mandatory.

These database evaluators operate on typed facts proven to correspond to committed artifact bytes. A worker cannot lower an amount or change an identity through a parallel facts payload. Invoice extraction,
matching, artifact construction and provider-side validation remain separate
application responsibilities; the snapshot/commitment ties their results to the
same immutable run and action inputs.

## Verification

`governance.contract.test.ts` validates strict public contracts and agreement among
JSON/TypeScript/SQL schemas. `governance-settings.postgres.test.ts` exercises real
protected commands, HTTP authentication, CAS/replay, installation and tenant
isolation, immutable history, policy activation, pinned admission, worker evidence,
denial/nonapplicability, coverage and governed action preparation.

The PostgreSQL suite uses the isolated `invoice-governance-tests` container on port
55539 and a fresh random database per run. It does not use any live processing DB.
