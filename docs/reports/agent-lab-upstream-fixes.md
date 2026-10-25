# Reusable deployment and error fixes

These are **code and contract changes**, with no agent prompt changes. Domain
reconciliation, synthetic data and lab-specific owner SQL remain outside AgentDB.

## Supported lifecycle instead of owner maintenance

`POST /v1/admin/installations/{installationId}/retain` and `/retire` take
`{ "tenantId": "<uuid>", "deploymentId": "<uuid>" }` and an `Idempotency-Key`.
They use the same platform publication authority as installation/deployment
creation. Ordinary tenant and worker credentials cannot call them.

The new `core.cmd_transition_agent_cohort` wrapper says
`PERFORM core.require_scope('platform')` and calls the existing
`core.retain_agent_cohort` / `core.retire_agent_cohort` functions. It adds scoped
idempotency, rather than duplicating their status updates. Exact replay returns
the original receipt even after later retirement; it is a historical command
receipt, not a current-state lookup. Retention permits pinned queued runs;
retirement rejects unfinished work. The functions preserve existing row locks,
tenant/cohort identity checks and immutable version/digest pins. The underlying
owner-only functions remain ungranted to the API role.

Migration `000203__cohort_lifecycle_api` also accepts canonical lowercase UUID
definition keys, alongside existing slug keys. The parser and JSON schemas agree
with the new CHECK; no historical migration is rewritten. The compatible schema
surface remains `000194`, matching the repository's additive-migration convention.

## Precise database failures

`packages/database/src/sql.ts` distinguishes:

| Observation                                              | Public code                 | HTTP | Retryable |
| -------------------------------------------------------- | --------------------------- | ---: | --------- |
| SQLSTATE57014 and exact server statement-timeout message | `database_timeout`          |  503 | true      |
| node-postgres `Query read timeout`                       | `database_response_timeout` |  504 | false     |
| SQLSTATE23505 on either known active-route unique index  | `invalid_transition`        |  409 | false     |

The source explicitly says: “the server may still commit, so the caller must
reconcile it.” A client response deadline never proves rollback. User cancellation,
unrelated unique violations and malformed requests are not blanket-retried. No
pool or statement timeout is increased. Public errors omit database internals.

## Generated client

The standard generator creates candidate `agentdb-client==0.2.11` from the changed
OpenAPI. Regeneration exposed OpenAPI Generator7.16 losing the open-object marker
on composed responses: claim round-trips dropped additive fields. The generator
now preserves authored free, schema-valued and default-open object maps with a vendor annotation,
while closed request objects retain `extra='forbid'`. The existing transport test
requiring `futureAdditiveField` to survive remains enforced.

The full installed Runtime suite subsequently caught checkpoint `runtime` state
being dropped from a schema-valued map. The map annotation now handles permitted
schema-valued properties too. Exact v1/v2 checkpoint and HTTP replay regressions
preserve the whole payload and idempotency key; closed cursor injection remains
rejected. The Runtime exact-body assertion is unchanged.
The schema visitor distinguishes property-name maps from schemas and leaves
default/const/enum/example data unchanged, including fields named after schema
keywords. These traversal boundaries have their own regression cases.

The candidate is unpublished. Building it does not assert production release
gates or migrate any live installation. Rebuild the final candidate provenance
after the reviewed source commit, following `docs/python-client-candidate.md`.

## Verification

Focused tests cover real API authorization, direct SQL tenant-scope rejection,
cross-tenant tuples, queued-work retirement rejection, idempotency replay/conflict,
immutable pins, numeric-leading UUID publication, actual PostgreSQL statement
cancellation and a real node-postgres response deadline. Unit checks cover narrow
classification, no detail leakage and the public HTTP retry flag. Canonical Python
transport tests cover serialization, response extensibility and no hidden retry.

Validated locally: 51 focused unit checks, 14 publication/security contract
checks, six real PostgreSQL API cases, five existing retained-cohort safety
cases and 26 canonical Python transport checks. Product `tsc -b`, focused test
type checking, lint, generated-contract, role, scope, dependency and export
checks passed. The production Node dependency audit reported no known
vulnerabilities. An independent reviewer approved the authorization, idempotency,
unknown-COMMIT and generator boundaries with no open must-fix finding.

The full `tests/workspace/tsconfig.json` is not a working gate on the base commit
(rootDir and TypeScript-import configuration errors); the changed tests were
checked with the existing fixture type-check settings instead. The reusable
PostgreSQL baseline could not allocate another Docker subnet, so the existing
retained-cohort suite ran in its supported cold fixture mode. No unrelated
network or live installation was removed or migrated.
