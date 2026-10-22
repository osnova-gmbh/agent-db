# Bounded processing reads and request timing

This is a code, SQL, contract and test change. No prompts, model selection, grants, pool sizes or existing checksummed migrations change.

## Problem and API

An invoice page previously fetched each processing item and its current run separately. These calls repeat authentication, membership lookup, pool checkout and transaction context. The live application has separate data and core identities: the data identity can read invoice observations but cannot read core processing; the client identity has the inverse module visibility. Combining their privileges would be incorrect.

`POST /v1/tenants/{tenantId}/processing-items/queries/batch` accepts the closed body `{ "processingIds": ["uuid"] }`, with 1–50 unique IDs. It returns `contractVersion: 1`, `generatedAt`, and an input-ordered `items` array. Each item contains `processingId`, `status: available|unavailable`, `processing`, and the current `run` pins (`runId`, `installationId`, `versionId`). Unavailable entries have null processing/run and do not distinguish absent from unauthorized resources. Existing singular reads/writes retain their contracts.

[Migration200](../migrations/core/000200__processing_batch_read.sql) implements one set-based data statement. The join requires `g.revoked_at IS NULL AND 'run.read'=ANY(g.permissions)` for the current tenant/principal. The tenant path is checked against the bound request tenant. There is no authorization cache or per-row permission function call. Core serialization uses the same `core.processing_item_json` as the singular API; that function can perform bounded indexed subqueries internally. The new driver counter counts driver commands, not every SQL statement executed inside a database function.

The application pairs this call with the separately authorized invoice `queue.page` export, version1.0.0/contract`invoice.eval.queue.page.v1`, in `cogit.invoice.eval`1.2.1. That export provides current mailbox source IDs and proven observation snapshots. It does not claim complete history. Snapshots cannot authorize financial actions.

## Installation and compatibility

1. Apply AgentDB migration200 and release its matching API/generated clients.
2. Publish/install the reviewed `cogit.invoice.eval`1.2.1 bundle, which requires schema200. Follow its existing maintenance/consolidation procedure when migration000005 has not yet been applied, including fresh full-bundle installations.
3. Release the application adapter. Keep its explicit degraded legacy path until both capabilities are available.

Use installed catalog/export discovery and actual bounded route responses. A scoped404 alone does not prove a capability is absent; it can mean it is invisible to the caller. Authentication/network failures must not be relabeled as capability absence. Module-first deployment on an older core is disallowed by the module manifest. This work did not upgrade or restart the shared18080 API or55529 database.

Fresh installations of the companion `cogit.invoice` module require its separately approved1.1.1 release for schema200. [object-types.ts](../packages/deployment/src/modules/object-types.ts) keeps exact reviewed artifact commitments for historical1.0.0, published1.1.0 and current1.1.1; “neither resource similarity nor a version claim authorizes a new artifact.” Normal explicit artifact approval, platform bounds and immutable registration checks still apply. Every stored trusted seed must match its own exact manifest and resource commitment.

The new1.1.1 artifact supports fresh installation and transitions from0.0.0 or1.1.0. Its manifest deliberately excludes1.0.0: that older cohort's export schemas differ under the same function/contract identities, and [catalog.ts](../packages/deployment/src/modules/catalog.ts) continues to reject that unsupported transition. Existing1.0.0 installations survive the forward core upgrade; tests preserve the immutable historical artifact and prove retained data, settings, bindings and financial evidence. Supporting a1.0.0 module upgrade requires a separate versioned contract migration.

Only legacy settings input aliases may gain optional properties. [settings-schema.ts](../packages/deployment/src/modules/settings-schema.ts) retains every old property, type, enum, numeric bound and size bound, preserves required fields and closed objects, and rejects newly required properties using own-property checks. Published legacy alias rows remain unchanged; installed module validators enforce the package's settings. Export and output-contract compatibility checks are unchanged. These are code and release-contract changes, with no prompt changes.

## Telemetry

`database.duration_ms` separates identity, membership and request checkouts, then BEGIN, context, driver SQL, COMMIT and ROLLBACK. `database.driver_statements` counts those commands; `database.pool_connections` samples total/idle/waiting counts. As [request-timing.ts](../packages/database/src/request-timing.ts) states: “Driver elapsed time includes network/server wait; it is not server execution time.”

API timing adds authentication and JSON serialization phases, plus a one-second event-loop mean delay/utilization sample. All new metric labels are fixed enums. No SQL text, values, tokens, tenant IDs, resource IDs or invoice payloads are recorded. Exporter failure cannot change a successful operation. Monitors/timers stop when the API closes.

## Measured results — 22 October2026

The reviewed cross-repository fixture uses real isolated PostgreSQL and AgentDB with16 synthetic mailbox invoices. It loads the actual library query SQL/export, validated against the full bundle checksum, into a minimal test observation store with tenant RLS. It does not simulate a complete historical module upgrade. Thirty alternating samples compare32 singular processing/run calls with two sequential data/core calls. The before workload excludes display snapshot reads; the after workload includes them. This is conservative for request count but is not a claim of byte-identical work.

| Layer                  | Before p50/p95 | After p50/p95 |
| ---------------------- | -------------- | ------------- |
| API page, milliseconds | 101.62 /206.01 | 36.81 /53.79  |
| API requests           | 32             | 2             |

The first pair was108.25→41.59ms. The after maximum216.18ms exceeded the before maximum208.68ms, so batching does not eliminate host scheduling outliers. A prior run during concurrent full suites measured491.72→144.03ms p50 and5008.95→2410.67ms p95; its raw samples are retained separately. Report variability rather than selecting only the fastest run. The earlier preliminary123.23→42.80ms result preceded the final schema/budget fixes.

For the same16-row core batch, PostgreSQL `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` reported execution p502.290ms/p953.855ms, with tenant context already established. This excludes network/BEGIN/context/COMMIT. The driver transaction measured9.692/21.434ms; the driver SQL phase4.014/7.110ms; pool checkout0.025/0.103ms. Six new `pg.Client.connect()` handshakes measured9.266/13.894ms. Thirty driver transactions emitted120 commands (BEGIN/context/data/COMMIT); the fixture omits the production queue nonce. These measurements explain repeated request/setup overhead; they are not a SQLite-versus-PostgreSQL engine benchmark or a production SLA. No speculative indexes or pool resizing were justified.

Raw local receipts are in `artifacts/queue-performance/http-reviewed.json`, `database-reviewed.json` and the `*-contention.json` files. They are deliberately excluded from the source commit. The application repository owns gateway/browser/render measurements and the real-service legacy comparison.

## Verification and reproduction

Normal build, generated contracts, architecture boundaries and new lint checks pass. The configured unit suite exercised401 cases and contract suite197 cases. Initial failures from explicit migration/test inventories, unsupported conditional test skipping, Windows taskkill sandbox access and concurrent client-generation/probe timing were resolved and the affected groups rerun; no assertion was weakened. Final receipts: `unit-final.log`, `unit-rerun.log`(62passed plus inventory failure), `unit-inventory-final.log`(5passed), `contract-final.log`, `contract-rerun.log`(14passed), `architecture-final.log`(5passed). Dependency audit has zero advisories after Vitest4.1.12, Vite7.3.7 and DOMPurify3.4.17 patches.

Core real-Postgres tests4passed: singular parity, bounds/duplicates, ordering, same/cross-tenant denial, changed versions and revoked grants. Cross-repository tests6passed: split identity, pagination, unauthorized state-filter side channels, authorized output shape, oversized evidence, incorrect PDF/source provenance, and full50-row output limits. Invoice publication tests116passed and the built wheel's new migration matches its manifest and source. A standalone `tsc -p tests/workspace/tsconfig.json` is not a supported whole-suite typecheck (inherited rootDir/import-extension failures); normal `pnpm build` succeeds.

To repeat the cross-repository check, set `AGENTDB_INVOICE_QUEUE_BUNDLE` to the invoice package's `src/cogit_agent_invoice_processor/eval_database` directory and run `pnpm test:queue-profile`. Missing input fails explicitly. `AGENTDB_QUEUE_PROFILE_HOLD=1` temporarily exposes the synthetic API18843; write exactly`release` to `artifacts/queue-performance/release-fixture` to finish early. Use only the owned fixture; never point it at the shared database.

The final release compatibility proof additionally installs the actual approved invoice1.1.1 and eval1.2.1 bundles at schema200 and upgrades actual invoice1.1.0 from schema199 through200 to1.1.1. Four PostgreSQL cases pass, including explicit approval, modified-artifact, unknown-first-version and malformed-seed rejection. The retained path preserves one synthetic document, nine migration records and one installation binding after normal worker completion. Seventeen settings-alias cases cover optional additions, inherited property names and rejected constraint changes. Local full unit validation passed417 of418 cases; its sole failure was the exact test-file inventory, then corrected with explicit new-file/config assertions and a passing five-case rerun. Architecture checks pass. Required CI reruns all configured checks on the final committed source.

To repeat full release installation, set `AGENTDB_INVOICE_CURRENT_BUNDLE`, `AGENTDB_INVOICE_PREVIOUS_BUNDLE` and `AGENTDB_INVOICE_QUEUE_BUNDLE` to the exact1.1.1, published1.1.0 and eval1.2.1 bundle directories, then run `pnpm exec vitest run --config vitest.invoice-release.config.ts`. The test fails if any bundle is missing and verifies the exact prior1.1.0 digest. Its current/evaluation approvals are computed from validated supplied manifests; production bootstrap pins independently constrain the supported invoice artifact. Receipts are `invoice-current-release-final-verified.log`, `invoice-current-release.json`, `settings-alias-unit.log` and `current-release-unit-inventory.log` under the local artifact directory.
