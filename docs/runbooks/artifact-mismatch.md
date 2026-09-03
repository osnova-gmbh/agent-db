# Artifact mismatch

Use this runbook when artifact hash verification fails, upload finalize conflicts, or restored object-store content disagrees with database commitments.

## Symptoms

- `artifact.failure` metric increases with `reason=hash`, `lease`, `access`, or `store`.
- Context compilation fails after artifact read.
- Restore or retention cleanup reports byte mismatch for a live handle.

## Immediate checks

1. Review structured logs for artifact allocate, upload, finalize, read, verify, and delete operations.
2. Compare committed SHA-256 digests in database metadata against object-store bytes using authorized tooling.
3. Confirm upload leases have not expired or been replaced by fenced cleanup.
4. Inspect metrics for correlated `context.failure` events.

## Common causes

- Partial upload or truncated object-store write.
- Finalize under an expired or superseded lease.
- Cross-tenant or unauthorized read attempt logged as access failure.
- Restore replay that omitted object-store content or pointed at the wrong bucket prefix.
- Retention cleanup racing a replacement upload without fencing.

## Recovery

1. Stop finalize and delete operations for the affected handle until ownership is confirmed.
2. Re-read object-store bytes and recompute SHA-256 outside request logs.
3. If bytes cannot be recovered, mark the artifact unavailable through authorized commands and create a replacement upload under a new lease.
4. Re-run context compilation only after hash verification succeeds.
5. During restore drills, reject promotion when any live handle mismatches; follow `docs/runbooks/backup-restore-freeze.md`.

Never paste artifact bodies, encryption keys, or presigned URLs into tickets. Use handle identifiers and redacted diagnostics only.
