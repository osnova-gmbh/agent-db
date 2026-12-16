# Order zy2gva4i: locked dependency audit failure

Starting head: dd058fa4b2071810e307f0debb62cbaaa2bd0aa2.
Current main remains 8c2429d41fcf07189934a129abace65cb9e10721. Its package.json,
lockfile and audit workflow are byte-identical to the starting feature head.
The migration prohibition and pending disposable-schema question are unchanged.
No database bootstrap, migration or financial operation was invoked.

## First reproduced audit error

Retained job log download for job 153133210094 returned Forbidden and no log
bytes. That access limit is not an audit exemption. Reproduced against the
configured public npm registry with pinned pnpm 10.28.0:

```sh
NODE_USE_ENV_PROXY=1 corepack pnpm audit --audit-level=low --config.ignore-pnpmfile=true --ignore-registry-errors=false --registry=https://registry.npmjs.org/ --json
```

Exit **1**. [Complete JSON](t656-dependency-audit-before.json) reports one moderate
advisory, GHSA-rfgr-cjwv-66j6 / CVE-2026-137201, for **semver 7.8.5** through
`typescript-eslint > @typescript-eslint/typescript-estree > semver`.
The recommendation is **7.8.6 or later**. Advisory creation timestamp returned
by npm: 2026-12-15T21:16:58Z. Thus the current main lock has the same affected
resolution; this is not caused by the invoice test code or documentation.

No advisory suppression, registry-error tolerance, threshold or credential
isolation change is proposed. The intended fix is the patched transitive
resolution, followed by frozen-install, audit and lint/build validation.
Exact credential-isolated workflow reproduction and final results are below.

## Narrow fix

Added the existing-style targeted override
`@typescript-eslint/typescript-estree>semver: 7.8.6` and regenerated the lockfile
using pinned pnpm. Only that transitive package's version, integrity and snapshot
changed; no other package was upgraded. There is no new direct application
dependency. The audit workflow and every threshold/configuration guard are
unchanged. This selects the patched package rather than hiding its advisory.

```sh
NODE_USE_ENV_PROXY=1 corepack pnpm install --lockfile-only --ignore-scripts
```

Exit 0. Frozen-install, patched audit, consumer checks and isolated reproduction
results are recorded below. None requires a database or migration.

## Credential-isolated before/after reproduction

Extracted the audit step verbatim from `.github/workflows/ci.yml` and executed
it using its pinned Node 24.23.0 image, pinned pnpm 10.28.0 and complete original
Docker hardening/config guards. The [driver](t656-isolated-audit-command.txt)
is retained as documentation; it imports no database fixture. Commands:

```sh
git worktree add --detach /workspace/t656-audit-main origin/main
python3 /tmp/t656-run-isolated-audit.py /workspace/t656-audit-main main-before
python3 /tmp/t656-run-isolated-audit.py /workspace/osnova-gmbh/agent-db patched-after
```

Cloud-only transport adaptation: forward configured proxy variable names and
mount the public system CA bundle read-only. No npm/Git credentials were passed.
Read-only container root/source, tmpfs workspace, unprivileged user, cap-drop ALL,
no-new-privileges, memory/CPU/PID limits, hook/script exclusions and explicit npm
registry were retained. No change was made to the checked-in workflow.

| Input                                          | Result                                                                     | Recorded output                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------- |
| Current main 8c2429d4, semver 7.8.5            | **exit 1**, one moderate GHSA-rfgr-cjwv-66j6 after successful frozen fetch | [main output](t656-isolated-audit-main-before.txt)      |
| Patched dependency head ab1fad9e, semver 7.8.6 | **exit 0**, `No known vulnerabilities found` after successful frozen fetch | [patched output](t656-isolated-audit-patched-after.txt) |

[Metadata and hashes](t656-isolated-audit-results.json) record the exact input
revisions, lockfile SHA-256 values, pinned image and identical workflow hash.
Both inputs used workflow SHA-256
`115011823e3db72bc04e8ae359c007fd59712a58eeccbcb02c15eb4886d24e1c`.
The original `--audit-level=low`, `--ignore-registry-errors=false`, configuration
checks and credential exclusions all remain intact. No ignored/muted advisory
or reduced threshold was added. The exact isolated reproduction establishes the
first real audit error independently of inaccessible CI logs.

## Patched consumer and reproducibility checks

```sh
NODE_USE_ENV_PROXY=1 corepack pnpm install --frozen-lockfile --ignore-scripts
NODE_USE_ENV_PROXY=1 corepack pnpm audit --audit-level=low --config.ignore-pnpmfile=true --ignore-registry-errors=false --registry=https://registry.npmjs.org/ --json
NODE_USE_ENV_PROXY=1 corepack pnpm check:lockfile
corepack pnpm lint
corepack pnpm build
corepack pnpm exec prettier --check package.json pnpm-lock.yaml docs/reports/t656-dependency-audit.md docs/reports/t656-dependency-audit-before.json
```

All exited **0**. [Patched audit JSON](t656-dependency-audit-after.json) reports
zero advisories at every severity. The lockfile check reported both
`offline frozen-lockfile install passed` and `lockfile-drift rejection passed`.
Full lint exercises the typescript-estree consumer with the patched dependency;
build passed. CI results for the final evidence head are recorded in PR #389.

This fixes the dependency audit, not the invoice recovery control model.
Application source, prompts, financial approval and permissions are unchanged.
The real HTTP/PostgreSQL/pg-boss trial remains **NOT RUN**, pending the existing
migration-scope question. No database or migration was used for this audit.
