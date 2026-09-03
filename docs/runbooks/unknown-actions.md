# Unknown actions

Use this runbook when external actions remain in `unknown`, reconciliation is pending, or duplicate provider callbacks are suspected.

## Symptoms

- `action.unknown` or `action.reconciliation` metrics increase.
- Provider callbacks arrive after timeout or from stale attempts.
- Recovery freeze blocks unfreeze because uncertain actions remain.

## Immediate checks

1. Inspect structured logs for action dispatch, callback, timeout, and reconciliation operations.
2. Confirm provider registration covers the action family being invoked.
3. Review action state through authorized admin or API read paths without exporting provider secrets or payload bodies.
4. Check whether recovery mode is `freeze` and blocking new dispatch.

## Common causes

- Provider timeout after possible side effect.
- Duplicate or delayed provider callback.
- Unregistered provider adapter causing fail-closed dispatch.
- Restored backup leaving `dispatching` or `unknown` actions without reconciliation disposition.

## Recovery

1. Begin authorized reconciliation for each uncertain action through the documented command or API path.
2. Wait for `not_applied` proof before retrying non-idempotent actions.
3. Record compensation as a separate authorized action when business rules require it.
4. Confirm metrics return to baseline and freeze predicates pass if recovery mode is active.
5. Only then run the audited unfreeze flow documented in `docs/runbooks/backup-restore-freeze.md`.

Provider calls must never occur before committed action intent. Hidden reasoning, tokens, and artifact bodies must not appear in operator logs.
