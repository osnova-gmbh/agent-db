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
Exact credential-isolated workflow reproduction and final results follow.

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
results will be recorded after execution. None requires a database or migration.
