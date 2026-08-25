# AgentDb Sprint 001 executable ticket registry

**Total task files:** 908
**Optional task files:** 20

This registry is the executable expansion of [`../../001-agent-db-canonical-implementation.md`](../../001-agent-db-canonical-implementation.md). The overview keeps roadmap ordering; the linked files contain the context, implementation steps, tests, acceptance criteria, non-goals, parallelization rules, and handoff required for a basic coding agent.

**Mandatory before every ticket:** read the [AgentDb package architecture contract](../architecture-boundaries.md). Every implementation must stay within the named owning boundary, use only declared public contracts/ports, and preserve the allowed dependency direction.

## Phase counts

| Phase | Name                                | Tickets | Index                           |
| ----- | ----------------------------------- | ------: | ------------------------------- |
| A     | Executable foundation               |     200 | [Open phase](phase-a/README.md) |
| B     | Cases and shared work               |     183 | [Open phase](phase-b/README.md) |
| C     | Long-running coordination           |     103 | [Open phase](phase-c/README.md) |
| D     | Safe effects, context, and evidence |     147 | [Open phase](phase-d/README.md) |
| E     | Domain platform                     |      91 | [Open phase](phase-e/README.md) |
| F     | Governed evolution                  |      57 | [Open phase](phase-f/README.md) |
| G     | Hosted migration and hardening      |     127 | [Open phase](phase-g/README.md) |

## Ticket-kind counts

| Kind                         | Count |
| ---------------------------- | ----: |
| `acceptance-test`            |    95 |
| `adapter`                    |     6 |
| `api-resource`               |    21 |
| `architecture-test`          |    19 |
| `architecture-verification`  |    21 |
| `command-leaf`               |   110 |
| `contract`                   |     6 |
| `coordination`               |    32 |
| `decision`                   |     1 |
| `gate`                       |     9 |
| `implementation`             |   204 |
| `integration`                |   163 |
| `module`                     |     9 |
| `nonfunctional-verification` |    12 |
| `operations`                 |     6 |
| `requirement-verification`   |    48 |
| `schema`                     |     4 |
| `schema-leaf`                |   123 |
| `spike`                      |     8 |
| `test`                       |     8 |
| `verification`               |     3 |

## Execution rules

1. Assign leaf tickets for implementation or focused verification; do not assign an `integration` or `coordination` parent as duplicate work.
2. Complete listed dependencies before starting; optional tickets become dependencies only when their capability/profile is explicitly selected.
3. Parallelize tickets that do not edit the same migration, generated-contract source, state-machine file, or golden fixture.
4. Treat `integration`/`coordination` parents as composition or evidence aggregation; their linked leaf tickets own individual artifacts.
5. If a ticket is still too large for one agent, split it into child files before implementation and link them from the parent.
6. Reject cross-package deep imports, duplicated lifecycle rules, infrastructure/vendor types in public contracts, and direct adapter dependencies from application code.
