# Migration drift

Use this runbook when applied migration checksums, schema head, or component versions disagree with the release manifest.

For a legacy tenant upgrade that reports `42501` and “must be owner of table”, follow the [tenant module ownership repair](tenant-module-ownership.md).

## Symptoms

- `compatibility.migration_drift` or `compatibility.component_drift` metrics increase.
- Readiness reports incompatible database or component versions.
- Migration runner errors during deploy or verify.

## Immediate checks

1. Compare the live migration head with the repository manifest:

```text
pnpm verify
```

2. Inspect migration checksum validation output from the migrator or verifier paths. Error text is redacted; use migration IDs and checksum mismatches, not SQL parameters or credentials.

3. Query component versions through the version probe or database catalog when a process is running:

```text
curl -sS http://127.0.0.1:<probe-port>/version
```

4. Review structured logs for operations such as `verifyCompatibility` or `applyMigration` with `outcome=failure`.

## Common causes

- A host was upgraded without running the one-shot migrator.
- Manual DDL or protected-table DML outside approved migration paths.
- Partial deploy where API/coordinator images moved ahead of database head.
- Restored backup from an older release without replaying forward migrations.

## Recovery

1. Stop API and coordinator traffic to the affected environment.
2. Run forward migrations only through the approved migrator role and command path.
3. Re-run repository verification:

```text
pnpm verify:pristine
```

4. Confirm drift metrics return to zero and readiness passes all compatibility checks.
5. Resume traffic only after component versions match the six-surface release manifest.

Never edit applied migration files in place. Forward fixes require a new migration revision.
