# Cogit Runtime integration review

Date: 2026-09-22. Scope: migration 000111, the two worker artifact operations,
generated Python transport/packaging, and the external Runtime proof. This is
a review of this feature, not a certification of every AgentDb capability.

## Findings resolved

### HIGH: attempt authority could change during object transfer

The API allocates, writes bytes, then finalizes in separate transactions. An
attempt token accepted at allocation can be replaced before finalization.
Both database commands now verify the supplied token after acquiring current
attempt authority. The token is excluded from semantic idempotency hashes.

Proof: `worker-artifacts.postgres.test.ts` replaces the claim credential from
the object-write hook, then verifies the old request cannot create evidence.
Two concurrent retries with the replacement token return the same artifact and
produce exactly one evidence event. This test uses the real API and PostgreSQL.

### HIGH: redirects could forward Python client authority

The generated client now disables redirects rather than forwarding service and
attempt headers. `clients/python/tests/test_transport.py` serves a real HTTP
302 to a credential-sink route and verifies that only the original route is hit.
Request-option and claim representations also hide credentials.

### MEDIUM: uncertain successful writes could be misclassified

Malformed JSON, invalid UTF-8, null/non-object resources and missing required
fields now raise sanitized `AgentDbProtocolError`. Runtime maps that failure to
reconciliation for mutations. The transport tests cover these responses and
finite positive timeouts. They pass against a wheel installed into a clean
Python 3.11 environment.

### Correctness: finishing and storing evidence must serialize

Worker artifact commands lock the execution before the current attempt, matching
the finish command's lock order, then check its lifecycle. A write after finish
is rejected even before attempt completion. The finish response now includes
the contractually required attempt ID; the real Runtime proof exposed its absence.

## Review evidence

- SQL inputs are parameterized; new security-definer commands pin `pg_catalog`,
  have owner `agentdb_owner`, revoke PUBLIC, and grant only the API role.
- Input reads resolve the artifact from the claim lineage. Tests reject unrelated
  same-tenant input, foreign attempt authority, forged tenant data, stale tokens,
  changed replay content, and oversized UTF-8 text.
- Storage paths are server-assigned. Content/hash/size commitments are checked;
  new evidence is restricted and cannot lower an existing artifact classification.
- The separate Runtime probe uses argument-array process spawning without a shell.
  Its short-lived attempt credential travels through test IPC and is not logged.
  Compose cleanup is confined to the uniquely named disposable project.
- PostgreSQL worker artifact tests: 3 passed. Migration runner tests: 2 passed.
- Packaged Runtime proof: passed with actual API/coordinator/PostgreSQL/MinIO and
  worker replacement, replay, stale rejection, all-container recreation, durable
  result bytes and a second completed task.
- Node dependency audit: 351 dependencies, zero known advisories. The generated
  Python package has no runtime dependencies. Runtime's dependency audit is
  recorded in its companion review.

No unresolved security must-fix findings remain in this feature. The supported
limits in `docs/proposals/cogit-runtime-integration.md` are part of the reviewed
contract; continuation, binary transfer and model budgets remain unsupported by
the first Runtime adapter.

## CI follow-up: registry availability

Hosted CI could no longer pull the pinned MinIO image from Docker Hub. The
standalone topology and test fixture now use MinIO's official Quay repository
with the identical SHA-256 manifest, so the container contents remain unchanged.
The Quay tag API for `RELEASE.2025-09-07T16-13-09Z` confirms manifest
`sha256:14cea493d9a34af32f524e538b8346cf79f3321eff8e708c1e2960462bd8936e`.
This follow-up changes the download location only and preserves all object-store
and backup checks. The registry-only diff was re-reviewed for supply-chain impact.
