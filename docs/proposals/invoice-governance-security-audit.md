# Invoice database governance security audit

Audited 2026-10-05 by the events workstream against the independent settings,
policies, invoice-domain schema, Runtime governance transport, and invoice
composition workstreams. The audit followed
`C:/Users/denys/.agents/skills/audit-security/SKILL.md`.

## Scope and result

The review covered new migrations 147–162 and the governance-material function in
167, their contract validators and HTTP handlers, Runtime governance clients, and
Library settings, policy, projection, and approver integration. The auditor's own
processing-event migrations 163–166 and their adapters were excluded from the
independent security verdict; their focused contract, PostgreSQL, and Python tests
are reported separately in `invoice-processing-event-coverage.md`.

Three findings were reported to their implementation owners. The fixes for all
three passed independent verification. No unresolved critical or high finding was
identified in this bounded review. This conclusion concerns the changed feature,
not a whole-repository penetration test or proof of live provider behavior.

All database probes used random temporary databases in Docker project
`invoice-governance-tests` on port 55539, through the shared isolated fixture.
No live database, Gmail mailbox, Lexoffice account, real invoice, or production
credential was queried or changed. HTTP transport probes used MockTransport and
random synthetic tokens; they made no external network requests.

## [HIGH, fixed] Policy facts were independent of committed financial material

**Components:** `migrations/core/000151__policy_evaluation.sql`,
`migrations/core/000152__governed_processing_and_actions.sql`,
`services/api/src/governance-material.ts`, `services/api/src/artifact-json.ts`.

**Category:** input validation / financial authorization.

### Description

The initial evaluator checked that input and evidence artifacts were finalized
and linked to the execution, but evaluated separately supplied `facts` without
deriving them from those artifact bytes. The preparation command likewise accepted
`governanceFacts`. A worker possessing legitimate artifact references could supply
more favorable amounts, identities, or matching values while preparing a different
committed financial plan. A SHA commitment alone did not bind these fact overlays
to the financial material.

### Proof of concept

Use an authorized isolated worker execution with a saved invoice result and action
manifest. Submit the same committed artifact IDs and hashes to
`POST /v1/worker/executions/{id}/governance/evaluations` or its `actions` sibling,
changing only `facts` or `governanceFacts`, for example source amount 160 to 1,
bookkeeping amount 142.68 to 1, or matching score 0.99 to 1. The initial command
had no assertion comparing these values with the committed material. This gap was
established by inspection of both protected command paths and acknowledged by the
owners before correction; no production request was used to demonstrate it.

### Impact

Database policy coverage could appear allowed for financial material whose actual
values had not been evaluated. The typed approver remained another independent
financial safeguard, but did not repair this missing database guarantee.

### Fix

The public HTTP guard now reads the authority-derived finalized manifest and result,
verifies size, byte length, and SHA, and supplies their exact JSON only as internal
command material. Public parsers reject caller-provided `manifestJson` and
`evidenceJson` overlays. `core.assert_governance_material` independently hashes that
JSON, checks source/run/plan/result commitments, derives money, currency, identity,
and matching values, and compares them with the facts. Both evaluation and protected
action preparation call it. Action attachments must also equal manifest commitments.

### Verification

`tests/workspace/governance-security.postgres.test.ts` exercises the actual HTTP
and protected SQL paths. Seven independently altered facts—both amounts, both
currencies, organization identity, matching score, and matching margin—are rejected
by both evaluation and action preparation with HTTP 400. Public JSON overlays are
rejected. Rejected requests leave zero policy evaluations and zero actions. The
unchanged committed baseline evaluates all required policies as allowed.

## [MEDIUM, fixed] Saved bookkeeping ratio limits were not evaluated

**Component:** `migrations/core/000151__policy_evaluation.sql`,
`core.evaluate_governance_policy`.

**Category:** configuration enforcement.

### Description

The financial evaluator enforced amount caps and currencies but omitted the saved
minimum and maximum bookkeeping ratios. A ratio outside these saved limits could
therefore receive an allowed database decision.

### Proof of concept

In isolated PostgreSQL, evaluate the financial-limits policy with source amount
160, bookkeeping amount 1, and saved ratios 0.70–1.10. The initial implementation
returned `allowed`; the independent regression failed before the fix.

### Impact

An authorized change to these database settings did not affect this deterministic
policy decision. The separate typed approver still enforced its own constraints.

### Fix

The evaluator now requires
`source * min_bookkeeping_ratio <= bookkeeping <= source * max_bookkeeping_ratio`
in addition to existing limits and currency checks.

### Verification

The same PostgreSQL regression now returns `denied`. The complete independent
security test file passed 2/2 tests after both policy corrections.

## [LOW, fixed] The generic database transport accepted absolute URLs

**Component:** Runtime `src/cogit_runtime/agentdb/database_http.py`,
`DatabaseHttp.request`.

**Category:** credential exposure / defense in depth.

### Description

The initial generic request method accepted an absolute URL. An absolute URL
overrides HTTPX's base URL while retaining the configured authorization header.
Current governance commands use fixed route mappings, so this was a latent unsafe
transport interface rather than an identified remotely reachable exploit.

### Proof of concept

Configure a synthetic bearer token and MockTransport with the database base URL.
Call `request('https://other.example/v1/settings')`. Before the correction, the
mock observed the other host and the configured worker credential on that request.

### Impact

A future caller passing an untrusted route could forward the worker credential to
another host. No real token was used or transmitted during the probe.

### Fix

The transport now accepts only canonical relative `/v1/` paths and rejects schemes,
authorities, network-path references, dot segments, percent escapes, backslashes,
queries, and fragments before constructing a request.

### Verification

Independent MockTransport probes rejected all seven crafted absolute or ambiguous
paths before any request was sent. A normal fixed-host API path remained usable.
Runtime `tests/test_agentdb_governance.py` retains these path regressions, response
bounds, redirect rejection, and retry-identity checks.

## Other checks and limits

Final review also checked the latest bounded invoice history route, material-fetch
authority, legacy approval fallback, generated nullable client transport, startup
readiness, and duplicate-admission snapshot handling. History uses a strict request
body and parameterized revision cursor, enforces page bounds independently in SQL,
and preserves tenant authorization. Its real PostgreSQL suite passed 5 tests,
including 104 observations read across bounded pages and cross-tenant rejection.
Legacy approvers may fall back only for an existing authorized action with no
governance snapshot; an installation with database settings cannot lose its
required snapshot and silently become legacy. Existing invoice retries and
duplicate PDFs retain their admitted snapshot and configuration. Input artifact
idempotency now includes the actual JSON body hash, so an admission retry after a
new settings snapshot cannot collide with different bytes under the old key.
The shared `artifact-json.ts` transfer helper retains exact size/SHA checks,
bounded reads and strict UTF-8/object JSON decoding. Runtime specialization commands
accept only bounded lowercase route segments beneath the active attempt's
authority-derived base path; they cannot select another attempt, an absolute host,
or a parent path. The final Runtime governance transport suite passed 22 tests.
Database registration now refreshes saved settings with its explicit operator
credential before registering source/checkpoint identity; the real typed Library
configuration/processing suite passed 16 tests. The final independent PostgreSQL
security rerun remained green at 2 tests, alongside 7 event tests.
Final cursor-continuity review identified that an unfiltered database profile still
derived its checkpoint key from the changing configuration hash. The owner changed
database profiles to stable source/checkpoint identity, preserving legacy identity
calculation. Independent regressions cover ordinary revision, starting boundary,
and intake-filter changes with stable database keys, plus the unchanged legacy
formula. The final focused Library lifecycle, scanner, governance integration,
settings-command and recovery suites passed 47 tests. Database logical scan
generation controls boundary resets at the existing checkpoint; it is not part of
the checkpoint key.

The final independent findings above remain closed. Parent integration validation
reported 393 AgentDB unit/contract tests and 532 Runtime tests passing (one Runtime
test skipped), plus generated-client compilation. Separate sibling review of this
auditor's event ownership identified and verified corrections for transient event
transport retryability and delimiter-safe checkpoint identity. The new live-claim
Gmail failure event path also received independent sibling review. No outstanding
critical or high issue was identified in the changed paths. Production deployment,
live provider behavior, and unchanged repository code remain outside this verdict.

- New SQL value arguments are parameterized. Domain schema identifiers are derived
  from tenant UUIDs and use `%I`; module/table/extension contracts are bounded and
  whitelisted. No user-controlled shell execution was found in these changed paths.
- Settings writes require installation-scoped authorization and version comparison;
  revisions, snapshots, policy bindings, and observations retain immutable history.
  Active worker attempts and execution generations fence financial commands.
- Required financial safeguards cannot be removed through ordinary policy binding
  changes. Missing, denied, and unknown coverage fail preparation. The managed
  invoice workflow evaluates denials in a separate committed request before
  attempting financial preparation, so ordinary denied outcomes remain auditable.
- Booked invoice projections require a canonical successful action and finalized
  provider receipt. Exact manifest and receipt hashes and read-back identities and
  amounts are verified at the HTTP boundary and again in SQL. An extraction or
  completed processing stage alone cannot mark an invoice booked.
- Saved model endpoints are restricted to the supported OpenRouter endpoint; secrets
  remain external credential references. Transport error bodies are redacted,
  response reads are bounded, and redirects are not followed.
- `pnpm audit --prod --json` reported zero advisories for 66 production dependencies.
  This check did not audit Python dependencies or establish absence of unknown CVEs.
- Actual provider credentials, Chrome login, Gmail access, live financial booking,
  cloud deployment, and an exhaustive audit of unchanged historical code were outside
  this feature security review.

## Publication concurrency correction

Full PostgreSQL CI exposed an existing cancellation/claim lock inversion. An
isolated barrier preserved the real queue locks and proved PostgreSQL SQLSTATE
`40P01`; the API previously reported the rolled-back request as validation failure.
Only native deadlock (`40P01`) and serialization (`40001`) failures now normalize
to the existing `version_conflict` response with HTTP 409 and `retryable: true`.
The queue and request transaction wrappers roll back before returning that error.
Ordinary version, stale-attempt, permission and constraint errors retain their
prior behavior; response details remain empty and SQL messages are not exposed.

Independent review approved the four production-file correction and reran all
18 focused unit/HTTP cases. The deterministic real PostgreSQL barrier verifies
one retryable conflict, a successful fresh cancellation and no remaining active
attempt; 32 ordinary concurrent race pairs also pass. The complete local unit
gate passes 220 tests. No migration, schema, generated client or grant changed.
This correction permits safe caller retry; it does not remove the underlying
lock inversion or automatically replay external financial actions.
