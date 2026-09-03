# Stale attempts

Use this runbook when worker attempts exceed lease bounds, heartbeats stop, or fencing rejects mutations.

## Symptoms

- `attempt.stale` or `attempt.fencing_rejected` metrics increase.
- Workers receive authorization or fencing failures on heartbeat, park, complete, or fail paths.
- Runs remain in non-terminal states after worker restarts.

## Immediate checks

1. Review metrics and structured logs for attempt lifecycle operations.
2. Confirm worker credentials are current and not revoked.
3. Verify coordinator maintenance is reclaiming expired attempts.
4. Check whether duplicate coordinators or workers are competing for the same attempt.

## Common causes

- Worker crash or network partition after claim but before heartbeat.
- Clock skew or overly aggressive lease timeout configuration.
- Retry of a stale attempt after replacement work was created.
- Recovery freeze or maintenance lease preventing expected cleanup.

## Recovery

1. Identify affected run and attempt IDs through authorized admin queries only; do not include tenant or principal identifiers in shared logs.
2. Allow coordinator stale-attempt maintenance to fail or supersede expired attempts.
3. Ensure replacement work is created through database commands rather than direct queue mutation.
4. Confirm `attempt.stale` stops increasing and new claims succeed.
5. If fencing rejections continue, inspect for split-brain workers or restored backups with mismatched lease tokens.

Never complete or fail an attempt from an stale worker credential. Authorization and fencing remain authoritative.
