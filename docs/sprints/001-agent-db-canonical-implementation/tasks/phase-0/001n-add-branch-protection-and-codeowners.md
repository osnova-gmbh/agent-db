---
id: 001N
phase: '0'
stage: null
executionPhase: '0'
kind: implementation
optional: false
profile: control-plane
controlPlane: true
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: false
dependencies:
  - 001M
unlocks:
  - 001O
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001N: Enforce mandatory dispatch protections and CODEOWNERS

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`
**Status:** `blocked` until the factory adapter is complete
**Dependencies:** [`001M`](001m-implement-worker-workflow.md)
**Unlocks:** [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)

## Objective

Make repository protection a mandatory live-dispatch prerequisite. Protect `main` with the
existing PR validation contract and human/code-owner review, configure separate Scheduler and
Factory GitHub Apps with their required secrets/variables, and add CODEOWNERS coverage for every
authority or shared artifact that could change scheduler meaning.

`001L` and `001M` must fail closed until the checks in this ticket pass. This ticket is not
optional.

## Preconditions

- `001M` is merged, so the final scheduler/adapter/factory permission and workflow paths are known.
- A real GitHub user or organization team eligible for CODEOWNERS review is selected. Do not
  commit `@{owner}`, `@owner`, or another placeholder.
- Repository administration access is available to configure rules and both GitHub Apps.

## Required default-branch protection

Configure a branch protection rule or repository ruleset targeting the actual default branch
(`main` at the time of this ticket) with:

1. Changes must arrive through a pull request.
2. At least one approving review is required.
3. Code-owner review is required for matched paths.
4. Stale approvals are dismissed when the reviewed commit changes.
5. The exact required status check is the `validate` job in
   `.github/workflows/pr-validation.yml`, represented by a source-pinned
   `(context: validate, app_id: PR_VALIDATION_APP_ID)` check record. A legacy
   context-only requirement is insufficient.
6. Branch deletion and force pushes are blocked.

Do not invent required `lint`, `typecheck`, `pnpm check`, or worker-specific checks; the current
`validate` job already owns the repository validation contract. Derive `PR_VALIDATION_APP_ID` from
a successful default-branch run of that exact workflow, store the non-secret numeric value as a
repository variable, and verify both the check-run App identity and associated workflow path/SHA
for factory, attested Scheduler state, and trusted human-authored non-factory PRs. Reject another
workflow or App that emits the same context.

Do not enable “require linear history,” squash-only merging, or a squash-only merge queue. The
existing factory requests auto-merge with the repository’s merge-commit method and must remain
compatible with it. This ticket does not change the repository’s allowed merge methods.

Scheduler state changes must use the dedicated Scheduler App, exact attested state-only PR path,
and the same required check/review policy. Do not grant either App a branch-protection bypass
merely to write `state.json`.

## Attested Scheduler state-PR identity

Configure a dedicated Scheduler GitHub App that is different from the Factory App. The only
automation-authored state PR accepted by `.github/workflows/pr-validation.yml` is:

- same-repository branch `sprint-001/state-<run>-<attempt>` with both numeric components positive;
- PR author `${SCHEDULER_APP_SLUG}[bot]` and commit identity derived from
  `SCHEDULER_APP_BOT_ID`/`SCHEDULER_APP_SLUG`;
- immutable artifact `sprint-001-state-attestation-<run>-<attempt>` from that exact scheduler
  workflow run/attempt, satisfying the complete JSON contract in `001L`;
- attested scheduler workflow path/SHA, repository, base/head SHAs, state before/after digests,
  manifest digest, transition digest, and exact state path; and
- a diff containing exactly
  `docs/sprints/001-agent-db-canonical-implementation/state.json`, with no second path, rename,
  symlink, submodule, or mode-only change.

The existing `validate` job must classify and verify this identity, validate the state transition,
and then run its normal repository validation. It must reject:

- a matching branch from a user, Factory App, or `github-actions[bot]`;
- any Scheduler App PR on another branch or with another path;
- stale/missing/mismatched/expired scheduler attestation; and
- any attempt to reuse a factory attestation as scheduler authority.

No bypass is configured. State PRs still require the exact `validate` check, code-owner review, and
normal protected merge.

## CODEOWNERS

Create `.github/CODEOWNERS` with a verified owner principal and anchored patterns covering, at
minimum:

```text
# Canonical authority and scheduler control plane
/docs/normative/                                                          @verified-owner
/docs/normative-manifest.json                                             @verified-owner
/docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json  @verified-owner
/docs/sprints/001-agent-db-canonical-implementation/state.json            @verified-owner
/.github/workflows/                                                       @verified-owner

# Migrations, contracts, and fixtures
/migrations/                                                              @verified-owner
/contracts/                                                               @verified-owner
/packages/*/contracts/                                                    @verified-owner
/.github/codex/schemas/                                                   @verified-owner
/fixtures/                                                                @verified-owner
/packages/*/fixtures/                                                     @verified-owner
/scripts/factory/fixtures/                                                @verified-owner
```

Replace `@verified-owner` with the selected real principal. Extend the patterns to every final
contract and fixture root identified by the `001G` resource inventory and `001X` reconciliation,
including generated OpenAPI/JSON Schema/SDK contract sources and canonical/golden fixtures. Prefer
the narrow canonical roots over an unreviewable repository-wide wildcard.

Validate both syntax and effective ownership. Open or use test PRs that touch one representative
file from each class—canonical spec/manifest, scheduler manifest/state, workflow, migration,
contract, and fixture—and confirm GitHub requests the expected code owner.

## Separate GitHub App and secret prerequisites

### Scheduler App

Configure and verify:

- repository variables: `SCHEDULER_APP_ID`, `SCHEDULER_APP_SLUG`,
  `SCHEDULER_APP_BOT_ID`, and the independently derived `PR_VALIDATION_APP_ID`;
- repository secret: `SCHEDULER_APP_PRIVATE_KEY`;
- repository permissions: Metadata read, Contents read/write, Pull requests read/write, and Actions
  read/write for adapter workflow dispatch and run correlation, plus Administration read solely
  for effective branch-protection/ruleset preflight;
- live installation permission sufficient for the adapter’s `admin|maintain|write` actor guard;
- no Issues permission, no Administration write, and no ruleset/branch-protection bypass; and
- bot login/commit/PR identity derived from the configured values.

The Scheduler App may own only `sprint-001/state-<run>-<attempt>` state branches/PRs and dispatch
the adapter against an already merged reservation. It must not own synthetic issues,
`codex/issue-*` branches, or implementation PRs.

### Factory App

Verify the factory GitHub App is installed on this repository and that its exact identity agrees
with the current factory and PR-validation workflows:

- repository variables: `FACTORY_APP_ID`, `FACTORY_APP_SLUG`, `FACTORY_APP_BOT_ID`;
- repository secrets: `FACTORY_APP_PRIVATE_KEY` and the factory’s existing `OPENAI_API_KEY`;
- repository permissions: Metadata read, Contents read/write, Issues read/write, Pull requests
  read/write, and Actions read/write as required to dispatch/read workflow runs;
- live collaborator/installation permission sufficient for the factory’s
  `admin|maintain|write` actor guard; and
- bot login and commit identity derived from the configured App values, not a hard-coded bot name.

Secret checks may verify names/presence only. Never print, download, copy into state, or record
secret values in evidence.

The App must remain the owner of `codex/issue-<issue>-<run>-<attempt>` branches and factory PRs.
It owns synthetic issues and factory execution/publication, but it must never author a
`sprint-001/state-*` PR. Do not replace either App with `github-actions[bot]` or a personal token,
and reject equal Scheduler/Factory App IDs or slugs.

## Machine-verifiable live preflight

Complete the protection preflight used by `001L`/`001M` so it queries GitHub and verifies:

- default branch and matching protection/ruleset;
- exact required `(validate, PR_VALIDATION_APP_ID)` check record, with no
  context-only fallback, plus a successful check run associated with the exact
  `.github/workflows/pr-validation.yml` workflow path and trusted workflow SHA;
- approving-review and code-owner-review requirements;
- effective CODEOWNERS coverage for every protected path class;
- Scheduler App installation, distinct identity, exact variables/private-key secret, minimal
  permission set including Administration read but not write/bypass, state-branch author identity,
  and immutable attestation path;
- Factory App installation, distinct identity, exact variables/private-key/API-key secret,
  permission set, and `codex/issue-*` author identity;
- rejection of cross-App branches/attestations and extra state-PR paths; and
- absence of a broad automation bypass for protected source/control-plane paths.

An authentication/authorization error or an API response that cannot prove a requirement is a
failure. The scheduler must not assume configuration from a checked-in marker alone.

## Out of scope

- Adding or duplicating CI jobs.
- Changing `codex-factory.yml` generation/validation behavior.
- Combining Scheduler and Factory App identities, credentials, branches, or attestations.
- Enabling squash-only merging, linear-history rules, or a merge queue.
- Granting a broad direct-push/protection bypass to automation.
- Storing secret values in repository files, logs, issues, PRs, or artifacts.

## Acceptance criteria

- [ ] `Optional` is `no`, and `001M` is complete before configuration begins.
- [ ] PRs targeting the default branch require one approval, matching code-owner review, and the
      source-pinned `(validate, PR_VALIDATION_APP_ID)` status check; a context-only check cannot
      satisfy protection.
- [ ] Force pushes/deletion are blocked without imposing linear history or squash-only merging.
- [ ] `.github/CODEOWNERS` names a valid principal and effectively covers the canonical spec,
      normative manifest, sprint manifest, scheduler state, workflows, migrations, contracts, and
      fixtures.
- [ ] Representative PRs prove GitHub requests the expected owner for every protected path class.
- [ ] Scheduler App variables `SCHEDULER_APP_ID`/`SLUG`/`BOT_ID`, secret
      `SCHEDULER_APP_PRIVATE_KEY`, `PR_VALIDATION_APP_ID`, Administration read but no
      Administration write/bypass, the other minimal permissions, and exact bot identity are
      present without exposing secret values.
- [ ] Factory App identity, variables, private-key/API-key secret names, and required permissions
      remain separately present; Scheduler and Factory IDs/slugs differ.
- [ ] Factory and trusted non-factory PRs both report the required `validate` check from the pinned
      App and exact trusted workflow path/SHA; a same-named check from any other source fails.
- [ ] Exact Scheduler App state PRs report that same `validate` check only after immutable
      scheduler-attestation and exact-state-diff verification; every lookalike fails.
- [ ] The live preflight passes with the configured protections and fails when any one required
      protection, owner path, App identity/permission, variable, secret name, attestation field, or
      state-only path condition is absent.
- [ ] State updates use protected, attested state-only PRs; no direct push or automation bypass is
      configured.

## Acceptance commands

```powershell
$ErrorActionPreference = 'Stop'

$Repo = gh repo view --json nameWithOwner --jq '.nameWithOwner'
if ($LASTEXITCODE -ne 0 -or -not $Repo) { throw 'Repository lookup failed.' }

$DefaultBranch = gh repo view --json defaultBranchRef --jq '.defaultBranchRef.name'
if ($LASTEXITCODE -ne 0 -or -not $DefaultBranch) { throw 'Default-branch lookup failed.' }

gh api "repos/$Repo" --jq '{default_branch,allow_merge_commit,allow_squash_merge,allow_rebase_merge}'
if ($LASTEXITCODE -ne 0) { throw 'Repository merge-policy lookup failed.' }

gh api "repos/$Repo/branches/$DefaultBranch/protection"
if ($LASTEXITCODE -ne 0) { throw 'Branch-protection lookup failed.' }

gh api "repos/$Repo/rulesets"
if ($LASTEXITCODE -ne 0) { throw 'Ruleset lookup failed.' }

gh variable list
if ($LASTEXITCODE -ne 0) { throw 'Repository variable lookup failed.' }

gh secret list
if ($LASTEXITCODE -ne 0) { throw 'Repository secret lookup failed.' }

node scripts/sprint-dag/check-dispatch-protections.mjs
if ($LASTEXITCODE -ne 0) { throw 'Dispatch-protection preflight failed.' }

node --test scripts/sprint-dag/scheduler-state-pr.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Scheduler state-PR tests failed.' }

node --test scripts/factory/factory-contract.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Factory contract tests failed.' }
```
