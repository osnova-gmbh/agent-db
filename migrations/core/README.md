# `migrations/core`

Forward-only core migration corpus governed by `docs/agentdb-build-spec.md`.

Filename grammar:

```text
NNNNNN__slug.sql
```

- `NNNNNN` is a unique positive six-digit slot (`000001` through `999999`).
  Gaps are reserved and valid; populated slots execute in ascending numeric order.
- `slug` is `[a-z][a-z0-9]*(?:_[a-z0-9]+)*`.
- Discovery normalizes UTF-8 BOM and CRLF/CR to LF only, then hashes SHA-256
  lowercase hex. No other bytes are trimmed.
- Only migration files and this README live here; discovery rejects any other
  file, so the slot registry is kept one level up.

M0 foundation objects:

- `schema_migrations` — runner ledger
- `component_versions`
- `idempotency_records`

M1 identity, objects, and events occupy slots `000008` through `000017`.
M2 publication, query, run, and worker claim occupy slots `000018` through `000031`.

## Slot registry

Slots are one sequence shared by all work. To keep parallel work from competing
for the next number, every piece of work reserves its own block in
[`../slots.json`](../slots.json) before it starts.

- A block is ten consecutive slots and belongs to one piece of work. Each entry
  records the first and last slot, the work, its owner and the reservation date.
  A smaller block needs a recorded `exception`; slot 229 is such a block, because
  it was assigned before the registry existed.
- Reserve with `node scripts/migration-slots.mjs reserve --work NAME --owner NAME`.
  The script appends the next free aligned block. Merge that one-line change to
  `main` before the work starts.
- `node scripts/migration-slots.mjs check` and
  `tests/workspace/migration-slots.unit.test.ts` fail on overlapping blocks and on
  any migration above `closedThrough` that lies outside every block.
- Inside a release, blocks land in any order and no migration is renumbered.
  Every database is built fresh or upgraded from the previous release, never from
  a commit in between. A long-lived development database that followed `main` is
  rebuilt.
- Cutting a release raises `closedThrough` to the release head, which closes every
  block below it. An empty slot in a closed block is never filled; work that
  missed the release reserves a new block.

The registry changes no runner rule. Populated slots still execute in ascending
numeric order, and the runner's prefix check still reports
`applied migration prefix diverged` when a database has applied a higher slot
than a newly added one. That is why a closed block's gaps stay empty.

## Module compatibility

A migration that changes an object listed in the module platform contract raises
the contract version in the same migration; see
[optional database modules](../../docs/db/optional-database-modules.md#module-platform-contract).
Any other migration needs no module release.

## v2 reconcile target (integration)

The reconciled corpus is exactly twelve files, under 8,000 lines in total:

`20261218000100` roles and GUC · `000200` identity, principals and grants ·
`000300` definitions, installations and pools · `000400` cases, tasks, runs and
waits · `000450` worker claim, park and delivery · `000500` processing, handoff and
holds · `000600` actions, artifacts and idempotency · `000700` budgets · `000800`
shared outbox · `000900` events, signals and evolution · `010000` module control
plane · `020000` governance (four planes).

- Every rewritten file starts with `SET LOCAL check_function_bodies = off;`.
- Every core function is defined once (`node scripts/core-function-inventory.mjs --scan`).
- Every `core.*` call in `packages/*/src` and `services/*/src` resolves to a function
  these files create; the same scan reports misses per caller file.
- Forbidden in SQL: `FOR SHARE`, `request_contexts`, `rl_signals`,
  `component_versions`, `pgboss.`, `queue_name`, `work_items`, `processing_items`.
- Upgrades from the numbered or post-baseline corpus are not supported.
