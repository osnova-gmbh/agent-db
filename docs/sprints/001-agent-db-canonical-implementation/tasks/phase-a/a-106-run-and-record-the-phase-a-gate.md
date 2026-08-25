# A-106: Run and record the Phase A gate

**Phase:** A — Executable foundation  
**Track:** A.6 API and contract baseline  
**Kind:** `gate`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-091`](a-091-add-the-complete-phase-a-two-tenant-isolation-suite.md), [`A-093`](a-093-add-immutable-event-attribution-correction-audit-and-migration-checksum.md), [`A-098`](a-098-bind-tenant-and-workspace-profile-version-references-after-profile-table.md), [`A-105`](a-105-seed-and-verify-the-minimal-signed-baseline-module-and-catalog-required.md)  
**Unlocks:** No direct ticket; this task contributes to its phase gate.  
**Canonical source:** `§34 Phase A`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## gate_members

Every mandatory Phase A registry task below must complete before this gate can run:

* [`A-001`](a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md)
* [`A-002`](a-002-pin-node-js-22-and-postgresql-17-in-development-and-ci-configuration.md)
* [`A-003`](a-003-select-and-lock-the-node-package-manager-and-dependency-lockfile-for-age.md)
* [`A-004`](a-004-add-formatting-linting-and-type-check-commands-for-every-agentdb-package.md)
* [`A-005`](a-005-add-unit-database-integration-contract-and-end-to-end-ci-jobs.md)
* [`A-006`](a-006-build-the-postgresql-17-image-without-a-prepopulated-mutable-data-direct.md)
* [`A-007`](a-007-encode-the-required-optional-and-prohibited-postgresql-extension-manifes.md)
* [`A-008`](a-008-build-one-node-22-service-image-containing-agentdb-api-coordinator-migra.md)
* [`A-009`](a-009-add-separate-schema-judge-and-migration-executor-entry-points-behind-dis.md)
* [`A-010`](a-010-create-standalone-compose-services-for-postgresql-api-coordinator-object.md)
* [`A-011`](a-011-add-strict-configuration-loading-and-startup-secret-validation-for-every.md)
* [`A-012`](a-012-create-schema-versions-with-component-version-migration-checksum-applied.md)
* [`A-013`](a-013-implement-the-one-shot-migrator-s-advisory-lock-and-version-checksum-pre.md)
* [`A-014`](a-014-implement-extension-installation-with-deployment-only-authority-and-mani.md)
* [`A-015`](a-015-create-the-agent-core-pgboss-trusted-support-and-empty-derived-namespace.md)
* [`A-016`](a-016-create-all-canonical-database-roles-as-login-or-no-login-roles-exactly-a.md)
* [`A-017`](a-017-split-api-and-coordinator-core-queue-credentials-and-connection-pools.md)
* [`A-018`](a-018-add-common-sql-domains-helpers-for-uuids-utc-timestamptz-bounded-jsonb-v.md)
* [`A-019`](a-019-implement-forward-only-migration-ordering-for-core-queue-catalog-seed-va.md)
* [`A-020`](a-020-make-api-startup-verify-required-schema-and-extension-versions-without-r.md)
* [`A-021`](a-021-implement-trusted-authentication-to-tenant-principal-resolution-at-the-a.md)
* [`A-022`](a-022-implement-begin-request-with-transaction-local-tenant-principal-request.md)
* [`A-023`](a-023-create-leak-safe-request-context-helper-functions-for-rls-policies.md)
* [`A-024`](a-024-create-a-forced-rls-policy-template-with-both-using-and-with-check.md)
* [`A-025`](a-025-add-a-migration-assertion-that-every-shared-tenant-table-has-direct-tena.md)
* [`A-026`](a-026-implement-the-security-definer-function-baseline-generator-checker.md)
* [`A-027`](a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md)
* [`A-028`](a-028-implement-reusable-audit-timestamp-handling-without-hidden-business-writ.md)
* [`A-029`](a-029-add-a-tenant-negative-database-test-harness-that-runs-every-query-and-co.md)
* [`A-030`](a-030-add-a-role-grant-audit-test-that-rejects-owner-superuser-bypassrls-all-d.md)
* [`A-031`](a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md)
* [`A-032`](a-032-implement-opaque-immutable-tenant-schema-name-generation.md)
* [`A-033`](a-033-implement-idempotent-provision-tenant-through-schema-baseline-modules-ca.md)
* [`A-034`](a-034-implement-activate-tenant-with-compare-and-set-lifecycle-and-provisionin.md)
* [`A-035`](a-035-implement-suspend-tenant-and-stop-new-claim-dispatch-ordering.md)
* [`A-036`](a-036-implement-begin-tenant-deletion-with-tombstone-legal-hold-and-retention.md)
* [`A-037`](a-037-implement-bounded-complete-tenant-deletion.md)
* [`A-038`](a-038-implement-restore-tenant-with-higher-source-revision-retained-data-proof.md)
* [`A-039`](a-039-create-organizations-with-same-tenant-parent-hierarchy-effective-dates-a.md)
* [`A-040`](a-040-implement-create-organization-and-transition-organization-with-atomic-ob.md)
* [`A-041`](a-041-add-cycle-safe-organization-hierarchy-mutation-under-an-appropriate-lock.md)
* [`A-042`](a-042-create-workspaces-with-policy-retention-classification-versions-and-stat.md)
* [`A-043`](a-043-implement-create-workspace-and-transition-workspace-with-atomic-object-r.md)
* [`A-044`](a-044-implement-atomic-replace-default-workspace.md)
* [`A-045`](a-045-enforce-default-workspace-live-reference-module-compatibility-and-legal.md)
* [`A-046`](a-046-create-principals-with-kinds-lifecycle-source-revision-status-tombstone.md)
* [`A-047`](a-047-create-tenant-memberships-organization-memberships-and-workspace-members.md)
* [`A-048`](a-048-create-teams-and-team-memberships-with-tenant-preserving-constraints.md)
* [`A-049`](a-049-implement-register-principal-and-transition-principal.md)
* [`A-050`](a-050-create-agents-with-one-immutable-same-tenant-agent-principal-binding.md)
* [`A-051`](a-051-create-immutable-agent-versions-with-semantic-version-digests-contract-m.md)
* [`A-052`](a-052-implement-register-agent-publish-agent-version-and-retire-agent-version.md)
* [`A-053`](a-053-create-stable-capabilities-and-scoped-capability-grants.md)
* [`A-054`](a-054-implement-grant-capability-and-revoke-capability.md)
* [`A-055`](a-055-create-tools-and-immutable-tool-versions-with-operation-schemas-risk-eff.md)
* [`A-056`](a-056-create-agent-tool-grants-with-exact-tool-version-scope-validity-quota-po.md)
* [`A-057`](a-057-create-resource-refs-with-the-canonical-external-identity-unique-key-and.md)
* [`A-058`](a-058-create-versioned-object-types-with-class-module-storage-natural-key-poli.md)
* [`A-059`](a-059-seed-the-canonical-always-object-backed-platform-object-types.md)
* [`A-060`](a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md)
* [`A-061`](a-061-implement-protected-register-object-with-atomic-typed-row-creation.md)
* [`A-062`](a-062-add-subtype-guard-triggers-for-tenant-type-class-storage-target-and-inco.md)
* [`A-063`](a-063-enforce-authoritative-workspace-organization-scope-on-objects.md)
* [`A-064`](a-064-create-object-relationship-types-with-direction-inverse-label-allowed-ty.md)
* [`A-065`](a-065-create-append-oriented-temporal-object-relationships.md)
* [`A-066`](a-066-implement-relate-objects-and-end-object-relationship.md)
* [`A-067`](a-067-create-time-bounded-object-access-grants.md)
* [`A-068`](a-068-implement-effective-object-access-queries-without-arbitrary-graph-reacha.md)
* [`A-069`](a-069-create-event-types-with-namespace-schema-version-payload-schema-owner-ca.md)
* [`A-070`](a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md)
* [`A-071`](a-071-implement-versioned-rfc-8785-sha-256-canonical-event-encoding-with-agent.md)
* [`A-072`](a-072-create-immutable-event-objects-mutable-event-attribution-heads-and-effec.md)
* [`A-073`](a-073-implement-target-event-locking-and-correct-event-attribution.md)
* [`A-074`](a-074-create-append-only-event-relationships-with-provenance-confidence-observ.md)
* [`A-075`](a-075-create-tenant-audit-stream-with-ordered-positions-and-hash-chain-fields.md)
* [`A-076`](a-076-create-immutable-audit-events-as-an-event-extension-with-actor-role-oper.md)
* [`A-077`](a-077-create-inbox-messages-with-source-identity-payload-commitment-processing.md)
* [`A-078`](a-078-create-outbox-messages-with-stable-message-id-destination-payload-artifa.md)
* [`A-079`](a-079-create-idempotency-records-keyed-by-tenant-principal-operation-and-key.md)
* [`A-080`](a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md)
* [`A-081`](a-081-implement-bounded-outbox-claim-publish-acknowledge-fail-and-retry-operat.md)
* [`A-082`](a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md)
* [`A-083`](a-083-implement-the-stable-error-envelope-with-code-safe-message-correlation-i.md)
* [`A-084`](a-084-define-sdk-owned-json-schema-generation-and-generated-committed-openapi.md)
* [`A-085`](a-085-enforce-camelcase-http-json-rfc-3339-utc-additive-response-tolerance-and.md)
* [`A-086`](a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md)
* [`A-087`](a-087-generate-the-first-language-neutral-client-and-python-runtime-facing-cli.md)
* [`A-088`](a-088-implement-api-health-readiness-for-database-schema-extensions-and-comman.md)
* [`A-089`](a-089-implement-coordinator-health-readiness-for-core-queue-pool-and-maintenan.md)
* [`A-090`](a-090-add-standalone-restart-smoke-tests-for-database-api-coordinator-and-gene.md)
* [`A-091`](a-091-add-the-complete-phase-a-two-tenant-isolation-suite.md)
* [`A-092`](a-092-implement-explicit-read-policies-for-platform-global-catalog-rows-and-te.md)
* [`A-093`](a-093-add-immutable-event-attribution-correction-audit-and-migration-checksum.md)
* [`A-094`](a-094-create-classification-profiles-with-tenant-ownership-stable-identity-sta.md)
* [`A-095`](a-095-create-immutable-classification-profile-versions-with-handling-residency.md)
* [`A-096`](a-096-create-retention-profiles-with-tenant-ownership-stable-identity-status-a.md)
* [`A-097`](a-097-create-immutable-retention-profile-versions-with-min-max-retention-legal.md)
* [`A-098`](a-098-bind-tenant-and-workspace-profile-version-references-after-profile-table.md)
* [`A-099`](a-099-create-the-modules-registry-with-stable-identity-signing-authority-statu.md)
* [`A-100`](a-100-create-immutable-module-versions-with-manifest-signature-checksum-compat.md)
* [`A-101`](a-101-create-tenant-modules-with-exact-installed-version-status-configuration.md)
* [`A-102`](a-102-create-tenant-bound-schema-catalog-roots-with-exact-module-and-schema-ve.md)
* [`A-103`](a-103-create-column-catalog-entries-and-schema-catalog-table-view-function-ent.md)
* [`A-104`](a-104-create-the-read-only-relationship-catalog-view-over-authoritative-govern.md)
* [`A-105`](a-105-seed-and-verify-the-minimal-signed-baseline-module-and-catalog-required.md)
* [`A-API-001`](a-api-001-implement-http-resource-v1-tenants.md)
* [`A-API-002`](a-api-002-implement-http-resource-v1-organizations.md)
* [`A-API-003`](a-api-003-implement-http-resource-v1-workspaces.md)
* [`A-API-004`](a-api-004-implement-http-resource-v1-objects.md)
* [`A-API-005`](a-api-005-implement-http-resource-v1-events.md)
* [`A-API-006`](a-api-006-implement-http-resource-v1-agents.md)
* [`A-CMD-001`](a-cmd-001-implement-database-command-provision-tenant.md)
* [`A-CMD-002`](a-cmd-002-implement-database-command-activate-tenant.md)
* [`A-CMD-003`](a-cmd-003-implement-database-command-suspend-tenant.md)
* [`A-CMD-004`](a-cmd-004-implement-database-command-restore-tenant.md)
* [`A-CMD-005`](a-cmd-005-implement-database-command-replace-default-workspace.md)
* [`A-CMD-006`](a-cmd-006-implement-database-command-begin-tenant-deletion.md)
* [`A-CMD-007`](a-cmd-007-implement-database-command-complete-tenant-deletion.md)
* [`A-CMD-008`](a-cmd-008-implement-database-command-register-principal.md)
* [`A-CMD-009`](a-cmd-009-implement-database-command-transition-principal.md)
* [`A-CMD-010`](a-cmd-010-implement-database-command-register-agent.md)
* [`A-CMD-011`](a-cmd-011-implement-database-command-publish-agent-version.md)
* [`A-CMD-012`](a-cmd-012-implement-database-command-retire-agent-version.md)
* [`A-CMD-013`](a-cmd-013-implement-database-command-grant-capability.md)
* [`A-CMD-014`](a-cmd-014-implement-database-command-revoke-capability.md)
* [`A-CMD-015`](a-cmd-015-implement-database-command-create-organization.md)
* [`A-CMD-016`](a-cmd-016-implement-database-command-transition-organization.md)
* [`A-CMD-017`](a-cmd-017-implement-database-command-create-workspace.md)
* [`A-CMD-018`](a-cmd-018-implement-database-command-transition-workspace.md)
* [`A-CMD-019`](a-cmd-019-implement-database-command-register-object.md)
* [`A-CMD-020`](a-cmd-020-implement-database-command-relate-objects.md)
* [`A-CMD-021`](a-cmd-021-implement-database-command-end-object-relationship.md)
* [`A-CMD-022`](a-cmd-022-implement-database-command-emit-event.md)
* [`A-CMD-023`](a-cmd-023-implement-database-command-correct-event-attribution.md)
* [`A-DB-001`](a-db-001-implement-canonical-schema-object-schema-versions-applied-component-migr.md)
* [`A-DB-002`](a-db-002-implement-canonical-schema-object-tenants-isolation-and-ownership-bounda.md)
* [`A-DB-003`](a-db-003-implement-canonical-schema-object-organizations-business-hierarchy-insid.md)
* [`A-DB-004`](a-db-004-implement-canonical-schema-object-workspaces-collaboration-domain-scopes.md)
* [`A-DB-005`](a-db-005-implement-canonical-schema-object-principals-users-agents-and-services.md)
* [`A-DB-006`](a-db-006-implement-canonical-schema-object-tenant-memberships-tenant-role-and-lif.md)
* [`A-DB-007`](a-db-007-implement-canonical-schema-object-organization-memberships-organization.md)
* [`A-DB-008`](a-db-008-implement-canonical-schema-object-workspace-memberships-workspace-scoped.md)
* [`A-DB-009`](a-db-009-implement-canonical-schema-object-teams-group-assignment.md)
* [`A-DB-010`](a-db-010-implement-canonical-schema-object-team-memberships-group-assignment.md)
* [`A-DB-011`](a-db-011-implement-canonical-schema-object-agents-stable-logical-agents.md)
* [`A-DB-012`](a-db-012-implement-canonical-schema-object-agent-versions-immutable-executable-co.md)
* [`A-DB-013`](a-db-013-implement-canonical-schema-object-resource-refs-external-to-canonical-id.md)
* [`A-DB-014`](a-db-014-implement-canonical-schema-object-capabilities-namespaced-operation-capa.md)
* [`A-DB-015`](a-db-015-implement-canonical-schema-object-capability-grants-scoped-principal-age.md)
* [`A-DB-016`](a-db-016-implement-canonical-schema-object-tools-tool-identity-and-immutable-mani.md)
* [`A-DB-017`](a-db-017-implement-canonical-schema-object-tool-versions-tool-identity-and-immuta.md)
* [`A-DB-018`](a-db-018-implement-canonical-schema-object-agent-tool-grants-scoped-versioned-too.md)
* [`A-DB-019`](a-db-019-implement-canonical-schema-object-object-types-versioned-first-class-obj.md)
* [`A-DB-020`](a-db-020-implement-canonical-schema-object-objects-common-identity-and-governance.md)
* [`A-DB-021`](a-db-021-implement-canonical-schema-object-object-relationship-types-allowed-rela.md)
* [`A-DB-022`](a-db-022-implement-canonical-schema-object-object-relationships-temporal-object-g.md)
* [`A-DB-023`](a-db-023-implement-canonical-schema-object-object-access-grants-bounded-non-case.md)
* [`A-DB-024`](a-db-024-implement-canonical-schema-object-event-types-namespaced-event-schemas.md)
* [`A-DB-025`](a-db-025-implement-canonical-schema-object-events-immutable-event-envelope.md)
* [`A-DB-026`](a-db-026-implement-canonical-schema-object-event-objects-immutable-multi-object-a.md)
* [`A-DB-027`](a-db-027-implement-canonical-schema-object-event-attribution-heads-effective-attr.md)
* [`A-DB-028`](a-db-028-implement-canonical-schema-object-event-relationships-non-causal-derived.md)
* [`A-DB-029`](a-db-029-implement-canonical-schema-object-tenant-audit-stream-tenant-security-go.md)
* [`A-DB-030`](a-db-030-implement-canonical-schema-object-audit-events-immutable-security-admini.md)
* [`A-DB-031`](a-db-031-implement-canonical-schema-object-classification-profiles-versioned-data.md)
* [`A-DB-032`](a-db-032-implement-canonical-schema-object-classification-profile-versions-versio.md)
* [`A-DB-033`](a-db-033-implement-canonical-schema-object-retention-profiles-versioned-retention.md)
* [`A-DB-034`](a-db-034-implement-canonical-schema-object-retention-profile-versions-versioned-r.md)
* [`A-DB-035`](a-db-035-implement-canonical-schema-object-inbox-messages-inbound-deduplication.md)
* [`A-DB-036`](a-db-036-implement-canonical-schema-object-outbox-messages-transactional-publicat.md)
* [`A-DB-037`](a-db-037-implement-canonical-schema-object-idempotency-records-api-command-retry.md)
* [`A-DB-038`](a-db-038-implement-canonical-schema-object-maintenance-claims-fenced-bounded-coor.md)
* [`A-DB-039`](a-db-039-implement-canonical-schema-object-modules-installed-signed-modules.md)
* [`A-DB-040`](a-db-040-implement-canonical-schema-object-module-versions-installed-signed-modul.md)
* [`A-DB-041`](a-db-041-implement-canonical-schema-object-tenant-modules-installed-signed-module.md)
* [`A-DB-042`](a-db-042-implement-canonical-schema-object-schema-catalog-agent-facing-schema-sem.md)
* [`A-DB-043`](a-db-043-implement-canonical-schema-object-column-catalog-agent-facing-field-sema.md)
* [`A-DB-044`](a-db-044-implement-canonical-schema-object-relationship-catalog-typed-relational.md)
* [`A-DEC-001`](a-dec-001-guard-resolved-decision-1-postgresql-17-is-the-canonical-shared-backend.md)
* [`A-DEC-002`](a-dec-002-guard-resolved-decision-2-agent-core-plus-one-governed-domain-schema-per.md)
* [`A-DEC-003`](a-dec-003-guard-resolved-decision-3-tenant-and-organization-are-distinct-concepts.md)
* [`A-DEC-004`](a-dec-004-guard-resolved-decision-4-agent-specific-canonical-schemas-are-prohibite.md)
* [`A-DEC-005`](a-dec-005-guard-resolved-decision-5-important-entities-use-a-selective-object-regi.md)
* [`A-DEC-009`](a-dec-009-guard-resolved-decision-9-current-projections-are-mutable-historical-fac.md)
* [`A-FR-001`](a-fr-001-trace-and-prove-fr-001-register-suspend-restore-and-tombstone-tenants-id.md)
* [`A-FR-002`](a-fr-002-trace-and-prove-fr-002-represent-organization-hierarchy-and-scoped-membe.md)
* [`A-FR-003`](a-fr-003-trace-and-prove-fr-003-create-workspaces-and-enforce-workspace-scoped-au.md)
* [`A-FR-004`](a-fr-004-trace-and-prove-fr-004-register-immutable-agent-and-tool-versions.md)
* [`A-FR-005`](a-fr-005-trace-and-prove-fr-005-register-selected-first-class-objects-while-prese.md)
* [`A-NFR-010`](a-nfr-010-measure-and-prove-nfr-010-maintainability-forward-only-checksummed-migra.md)
* [`A-PRO-002`](a-pro-002-enforce-prohibition-2-agentdb-must-not-store-tenant-business-state-only.md)
* [`A-PRO-003`](a-pro-003-enforce-prohibition-3-agentdb-must-not-turn-every-database-row-into-an-o.md)
* [`A-PRO-004`](a-pro-004-enforce-prohibition-4-agentdb-must-not-use-the-object-registry-as-eav.md)
* [`A-PRO-005`](a-pro-005-enforce-prohibition-5-agentdb-must-not-treat-events-as-mutable-state-row.md)
* [`A-PRO-006`](a-pro-006-enforce-prohibition-6-agentdb-must-not-claim-exactly-once-external-effec.md)
* [`A-PRO-007`](a-pro-007-enforce-prohibition-7-agentdb-must-not-replay-historical-side-effects.md)
* [`A-PRO-008`](a-pro-008-enforce-prohibition-8-agentdb-must-not-accept-arbitrary-unattributed-eve.md)
* [`A-PRO-009`](a-pro-009-enforce-prohibition-9-agentdb-must-not-trust-source-timestamps-for-strea.md)
* [`A-PRO-010`](a-pro-010-enforce-prohibition-10-agentdb-must-not-trust-caller-supplied-tenant-ide.md)

## Objective

Run and record the Phase A gate. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3610: ## 34. Delivery roadmap
> L3611: 
> L3612: This is the scope-complete target draft. Delivery is phased to reduce risk, not
> L3613: to create alternate architectures. A spike that changes a normative identity,
> L3614: invariant, lifecycle, or boundary must update this document in place before
> L3615: implementation.
> L3616: 
> L3617: ### Phase A — executable foundation
> L3618: 
> L3619: Deliver:
> L3620: 
> L3621: - PostgreSQL image, roles, migrations, `agent_core`, forced RLS;
> L3622: - API/coordinator skeleton and generated contract;
> L3623: - tenants, principals, agents/versions, capabilities/tools;
> L3624: - objects, object types, organizations, and workspaces;
> L3625: - events, object attribution, audit, inbox/outbox/idempotency;
> L3626: - standalone Compose and security baseline.
> L3627: 
> L3628: Gate: two-tenant isolation, immutable events, identity mapping, migration
> L3629: checksum, and restart tests pass.
> L3630: 
> L3631: ### Phase B — cases and shared work
> L3632: 
> L3633: Deliver:
> L3634: 
> L3635: - case types, case objects, state versions, streams, participants, permissions;
> L3636: - tasks, dependencies, work, dispatches, attempts;
> L3637: - verified pinned `pg-boss` adapter;
> L3638: - claim/heartbeat/park/settlement and runtime adapter;
> L3639: - explicit completion/reopen.
> L3640: 
> L3641: Gate: concurrent/crash suite and a complete case/work/execution path pass.
> L3642: 
> L3643: ### Phase C — long-running coordination
> L3644: 
> L3645: Deliver:
> L3646: 
> L3647: - waits, signals, timers, schedules;
> L3648: - attention, decisions, handoffs, communications;
> L3649: - checkpoints and safe resume;
> L3650: - state machines, requirements, policies, and preferences;
> L3651: - six-month virtual-time scenario.
> L3652: 
> L3653: Gate: no active resource during waits, stale-worker fencing on every command,
> L3654: and reproducible timeline.
> L3655: 
> L3656: ### Phase D — safe effects, context, and evidence
> L3657: 
> L3658: Deliver:
> L3659: 
> L3660: - action intent/attempt/reconciliation/compensation;
> L3661: - artifacts and object storage;
> L3662: - context items/links/manifests/compiled snapshots;
> L3663: - evaluations and golden cases;
> L3664: - integrity anchors.
> L3665: 
> L3666: Gate: ambiguous-provider, compensation, context reproduction, and complete-case
> L3667: evaluation scenarios pass.
> L3668: 
> L3669: ### Phase E — domain platform
> L3670: 
> L3671: Deliver:
> L3672: 
> L3673: - semantic catalog;
> L3674: - signed module installation;
> L3675: - initial identity/contact and procurement/service module;
> L3676: - ingestion/staging;
> L3677: - derived analytics and process mining;
> L3678: - learnings.
> L3679: 
> L3680: Gate: typed object module, catalog consistency, raw-data reconciliation, and
> L3681: derived-data isolation pass.
> L3682: 
> L3683: ### Phase F — governed evolution
> L3684: 
> L3685: Deliver:
> L3686: 
> L3687: - scratch environments;
> L3688: - schema requests/revisions/operations;
> L3689: - database judge and policy engine;
> L3690: - restricted migration executor;
> L3691: - expand/backfill/contract orchestration.
> L3692: 
> L3693: Gate: agent-proposed safe change reaches production only after deterministic
> L3694: validation and approval; unsafe changes fail.
> L3695: 
> L3696: ### Phase G — hosted migration and hardening
> L3697: 
> L3698: Deliver:
> L3699: 
> L3700: - Cogit lifecycle synchronization and legacy facade;
> L3701: - backfill, shadow comparison, and tenant cutover;
> L3702: - Factory module/API integration;
> L3703: - production backup/restore, retention, performance, and compliance profiles.
> L3704: 
> L3705: Gate: canary tenant, reconciliation window, security review, restore drill, and
> L3706: operational SLOs pass.
> L3707: 
> L3708: ### First vertical implementation
> L3709: 
> L3710: The first executable slice must:
> L3711: 
> L3712: 1. start the deployment;
> L3713: 2. migrate and seed catalogs;
> L3714: 3. authenticate one tenant agent;
> L3715: 4. create an organization, workspace, typed object, and case object;
> L3716: 5. append `case.created` with object attribution;
> L3717: 6. create task/work and dispatch through `pg-boss`;
> L3718: 7. claim and heartbeat with a token;
> L3719: 8. record context manifest, execution, steps, and events;
> L3720: 9. settle attempt and task;
> L3721: 10. evaluate completion and explicitly complete the case;
> L3722: 11. restart every service and verify the immutable timeline;
> L3723: 12. prove another tenant cannot observe or alter anything.
> L3724: 

## Scope

### In scope

- Run and record the Phase A gate.
- The focused validation needed to prove: Two-tenant isolation, immutable events, identity mapping, migration checksum, and restart tests pass.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.


### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.


## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- A traceable evidence record linking implementation, automated tests, and command output.
- A clear pass/fail result with unresolved gaps blocking completion.
- No implementation change unless a discovered gap is moved to a separate implementation ticket.

## Implementation steps

1. Read `§34 Phase A` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Turn the acceptance statement into a binary checklist: Two-tenant isolation, immutable events, identity mapping, migration checksum, and restart tests pass.
4. Locate the exact implementation task(s), migration(s), contract fixture(s), and automated test(s) that provide evidence.
5. Run the narrowest authoritative verification commands; do not accept screenshots, prose, or code inspection when an executable check is possible.
6. Record links and command output for every clause. Mark the ticket failed if any clause lacks direct evidence.
7. If a gap exists, create or reopen a narrowly scoped implementation ticket; do not hide implementation inside this verification ticket.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Two-tenant isolation, immutable events, identity mapping, migration checksum, and restart tests pass.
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
