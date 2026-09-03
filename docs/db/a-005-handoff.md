# A-005 independent CI suite handoff

## Suite boundaries

The root exposes `test:unit`, `test:contract`, `test:architecture`,
`test:postgres`, `test:object-store`, and `test:stack`. One Vitest projects
configuration assigns files by execution-tier suffix, so membership is
deterministic and non-overlapping. The stack suite owns packaged runtime
acceptance; lower-level PostgreSQL lifecycle, role, migration, queue, and
runtime-pool tests belong to the PostgreSQL suite.

The architecture command reuses `tests/architecture/package-graph.json`, all
three A-004 check scripts, the ten negative fixtures, the architecture Vitest
assertions, and `tests/architecture/tsconfig.json` capability/request-scope
assertions. CI does not carry a second boundary definition.

## Failure and Compose behavior

`pnpm test:suite-failures` selects a deliberate fail-fast fixture for each root
suite and requires every command to return nonzero for that fixture. Normal
suite execution never selects a failure. PostgreSQL, object-store, and stack
tests depend on architecture in CI. Their tests use the PostgreSQL 17 image pinned in
`infra/compose/compose.yaml`; test `finally` blocks and unconditional CI cleanup
run Compose down with volumes and orphans removed.

## Contract deferral

The contract suite covers the committed role, migration-input, security,
toolchain, and lockfile contracts. Generated OpenAPI/SDK artifacts do not exist,
so generated-contract drift is owned by A-084 and JSON/date/additive-field
round-trip behavior is owned by A-085. No placeholder or hand-written generated
contract was added.

## Publication evidence

The workflow-bearing implementation was published through a trusted
control-plane recovery after the least-privilege Factory App correctly refused
to write `.github/workflows/ci.yml`. All five independent jobs passed in CI run
`33143053631`.

## Validation

Run all five root suite commands, `pnpm test:suite-failures`, `pnpm lint`, and
`pnpm typecheck`. No migration or contract identifier was added; this ticket
changes test orchestration only.
