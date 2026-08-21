# Normative index (Slice A)

In-repo copies under `docs/normative/` are the same bytes as the cogit-core
paths listed in the README. The cogit-core originals remain authoritative.

Old Factory sprint plans that invent `agentdb_deploy` or a merged
`agentdb_queue` are superseded. Use `docs/db/role-matrix.json` and
`init-slice-a.md` § Normative role names.

## Source files

| In-repo copy                                                            | External path                                                           | What it is                      |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------- |
| `docs/normative/012-agent-db.md`                                        | `docs/proposals/012-agent-db.md`                                        | Proposal root                   |
| `docs/normative/012-agent-db/01-research-and-current-state.md`          | `docs/proposals/012-agent-db/01-research-and-current-state.md`          | Research                        |
| `docs/normative/012-agent-db/02-architecture.md`                        | `docs/proposals/012-agent-db/02-architecture.md`                        | Architecture                    |
| `docs/normative/012-agent-db/03-schema.md`                              | `docs/proposals/012-agent-db/03-schema.md`                              | Schema                          |
| `docs/normative/012-agent-db/04-database-contracts-and-security.md`     | `docs/proposals/012-agent-db/04-database-contracts-and-security.md`     | Roles, RLS, functions           |
| `docs/normative/012-agent-db/05-coordination-and-long-running-cases.md` | `docs/proposals/012-agent-db/05-coordination-and-long-running-cases.md` | Coordination                    |
| `docs/normative/012-agent-db/06-compatibility-and-migration.md`         | `docs/proposals/012-agent-db/06-compatibility-and-migration.md`         | Compatibility                   |
| `docs/normative/012-agent-db/07-packaging-and-roadmap.md`               | `docs/proposals/012-agent-db/07-packaging-and-roadmap.md`               | Packaging and slices            |
| `docs/normative/agent-db-factory-slice-a.md`                            | Factory runbook (copied)                                                | Slice A execution + eight gates |
| `init-slice-a.md`                                                       | repository root                                                         | Locked Slice A contract         |

## Slice A capabilities → sections

| Capability                                                   | Cite                                                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Repository and contract slice                                | `07-packaging-and-roadmap.md` §12 `A — Repository and contract`                            |
| PostgreSQL 17 / local Compose                                | `07-packaging-and-roadmap.md` §4; `agent-db-factory-slice-a.md` / `init-slice-a.md` gate 1 |
| Immutable migrations / checksum                              | `06-compatibility-and-migration.md`; `init-slice-a.md` gates 2–3                           |
| Exact ten roles / dual pools                                 | `04-database-contracts-and-security.md` §2; `init-slice-a.md` § Normative role names       |
| Core bootstrap / no `cogit_rt_*` / no permanent `cogit_saas` | `03-schema.md`; `012-agent-db.md`; locked decisions in README                              |
| pg-boss is transport                                         | `04-database-contracts-and-security.md` §10; `02-architecture.md`                          |
| API / coordinator shells, dual credentials                   | `07-packaging-and-roadmap.md` §3 and §7; `init-slice-a.md` gate 5                          |
| Probes / release manifest / OpenAPI skeleton                 | `07-packaging-and-roadmap.md` §7–8; `init-slice-a.md` gate 8                               |
| Agents get API credentials, not PostgreSQL credentials       | `04-database-contracts-and-security.md` §1–2                                               |

## Eight Slice A gates → sections

| #   | Gate                                                                          | Cite                                                           |
| --- | ----------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1   | Fresh Compose installation migrates and becomes ready                         | `init-slice-a.md` § Required Slice A gate; `07` §12 A; `07` §4 |
| 2   | Running migrations twice is safe                                              | `init-slice-a.md` gate 2; `06-compatibility-and-migration.md`  |
| 3   | Tampering with an applied migration checksum fails                            | `init-slice-a.md` gate 3; `06-compatibility-and-migration.md`  |
| 4   | Role/grant snapshot: API/coordinator are not owners, superusers, or BYPASSRLS | `init-slice-a.md` gate 4; `04` §13 items 1 and 14              |
| 5   | API and coordinator start with separate core/queue credentials                | `init-slice-a.md` gate 5; `04` §2.3                            |
| 6   | Queue credentials cannot read core; core credentials cannot read pgboss       | `init-slice-a.md` gate 6; `04` §2.3 and §13 item 14            |
| 7   | `public` is not writable by PUBLIC                                            | `init-slice-a.md` gate 7; `04` §3                              |
| 8   | Release manifest reports core/API/Postgres/pg-boss independently              | `init-slice-a.md` gate 8; `07` §8                              |

## Role contract artifacts

- `docs/db/role-matrix.json` — exact ten-role set
- `docs/db/role-matrix.md` — readable companion
- `docs/db/role-provisioning.md` — idempotent provisioning + real PG17 verification
- `scripts/check-role-contract.mjs` — parser + alias scanner
