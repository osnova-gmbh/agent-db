# Normative index

[`agentdb-build-spec.md`](agentdb-build-spec.md) is the active implementation
authority. It controls current scope and delivery order.

The byte-pinned
[`Specification 1.1`](normative/agent.db%20--%20full%20spec.md) is background
and adjudicates product meaning only where the active build specification is
silent. It does not add undeclared release scope. Its origin and checksum remain
recorded in [`normative-manifest.json`](normative-manifest.json).

The older Proposal 012 files, sprint plans, Factory instructions, and Slice A
documents are archived implementation and provenance inputs. Their historical
section maps remain useful, but they do not define current work.

The retired root `init-slice-a.md` instructions are preserved at
[source revision 1691d14a](https://github.com/osnova-gmbh/agent-db/blob/1691d14a5c1c8794ee454127956d93f5060a3a76/init-slice-a.md).
The historical citations below refer to that revision.

Current role and compatibility decisions come from the active build
specification, migrations, and release manifest. Historical role artifacts may
explain provenance but cannot override them.

## Source files

| In-repo path                                 | Origin                                                                          | Role                                    |
| -------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------- |
| `docs/agentdb-build-spec.md`                 | AgentDb release consolidation                                                   | Active implementation authority         |
| `docs/normative/agent.db -- full spec.md`    | `cogit-core/docs/proposals/012-agent-db/agent.db -- full spec.md` at `22f2d479` | Background and meaning adjudication     |
| `docs/normative-manifest.json`               | AgentDb synchronization record                                                  | Version, origin, and SHA-256 provenance |
| `docs/normative/012-agent-db.md`             | Superseded Proposal 012 root                                                    | Historical input                        |
| `docs/normative/012-agent-db/01-07*.md`      | Superseded split specification                                                  | Historical implementation input         |
| `docs/normative/agent-db-factory-slice-a.md` | Factory handoff                                                                 | Historical Slice A execution provenance |
| `init-slice-a.md`                            | Git history at `1691d14a`                                                       | Historical execution subset             |

## Slice A capabilities → sections

The citations below preserve the section map used while Slice A was built.
When a historical citation conflicts with the active build specification, the
active build specification wins.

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
