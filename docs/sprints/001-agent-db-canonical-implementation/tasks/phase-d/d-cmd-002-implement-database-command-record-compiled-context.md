---
id: D-CMD-002
phase: D
stage: 5
executionPhase: D
kind: command-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - B-030
  - D-017
unlocks:
  - D-064
parent: D-018
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-CMD-002: Implement database command `record_compiled_context`

**Phase:** D — Safe effects, context, and evidence  
**Track:** Database command boundary: §23.5  
**Kind:** `command-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-017`](d-017-create-immutable-compiled-context-snapshots-with-rendered-artifact-hash.md), [`B-030`](../phase-b/b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-018`](d-018-implement-record-compiled-context.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§23.5; §13`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`D-018`](d-018-implement-record-compiled-context.md)

## Objective

Implement database command `record_compiled_context`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1297: ## 13. Context, memory, artifacts, and communications
> L1298:
> L1299: ### 13.1 Context items
> L1300:
> L1301: `context_items` stores durable, versioned context units:
> L1302:
> L1303: - ID and tenant;
> L1304: - kind and authority class;
> L1305: - content artifact/reference and hash;
> L1306: - provenance principal, event, object, execution, and source;
> L1307: - valid/effective interval;
> L1308: - superseded item/version;
> L1309: - exact classification-profile, retention-profile, and content-schema versions;
> L1310: - timestamps.
> L1311:
> L1312: Authority classes include:
> L1313:
> L1314: - `canonical`: authoritative current business fact;
> L1315: - `evidence`: immutable source or observation;
> L1316: - `instruction`: approved operating instruction;
> L1317: - `preference`: soft guidance;
> L1318: - `summary`: derived compression;
> L1319: - `conversation`: communication history;
> L1320: - `hypothesis`: unaccepted interpretation.
> L1321:
> L1322: Derived or model-authored context never silently overrides canonical typed state.
> L1323:
> L1324: ### 13.2 Context links
> L1325:
> L1326: `context_links` associates an item with objects, cases, tasks, artifacts,
> L1327: principals, policies, or tenant-domain resources using a typed relationship.
> L1328: Access is the intersection of:
> L1329:
> L1330: - principal and case/object authorization;
> L1331: - item classification;
> L1332: - artifact visibility;
> L1333: - purpose and retention policy.
> L1334:
> L1335: ### 13.3 Context policies
> L1336:
> L1337: `context_policies` provides stable identity and immutable
> L1338: `context_policy_versions` define:
> L1339:
> L1340: - mandatory and excluded authority classes;
> L1341: - selection, ranking, recency, and diversity rules;
> L1342: - redaction and classification rules;
> L1343: - token/byte budgets and reserved sections;
> L1344: - live-reference and historical-mode behavior;
> L1345: - required unresolved signals, decisions, instructions, and evidence;
> L1346: - compiler compatibility and tests.
> L1347:
> L1348: `context_policy_bindings` scopes an exact version to tenants, organizations,
> L1349: workspaces, case/task/object types and instances, agents/agent versions, tools,
> L1350: or execution triggers. A binding records priority, validity, mandatory/overlay
> L1351: mode, and provenance.
> L1352:
> L1353: Primary binding scope order is explicit:
> L1354:
> L1355: 1. exact execution trigger;
> L1356: 2. task instance;
> L1357: 3. case instance;
> L1358: 4. object instance;
> L1359: 5. agent version;
> L1360: 6. agent;
> L1361: 7. task type;
> L1362: 8. case type;
> L1363: 9. object type;
> L1364: 10. workspace;
> L1365: 11. organization;
> L1366: 12. tenant;
> L1367: 13. platform.
> L1368:
> L1369: The first rank containing a valid primary binding wins; highest explicit
> L1370: priority applies only among bindings at that identical rank. Different primary
> L1371: versions tied at the same rank and priority fail closed—binding ID never chooses
> L1372: security-affecting behavior. Module-defined scope kinds must declare their rank
> L1373: in the signed module.
> L1374:
> L1375: All applicable mandatory overlays compose: classification/redaction takes the
> L1376: most restrictive result, budgets take the minimum, mandatory inclusions union,
> L1377: and an exclusion cannot remove a mandatory authority item. An unresolved hard
> L1378: conflict fails closed and creates attention. Published versions are immutable
> L1379: and cataloged. Every manifest and compiled snapshot records the complete ordered
> L1380: set of resolved context-policy/binding versions and the resolution hash.
> L1381:
> L1382: ### 13.4 Context manifest
> L1383:
> L1384: A context manifest is an immutable authorized selection:
> L1385:
> L1386: - tenant, case, task, execution, and principal;
> L1387: - complete ordered context-policy/binding version set, resolution hash, and
> L1388: token/byte budget;
> L1389: - ordered item IDs and exact versions;
> L1390: - every referenced resource type/ID, exact version or as-of watermark,
> L1391: valid/recorded time, and content hash;
> L1392: - query/reference descriptors for bounded live retrieval, including required
> L1393: purpose and authorization predicate version;
> L1394: - exclusions and redactions;
> L1395: - manifest hash and creation time.
> L1396:
> L1397: The manifest records **what was authorized and selected**, not final
> L1398: model-specific rendering. It is immutable evidence, not a bearer capability.
> L1399: Every live reference is reauthorized immediately before compilation and again
> L1400: before provider/tool use when the operation crosses a trust boundary.
> L1401:
> L1402: ### 13.5 Compiled context snapshot
> L1403:
> L1404: A compiled snapshot records **what was actually sent**:
> L1405:
> L1406: - manifest and execution;
> L1407: - rendered-input artifact and hash;
> L1408: - template, compiler, model, and tokenizer versions;
> L1409: - token and byte counts;
> L1410: - redaction result;
> L1411: - creation timestamp.
> L1412:
> L1413: The SDK request `Context` envelope remains request metadata. It is not stored as
> L1414: a substitute for context items, manifests, or snapshots.
> L1415:
> L1416: ### 13.6 Context precedence
> L1417:
> L1418: Default precedence is:
> L1419:
> L1420: 1. current typed domain state and case projection;
> L1421: 2. effective deterministic policies and requirements;
> L1422: 3. current accepted decisions;
> L1423: 4. current authenticated user request or instruction;
> L1424: 5. immutable source evidence;
> L1425: 6. versioned operating instructions;
> L1426: 7. preferences;
> L1427: 8. summaries and conversations;
> L1428: 9. hypotheses.
> L1429:
> L1430: A current user request may ask to change state or supersede a decision, but it is
> L1431: not itself canonical truth and cannot bypass policy. The corresponding command
> L1432: or new decision must be accepted before the projection changes.
> L1433:
> L1434: Historical context mode reconstructs versions valid at a requested time or event
> L1435: sequence. Hybrid mode includes historical evidence plus clearly labeled current
> L1436: policy. The two must never be silently mixed.
> L1437:
> L1438: Every tenant module declares whether and how each resource supports historical
> L1439: versions: immutable row versions, bitemporal rows, event reducer, or snapshot
> L1440: artifacts. Historical reconstruction fails explicitly with
> L1441: `historical_version_unavailable` when an exact requested version cannot be
> L1442: proved; it never substitutes a current mutable row.
> L1443:
> L1444: ### 13.7 Artifacts
> L1445:
> L1446: `artifacts` is an evidence object containing:
> L1447:
> L1448: - ID and tenant;
> L1449: - media/type, immutable version, size, URI;
> L1450: - content hash and optional signature;
> L1451: - creator, source event, exact classification/retention profile versions, legal
> L1452: hold;
> L1453: - publication/finalization state and timestamps.
> L1454:
> L1455: Artifact bodies live in object storage. A new version receives a new immutable
> L1456: artifact record. `artifact_links` associates versions with objects, cases,
> L1457: tasks, executions, events, decisions, actions, evaluations, and context items.
> L1458:
> L1459: ### 13.8 Communications
> L1460:
> L1461: Communications are first-class case history, not merely transient messages.
> L1462: `communications` contains:
> L1463:
> L1464: - ID, tenant, case and related objects;
> L1465: - direction, channel, participants, and external message/thread IDs;
> L1466: - subject and body artifact;
> L1467: - status: `draft`, `approved`, `sent`, `delivered`, `failed`, `received`;
> L1468: - action and provider-attempt references;
> L1469: - occurred/recorded timestamps and classification.
> L1470:
> L1471: Sending is an external action. A `sent` projection requires provider evidence or
> L1472: an explicit reconciled outcome. Draft content and sent content are separate
> L1473: immutable artifact versions.
> L1474:
> L2774: ### 23.5 Execution and context
> L2775:
> L2776: - `start_execution`, `record_execution_step`, `finish_execution`;
> L2777: - `record_model_call`, `record_tool_call`;
> L2778: - `create_checkpoint`;
> L2779: - `create_context_manifest`, `record_compiled_context`;
> L2780: - authorized artifact/context queries.
> L2781:

## Scope

### In scope

- Implement database command `record_compiled_context`.
- The focused validation needed to prove: `record_compiled_context` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- The smallest implementation change that fulfills the objective in the package established by A-001.
- Focused positive, negative, and relevant concurrency/idempotency tests.
- Generated artifacts or documentation only when directly affected.

## Implementation steps

1. Read `§23.5; §13` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest versioned input/output signature for: Implement database command `record_compiled_context`.
4. Start one database transaction and establish the trusted platform-administrator or tenant/principal/request/correlation/attempt context assigned to this command. Never trust a caller-supplied tenant identifier.
5. Acquire only locks or compare-and-set versions required by the cited lifecycle; validate tenant-preserving identity, capability, policy, state-machine guard, evidence, and current fencing token only where the canonical command requires them.
6. Write every immutable input/decision/version/attempt record, projection change, event/stream position, policy/signal result, and outbox/timer row assigned by the cited source in that same transaction.
7. Map idempotent replay and every rejection to a stable typed result without leaking cross-tenant existence.
8. Add direct database-function tests plus API-boundary integration tests using the least-privileged command role.
9. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
10. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Same-key replay and different-payload conflict.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] `record_compiled_context` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Parallelization and file ownership

- This ticket may run in parallel once its dependencies are complete.
- Before editing, claim the smallest owning migration/module/route/test files in the coordination system.
- Do not run in parallel with another ticket editing the same migration, generated contract source, state-machine definition, or golden fixture.
- Prefer adding a new focused migration/test file over editing a broad shared file.

## Validation and handoff

The implementing agent must leave:

1. exact files changed;
2. migration or contract identifiers added;
3. focused test commands and results;
4. lint/type-check commands and results;
5. generated-artifact drift result when applicable;
6. security/concurrency/idempotency cases exercised;
7. any remaining risk or explicitly blocked dependent ticket.

A handoff without executable evidence is incomplete.
