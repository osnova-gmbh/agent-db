# Repair a legacy tenant module before upgrading

A tenant module installed by `agentdb_owner` can fail its first upgrade under
`agentdb_migration_executor` with SQLSTATE `42501` and “must be owner of table”.
New installations already use the restricted executor. Leave the normal apply
endpoint and its role grants unchanged.

## Before running the repair

1. Pause writes and installations for the tenant. Take a PostgreSQL backup **with
   ownership and ACLs** and verify a restore with the same roles. A dump made
   with `--no-owner` cannot reconstruct tenant object owners by itself.
2. As the operator, check the installed version, schema, status and
   `artifact_sha256` in `core.tenant_module_installations` against the archived
   SQL for that version. Verify the SHA-256 of the exact UTF-8 bytes.
3. Review the original install and all subsequent migrations against the live
   catalog. Legacy receipts do not list objects. Include only proven module
   objects, using unqualified names. Never take the list from a tenant request,
   infer it from ownership alone, or submit the new upgrade SQL to this script.

For example, save this inventory as `reviewed.json` with the actual installation
values and reviewed names.

```json
{
  "tenant_id": "00000000-0000-4000-8000-000000000001",
  "module_key": "acme.notes",
  "version": "1.0.0",
  "artifact_sha256": "<installed 64-character lowercase SHA-256>",
  "tables": ["notes"],
  "functions": ["note_count"]
}
```

## Apply and verify

Use a fresh `agentdb_migrator` connection to the affected database, with the
usual libpq connection settings. From the repository root run

```sh
psql -X -U agentdb_migrator -v manifest="$(cat reviewed.json)" -f scripts/repair-tenant-module-ownership.sql
```

The transaction locks installation and apply operations, checks the active
tenant-provisioner receipt, and temporarily grants schema CREATE. Only ordinary
forced-RLS tables without inheritance and unambiguous invoker functions qualify.
PostgreSQL transfers indexes and owned serial and identity sequences with their
table. Leave standalone sequences out. The script refuses tenants with approved
package installation or migration history, even if the package is inactive.
For mixed schemas, unsupported objects or uncertain provenance, stop and obtain
an object-specific migration review. Never transfer an entire schema.

Any error rolls the transaction back when psql exits. Correct the inventory and
retry against the same receipt. After commit, check owners with `\dt+` and
`\df+` in the tenant schema, confirm the executor has no persistent schema
CREATE grant, then retry the normal module upgrade. Verify the new version and
revision and resume writes. A successful upgrade invalidates the old inventory.
For rollback after commit, keep traffic paused and restore the verified backup.
