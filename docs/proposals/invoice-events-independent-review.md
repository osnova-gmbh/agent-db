# Independent invoice event review

Reviewed 2026-10-05 by the settings and policies workstream, independently of the
processing-events implementation owner. The reviewed changes are migrations
163–166, their public contracts and protected command routing, Runtime event
transport, and invoice processor event producers and failure propagation.

## Verdict

The changed event path passes this bounded review. No unresolved must-fix finding
remains in the reviewed changes. This verdict covers durable event authority,
replay, privacy and retry behavior; it does not certify live Gmail or Lexoffice
behavior or the entire repository.

The reviewer inspected the final SQL and producers after each correction. The
events owner reports these passing focused suites:

| Component                                           | Test file                                 | Passed |
| --------------------------------------------------- | ----------------------------------------- | ------ |
| AgentDb                                             | `processing-events.postgres.test.ts`      | 7      |
| AgentDb independent governance security regressions | `governance-security.postgres.test.ts`    | 2      |
| Runtime event transport                             | `test_agentdb_processing_events.py`       | 19     |
| Runtime governance transport                        | `test_agentdb_governance.py`              | 22     |
| Library queued scanner                              | `test_queued_discovery.py`                | 18     |
| Library database governance integration             | `test_database_governance_integration.py` | 16     |

The related settings/policy reviewer directly ran seventeen real PostgreSQL
governance tests, five contract tests, the targeted TypeScript build and formatting
checks, all of which passed. Tests used only random isolated databases in the
`invoice-governance-tests` project on port 55539; no live database or provider
account was used.

## Corrected findings

1. **Checkpoint event identities could collide.** Concatenating a tenant,
   namespace and key with colons allowed different valid tuples to share one
   identity. The final trigger hashes the canonical JSON tuple. A real PostgreSQL
   regression exercises distinct streams with colliding delimiter representations
   and verifies independent versions and events.
2. **Transient mandatory-event failures could lose retry eligibility.** Exhausted
   transport failures and server errors initially became nonretryable processing
   failures. Runtime now preserves retryability for those failures, while
   definitive errors remain nonretryable. Retries preserve the same request body
   and event identity. The processor propagates coordination failures instead of
   converting them into ordinary document failures.
3. **Queued Gmail failures lacked a durable failure event.** The final producer
   records typed access, search, message and download failures through a reserved
   failure checkpoint before rethrowing the original error. SQL validates the
   actual registered scanner, durable claim, current live job generation,
   namespace and derived key. The event includes a finite connector error code
   and retryable flag. Recording it neither acknowledges the delivery nor
   advances the registered scan cursor. Failure-record persistence outages remain
   retryable coordination failures. Repeating unchanged evidence does not create
   another checkpoint revision.

## Verified boundaries

- Stage commands derive tenant, attempt, execution, run, installation and
  processing correlation from the authenticated active attempt. Stale attempts,
  stale generations and unrelated finalized artifacts cannot create observations.
- Immutable event identity and evidence commitments make response-loss replay
  stable; changed evidence or metrics under the same identity fail. Mailbox
  registration, claim and settlement events are written inside their canonical
  database mutations.
- Worker stage observations cannot manufacture successful actions or verified
  bookings. Those outcomes continue to require the existing canonical action
  lifecycle and committed provider evidence.
- Event payloads retain bounded codes, counts, identities and commitments, not
  document bodies, PDF bytes, credentials, prompts, model replies or arbitrary
  exception text. SDK emission does not copy its untrusted free-form payload.
- The new Gmail failure regression checks wrong scanner, tenant, source,
  namespace, generation, key, error code and extra fields; replay; active delivery
  retention; unchanged scan cursor; stale writes after settlement; attachment
  failures; and private provider data exclusion.

## Inherited scope limitation

Discovery checkpoint access already uses tenant-wide `discovery.scan` authority.
Migration 166 retains that existing projection visibility while requiring active
tenant membership and clearance, and separately derives registered mailbox
scanner ownership. It does not introduce cross-tenant access. Installation-scoped
discovery checkpoint visibility would require a separate change to both existing
checkpoint read/write contracts and event timeline authorization.

The event implementation owner's detailed producer map and test report are in
[`invoice-processing-event-coverage.md`](invoice-processing-event-coverage.md).
