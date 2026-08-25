# Normative index

The sole semantic authority in this repository is the byte-pinned consolidated
specification:

- [`docs/normative/agent.db -- full spec.md`](normative/agent.db%20--%20full%20spec.md),
  version 1.1, consolidated 2026-08-25;
- origin:
  `cogit-core/docs/proposals/012-agent-db/agent.db -- full spec.md`;
- provenance and checksum: [`docs/normative-manifest.json`](normative-manifest.json).

The older Proposal 012 root and split documents are historical implementation
inputs. Their sections remain useful for tracing the already-built Slice A
bootstrap, but they do not define current semantics.

Old Factory sprint plans that invent `agentdb_deploy` or a merged
`agentdb_queue` are superseded. Use `docs/db/role-matrix.json` and
`init-slice-a.md` § Normative role names.

## Source files

| In-repo path                                 | Origin                                                                          | Authority                               |
| -------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------- |
| `docs/normative/agent.db -- full spec.md`    | `cogit-core/docs/proposals/012-agent-db/agent.db -- full spec.md` at `22f2d479` | Sole semantic authority                 |
| `docs/normative-manifest.json`               | AgentDb synchronization record                                                  | Version, origin, and SHA-256            |
| `docs/normative/012-agent-db.md`             | Superseded Proposal 012 root                                                    | Historical input                        |
| `docs/normative/012-agent-db/01-07*.md`      | Superseded split specification                                                  | Historical implementation input         |
| `docs/normative/agent-db-factory-slice-a.md` | Factory handoff                                                                 | Historical Slice A execution provenance |
| `init-slice-a.md`                            | Repository root                                                                 | Locked Stage 0 implementation subset    |

## Slice A capabilities → sections

The citations below preserve the section map used while Slice A was built.
When a historical citation conflicts with the consolidated specification, the
consolidated specification wins and release is blocked until the implementation
contract is reconciled.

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
