# AgentDb ↔ Cogit package ownership (WS0-T04 evidence)

**Task:** WS0-T04 — Decide package names, import paths, and release ownership
**Branch:** `feature/agentdb-cogit-integration`
**Recorded:** 2026-09-04
**Dependencies:** WS0-T02 (`docs/proposals/evidence/agentdb-cogit-operation-matrix.md`)
**Binding authority:** `docs/agentdb-build-spec.md` §1.4 and locked decision §4.19

This document closes Gate 0 package-ownership decisions. It records **policy
now**; manifest, generator, and Cogit repository edits are deferred to WS6–WS8
as noted in each section.

---

## 1. Executive decision

| Decision                               | Outcome                                                           |
| -------------------------------------- | ----------------------------------------------------------------- |
| Sole publisher                         | **AgentDb repository** publishes production HTTP client artifacts |
| Python distribution                    | **`agentdb-client`**                                              |
| Python import package                  | **`agentdb_client`**                                              |
| TypeScript distribution                | **`@agentdb/sdk`**                                                |
| TypeScript import                      | **`@agentdb/sdk`**                                                |
| Contract semantic source               | **`@agentdb/contracts`** (workspace; not a published HTTP client) |
| Cogit provisional Python name          | **`cogit-agentdb-client-provisional`**                            |
| Cogit provisional TypeScript name      | **`@cogit/agentdb-client-provisional`**                           |
| First canonical client publish version | **`0.2.0`** (breaks `0.1.0` collision)                            |
| Production pin rule                    | **Immutable SHA-256 digest required**; semver-only forbidden      |

---

## 2. Evidence surveyed (read-only)

### 2.1 AgentDb authority and interim artifacts

| Surface                    | Path                                               | Observed value                                                                          |
| -------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Build spec contract rule   | `docs/agentdb-build-spec.md` §16                   | `@agentdb/contracts` is single runtime-schema source                                    |
| Contract version constants | `packages/contracts/src/catalog.ts`                | `PRODUCT_VERSION = '0.1.0'`, `SDK_PACKAGE_VERSION = '0.1.0'`, `SDK_SURFACE = '1/0.1.0'` |
| Generated OpenAPI          | `docs/openapi.json`                                | `info.version: 0.1.0`, 67 operations                                                    |
| TypeScript client manifest | `packages/sdk/package.json`                        | `name: @agentdb/sdk`, `version: 0.1.0`                                                  |
| TypeScript client export   | `packages/sdk/src/index.ts`                        | re-exports from `./generated.js`                                                        |
| Interim Python manifest    | `clients/python/pyproject.toml`                    | `name: agentdb-client`, `version: 0.1.0`                                                |
| Interim Python import root | `clients/python/agentdb/`                          | import `agentdb` (custom generator)                                                     |
| Custom Python generator    | `scripts/generate-contracts/python-client.mjs`     | hand-rolled `AgentDbClient`                                                             |
| Custom TS generator        | `scripts/generate-contracts/typescript-client.mjs` | `@agentdb/sdk` output                                                                   |
| Release manifest           | `docs/release-manifest.json`                       | `components.sdk: 1/0.1.0`, `generatedClients.{typescript,python}` source digests        |
| Runtime adapter import     | `packages/runtime-adapters/src/index.ts`           | `import type { AgentDbClient } from '@agentdb/sdk'`                                     |

### 2.2 Cogit provisional artifacts (read-only)

| Surface                    | Path                                                               | Observed value                                               |
| -------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------ |
| Frozen OpenAPI             | `cogit-core/packages/agentdb-contract/openapi.yaml`                | `version: 0.1.0`, 118 operations                             |
| Python client manifest     | `cogit-core/packages/agentdb-client-python/pyproject.toml`         | `name: agentdb_client`, `version: 0.1.0`                     |
| Python generator config    | `cogit-core/packages/agentdb-client-python/openapi-generator.yaml` | `packageName: agentdb_client`, `projectName: agentdb-client` |
| Python import root         | `cogit-core/packages/agentdb-client-python/agentdb_client/`        | OpenAPI Generator layout                                     |
| TypeScript client manifest | `cogit-core/packages/agentdb-client-ts/package.json`               | `name: agentdb-client`, `version: 0.1.0`                     |
| Runtime dependency         | `cogit-core/cogit-runtime/pyproject.toml`                          | `agentdb-client>=0.1.0`, path source to provisional tree     |
| Runtime imports            | `cogit-core/cogit-runtime/src/cogit_runtime/agentdb/*.py`          | `from agentdb_client...`                                     |

### 2.3 Operation matrix cross-reference

WS0-T02 documents wire incompatibilities that block direct client swap even if
names aligned:

- **INC-08:** Python package collision at `0.1.0` (`agentdb` vs `agentdb_client`, same PyPI-normalized distribution).
- **INC-01..INC-07, INC-09..INC-10:** path, header, model, and missing-route mismatches.

Package ownership (this task) resolves INC-08 identity and pin ambiguity; wire
reconciliation remains WS1–WS5 server/contract work and WS6–WS7 consumer work.

---

## 3. Canonical names — rationale

### 3.1 Python: `agentdb-client` / `agentdb_client`

- **Distribution `agentdb-client`:** matches Cogit runtime dependency key
  (`agentdb-client>=0.1.0` in `cogit-runtime/pyproject.toml`) and AgentDb
  interim `clients/python/pyproject.toml`.
- **Import `agentdb_client`:** matches OpenAPI Generator convention (Cogit
  `openapi-generator.yaml`), Cogit runtime imports, and WS6-T01 port target.
- **Reject interim `agentdb` import root** for production: custom hand-rolled
  client loses nested typing vs Pydantic generator; retiring at WS6-T06.

### 3.2 TypeScript: `@agentdb/sdk`

- Matches AgentDb monorepo scoped package pattern (`@agentdb/contracts`,
  `@agentdb/api`, `@agentdb/deployment`, …).
- Already wired in `tsconfig.base.json`, `packages/runtime-adapters`, and drift
  checks.
- Distinct from Cogit unscoped `agentdb-client` npm package — avoids npm name
  collision while Cogit provisional remains during cutover.

### 3.3 Not a third client: `agentdb-contract`

Cogit `agentdb-contract` / `agentdb_contract` remains a **fixture and mock**
package for Sprint 014 rehearsal. It is not a production HTTP client authority
(proposal §3.9, matrix §9).

---

## 4. Sole-publisher ownership

| Artifact                              | Publisher              | Consumer rule                                                     |
| ------------------------------------- | ---------------------- | ----------------------------------------------------------------- |
| Production Python wheel               | AgentDb                | Cogit installs by digest pin only (WS7-T01+)                      |
| Production npm tarball `@agentdb/sdk` | AgentDb                | Same                                                              |
| OpenAPI export + digests              | AgentDb                | Subordinate to `@agentdb/contracts`                               |
| Cogit provisional clients             | Cogit (non-production) | Path pins OK until WS8-T09; never canonical names on shared index |
| Cogit contract fixtures               | Cogit (mock/tests)     | No production runtime path after WS8-T09                          |

AgentDb authority and server changes merge before Cogit consumer cutover
(proposal §7.3).

---

## 5. Resolving incompatible `0.1.0` behavior

### 5.1 The collision

| Package identity  | Location                                     | Import           | Methods | Generator                | Source digest / wheel                           |
| ----------------- | -------------------------------------------- | ---------------- | ------- | ------------------------ | ----------------------------------------------- |
| AgentDb interim   | `clients/python/`                            | `agentdb`        | 67      | custom                   | manifest `generatedClients.python`: `db3a2b9f…` |
| Cogit provisional | `cogit-core/packages/agentdb-client-python/` | `agentdb_client` | 118     | OpenAPI Generator 7.16.0 | wheel SHA256 `8aa4dfe8…` (Sprint 014 evidence)  |

PyPI/uv treat `agentdb-client` and `agentdb_client` as one distribution.
Semver `0.1.0` alone is **ambiguous and forbidden** for production.

### 5.2 Resolution rules (binding)

1. **AgentDb interim `0.1.0` custom client** — workspace-only; **never** published
   to a shared index under `agentdb-client`.
2. **Cogit provisional `0.1.0`** — may remain at `0.1.0` only under renamed
   distributions (`cogit-agentdb-client-provisional`,
   `@cogit/agentdb-client-provisional`); never republished as `agentdb-client` /
   `@agentdb/sdk`.
3. **AgentDb canonical first publish** — version **`0.2.0`** at Gate 6
   (WS6-T06), generated from reconciled AgentDb OpenAPI via standard generator
   ported from Cogit machinery. Product/OpenAPI compatibility metadata may still
   reference `0.1.0` surfaces; **client package version** increments to break
   collision.
4. **Digest mandatory** — production lockfiles and release verification require
   SHA-256 of the exact wheel/tarball bytes. `--require-hashes`, uv lock
   integrity, or equivalent is required for client packages.

### 5.3 TypeScript version note

No npm name collision exists today, but `@agentdb/sdk@0.1.0` (AgentDb custom
generated) and Cogit `agentdb-client@0.1.0` (118-op publication profile) are
semantically incompatible. First published AgentDb tarball should also use
**`0.2.0`** with digest pins.

---

## 6. Pin phases

### Phase A — Provisional path (now → Gate 5)

**Policy:** Local development only; no shared-index client publish.

| Consumer                    | Pin style                                                   | Target                       |
| --------------------------- | ----------------------------------------------------------- | ---------------------------- |
| Cogit runtime / integration | `[tool.uv.sources]` path → `packages/agentdb-client-python` | Cogit provisional tree       |
| AgentDb workspace           | pnpm workspace `@agentdb/sdk`; Python `clients/python/`     | AgentDb interim artifacts    |
| Cross-repo CI (template)    | vendored/path copy of Cogit provisional wheel               | documented in Cogit evidence |

**Implementation owner:** none required for Gate 0 (status quo).

### Phase B — Candidate path or staged digest (Gate 6 → WS7-T01)

**Policy:** AgentDb publishes candidate wheel + npm tarball. Cross-repo dev may:

- path-pin an AgentDb checkout at a known commit, **or**
- consume a staged artifact URL with recorded SHA-256 (pre-release bucket / CI
  artifact).

Cogit provisional path pins remain valid for rollback testing.

**Implementation owner:** WS6-T06 (build artifacts); optional WS7-T01 prep.

### Phase C — Immutable digest (WS7-T01 → WS8-T09)

**Policy:** Production lockfiles pin coordinate **and** digest from AgentDb
release manifest. Provisional packages allowed only under compatibility names for
explicit rollback pins documented in cutover runbooks.

Example shapes (illustrative — not executed in WS0-T04):

```toml
# Python (uv/pip) — illustrative
agentdb-client = { url = "https://releases.example/agentdb_client-0.2.0-py3-none-any.whl", hash = "sha256:…" }
```

```json
// npm lock integrity — illustrative
"@agentdb/sdk": {
  "version": "0.2.0",
  "resolved": "https://registry.example/@agentdb/sdk/-/sdk-0.2.0.tgz",
  "integrity": "sha512-…"
}
```

**Implementation owner:** WS7-T01 (Cogit lockfiles); WS6-T06 (manifest fields).

### Phase D — Provisional retirement (WS8-T09+)

**Policy:** Production code imports only AgentDb-published clients. Cogit
provisional packages and mock contract are removed from production dependency
graphs. Rollback before no-lossy-return boundary is documentation-only.

**Implementation owner:** WS8-T09.

---

## 7. Deprecation and retirement schedule

| Milestone        | Provisional Cogit clients                                                       | AgentDb interim `clients/python/agentdb`                                     | Cogit `agentdb-contract` mock                  |
| ---------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------- |
| **Gate 0 (now)** | Allowed; path-pinned; labeled provisional                                       | Workspace-only; not indexed                                                  | Mock/fixture only                              |
| **WS6-T06**      | Still allowed for rollback                                                      | **Retire** from release path; replace with `agentdb_client` generator output | Unchanged (mock)                               |
| **WS7-T01**      | **Rename** to compatibility distributions; digest-pin AgentDb `0.2.0` candidate | Gone                                                                         | Unchanged (mock)                               |
| **WS8-T09**      | **Remove** from production imports                                              | Gone                                                                         | Production path removed; optional test fixture |

Deprecation does **not** yank or delete historical Sprint 014 evidence wheels;
it prevents production dependency resolution from selecting them silently.

---

## 8. Policy now vs WS6 / WS7 / WS8 implementation

| Work                    | Scope                                                                                                                                                                       | Out of WS0-T04                       |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| **WS0-T04 (this task)** | Lock names, publisher, pin rules, `0.2.0` bump policy, deprecation boundaries in build spec + this evidence                                                                 | —                                    |
| **WS6-T01..T06**        | Port OpenAPI Generator + TS generator; shadow parity; flip outputs to `agentdb_client` + `@agentdb/sdk`; build wheel/tarball; extend release manifest with artifact digests | No manifest/package edits in WS0-T04 |
| **WS7-T01..T05**        | Rename Cogit provisional packages; pin AgentDb artifacts by digest; refactor runtime client construction against canonical client                                           | Cogit repo edits                     |
| **WS8-T09..T10**        | Cut over production; retire provisional authority; publish operator docs                                                                                                    | Cogit repo edits                     |

---

## 9. Surfaces later tasks edit (reference)

WS0-T04 did **not** modify these paths. Later tasks should align with §1.4:

### AgentDb

- `clients/python/pyproject.toml`, `clients/python/agentdb/` → `agentdb_client/`
- `packages/sdk/package.json`
- `scripts/generate-contracts/*.mjs`
- `docs/release-manifest.json`, `packages/platform-runtime/src/release-manifest.ts`
- `scripts/check-generated-contracts.mjs`
- `tests/workspace/contract-generation.contract.test.ts`

### Cogit (WS7+)

- `cogit-runtime/pyproject.toml`
- `packages/agentdb-client-python/pyproject.toml`, `openapi-generator.yaml`
- `packages/agentdb-client-ts/package.json`
- `integration/014-*/pyproject.toml`, `uv.lock`
- `cogit-agent-template/.github/workflows/ci.yml`

---

## 10. WS0-T04 acceptance checklist

| Criterion                                                               | Evidence                                                 | Status            |
| ----------------------------------------------------------------------- | -------------------------------------------------------- | ----------------- |
| Final Python distribution and import selected                           | §1, §3.1                                                 | **pass**          |
| Final TypeScript package selected                                       | §1, §3.2                                                 | **pass**          |
| AgentDb sole publisher defined                                          | §4                                                       | **pass**          |
| Temporary path pins and immutable digest pins defined                   | §6                                                       | **pass**          |
| `0.1.0` collision resolved without semver-only ambiguity                | §5                                                       | **pass**          |
| Deprecation/retirement boundaries defined                               | §7                                                       | **pass**          |
| Two incompatible packages cannot present as same production version     | §5.2 + `0.2.0` bump + digest rule                        | **pass**          |
| Runtime migration can proceed without copying generated source manually | WS6 regenerates from AgentDb OpenAPI; WS7 pins artifacts | **pass** (policy) |
| Policy distinguished from WS6/WS7 implementation                        | §8                                                       | **pass**          |

---

## 11. Remaining blockers (not WS0-T04)

- **INC-01..INC-07, INC-09..INC-10** (operation matrix §6) — wire reconciliation
  before runtime cutover.
- **WS6** — standard generator port and canonical artifact build.
- **WS7** — Cogit manifest renames and digest lockfiles.
- Release manifest artifact digest fields — not yet present; WS6-T06 adds them.

---

## 12. WS0-T04 subagent return

### Files changed

- `docs/agentdb-build-spec.md` — added §1.4, locked decision §4.19, §9.1/§17/M6
  cross-references; version 2.3 (preserves WS0-T03 §1.3 and §10.11 working-tree
  content)
- `docs/proposals/evidence/agentdb-cogit-package-ownership.md` — created (this file)

### Behavior implemented

- Locked canonical package identity, sole-publisher rule, provisional compatibility
  names, four-phase pin policy, `0.2.0` canonical publish rule, and deprecation
  boundaries for Cogit integration Gate 0.

### Checks run

| Command                                                                                                            | Result                                     |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| `pnpm check:spec-provenance`                                                                                       | **pass** — canonical spec v1.1 checksum ok |
| `pnpm exec prettier --check docs/agentdb-build-spec.md docs/proposals/evidence/agentdb-cogit-package-ownership.md` | **pass** after formatting WS0-T04 files    |

Note: Node engine warning (`24.16.0` vs `>=22 <23`) is environmental; check scripts completed successfully.

### Generated artifacts changed

- **None**

### Migration / compatibility implications

- Cogit runtime continues path-pinning provisional client until WS7-T01.
- First AgentDb shared client publish must be `0.2.0` with digest, not `0.1.0`.
- Python import migration `agentdb` → `agentdb_client` occurs at WS6-T06, not
  Gate 0.

### Observable proof

- Build spec §1.4 and this evidence document satisfy proposal WS0-T04 acceptance
  and Gate 0 package-ownership criterion.
