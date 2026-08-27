# A-004 quality and architecture-check handoff

## Delivered checks

The root and all thirteen logical AgentDb boundary manifests expose independent
format, lint, and type-check commands. Root commands additionally validate
public export maps, the authoritative dependency graph and source imports,
protected core-table DML locations, and public-contract isolation from pg-boss.

`scripts/architecture-lib.mjs` supplies the shared graph/import scanner.
`check-exports.mjs`, `check-dependencies.mjs`, and
`check-source-boundaries.mjs` remain separately runnable. The existing
`check:scope` package-to-service protection is unchanged.

## Executable evidence

Executed from the repository root on 2026-08-27:

| Command                            | Result |
| ---------------------------------- | ------ |
| `pnpm type-check`                  | passed |
| `pnpm lint`                        | passed |
| `pnpm build`                       | passed |
| `pnpm check:exports`               | passed |
| `pnpm check:dependencies`          | passed |
| `pnpm check:source-boundaries`     | passed |
| `pnpm check:architecture-fixtures` | passed |

Fixture coverage includes a dependency cycle, application-to-concrete-adapter,
API-to-coordinator, SDK-to-server, production-to-test-support, undeclared deep
import, wildcard/internal export, missing export file, protected-table DML, and
vendor queue-type leakage. Each fixture requires its rule identifier and both
owning package names where an edge is involved.

Compile-time assertions cover API/coordinator command and queue separation,
API transfer versus coordinator retention/deletion, signed-module migration
versus governed-schema execution, and request-unit-of-work scope. API-to-
contracts remains a clean positive graph case.

## Drift and remaining risk

No generated contract source exists at this foundation stage, so generated
contract drift is not applicable. No migration, lockfile, package-manager,
service process entry, workflow, scheduler, or Sprint ticket file changed.
The complete environment-dependent PostgreSQL test suite remains the later CI
gate; these architecture checks require neither Docker nor a Gemini API key.
