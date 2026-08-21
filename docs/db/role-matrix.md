# Slice A role matrix

Machine-readable source: `role-matrix.json`.

Exact ten names from `init-slice-a.md` § Normative role names, drawn from
`04-database-contracts-and-security.md` §2. Privilege text is only what those
sources state. No GRANT statements are invented here, including for
`agentdb_health`.

Forbidden planner aliases: `agentdb_deploy`, merged `agentdb_queue`.

| Name                        | Class      | Login      | Owns                | Process                    | Stated privileges                                      |
| --------------------------- | ---------- | ---------- | ------------------- | -------------------------- | ------------------------------------------------------ |
| `agentdb_owner`             | ownership  | NOLOGIN    | `core`              | none                       | owns `core`                                            |
| `agentdb_migrator`          | deployment | login      | —                   | none                       | may `SET ROLE agentdb_owner`                           |
| `agentdb_extension_owner`   | ownership  | NOLOGIN    | approved extensions | none                       | owns approved extensions                               |
| `agentdb_queue_owner`       | ownership  | NOLOGIN    | `pgboss`            | none                       | owns `pgboss`                                          |
| `agentdb_queue_migrator`    | deployment | login      | —                   | none                       | deployment-only pg-boss migrator                       |
| `agentdb_health`            | deployment | not stated | —                   | not provisioned here       | named for probes; no grants in this contract           |
| `agentdb_api`               | runtime    | login      | —                   | API core pool              | execute public core/module command and query functions |
| `agentdb_queue_api`         | runtime    | login      | —                   | API transport pool         | pg-boss fetch/touch/complete/fail                      |
| `agentdb_coordinator`       | runtime    | login      | —                   | coordinator core pool      | execute bounded maintenance functions                  |
| `agentdb_queue_coordinator` | runtime    | login      | —                   | coordinator transport pool | pg-boss send/schedule/maintenance                      |

Core roles cannot read or write `pgboss`. Queue roles cannot read or write
`core`. Proposal §2 also names `agentdb_module_migrator`, `agentdb_backup`,
and optional tenant readers; those are outside the Slice A exact-ten contract.
