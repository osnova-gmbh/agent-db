# Packaged append-only event tables

An approved format-2 module can opt a table into truncation rejection in a normal,
additive, hashed migration:

```sql
CREATE TRIGGER events_no_truncate
BEFORE TRUNCATE ON {{tenantSchema}}.events
FOR EACH STATEMENT EXECUTE FUNCTION core.reject_immutable_mutation();
```

Use a new migration ID and include its exact SHA-256 in `manifest.migrations`.
For an upgrade, retain the previous migration IDs, hashes and order, increase the
module version, and declare the installed version in `upgradeFrom`. Approve the
new artifact digest and use the normal `scripts/module-deploy.mjs` plan/apply
workflow. A fresh install applies the complete prefix; an upgrade applies only
the new suffix. Declare `platform: { "contract": { "major": 2, "minor": 1 } }` in the manifest.
Platform contract 2.1 adds `core.reject_immutable_mutation()` to the current ABI;
previously published contract digests are unchanged. Apply the corresponding
core migration before deploying. The deployment executable and module-kit build
must include this change.

This exception accepts only a whole `CREATE TRIGGER` statement with unquoted
identifiers, `BEFORE TRUNCATE`, `FOR EACH STATEMENT`, the literal
`{{tenantSchema}}` target qualifier, and the zero-argument platform function
shown above. Use identifiers of at most 63 ASCII characters, such as `events_no_truncate` and `events`.
Other schemas, functions, arguments, trigger variants and actual `TRUNCATE`
commands remain subject to the existing restrictions. It introduces no SQL body
or maintenance approval option. Existing row-level UPDATE/DELETE guards remain
necessary for append-only behavior; this statement adds truncation protection.

The target must be an existing module table in the deployment's tenant schema.
The normal post-migration catalog validation still requires table ownership by
`agentdb_owner`, forced tenant RLS, a tenant-first primary key, a tenant foreign
key, and no direct worker write grants. The schema is shared by approved modules
for that tenant; this is the existing approved first-party artifact trust boundary,
not per-module database ownership or a sandbox for hostile SQL.

With the trigger enabled, an ordinary owner `TRUNCATE` fails with SQLSTATE
`55000` and workers remain denied by privileges (`42501`). RLS alone does not
protect against TRUNCATE. INSERT and permitted changes to other tables continue
to work. The table owner can deliberately disable/drop its trigger or drop the
table; a superuser can do these things and bypass ordinary controls. This guard
prevents accidental truncation with the trigger enabled, not a malicious owner
or administrator. A superuser still fires an enabled trigger by default but can
bypass it with `session_replication_role=replica`. Tenant offboarding continues through the supported purge path.

The schema-surface advance and regenerated release/client artifacts ship together.
Existing format-2 packages declaring module platform contract 2.0 remain accepted
by the additive 2.1 publication; their migration prefixes, artifact approvals and
export signatures do not change. Generated HTTP operations and client methods
are unchanged; only the advertised schema-surface literals and associated hashes
advance. Release/claim compatibility still requires a matching release cohort;
this does not make old and new exact schema-surface claims interchangeable.
