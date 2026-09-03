# Incident recovery

Use this runbook when production or staging AgentDb is unavailable, diverged, or suspected corrupt.

## Triage order

1. Check API and coordinator `/health` and `/ready` probe endpoints.
2. Read structured JSON logs for `operation`, `outcome`, and correlation identifiers. Logs redact secrets, tokens, artifact bodies, and hidden reasoning by default.
3. Inspect Prometheus metrics when `AGENTDB_TELEMETRY_EXPORTER=prometheus`:
   - `api_errors`, `api_authorization_denied`
   - `outbox_backlog`, `outbox_retries`
   - `queue_lag`, `queue_dead`, `queue_redrive`
   - `action_unknown`, `action_reconciliation`
   - `artifact_failure`, `compatibility_component_drift`
4. Follow focused runbooks:
   - startup failure → `startup-failure.md`
   - migration drift → `migration-drift.md`
   - queue backlog → `queue-backlog.md`
   - stale attempts → `stale-attempts.md`
   - unknown actions → `unknown-actions.md`
   - artifact mismatch → `artifact-mismatch.md`
   - backup/restore → `backup-restore-freeze.md`

## Recovery freeze

When restore or corruption is suspected:

1. Set `AGENTDB_RECOVERY_MODE=freeze` and restart API and coordinator.
2. Confirm `/ready` reports `dispatchFrozen: true`.
3. Reconcile outbox, queue jobs, timers, attempts, and unknown actions.
4. Verify artifact hashes against object-store bytes.
5. Call `POST /v1/admin/recovery/unfreeze` with platform-admin authority only after predicates pass.

## Restore from backup

See `backup-restore-freeze.md`. Recovery validation requires an isolated empty target topology, commitment comparison, frozen startup, reconciliation, audited unfreeze, and post-unfreeze work.

## Escalation data to collect

- Release commit SHA and `docs/release-manifest.json` snapshot
- Probe `/version` component rows
- Gate report from `pnpm verify` (`.factory-tmp/gate-report.json`)
- Backup artifact: PostgreSQL dump path and S3-compatible object-store manifest (bucket keys with size and SHA-256)
- Whether disposable Docker resources remain (`agentdb.cleanup-permitted=true` labels)

## Limitations

- No automated PITR or multi-region failover in the first release.
- Coordinator duplication must be resolved through lease/fencing semantics; do not run multiple uncoordinated coordinator schedulers against one database.
