# Claim invocation permissions v2

AgentDb's `POST /v1/worker/claims` response uses `agentdb.claim-resource.v2` and `release.claimPayloadVersion = 2`. The generated `ClaimResource` schema remains the complete wire contract. The adjacent [JSON fixture](claim-invocation-permissions-v2.json) shows the exact new fields and matching examples for Runtime R04 and SDK R04.SDK; `claimFragment` is intentionally a subset of a full claim.

`principalId` is the active installation's agent principal and equals `route.agentPrincipalId`. `effectiveCapabilities` is a required array of at most 128 distinct `{ "name": string, "scope": object }` entries and at most 32,768 serialized UTF-8 bytes. `scope` is exactly `{}` for unscoped/core authority or exactly `{ "moduleKey": "approved.module" }` for one module. Object and installation scopes do not become invocation grants. Entries are sorted by name and scope in AgentDb's response. An overlarge snapshot fails the claim; it is never truncated.

AgentDb reads live, unrevoked grants for the installation's principal and tenant when assembling each claim or same-worker replay. Module grants also require the module to be installed for the tenant and attached to the claimed installation. The attachment's pinned version remains valid when the tenant's latest installed version changes. Grant names are never flattened across modules. The worker's claim request cannot supply or override principal or capabilities.

For SDK/Runtime matching, a legacy requirement string matches only a grant with the same `name` and empty `scope`. A structured requirement `{ "name": "invoice.post", "scope": { "moduleKey": "invoice.core" } }` matches only the identical name and module key. A structured empty-scope requirement matches only an empty-scope grant. No missing scope, other module key, object key, or wildcard matches. The JSON fixture records concrete positive and negative cases.

This claim snapshot is a preflight input. It does not authorize an AgentDb effect: module and core commands recheck current canonical grants and attempt fencing when executed. A revoked grant can remain in an older claim and must not authorize a later effect.
