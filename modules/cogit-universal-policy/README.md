# Universal policy contract v1

`cogit.universal-policy` version `1.0.0` exposes the `universal-policy.v1`
complete-set preflight through the normal immutable module registry. It requires
schema 211 or later. Older Runtime policy artifacts remain byte-for-byte intact.

The host selects every platform, organization, stable-agent and verified-user
requirement. Module callers supply only an existing authoritative action ID;
they cannot select policy references, delegate a user or submit their own verdict.
This module does not publish or bind business policies on installation.

The database checks the current set again at the actual action-approval
and provider-dispatch transitions. A preflight response grants no effect authority.
Named trusted services must provision canonical business targets and classifier
evidence using separately granted credentials. No domain-specific identity recipe,
threshold, business rule or classifier instruction is installed here.

The HTTP/SDK v1 wire contract accepts up to 1024 policy requirements. The current
module cohort has an operational capacity of 1000 because the existing module
registry caps assertion arrays at 1000. A module invocation above that capacity
fails closed; it never truncates the policy set or treats partial coverage as
permission. Raising this cohort capacity requires a separately versioned module
registry change.

Review `deadlineSeconds` is an explicit response deadline measured from action
creation, bounded by the existing canonical human-review service to 30 days. It
does not impose an implicit clearance lifetime: a timely accepted review remains
usable only while its exact facts, complete policy set and reviewer authority
remain valid. Evidence freshness is configured separately.

Authenticated preflight decisions are persisted in
`core.universal_policy_decisions`. A denied atomic approval or dispatch raises
`policy_denied`; that transaction rolls back its attempted decision record along
with the protected effect. Independent API/queue request audit and error reporting
are a separate boundary. The decision table alone is not a complete record of raw
attempts to bypass the gate. No autonomous SQL transaction is used for auditing.

Self-delegation requires current `run.grant` control over the execution's canonical
run; sharing a tenant or naming one's own user identity does not grant control.
Explicit organization-administrator delegation for scheduled work remains a
separate path. Direct agent embedding without an execution must resolve exactly
one active installation; ambiguous definitions are rejected. Principal-scoped
registration locks preserve that identity check during concurrent installation.

## Frozen legacy artifact

The immutable 1.0.0 `action.evaluate` output schema constrains `subject.action`
to the single historical value `invoice.approve`. That enum is a frozen legacy
artifact, not a policy assumption: this module contains no policy SQL keyed on
it, and no invoice-specific enforcement point. Domain-agnostic enforcement
belongs to the generic governance lifecycle (`pre-agent`, `post-agent`,
`pre-llm`, `post-llm`, `pre-tool`, `post-tool`), shadow `signal` effects and
`is_wall` immunity, tested in `tests/workspace/modules-generic-policy.postgres.test.ts`.
Retiring the enum requires a new module version and is outside this artifact.
