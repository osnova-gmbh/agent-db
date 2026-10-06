# Faster PostgreSQL test fixtures

## Current rollout

The normal PostgreSQL command covers every original test: 56 latest-schema files
use independent copies of one migrated baseline, and 23 migration, installation
or lifecycle files keep their cold fixtures. Six additional real PostgreSQL
checks cover copy isolation, hardening, baseline immutability, cleanup ownership,
connection routing, and concurrent clone hardening confined to each copy. New
unlisted files default to cold fixtures.

`pnpm test:postgres` builds the product, verifies the MinIO fixture image, and runs
both `postgres` and `postgres-reuse` projects. The cold project stays serial. The
reuse project uses isolated Node processes and accepts only one or two workers
through `AGENTDB_POSTGRES_WORKERS`; the verified default is two. HTTP fixtures use
allocated loopback ports and carry their actual address
through API restarts. Runtime clients retain their original database roles.

`pnpm test:postgres:reuse` runs only the converted files and fixture proofs. Set
`AGENTDB_FIXTURE_PILOT_MODE=cold` to compare the original fixture path for those
56 files; baseline-only proofs are excluded in cold mode. The smaller
`test:postgres:pilot` comparison remains available. `type-check:postgres:pilot`
strictly checks the new fixture infrastructure and both configurations; CI runs
this check in its unit job.

Failed setup closes registered runtime resources before dropping its owned
database. Direct fixture cleanup records whether cold setup actually started;
failed copy acquisition cannot fall through to resetting a cold project.
Database names and a sealed-template ownership marker gate clone/drop operations.
The fixture administrator remains inside test setup and native SQL inspection.

## MinIO image reuse

CI restores an image archive keyed by operating system, architecture, Dockerfile
and builder script. The cache action is pinned to an immutable official commit,
and GitHub's branch/pull-request cache scope applies. Only the fixture image is
exported; database volumes, containers and runtime credentials are excluded.

The builder accepts an existing image only when its recipe hash and pinned MinIO
source revision match. A missing, stale or unreadable image triggers the pinned
build. An unreadable cached archive also falls back to the builder. Exact cache
entries are immutable: an invalid entry can require repeated rebuilds until
eviction or a recipe/key change. MinIO fixture ports now bind to loopback.

The first local build completed successfully. A new process verified and reused
the resulting image in 312 milliseconds. All four real object-store tests passed,
including a MinIO container restart. Hosted cache measurements are recorded in
[PR #275](https://github.com/osnova-gmbh/agent-db/pull/275).

## Initial three-file pilot

Build a pilot on `codex/database-test-fixture-pilot`, starting from merged main
`b47c2b560060ea28e1165d3b1c7eefe6dee04ee4`, in the existing clean AgentDb checkout.
The previous merged feature branch and its retained checkout remain recoverable.

The pilot covers worker-claim concurrency, principal membership lookup and exact
artifact/context retrieval. Their assertions remain unchanged. A separate Vitest
configuration runs these files against either the original cold fixtures or one
dedicated, uniquely named PostgreSQL container with a migrated template. The
normal PostgreSQL suite keeps its existing configuration during this first step.

Provision roles using one fixture-owned connection, apply the real migration
history and queue installation once, then close template connections and disable
connections to the template. Each file creates a new database copy, reapplies
database grants/settings (PostgreSQL does not clone these), seeds its original
data, and drops only its database after closing pools. No existing database or
container may be reset. Generated names, loopback endpoints and ownership are
validated before creation/cleanup; administrator credentials stay in test code.

Record startup, role provisioning, migrations, queue installation, cloning,
per-file teardown and suite wall time. Compare the three files on the same local
machine with the same assertions and cached images. Add real PostgreSQL checks
for clone isolation, baseline immutability, restricted runtime privileges and
cleanup. Keep serial execution for the pilot. Review the diff and run build,
type-check, lint and formatting checks before reporting results.

Plan critique corrections: clone ACLs/settings must be reapplied; fixed role
passwords cannot be changed per file in a shared cluster; a sealed template must
have no active sessions; direct client connections in the chosen tests must use
the actual fixture endpoint; restart and historical fixtures must remain cold.
Docker Desktop must be running before runtime comparisons. Larger adoption,
parallel workers and image-cache changes follow measured pilot evidence.

## Run the pilot

`pnpm test:postgres:pilot` runs the three original behavior tests and the new
isolation, permission, ownership and cleanup checks. The pilot stays serial.
`pnpm type-check:postgres:pilot` checks the new fixture infrastructure strictly.
The historical workspace test tsconfig is not the repository's build gate and
cannot currently check the whole test tree: it has pre-existing import/rootDir
and missing declaration configuration problems. The scoped pilot config uses
the already locked pg declarations; production build/type-check stays unchanged.

For a direct comparison, set `AGENTDB_FIXTURE_PILOT_MODE` to `cold` or `reuse` and
run the separate pilot configuration filtered to the three original files. Use
the same Docker images, network setup, reporter and test selection for both.
Timings include startup and cleanup when measured around the complete process.
During the initial pilot, the normal command still used all original cold fixtures.

This local host exhausted Docker's default network address pools. Runtime checks
used a temporary Compose override for Docker's existing bridge in both modes,
without deleting existing networks. The pilot honors an explicitly supplied
`AGENTDB_TEST_COMPOSE_OVERRIDE_FILE`; ordinary CI can use its normal private
network. Test database passwords are generated and endpoints bind to loopback.

## Measured result: 2026-10-06

One local comparison used the same three original files and assertions, one
worker, cached PostgreSQL images, and the same network override. Measurements
wrap the complete Vitest process, including database setup and teardown; they
exclude the production build and MinIO image preparation.

| Fixture mode                                     | Original tests passed | Complete process | Vitest duration |
| ------------------------------------------------ | --------------------: | ---------------: | --------------: |
| Original cold fixture per file                   |                     3 |        178.029 s |        176.46 s |
| One migrated baseline, independent copy per file |                     3 |         42.082 s |         36.07 s |

The complete process was 4.23 times faster, with 76.36% less elapsed time. Cold
role provisioning took 20.0–29.0 seconds per file and database hardening took
8.5–8.8 seconds per file. The baseline performed both through one PostgreSQL
connection in 228 milliseconds. Full core migrations took 1.3–1.5 seconds per
cold fixture and 5.0 seconds in the comparison baseline. Other baseline runs
took 1.4–4.1 seconds, so migration timing varies with local load. Cloning plus
database grants/settings took 213–363 milliseconds per original file.

This established the pilot result, not a prediction for all 79 files or GitHub CI.
Parallel execution and MinIO caching were outside that initial comparison.

## Initial pilot verification and review

- The final reuse run passed all seven PostgreSQL checks across four files:
  the three original behavior checks and four checks for data/clock isolation,
  restored database hardening, sealed baseline/idempotent cleanup, and rejection
  of a different run's ownership marker.
- Six unit checks passed for invalid fixture boundaries and safe database SQL
  construction. These check rejected input and resulting SQL, rather than
  replacing PostgreSQL behavior with mocks.
- Production build, scoped strict fixture type-check, targeted ESLint,
  formatting and whitespace checks passed. The scoped type-check limitation
  above still applies to the historical workspace test tree.
- The dependency audit reported no known vulnerabilities. The local code review
  checked bootstrap credentials, SQL identifiers, loopback endpoints, ownership
  validation before creation/deletion, and cleanup on setup failure. This was a
  local review; no independent agent review or full production audit is claimed.
- After teardown, Docker had no containers, volumes or networks with the pilot's
  generated project prefix. Cleanup did not require pruning existing networks.

Review decision: approve this serial pilot. Preserve historical migrations,
installation and PostgreSQL restart tests on their dedicated cold fixtures.

## Rollout validation

The initial expanded diagnostic run exposed lost non-enumerable pool passwords
and an incomplete environment in the routing proof. Both were corrected. That
run is excluded from acceptance and speed comparisons. The first parallel run
also exposed a schema hardening statement executed in the administrative database.
Cloning now applies hardening while connected to its own copy; a concurrent-copy
regression verifies that the administrative schema keeps a sentinel grant.
Failed runs are excluded from timing comparisons. Independent source review
also found setup-failure cleanup gaps; the corrected paths passed re-review.

The final comparison used the same 57 files, 336 checks, default reporter, cached
images and temporary local network override. Both complete-process measurements
include baseline startup and teardown, and exclude product build and MinIO image
preparation. No other local test run overlapped either measurement.

| Reuse workers | Files passed | Checks passed | Complete process | Vitest duration |
| ------------- | -----------: | ------------: | ---------------: | --------------: |
| One           |           57 |           336 |        333.854 s |        331.24 s |
| Two           |           57 |           336 |        174.490 s |        172.07 s |

Two workers used 47.73% less elapsed time in this local comparison, a 1.91-times
speedup. This is one measured pair, not a prediction of hosted CI duration. An
earlier successful two-worker run used verbose reporting and took 170.281 seconds;
it is not part of this matched comparison. Its detailed phase output measured
role provisioning at 127 milliseconds, migrations at 1.699 seconds, and cloning
plus copy-specific hardening at no more than 202 milliseconds per attempt.

The 56 converted files retain all 330 original checks; six additional checks
verify fixture behavior. Three representative cold paths also passed all six
checks: publication API, principal directory and pg-boss maintenance. All 2,354
original PostgreSQL expectation calls retain their expected outcomes, allowing
only fixture-routing arguments and formatting normalization. Permission and
producer introspection receive the actual fixture connection. The suite-wiring
source count includes the two added test files.

The first hosted run passed every CI job, including the final aggregate gate, on
commit `ed04521aafae56eca450fb3b7f3b2a934d813ac2`:
[run 37522723955](https://github.com/osnova-gmbh/agent-db/actions/runs/37522723955).
All 80 PostgreSQL files and 401 checks passed: 57 files/336 checks in the reused
project and 23 files/65 checks in the cold project. Vitest took 539.08 seconds,
compared with 1,192.18 seconds in the original run with 79 files/395 checks.
The PostgreSQL command took 548 seconds, with a separate 221-second cold-cache
MinIO preparation step. Their combined 769 seconds compares with 1,372 seconds
for the previous command, which included MinIO preparation: 43.95% less elapsed
time. The complete new database job took 791 seconds, including dependency
installation and job cleanup. Moving image preparation outside the command is
not counted as a fixture performance improvement.

Fresh independent reviews approved the final fixture, cleanup, configuration
and image-cache changes with no unresolved security or correctness findings.
Hosted CI covers production and fixture typing, full unit/contract/architecture
and runtime suites, formatting, lint, clean builds and suite-failure enforcement.

## Staged plan

1. Converted 56 compatible files in reviewed groups and retained 23 cold files.
   Original assertions are preserved; real isolation and permission proofs plus
   representative cold compatibility checks passed.
2. The complete first hosted CI run passed. HTTP fixtures use allocated ports,
   processes are isolated, and shared helpers carry their actual connection
   metadata rather than changing process-wide configuration.
3. One- and two-worker comparisons passed the same 336 checks; two is the verified
   default and the maximum. Migration, lifecycle and installation proofs remain
   on their dedicated serial fixtures.
4. Recipe-keyed MinIO image caching is implemented and its first hosted miss
   succeeded. The cache-hit validation and measured contribution are recorded in
   [PR #275](https://github.com/osnova-gmbh/agent-db/pull/275).
