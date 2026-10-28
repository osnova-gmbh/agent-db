# Canonical capability administration

## Effect-specific issuance completion

The local completion candidate adds **code and generated API contracts** for
existing object and installation-settings effects. It adds no skill prompts in
AgentDb. Apply append-only migration `000215__effect_capability_issuance.sql`
after canonical 214 through the owning migrator; published migrations remain
immutable. Source publication and deployment are separate receipts.

Issuance accepts `agent.settings.read` / `agent.settings.write` with exactly
`{installationId}`, and `object.read` / `object.events.read` with `objectId` and
optional `purpose`, `maxClassification`, `validFrom`, `validUntil`. Objects must
be tenant-owned artifacts, context items or context manifests with their typed
resource present. Case/task participation and run/execution access retain their
separate contracts. Timestamp inputs normalize to UTC milliseconds; invalid,
unknown or mixed shapes fail closed. Capability and shape are checked together
in the API and database.

The request's top-level `installationId` selects the grantee principal; the
scope's `installationId` identifies the settings resource. They may differ.
Migration 215 states: "Preserve core/module validation and the published
invocation claim contract." Object/settings grants remain excluded from claim
`effectiveCapabilities`. Grant, audit, outbox and idempotency changes retain the
existing atomic transaction and versioned revocation behavior.

Worker wire schema `000211__universal_policy_release`, SDK surface `1/0.1.11`
and Python client 0.2.13 remain selected. The new physical migration and generated
OpenAPI digest are recorded independently in `docs/release-manifest.json` and
the migrated database. This section describes the candidate; it is not evidence
of a real-provider deployment.

This is an **AgentDb code and API contract change**. It adds no AI prompts and
does not create a second permission store. CLI 0.1.2 calls these endpoints:

| Method | Resource                                                             | Result                                                      |
| ------ | -------------------------------------------------------------------- | ----------------------------------------------------------- |
| GET    | `/v1/admin/tenants/{tenantId}/capability-grants?limit=50&after=UUID` | `{items, nextCursor}`; maximum 100, including revoked rows  |
| POST   | `/v1/admin/tenants/{tenantId}/capability-grants`                     | Persisted grant; `Idempotency-Key` required                 |
| POST   | `/v1/admin/tenants/{tenantId}/capability-grants/{grantId}/revoke`    | Persisted revoked grant; key and `expectedVersion` required |

Deploy canonical migrations 214 and 215 with the owning AgentDb migrator,
rebuild the API and deploy its regenerated contract cohort.
The CLI fails against a server that has not installed this API; it does not
substitute local grants. Production bearer authentication uses the existing
AgentDb authentication composition and a current platform administrator.

## Stored authority and boundaries

The create body contains `capability`, `scope`, and exactly one of `principalId`
or `installationId`. Core scope `{}` and exact module scope
`{"moduleKey":"approved.module"}` retain their existing validation. Migration
215 additionally issues the bounded object and settings shapes described above.
Other historical scope objects remain listable and revocable; arbitrary JSON
issuance is rejected. Read response schemas retain object scope data rather
than converting an existing scope into a core grant.

An installation target resolves its current active `agent_principal_id`; the
returned `principalId` identifies the actual stored authority. If multiple
active installations in that tenant share this principal, create rejects the
installation target. An operator must explicitly name the shared principal.
Future installations deliberately using that same principal share its existing
core authority. No installation-only ACL is fabricated.

`core.require_grant_admin` checks `core.require_scope('platform')` and an active
`platform_admin` principal. Target tenant, principal, membership/installation and
approved module/export attachments are checked in the database. Tenant, actor
and target rows are locked where appropriate. Equivalent concurrent grants
serialize, and revoke uses a row lock plus the current version.

The grant, tenant audit event, outbox message and idempotent result commit in one
transaction. Replaying an old create result after revocation cannot revive the
row. SQL states `"shared principal requires explicit principal target"` and
`"equivalent grant active"` explain the corresponding rejected operations.
Existing fresh invocation and module-effect checks read `revoked_at` directly;
no caller-supplied claim replaces these checks.

## Verification commands

```text
pnpm build
pnpm exec vitest run --project unit tests/workspace/capability-administration.unit.test.ts
pnpm exec vitest run --project postgres tests/workspace/capability-administration.postgres.test.ts
node scripts/check-generated-contracts.mjs
```

The PostgreSQL suite creates a new isolated Compose project, database and volume
using the existing cold application-initialization fixture, then removes only
those owned resources. It checks grant/revoke/idempotent replay, matching
audit/outbox counts, current canonical claim authority, module scope checks,
tenant and administrator denial, concurrent duplicates, pagination, shared
principal targeting and rollback after the event has been appended.

For an independent CLI-only pilot, explicitly invoke
`tests/capability-administration.fixture.config.mjs` with
`COGIT_GRANT_FIXTURE_HANDOFF` set to a new local handoff path. This separate host
fixture supplies a fresh installation and attached test module, writes their
identities plus the loopback endpoint, and waits for the matching `.stop` file.
The bearer `platform-admin` is a **synthetic test credential** mapped through
the existing integration authenticator to the real seeded platform principal;
`ada` maps to a real ordinary tenant member and is denied administration. These
test credentials are never presented as deployed production authentication.
The host removes its own database/container/volume after the stop signal.

The grant administration source was published through
[AgentDb PR #316](https://github.com/osnova-gmbh/agent-db/pull/316) and merged into
`main` as `65474199f903f29a938fa53c37cd125393177c02`. Deployment to an existing
service remains a separate operator step: apply migration 214 and deploy the
rebuilt API and its contract cohort.

## Publication reconciliation — 2026-10-28

The first local grant candidate, commit `4263bd192c2a693e753692f8bfa8bb34b7b51310`
and documentation followup `b4eb91503be7bc7cefcc8f141551a9660d7ebf5f`, used an
unpublished invoice branch based on `9f3dc94856c3dd74bd49f893ca69b0738dc34d0d`.
That branch and current remote main occupy migration numbers 200–213 with
different histories. They must not be blindly merged or have published migration
bytes rewritten. The original branches and worktrees remain preserved.

This publication branch starts from current main
`aed63990ce21c4dfeef198760b31c35f8ff09a0e` and transplants only the grant feature.
It uses the first free physical migration, **214**. No preceding local invoice,
notification or retry work is imported. The current universal-policy and durable
wait implementation is retained.

Grant administration is additive: the **worker wire schema remains 211**, SDK
surface `1/0.1.11`, and claim payload version 2. Physical migration 214 is listed
in the release inventory without changing the canonical worker claim contract.
The API/OpenAPI and generated administration methods are regenerated together.
An actual PostgreSQL assertion checks the exact release compatibility payload
and physical head independently, preserving existing Python client 0.2.13
compatibility. The isolated fixture handoff also records that actual payload
for external installed-client verification.

Exact test/migration inventory assertions are extended for the two new assertion
files and migration 214. The current typed internal-error contract maps the
injected post-event failure to HTTP 500; the rollback test keeps its complete
grant/audit/outbox/idempotency before/after comparison.

Publication-candidate verification on this upstream base passed **755 unit and
contract tests across 90 files**, plus **8 real PostgreSQL tests**. Build,
formatting, generated contract receipts and anti-suppression checks passed.
The new PostgreSQL case verifies the actual database's wire compatibility and
physical migration identity independently.

An existing installed **Runtime 0.3.29 / AgentDb Python client 0.2.13** also
queried the reconciled API's real `/version` endpoint through Runtime's public
release-preflight code and passed. Its published strict compatibility model
accepted the actual migrated database payload from the host fixture. No client
model, provenance receipt or historical migration was modified for that check.

The regenerated OpenAPI digest is
`2ab979c289805927f5a8f319f9ea5688bdd67f5adc71d41ec7786543bf9cd738`.
The canonical Python 0.2.13 tree and its original producer receipt are preserved;
the additive administrative API is consumed directly by Cogit CLI.

The final PostgreSQL rerun also checks the database's OpenAPI component value
against the regenerated release manifest, preventing a predecessor receipt from
overwriting the new API digest. All eight PostgreSQL cases passed after this
receipt correction.

Cogit CLI 0.1.2 exercised the reconciled API with a fresh attached module:
grant `1a22fc2a-3dfd-4d01-adc6-d60c0436245c` was created once, replayed unchanged,
revoked to version 2 and replayed unchanged. Final readback held exactly that
single revoked historical row. The isolated host fixture stopped successfully
and removed its own database/container resources after CLI and installed-client
checks. No existing service was reconfigured.
