# Release Security Notes

This document records explicit release security decisions, deferred migration
items, and defense-in-depth scope boundaries for `agent.db`.

## Deferred Core Migration Items (v0.2.2)

Schema version `20261223001300` (`20261223001300__module_event_protection_contract`)
remains pinned for v0.2.2 so existing release/claim compatibility surfaces and
generated artifacts stay stable. The following two database hardening items are
explicitly deferred to the next planned core migration cohort:

After v0.2.2 the schema head advanced to `20261231000100`
(`20261231000100__lease_sweep_busy_queue_row`), a durability fix to
`core.sweep_expired_leases` only. It does not address the two items below,
which remain deferred.

### M1 — `agentdb.scope = 'platform'` session GUC (`core.tenant_visible`)

- **Status:** Deferred to the next planned core migration cohort (schema stays
  pinned at `20261223001300`).
- **Context:** `core.tenant_visible(uuid)` honors the session-level PostgreSQL
  GUC `agentdb.scope = 'platform'` (used by operator/maintenance flows such as
  tenant purge).
- **Mitigation boundary:** Only database roles permitted to execute arbitrary
  SQL can execute `SET [LOCAL] agentdb.scope = 'platform'`. Runtime roles do not
  receive arbitrary SQL execution; `core.module_dispatch` restricts module
  runtime execution to approved first-party modules deployed through the
  verified module control plane.

### ADB-04 — `BEFORE TRUNCATE` triggers on `core.*` tables

- **Status:** Deferred to the next planned core migration cohort (schema stays
  pinned at `20261223001300`).
- **Context:** Packaged tenant event tables support `BEFORE TRUNCATE` triggers
  via `core.reject_immutable_mutation()` (`docs/module-event-protection.md`),
  while `core.*` tables do not yet carry `BEFORE TRUNCATE` triggers.
- **Mitigation boundary:** Runtime application and worker roles do not hold
  `TRUNCATE` privilege on `core.*` tables; any `TRUNCATE` attempt by a runtime
  role fails immediately with PostgreSQL SQLSTATE `42501` (`permission denied`).

## Static Hook-Gate Guardrail Boundary (L-a)

The compiled Python hook gate produced by `@agentdb/hook-compiler` performs
static path, SQL, and shell command scanning before tool invocation. Static
shell command scanning is a **defense-in-depth guardrail** against accidental
policy violations and common bypasses (path traversal, wrapper commands,
alternate IP encodings, archive/VCS writes, and unresolvable network tools). It
is **not** a substitute for OS, container, or network sandboxing against
arbitrary shell obfuscation (for example backslash-escaped binaries such as
`c\url`, command substitution such as `$(echo ...)`, or runtime variable
indirection). See [`packages/hook-compiler/README.md`](../packages/hook-compiler/README.md)
for details.
