# Queue backlog

Use this runbook when semantic queue lag grows, claims stall, or outbox publication falls behind.

## Symptoms

- `queue.lag`, `outbox.backlog`, or `outbox.retries` metrics remain elevated.
- Workers stop making progress despite healthy heartbeats.
- `queue.dead` or `queue.redrive` counters increase.

## Immediate checks

1. Scrape Prometheus metrics from the metrics endpoint when enabled:

```text
curl -sS http://127.0.0.1:<metrics-port>/metrics
```

2. Confirm coordinator and worker processes are running and `/ready` is healthy.
3. Inspect structured logs for queue publish, claim, heartbeat, expiry, and redrive operations.
4. Check pg-boss connectivity from the queue pool without exposing queue credentials in tickets.

## Common causes

- Coordinator scheduler not running or exiting on lease loss.
- Worker pool under-provisioned for current submission rate.
- Poison messages causing repeated expiry and redrive loops.
- Recovery freeze blocking dispatch while backlog still accumulates upstream.
- Database or queue saturation during maintenance windows.

## Recovery

1. Identify whether lag is in outbox publication or downstream queue consumption.
2. Scale worker capacity or temporarily reduce ingress if safe for the tenant workload.
3. Allow coordinator reconciliation and redrive paths to converge duplicate or expired jobs.
4. Watch `queue.claim`, `queue.heartbeat`, and `queue.expiry` while backlog drains.
5. Escalate to stale-attempt or unknown-action runbooks if attempts remain pinned after lag clears.

Do not delete queue jobs manually unless reconciliation commands document the action and audit trail.
