# AgentDb Sprint 001 executable ticket registry

**Total task files:** 1055
**Mandatory task files:** 927
**Optional task files:** 128

This registry is the executable expansion of [`../001-agent-db-canonical-implementation.md`](../001-agent-db-canonical-implementation.md). The overview keeps roadmap ordering; the linked files contain the context, implementation steps, tests, acceptance criteria, non-goals, parallelization rules, and handoff required for a basic coding agent.

**Mandatory before every ticket:** read the [AgentDb package architecture contract](../architecture-boundaries.md). Every implementation must stay within the named owning boundary, use only declared public contracts/ports, and preserve the allowed dependency direction.

## Phase counts

| Phase | Name                                | Tickets | Index                           |
| ----- | ----------------------------------- | ------: | ------------------------------- |
| A     | Executable foundation               |     204 | [Open phase](phase-a/README.md) |
| B     | Cases and shared work               |     183 | [Open phase](phase-b/README.md) |
| C     | Long-running coordination           |     199 | [Open phase](phase-c/README.md) |
| D     | Safe effects, context, and evidence |     154 | [Open phase](phase-d/README.md) |
| E     | Domain platform                     |      92 | [Open phase](phase-e/README.md) |
| F     | Governed evolution                  |      63 | [Open phase](phase-f/README.md) |
| G     | Hosted migration and hardening      |     160 | [Open phase](phase-g/README.md) |

## Ticket-kind counts

| Kind                     | Count |
| ------------------------ | ----: |
| `acceptance-test`        |    81 |
| `adapter`                |    15 |
| `api-leaf`               |    17 |
| `api-resource`           |    19 |
| `command-leaf`           |   105 |
| `contract`               |     6 |
| `coordination`           |    21 |
| `decision`               |     1 |
| `executable-trace`       |   165 |
| `gate`                   |    10 |
| `implementation`         |   270 |
| `implementation-test`    |    11 |
| `integration`            |   154 |
| `module`                 |     9 |
| `operations`             |     6 |
| `schema`                 |     7 |
| `schema-leaf`            |   129 |
| `spike`                  |     8 |
| `test`                   |     9 |
| `traceability`           |     1 |
| `verification`           |     5 |
| `verification-aggregate` |     6 |

## Execution rules

1. Assign leaf tickets for implementation or focused verification; do not assign an `integration` or `coordination` parent as duplicate work.
2. Complete listed dependencies before starting; optional tickets become dependencies only when their capability/profile is explicitly selected.
3. Parallelize tickets that do not edit the same migration, generated-contract source, state-machine file, or golden fixture.
4. Treat `integration`/`coordination` parents as composition or evidence aggregation; their linked leaf tickets own individual artifacts.
5. If a ticket is still too large for one agent, split it into child files before implementation and link them from the parent.
6. Reject cross-package deep imports, duplicated lifecycle rules, infrastructure/vendor types in public contracts, and direct adapter dependencies from application code.
