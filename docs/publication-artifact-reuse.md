# Reusing publication artifact commitments

Publishing a new agent definition with an executable or manifest digest already
registered globally previously failed at `artifacts_digest_uidx`. Migration
`000196__publication_artifact_reuse` replaces the existing publication command
without changing its signature, scope checks, idempotency contract or grants.

The command inserts missing global commitments with conflict handling, then
selects the exact artifact IDs. Reuse requires a null tenant, matching digest,
32-byte commitment length, expected media type, internal classification and no
storage URI. A mismatched existing commitment fails closed. Existing artifacts
are never updated, and tenant-owned artifacts are not reused for publication.

Verification covers existing and concurrent artifact reuse, a shared manifest
with a new executable, metadata conflicts with transaction rollback, tenant
isolation, authorization and idempotency. A PostgreSQL/API regression restores
the historical command in an isolated fixture, reproduces its failure, applies
the replacement and retries successfully without restarting that API process.

Deploy through the exported `runCoreMigrations` with the complete reviewed
migration corpus. The runner verifies the applied prefix and commits migration
SQL and its ledger entry together under the core migration lock. This function
replacement requires no API restart. Avoid the broader deployment command when
only applying this fix; it also provisions unrelated roles and queue services.

For a strictly read-only preflight, discover the reviewed files and compare
them to the migration ledger in `BEGIN READ ONLY`. The runner's `status` and
`verify` modes also call ledger initialization and are not strictly read-only.
An older packaged migration corpus must include this reviewed migration for
subsequent ledger verification; otherwise prefix verification correctly fails.
