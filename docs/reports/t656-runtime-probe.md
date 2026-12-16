# Actual PostgreSQL / production pg-boss adapter preflight

Decision cjzuvbqh; input head `cffe813279a40984ec30c919ed40dd1009d247e0`.
This is an executed real-server preflight, **not** a completed HTTP/mixed-queue
trial or proof of usable invoice recovery. Recovery remains unimplemented.

## Commands and actual result

The complete executable controller is retained in
[t656-runtime-probe-command.txt](t656-runtime-probe-command.txt). Run from this
checkout with `python /tmp/t656-runtime-probe.py` after copying that file there.
It invokes the managed Docker socket, starts a randomly named disposable server
from `agentdb-postgres:17` (image ID
`sha256:4ad81f72475d54834d03eb3e643dbc2dcf85bfbe543a5480aa1436facf774632`),
uses tmpfs database storage and a random loopback port, and generates a synthetic
password without logging it. No resident database/container is selected. Stock
PostgreSQL initialization creates the empty test database; no application or
pg-boss schema installer, migration, seed, role or grant command is invoked.
Client sessions use `PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=5000'`.

The Node probe imports the **compiled production** `createPgBossAdapters`, opens
a real TCP PostgreSQL connection, reads schema existence, then calls the real
transactional API queue's `start()`. It does not substitute a queue/SQL double.
[Full final output](t656-runtime-probe-output.txt):

```text
docker run exit 0
pg_isready exit 0 127.0.0.1:5432 - accepting connections
node probe exit 0
BEFORE {"version":"17.11 (Debian 17.11-1.pgdg13+2)","read_only":"on","core_schema":null,"queue_schema":null}
ADAPTER_START {"name":"Error","message":"pg-boss is not installed"}
AFTER {"version":"17.11 (Debian 17.11-1.pgdg13+2)","read_only":"on","core_schema":null,"queue_schema":null}
docker cleanup exit 0
```

Node exit 0 means the diagnostic captured the startup refusal and completed its
reads; **the adapter did not start**. No jobs were admitted/claimed/requeued and
no HTTP server was exercised. The final controller's stdout records successful
container removal (including anonymous volumes); tmpfs contents are discarded.
An initial attempt used socket `pg_isready`, which could observe PostgreSQL's
temporary init server; its Node connection terminated unexpectedly (exit 1),
and cleanup exited 0. Readiness was corrected to TCP before the recorded final
attempt. This was a readiness issue, not evidence about queue behavior.

## Concrete remaining boundary and bounded conclusions

The production adapter explicitly sets `migrate: false` and
`createSchema: false` ([adapter.ts:7-15](../../packages/queue-pgboss/src/internal/adapter.ts#L7)).
The observed refusal is consistent with those flags and missing `pgboss` schema.
The existing complete harness calls `runCoreMigrations(..., { mode: 'up' })`
and `installQueueSchema` ([query-wait-stack.helpers.ts:423,446](../../tests/workspace/query-wait-stack.helpers.ts#L423));
the latter sets `migrate: true`, `createSchema: true`
([install.ts:46-60](../../packages/queue-boundary/src/install.ts#L46)).
No authorized pre-migrated task-owned fixture was supplied. The migration
prohibition is preserved and its previously asked exception remains unanswered;
it is not repeated or assumed. Installing just vendor tables manually would
still evade that boundary and would not supply the application contract.

The full prepared three-job HTTP/PostgreSQL test remains **NOT RUN**. The four
heavy CI database/stack jobs remain skipped. This real preflight establishes the
actual startup blocker only: it does not demonstrate ordinary pg-boss ordering,
SQL requeue queue ownership, transactional/lease safety or safe eligible-item
selection. Those still rest on the precisely bounded source/doubled-test evidence
in the [requirement map](t656-original-requirements-evidence-map.md), with fixture
ordering proving only the fixture. The proposed hold authority remains an
unimplemented design, with neither approval nor live safety claimed. No product
code, prompt, schema, policy or permission changes were made for this probe.
Independent review was not performed; its provisioning prerequisite stays dropped.
Future resident use requires an authorized implemented control, actual installed-
stack acceptance and review, and resident ownership/reconciliation/accounting
checks. None is supplied by this diagnostic or by green non-database CI.
