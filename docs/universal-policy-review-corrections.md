# Universal policy review corrections

These are database code and regression-test changes. Production prompts,
classifier criteria and live invoice policies are unchanged. Installation retains
the module's existing promise: “This module does not publish or bind business
policies on installation.” See [the module contract](../modules/cogit-universal-policy/README.md).

## Authority at the protected transition

Forward migration [212](../migrations/core/000212__policy_authority_deadlines_and_retry_wakes.sql)
keeps principal, membership and capability rows locked and bounds a successful
decision by every required authority deadline. This includes the authenticated
approver, logical installed agent, represented user and delegation, trusted
target producer, semantic evidence producer and accepted reviewer. The final
check runs after reservation and requirement contention: “Every authority has to
cover the final transition, not just the instant when its own requirement was
evaluated.” Public receipt expiry stays finite or null.

A verified active logical-agent installation remains valid when no tenant
membership history was ever provisioned. Explicit expired, future or revoked
membership history still prevents that fallback. Ordinary worker identities do
not gain tenant membership or approval capability from this rule.

An authoritative `not_applied` reconciliation now rechecks parked continuations
when the action becomes `retry_authorized`. Existing unknown-operation holds,
attempt fences and single-successor checks still decide whether continuation is
possible; a wake does not itself authorize an effect.

## Reviews after managed processing pauses

Forward migration [213](../migrations/core/000213__managed_policy_review_continuation.sql)
allows the designated reviewer to use the existing immutable action-review
receipt when the canonical proposing processing item has paused for exactly that
action and its original work has settled. Its comment states the boundary:
“neither resurrect its execution nor turn a receipt into effect authority.”
The action, execution, attempt, work, processing item and run must agree. Active
successors and unrelated, ignored, rejected or uncertain holds are excluded.

A timely accepted receipt remains tied to the exact facts, complete policy set
and designated reviewer. Current membership and capability are checked after
evaluation locks. A fresh accepted receipt creates one versioned review delivery
through the existing transactional queue path. The sole recoverable delivery
hold is `approval_delivery_exhausted`; replay does not enqueue again. Approval
and dispatch still evaluate the current complete policy set. Only the existing
terminal action wake resumes processing.

## Compatibility and evidence

The new immutable invoice module 1.1.2 and evaluation module 1.2.2 certify
physical head 213 while retaining the exact released 1.1.1 and 1.2.1 bundles at
their original head-200 ceiling. Their SQL, resources, exports and existing
policy rules are unchanged. Historical invoice object adoption recognizes only
the reviewed 1.1.2 manifest digest
`d2631c1e7b7839dde70baf3abd7ec98f920103df271f3d28ed717b408efac65f`.
The existing resource, contract and historical-seed checks remain mandatory;
unknown versions and altered manifests still fail fresh adoption.

An isolated compatibility test upgrades the exact released bundles from a real
head-200 database to 213. It also checks fresh installation, replay, old-bound
rejection, narrow evaluation-maintenance approval and an authorized read-only
queue query. Historical test support admits only a fresh UUID project with its
own database and free port; shared governance fixtures retain their restrictions.

The physical migration head is 213. The public wire surface remains
`000211__universal_policy_release`; OpenAPI, generated clients, SDK and the
immutable `cogit.universal-policy` 1.0.0 artifact are unchanged. Published core
migrations through 211 remain unchanged.

Regressions cover real PostgreSQL and HTTP boundaries in
`universal-policy-freshness.postgres.test.ts`,
`universal-policy-identity.postgres.test.ts`,
`wait-requirement-authority.postgres.test.ts`,
`universal-policy-late.postgres.test.ts` and
`universal-policy-late-rejections.postgres.test.ts` under `tests/workspace`.
They include lock-delayed permission expiry and revocation, normal installations
without membership workarounds, reconciliation wakes, delayed and exhausted
reviews, immutable replay and final protected transitions. Synthetic fixtures use
local fake providers; they do not activate business policies in a deployment.
