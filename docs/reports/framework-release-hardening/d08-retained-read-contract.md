# D08: retained read contract for package evolution

AgentDb can serve old objects after a package upgrade through the existing
`/v1/data/{resourceKey}` list and get routes. The upgraded package must publish
an explicit resource alias for the old object type. No generic data migration or
automatic alias is involved.

## Package convention

1. Keep the old `moduleKey`, `objectType`, `objectTypeVersion`, `fields`, and
   storage commitment unchanged. In the new manifest, retain the old resource
   key, its get/list exports and their declared contracts. The old resource may
   omit `create` and actions, making the alias read-only.
2. Preserve the SQL definitions of old package functions. The installer rejects
   an upgrade that replaces an existing function, and an already applied package
   migration must keep its exact bytes and checksum.
3. Give an incompatible successor shape a new object type key and resource key.
   A newly created object gets its own identity; the historical object's type,
   version, and ID stay unchanged. If a product needs a successor link, publish
   that relation explicitly through the existing object relationship contract.
4. Package list SQL must isolate object types. Separate per-type domain tables
   or an explicit type/version filter on shared storage both work. The platform
   facade checks type/version for get and action; it does not filter list results
   by object type on behalf of package SQL.
5. Omitting an alias from a later approved package retires its HTTP resource.
   Historical object rows remain intact, but get/list through the retired key
   return `not_found`. Tenant routing and capability checks still apply to every
   retained export.

## AgentDb proof and Template handoff

The real PostgreSQL/HTTP fixture in
[`module-installation.postgres.test.ts`](../../../tests/workspace/module-installation.postgres.test.ts)
creates a v1 object through the resource route, installs v2 with a read-only v1
alias plus a new shape in a separate type/table, and reads both by their declared
routes. It creates the successor with the same natural key, checks distinct IDs
and the unchanged v1 identity, verifies separate list results and cross-tenant
denial, rejects a rewrite of a retained v1 function without changing the active
package, then installs v3 and confirms the old resource key is retired.

`cogit-agent-template` D08.TEMPLATE should now supply an independent approved
package evolution fixture following this convention. Its fixture must identify
the old and new manifest/export/type commitments, exercise both declared read
routes against real objects, and return the result to AgentDb. That independent
consumer proof is required before the whole D08 card can be closed. AgentDb's
fixture shows no missing platform lookup behavior at present.
