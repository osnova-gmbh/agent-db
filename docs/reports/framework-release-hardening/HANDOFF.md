# AgentDb invoice processor handoff

## Scope and source identity

This handoff covers only the existing invoice processor in `osnova-gmbh/agent-db`. No sibling repository, production deployment, provider, or credential change is included. [PR 281](https://github.com/osnova-gmbh/agent-db/pull/281) merged head `0bf1d478f4ed4e82827af85d9aafa1e5cb4a7c59`, based on `b5331d3c4e185272e02e9ee1f367dafcb6f061b0`. The checkout was clean before this handoff document was added.

**PR 281 merge SHA: `d76994cc543c0e989fad2d39afee7708bdf64c49`.** All eight checks passed on the exact PR head in [CI run 37673967208](https://github.com/osnova-gmbh/agent-db/actions/runs/37673967208): unit, contract, architecture, database-integration, end-to-end, object-store, backup-restore, and validate. The full hosted PostgreSQL gate passed 83 files and 425 tests. The first hosted run found stale canonical-client and migration-list fixtures; the merged head includes their verified repairs. Independent feature review approved the final diff, and the final security re-audit found no issues.

## Credited work and current change

| Card | Evidence and outcome |
| --- | --- |
| D01 | Resource calling conventions, [PR 278](https://github.com/osnova-gmbh/agent-db/pull/278), merged as `65a1948e0bbe613a527b7287dcc2e41e049fa091`. The assignment credits eight checks. No reimplementation here. |
| D03 | Immutable response replay, [PR 279](https://github.com/osnova-gmbh/agent-db/pull/279), merged as `81878acb592d90b2643048df25b4f3902fb3035a`. The assignment credits eight checks. No reimplementation here. |
| D02 | [PR 281](https://github.com/osnova-gmbh/agent-db/pull/281) merged as `d76994cc543c0e989fad2d39afee7708bdf64c49`. It compares complete canonical object type contracts before publication, restricts adoption of the exact historical invoice contract, and makes a cross-version natural-key collision return `version_conflict` without creating another object. The [registry change](../../../packages/deployment/src/modules/registry.ts), [contract check](../../../packages/deployment/src/modules/object-types.ts), and new [migration 181](../../../migrations/core/000181__module_object_type_conflict.sql) are the implementation. |

The D02 migration is forward only and leaves historical migration bytes unchanged. Its raw file SHA-256 is `73f57fa65c02b5227ef8bcd9e60adec2a6f63f5ec58fda9bace450cd2959c00e`. The current [release manifest](../../../docs/release-manifest.json) names schema head `000181__module_object_type_conflict`; the hosted full PostgreSQL gate verified the migration ledger.

## Exact contracts and artifacts

| Artifact | Identity |
| --- | --- |
| [OpenAPI contract](../../../docs/openapi.json) | SHA-256 `c849f8dae9d191a2127e313dd5ed817e6a10dde50d25421544a1c543cae78f60`; API version `0.1.0` |
| Generated TypeScript client in [release manifest](../../../docs/release-manifest.json) | SHA-256 `bef148bfb89735a36db88aa28101cc3c5ba0f3d7147e02675199b44493e598b4`; SDK surface `1/0.1.1` |
| [Custom generated Python client](../../../clients/python/agentdb/generated.py) | SHA-256 `ecd9516216517b5aaefdbfdca300c66f3f5a026256495adbe315b4c8e04fbada` in the release manifest; package version `0.1.1` |
| [Canonical Python candidate](../../../clients/python-canonical/AGENTDB_CLIENT_CANDIDATE.json) | Unpublished `agentdb-client` `0.2.7`; generated-package SHA-256 `8413ad446c4e18935e2e9eca63da05798c3acb7138eb98b312684fdd7bb81937`; marker source commit `38447a5eb04f163316562daa387f3f20f575fcba` |
| Locally built canonical Python wheel | Unpublished wheel SHA-256 `0cdf3a64d1854bd85d4163ebb4b38a690123a4d6fe27ce444b563d922cb5b999`; installed into an isolated environment for the local Python tests. Release/publication remains pending. |
| [Approved invoice package provenance](../../../tests/workspace/fixtures/invoice-package/provenance.json) | `cogit.invoice` `1.0.0`, artifact SHA-256 `3d1e2e428dd9048110d47a11d13df81bd433d9ae588656831aae2c12cbb6c648`, from Library commit `c46d094a4b3aff916945461f3a21e2c26e268171` |
| [Invoice bundle manifest](../../../tests/workspace/fixtures/invoice-package/bundle/manifest.json) | Raw file SHA-256 `8af7bf15b1c038c27ce54c7758c1b3c269851616eb9b196be7e0ffe5dc12fb25`; platform schema range 177–199, seven package migrations, 19 exports, one resource, two event types |

D02 binds the exact approved `invoice-documents` resource commitment `827cb32d70148d72a723d21cf5cd934467543846bb91aea862df2049c26d27d0` and modern object contract commitment `c44e891cbf93ad70bdc8f59f2bb7090e0ded7c49ddd4e69cf051d2bdc86f8cba`. The only historical adoption exception is `invoice_document` version 1 with `{moduleKey: 'cogit.invoice.v1', schemaVersion: 1, storage: 'tenant_domain.invoice_documents'}` and the exact approved invoice artifact. The historical object row is not rewritten. The [invoice installation and schema-167 adoption fixture](../../../tests/workspace/invoice-package.postgres.test.ts) and [module installation/collision fixture](../../../tests/workspace/module-installation.postgres.test.ts) exercise these commitments. [Canonical client provenance](../../../clients/python-canonical/agentdb_client/candidate.json) is an unpublished candidate, not a published release.

## Local validation collected for D02

All listed suites passed with zero skips. These are focused local receipts; the complete local `test:postgres` suite was not claimed.

| Validation | Collected result |
| --- | --- |
| Build, lint, formatting, generated-contract check, fixture-pilot type-check | Passed |
| Unit | 43 files, 359 tests passed |
| Contract | 31 files, 187 tests passed |
| Architecture | 2 files, 5 tests passed |
| Cold PostgreSQL: module installation and legacy hooks | 2 files, 20 tests passed |
| Cold PostgreSQL: invoice package | 1 file, 6 tests passed |
| Cold PostgreSQL: D03 replay | 1 file, 13 tests passed |
| Cold PostgreSQL: migration runner | 1 file, 2 tests passed |
| Cold PostgreSQL: context event producers | 1 file, 23 tests passed |
| Cold PostgreSQL: claim materialization | 1 file, 4 tests passed |
| Cold PostgreSQL: queue install and reconciliation boundary | 2 files, 2 tests passed |
| Foundation bootstrap stack | 1 file, 1 test passed |
| Canonical Python `0.2.7` in isolated environment | 17 of 17 tests passed; independent `python -I` installed-package typed-deserialization smoke passed |
| Production dependency audit | `pnpm audit --prod --audit-level=moderate`: no known vulnerabilities |
| Exact-head hosted CI | Eight checks passed in [run 37673967208](https://github.com/osnova-gmbh/agent-db/actions/runs/37673967208); full PostgreSQL 83 files/425 tests passed |

The [invoice fixture](../../../tests/workspace/invoice-package.postgres.test.ts) covers the installed package over canonical HTTP, same invoice identity through two registered producers, separate provenance and grant revocation, foreign-tenant denial, and adoption of real schema-167 booked history without changing historical rows, settings revisions, or durable events. The focused [D02 module fixture](../../../tests/workspace/module-installation.postgres.test.ts) covers equal-contract republish, changed type/enum/optionality/storage/ownership, transaction rollback, natural-key conflicts and races, and tenant isolation.

## Deferred cards under the invoice-only assignment

The original card contracts remain open. No current invoice acceptance failure has been shown to require the following general framework work.

| Card | Reason to defer now; prerequisite or consumer |
| --- | --- |
| D04 | The invoice fixture does not show two independent modules sharing a capability name or a scoped-grant collision. A later implementation must preserve core/unscoped authority and hand its exact scope wire shape to D07. |
| D05 | No invoice deployment-lock contention failure is demonstrated. The migration/global and tenant lock paths still need the card's bounded-deadline proof before D06. |
| D06 | No invoice test replaces a package, installation, or deployment while affected nonterminal work remains. The tenant-B synthetic upgrade has no installation dependency. Drain/hold races and Core orchestration handoff need D05 first. |
| D07 | Current invoice effects use server-side authorization; no failing invoice claim needs a new effective scoped-capability snapshot. D07 depends on D04 and publishes the wire fixture to Runtime R04. |
| D08 | The historical invoice test adopts schema-167 booked data into package v1; it does not prove a v1-to-v2 resource alias and retained old-type reads. It needs D01–D03 and the Template evolution fixture. |
| D09 | There is no old/new agent executable cohort or v1 retry after v2 agent activation in the invoice fixture. Retained eligibility/readiness requires D06 and coordinated Runtime R13. |
| D10 | The invoice test admits, claims, and executes managed processing without checkpoint-to-park-to-replacement-claim continuation. This broader contract needs D06 and Runtime R02's failure contract; R07 consumes it. |
| D11 | Invoice financial review uses existing action authority; the fixture does not show the general decision-before/after-park ordering problem. The durable decision contract needs D07/D10 and Runtime R09. |
| D12 | No invoice acceptance case requests a canonical per-run model-spend reservation/cap. The generic spend protocol needs D10 and Runtime R10. |
| D13 | Invoice stage and action events already use the [processing event migration](../../../migrations/core/000163__processing_stage_events.sql), package observation/booking events, and the [event coverage contract](../../../docs/proposals/invoice-processing-event-coverage.md). No missing required invoice audit write is demonstrated. Generic extension needs D10 and Runtime R14. |
| D14 | The approved v1 invoice package already declares bounded schemas, a settings validator, and evidence validators/material queries. No richer-model lowering failure is shown. The broader semantic vocabulary needs D01/D02, existing enum fixes, and handoff to A03. |

## Pending closure and consumers

Consumers may use the exact reviewed [release manifest](../../../docs/release-manifest.json), [OpenAPI](../../../docs/openapi.json), generated clients, and immutable invoice package identities above. The locally built canonical Python wheel remains unpublished and is retained at `C:/cogit/cogit-core/.worktrees/framework-release-hardening/agentdb-invoice-successor/dist/python-canonical/agentdb_client-0.2.7-py3-none-any.whl` for verification; its SHA-256 is recorded above. The four-repository invoice assembly acceptance remains pending; this AgentDb handoff does not claim completion of another repository's work.
