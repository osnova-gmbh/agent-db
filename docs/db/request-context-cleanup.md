# Nonblocking request-context cleanup

Migration 228 changes database code only. No agent prompts or financial policies change.

Every authenticated request previously deleted its own context and every context
older than one hour in one statement. Concurrent requests could try to delete the
same expired row and wait until their statement timeout, preventing even readiness
and mailbox reads. The live PostgreSQL errors identified `request_contexts` tuple
deletion as the wait site.

The migration retains own-backend context replacement and all authentication,
membership, worker and tenant checks. Expired foreign contexts are collected with
`WITH candidates AS MATERIALIZED`, `LIMIT 100 FOR UPDATE SKIP LOCKED`, and an index
on `(established_at, backend_pid, xact_id)`. A locked expired row is left for a
later request. Materialization is required: a join rescan must not expand the
cleanup batch. No application data is deleted by this maintenance operation.

`tests/workspace/request-context-cleanup.postgres.test.ts` uses independent real
PostgreSQL sessions. It reproduces the old timeout against a locked expired row,
proves the repaired request succeeds while that row remains locked, verifies
bounded cleanup and preservation of fresh foreign contexts, and checks that
authentication and table permissions remain enforced. The existing identity-event
suite also passes against the migrated database.

Apply through the standard migration runner after backing up the database. The
change is additive and does not require API or worker image replacement. Existing
migration checksums and published API compatibility versions remain unchanged.

The backend runtime also separates its database deadlines: PostgreSQL cancels a
statement after 10 seconds; the client allows 15 seconds to receive the result;
connection acquisition has a 10-second bound. The former equal two-second
deadlines could make the client abandon a result before the server answered.
Remaining client timeouts are still uncertain, never proof that a write failed.

Transaction boundaries discard a connection after `Query read timeout` or a failed
rollback. Identity and attempt-credential reads also discard connections with
unknown query outcomes. An acknowledged server cancellation and successful
rollback can reuse the connection. This preserves transaction/role isolation
without adding automatic financial retries. Real PostgreSQL tests verify an
uncommitted mutation is absent on the replacement connection, roles reset, and
the next transaction succeeds. These are code changes; prompts are unchanged.
