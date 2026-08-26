# 001V-A Phase A reconciliation evidence

```json
{
  "phase": "A",
  "sourceTicketCount": 203,
  "classifiedSourceTicketCount": 203,
  "evidenceRowCount": 203,
  "policyVersion": "agentdb-stage-policy/1.0.0",
  "policySha256": "f92b90f45c3e58f51ddd8abf7f71d3c22354b25e3fefaa660c13f06387df1e7e",
  "operationCount": 203,
  "dispositionCounts": {
    "keep": 156,
    "rewrite": 47,
    "move": 0,
    "remove": 0,
    "new": 0
  },
  "unassignedOperationCount": 0,
  "operationConflictCount": 0,
  "operationLedgerSha256": "d1cb32e8f1ac6a7aefe6bc2f89e9fc49daede294b3d66281ee4dd2366806cc5a",
  "finalTicketCount": 203,
  "stageAssignmentCount": 203,
  "unassignedStageAssignmentCount": 0,
  "stageAssignmentConflictCount": 0,
  "stageAssignmentLedgerSha256": "872902670344a00574a7673ef67cf7c810329c02b18c0038fee83b81f0417dfc",
  "unassignedBlockingMismatchCount": 0,
  "operations": [
    {
      "ticketId": "A-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Create the publishable AgentDb package boundaries and dependency graph"
      }
    },
    {
      "ticketId": "A-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-002-pin-node-js-22-and-postgresql-17-in-development-and-ci-configuration.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Pin Node.js 22 and PostgreSQL 17 in development and CI configuration"
      }
    },
    {
      "ticketId": "A-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-003-select-and-lock-the-node-package-manager-and-dependency-lockfile-for-age.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Select and lock the Node package manager and dependency lockfile for AgentDb packages"
      }
    },
    {
      "ticketId": "A-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-004-add-formatting-linting-and-type-check-commands-for-every-agentdb-package.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Add formatting, type, export, and dependency/source-boundary checks for every AgentDb package"
      }
    },
    {
      "ticketId": "A-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-005-add-unit-database-integration-contract-and-end-to-end-ci-jobs.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Add unit, database-integration, contract, architecture, and end-to-end CI jobs"
      }
    },
    {
      "ticketId": "A-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-006-build-the-postgresql-17-image-without-a-prepopulated-mutable-data-direct.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Build the PostgreSQL 17 image without a prepopulated mutable data directory"
      }
    },
    {
      "ticketId": "A-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-007-encode-the-required-optional-and-prohibited-postgresql-extension-manifes.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Encode the required, optional, and prohibited PostgreSQL extension manifest"
      }
    },
    {
      "ticketId": "A-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-008-build-one-node-22-service-image-containing-agentdb-api-coordinator-migra.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Build one Node 22 service image containing `agentdb api`, `coordinator`, `migrate`, and `verify` entry points"
      }
    },
    {
      "ticketId": "A-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-009-add-separate-schema-judge-and-migration-executor-entry-points-behind-dis.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Add separate schema-judge and migration-executor entry points behind disabled-by-default configuration"
      }
    },
    {
      "ticketId": "A-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-010-create-standalone-compose-services-for-postgresql-api-coordinator-object.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Create standalone Compose services for PostgreSQL, API, coordinator, object store, and one-shot migrator"
      }
    },
    {
      "ticketId": "A-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-011-add-strict-configuration-loading-and-startup-secret-validation-for-every.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Add strict configuration loading and startup secret validation for every process"
      }
    },
    {
      "ticketId": "A-012",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-012-create-schema-versions-with-component-version-migration-checksum-applied.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Create `schema_versions` with component, version, migration checksum, applied time, and release identity"
      }
    },
    {
      "ticketId": "A-013",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-013-implement-the-one-shot-migrator-s-advisory-lock-and-version-checksum-pre.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Implement the one-shot migrator's advisory lock and version/checksum preflight"
      }
    },
    {
      "ticketId": "A-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-014-implement-extension-installation-with-deployment-only-authority-and-mani.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Implement extension installation with deployment-only authority and manifest verification"
      }
    },
    {
      "ticketId": "A-015",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-015-create-the-agent-core-pgboss-trusted-support-and-empty-derived-namespace.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Create the `core`, `pgboss`, trusted support, and empty derived namespace ownership boundaries"
      }
    },
    {
      "ticketId": "A-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-016-create-all-canonical-database-roles-as-login-or-no-login-roles-exactly-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Create all canonical database roles as login or no-login roles exactly as specified"
      }
    },
    {
      "ticketId": "A-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-017-split-api-and-coordinator-core-queue-credentials-and-connection-pools.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Split API and coordinator core/queue credentials and connection pools"
      }
    },
    {
      "ticketId": "A-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-018-add-common-sql-domains-helpers-for-uuids-utc-timestamptz-bounded-jsonb-v.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Add common SQL domains/helpers for UUIDs, UTC `timestamptz`, bounded JSONB, versions, and canonical status checks"
      }
    },
    {
      "ticketId": "A-019",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-019-implement-forward-only-migration-ordering-for-core-queue-catalog-seed-va.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Implement forward-only migration ordering for core, queue, catalog seed, validation, and contract steps"
      }
    },
    {
      "ticketId": "A-020",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-020-make-api-startup-verify-required-schema-and-extension-versions-without-r.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Make API startup verify required schema and extension versions without running DDL"
      }
    },
    {
      "ticketId": "A-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-021-implement-trusted-authentication-to-tenant-principal-resolution-at-the-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement trusted authentication-to-tenant/principal resolution at the API boundary"
      }
    },
    {
      "ticketId": "A-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-022-implement-begin-request-with-transaction-local-tenant-principal-request.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `begin_request(...)` with transaction-local tenant, principal, request, correlation, and optional attempt context"
      }
    },
    {
      "ticketId": "A-023",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-023-create-leak-safe-request-context-helper-functions-for-rls-policies.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create leak-safe request-context helper functions for RLS policies"
      }
    },
    {
      "ticketId": "A-024",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-024-create-a-forced-rls-policy-template-with-both-using-and-with-check.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create a forced-RLS policy template with both `USING` and `WITH CHECK`"
      }
    },
    {
      "ticketId": "A-025",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-025-add-a-migration-assertion-that-every-shared-tenant-table-has-direct-tena.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Add a migration assertion that every shared tenant table has direct `tenant_id`, forced RLS, and indexed policy columns"
      }
    },
    {
      "ticketId": "A-026",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-026-implement-the-security-definer-function-baseline-generator-checker.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement the security-definer function baseline generator/checker"
      }
    },
    {
      "ticketId": "A-027",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement reusable immutable-row mutation guards owned by a non-runtime role"
      }
    },
    {
      "ticketId": "A-028",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-028-implement-reusable-audit-timestamp-handling-without-hidden-business-writ.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement reusable audit timestamp handling without hidden business writes"
      }
    },
    {
      "ticketId": "A-029",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-029-add-a-tenant-negative-database-test-harness-that-runs-every-query-and-co.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Add a tenant-negative database test harness that runs every query and command as two tenants"
      }
    },
    {
      "ticketId": "A-030",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-030-add-a-role-grant-audit-test-that-rejects-owner-superuser-bypassrls-all-d.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Add a role-grant audit test that rejects owner, superuser, `BYPASSRLS`, all-data, and protected-DDL privileges"
      }
    },
    {
      "ticketId": "A-031",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create the `tenants` table, statuses, isolation profiles, lifecycle version, source revision, tombstone, settings, and retention-profile reference"
      }
    },
    {
      "ticketId": "A-032",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-032-implement-opaque-immutable-tenant-schema-name-generation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement opaque immutable tenant schema-name generation"
      }
    },
    {
      "ticketId": "A-033",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-033-implement-idempotent-provision-tenant-through-schema-baseline-modules-ca.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement idempotent `provision_tenant` through schema, baseline modules, catalog, grants, seed checks, and default workspace creation"
      }
    },
    {
      "ticketId": "A-034",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-034-implement-activate-tenant-with-compare-and-set-lifecycle-and-provisionin.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `activate_tenant` with compare-and-set lifecycle and provisioning prerequisites"
      }
    },
    {
      "ticketId": "A-035",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-035-implement-suspend-tenant-and-stop-new-claim-dispatch-ordering.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `suspend_tenant` and stop-new-claim/dispatch ordering"
      }
    },
    {
      "ticketId": "A-036",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-036-implement-begin-tenant-deletion-with-tombstone-legal-hold-and-retention.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `begin_tenant_deletion` with tombstone, legal-hold, and retention preconditions"
      }
    },
    {
      "ticketId": "A-037",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-037-implement-bounded-complete-tenant-deletion.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement bounded `complete_tenant_deletion`"
      }
    },
    {
      "ticketId": "A-038",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-038-implement-restore-tenant-with-higher-source-revision-retained-data-proof.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `restore_tenant` with higher source revision, retained-data proof, and complete reprovision checks"
      }
    },
    {
      "ticketId": "A-039",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-039-create-organizations-with-same-tenant-parent-hierarchy-effective-dates-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `organizations` with same-tenant parent hierarchy, effective dates, and status"
      }
    },
    {
      "ticketId": "A-040",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-040-implement-create-organization-and-transition-organization-with-atomic-ob.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `create_organization` and `transition_organization` with atomic object registration"
      }
    },
    {
      "ticketId": "A-041",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-041-add-cycle-safe-organization-hierarchy-mutation-under-an-appropriate-lock.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Add cycle-safe organization hierarchy mutation under an appropriate lock"
      }
    },
    {
      "ticketId": "A-042",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-042-create-workspaces-with-policy-retention-classification-versions-and-stat.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `workspaces` with policy, retention, classification versions, and status"
      }
    },
    {
      "ticketId": "A-043",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-043-implement-create-workspace-and-transition-workspace-with-atomic-object-r.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `create_workspace` and `transition_workspace` with atomic object registration"
      }
    },
    {
      "ticketId": "A-044",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-044-implement-atomic-replace-default-workspace.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement atomic `replace_default_workspace`"
      }
    },
    {
      "ticketId": "A-045",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-045-enforce-default-workspace-live-reference-module-compatibility-and-legal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Enforce default-workspace, live-reference, module-compatibility, and legal-hold transition guards"
      }
    },
    {
      "ticketId": "A-046",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-046-create-principals-with-kinds-lifecycle-source-revision-status-tombstone.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `principals` with kinds, lifecycle source revision, status, tombstone, and bounded attributes"
      }
    },
    {
      "ticketId": "A-047",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-047-create-tenant-memberships-organization-memberships-and-workspace-members.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `tenant_memberships`, `organization_memberships`, and `workspace_memberships` with role, validity, grantor, policy version, and revocation"
      }
    },
    {
      "ticketId": "A-048",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-048-create-teams-and-team-memberships-with-tenant-preserving-constraints.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `teams` and `team_memberships` with tenant-preserving constraints"
      }
    },
    {
      "ticketId": "A-049",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-049-implement-register-principal-and-transition-principal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `register_principal` and `transition_principal`"
      }
    },
    {
      "ticketId": "A-053",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-053-create-stable-capabilities-and-scoped-capability-grants.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Create stable capabilities and principal-or-installation capability grants"
      }
    },
    {
      "ticketId": "A-054",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-054-implement-grant-capability-and-revoke-capability.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement grant_capability and revoke_capability"
      }
    },
    {
      "ticketId": "A-055",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-055-create-tools-and-immutable-tool-versions-with-operation-schemas-risk-eff.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Create tools and immutable tool versions with operation schemas, risk, effects, and credential requirements"
      }
    },
    {
      "ticketId": "A-056",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-056-create-installation-tool-grants-with-exact-version-scope-validity-quota-policy-and-revocation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Create installation tool grants with exact version, scope, validity, quota, policy, and revocation"
      }
    },
    {
      "ticketId": "A-057",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-057-create-resource-refs-with-the-canonical-external-identity-unique-key-and.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `resource_refs` with the canonical external identity unique key and object-only target constraint"
      }
    },
    {
      "ticketId": "A-058",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-058-create-versioned-object-types-with-class-module-storage-natural-key-poli.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create versioned `object_types` with class, module, storage, natural-key, policy, schema, status, and checksum fields"
      }
    },
    {
      "ticketId": "A-059",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-059-seed-the-canonical-always-object-backed-platform-object-types.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Seed the canonical always-object-backed platform object types"
      }
    },
    {
      "ticketId": "A-060",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `objects` as identity/governance metadata with composite tenant/type/class keys and no arbitrary state JSON"
      }
    },
    {
      "ticketId": "A-061",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-061-implement-protected-register-object-with-atomic-typed-row-creation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement protected `register_object` with atomic typed-row creation"
      }
    },
    {
      "ticketId": "A-062",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-062-add-subtype-guard-triggers-for-tenant-type-class-storage-target-and-inco.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Add subtype guard triggers for tenant, type, class, storage target, and incompatible duplicate subtype claims"
      }
    },
    {
      "ticketId": "A-063",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-063-enforce-authoritative-workspace-organization-scope-on-objects.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Enforce authoritative workspace/organization scope on `objects`"
      }
    },
    {
      "ticketId": "A-064",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-064-create-object-relationship-types-with-direction-inverse-label-allowed-ty.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `object_relationship_types` with direction, inverse label, allowed types, cardinality, temporal behavior, and authority semantics"
      }
    },
    {
      "ticketId": "A-065",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-065-create-append-oriented-temporal-object-relationships.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create append-oriented temporal `object_relationships`"
      }
    },
    {
      "ticketId": "A-066",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-066-implement-relate-objects-and-end-object-relationship.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `relate_objects` and `end_object_relationship`"
      }
    },
    {
      "ticketId": "A-067",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-067-create-time-bounded-object-access-grants.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create time-bounded `object_access_grants`"
      }
    },
    {
      "ticketId": "A-068",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-068-implement-effective-object-access-queries-without-arbitrary-graph-reacha.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement effective object-access queries without arbitrary graph-reachability grants"
      }
    },
    {
      "ticketId": "A-069",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-069-create-event-types-with-namespace-schema-version-payload-schema-owner-ca.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Integrate stable event types and immutable versions"
      }
    },
    {
      "ticketId": "A-070",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Integrate the scoped immutable generic event envelope"
      }
    },
    {
      "ticketId": "A-071",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-071-implement-versioned-rfc-8785-sha-256-canonical-event-encoding-with-agent.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement exact `agentdb-event-v1` encoding"
      }
    },
    {
      "ticketId": "A-072",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-072-create-immutable-event-objects-mutable-event-attribution-heads-and-effec.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Integrate immutable event attribution and effective heads"
      }
    },
    {
      "ticketId": "A-073",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-073-implement-target-event-locking-and-correct-event-attribution.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Integrate attribution-correction locking and append"
      }
    },
    {
      "ticketId": "A-074",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-074-create-append-only-event-relationships-with-provenance-confidence-observ.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Integrate append-only event relationships"
      }
    },
    {
      "ticketId": "A-075",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-075-create-tenant-audit-stream-with-ordered-positions-and-hash-chain-fields.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Integrate shared heads and platform/tenant audit streams"
      }
    },
    {
      "ticketId": "A-076",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-076-create-immutable-audit-events-as-an-event-extension-with-actor-role-oper.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Integrate immutable `audit_events` as event extensions"
      }
    },
    {
      "ticketId": "A-077",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-077-create-inbox-messages-with-source-identity-payload-commitment-processing.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `inbox_messages` with source identity, payload commitment, processing status, result, and deduplication"
      }
    },
    {
      "ticketId": "A-078",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-078-create-outbox-messages-with-stable-message-id-destination-payload-artifa.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `outbox_messages` with stable message ID, destination, payload artifact/reference, claim fields, and publication state"
      }
    },
    {
      "ticketId": "A-079",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-079-create-idempotency-records-keyed-by-tenant-principal-operation-and-key.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `idempotency_records` keyed by tenant, principal, operation, and key"
      }
    },
    {
      "ticketId": "A-080",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement the generic fenced `maintenance_claims` protocol with one-time token, generation, lease, retry, and status"
      }
    },
    {
      "ticketId": "A-081",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-081-implement-bounded-outbox-claim-publish-acknowledge-fail-and-retry-operat.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement bounded outbox claim, publish, acknowledge, fail, and retry operations"
      }
    },
    {
      "ticketId": "A-082",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create the API command/query transaction wrapper around authentication, `begin_request`, authorization, command execution, and commit"
      }
    },
    {
      "ticketId": "A-083",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-083-implement-the-stable-error-envelope-with-code-safe-message-correlation-i.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement the stable error envelope with code, safe message, correlation ID, retryability, and structured details"
      }
    },
    {
      "ticketId": "A-084",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-084-define-sdk-owned-json-schema-generation-and-generated-committed-openapi.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Define SDK-owned JSON Schema generation and generated committed OpenAPI as one pipeline"
      }
    },
    {
      "ticketId": "A-085",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-085-enforce-camelcase-http-json-rfc-3339-utc-additive-response-tolerance-and.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Enforce camelCase HTTP JSON, RFC 3339 UTC, additive response tolerance, and versioned breaking semantics"
      }
    },
    {
      "ticketId": "A-086",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Add `/v1` identity, organization, workspace, object, relationship, and event resource skeletons wired only to canonical commands/queries"
      }
    },
    {
      "ticketId": "A-087",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-087-generate-the-first-language-neutral-client-and-python-runtime-facing-cli.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Generate the first language-neutral client and Python runtime-facing client from the committed contract"
      }
    },
    {
      "ticketId": "A-088",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-088-implement-api-health-readiness-for-database-schema-extensions-and-comman.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Implement API health/readiness for database, schema, extensions, and command grants"
      }
    },
    {
      "ticketId": "A-089",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-089-implement-coordinator-health-readiness-for-core-queue-pool-and-maintenan.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Implement coordinator health/readiness for core, queue pool, and maintenance claim access"
      }
    },
    {
      "ticketId": "A-090",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-090-add-standalone-restart-smoke-tests-for-database-api-coordinator-and-gene.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Add standalone restart smoke tests for database, API, coordinator, and generated client"
      }
    },
    {
      "ticketId": "A-091",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-091-add-the-complete-phase-a-two-tenant-isolation-suite.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Release Stage 0 — authority and bootstrap"
      }
    },
    {
      "ticketId": "A-092",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-092-implement-explicit-read-policies-for-platform-global-catalog-rows-and-te.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement explicit read policies for platform-global catalog rows and tenant policies for tenant-created catalog rows"
      }
    },
    {
      "ticketId": "A-093",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-093-add-immutable-event-attribution-correction-audit-and-migration-checksum.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Verify Stage 1 generic-event and attribution integrity"
      }
    },
    {
      "ticketId": "A-094",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-094-create-classification-profiles-with-tenant-ownership-stable-identity-sta.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `classification_profiles` with tenant ownership, stable identity, status, and current-version pointer"
      }
    },
    {
      "ticketId": "A-095",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-095-create-immutable-classification-profile-versions-with-handling-residency.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create immutable `classification_profile_versions` with handling, residency, purpose, export, redaction, and checksum rules"
      }
    },
    {
      "ticketId": "A-096",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-096-create-retention-profiles-with-tenant-ownership-stable-identity-status-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `retention_profiles` with tenant ownership, stable identity, status, and current-version pointer"
      }
    },
    {
      "ticketId": "A-097",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-097-create-immutable-retention-profile-versions-with-min-max-retention-legal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create immutable `retention_profile_versions` with min/max retention, legal hold, erasure, archive, and checksum rules"
      }
    },
    {
      "ticketId": "A-098",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-098-bind-tenant-and-workspace-profile-version-references-after-profile-table.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Bind tenant and workspace profile-version references after profile tables exist"
      }
    },
    {
      "ticketId": "A-099",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-099-create-the-modules-registry-with-stable-identity-signing-authority-statu.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create the `modules` registry with stable identity, signing authority, status, and compatibility metadata"
      }
    },
    {
      "ticketId": "A-100",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-100-create-immutable-module-versions-with-manifest-signature-checksum-compat.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create immutable `module_versions` with manifest, signature, checksum, compatibility, and migration metadata"
      }
    },
    {
      "ticketId": "A-101",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-101-create-tenant-modules-with-exact-installed-version-status-configuration.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `tenant_modules` with exact installed version, status, configuration, and installation evidence"
      }
    },
    {
      "ticketId": "A-102",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-102-create-tenant-bound-schema-catalog-roots-with-exact-module-and-schema-ve.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create tenant-bound `schema_catalog` roots with exact module and schema-version references"
      }
    },
    {
      "ticketId": "A-103",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-103-create-column-catalog-entries-and-schema-catalog-table-view-function-ent.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create `column_catalog` entries and schema-catalog table/view/function entries with physical identity, semantics, mutability, classification, retention, and checksum metadata"
      }
    },
    {
      "ticketId": "A-104",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-104-create-the-read-only-relationship-catalog-view-over-authoritative-govern.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Create the read-only `relationship_catalog` view over authoritative governed foreign keys and semantic relationships"
      }
    },
    {
      "ticketId": "A-105",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-105-seed-and-verify-the-minimal-signed-baseline-module-and-catalog-required.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Seed and verify the minimal signed baseline module and catalog required by tenant provisioning"
      }
    },
    {
      "ticketId": "A-106",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-106-run-and-record-the-phase-a-gate.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Release Stage 1 — identity, objects, and generic events"
      }
    },
    {
      "ticketId": "A-107",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-107-test-agentdb-event-v1-cross-language-golden-fixtures.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Test `agentdb-event-v1` cross-language golden fixtures"
      }
    },
    {
      "ticketId": "A-108",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-108-test-canonical-multi-stream-event-append.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Test canonical multi-stream event append"
      }
    },
    {
      "ticketId": "A-API-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-001-implement-http-resource-v1-tenants.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/tenants`"
      }
    },
    {
      "ticketId": "A-API-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-002-implement-http-resource-v1-organizations.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/organizations`"
      }
    },
    {
      "ticketId": "A-API-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-003-implement-http-resource-v1-workspaces.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/workspaces`"
      }
    },
    {
      "ticketId": "A-API-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-004-implement-http-resource-v1-objects.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/objects`"
      }
    },
    {
      "ticketId": "A-API-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-005-implement-http-resource-v1-events.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `/v1/events`"
      }
    },
    {
      "ticketId": "A-API-006",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-006-implement-http-resource-v1-agents.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement /v1/agents as the installation compatibility projection"
      }
    },
    {
      "ticketId": "A-CMD-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-001-implement-database-command-provision-tenant.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `provision_tenant`"
      }
    },
    {
      "ticketId": "A-CMD-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-002-implement-database-command-activate-tenant.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `activate_tenant`"
      }
    },
    {
      "ticketId": "A-CMD-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-003-implement-database-command-suspend-tenant.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `suspend_tenant`"
      }
    },
    {
      "ticketId": "A-CMD-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-004-implement-database-command-restore-tenant.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `restore_tenant`"
      }
    },
    {
      "ticketId": "A-CMD-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-005-implement-database-command-replace-default-workspace.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `replace_default_workspace`"
      }
    },
    {
      "ticketId": "A-CMD-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-006-implement-database-command-begin-tenant-deletion.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `begin_tenant_deletion`"
      }
    },
    {
      "ticketId": "A-CMD-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-007-implement-database-command-complete-tenant-deletion.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `complete_tenant_deletion`"
      }
    },
    {
      "ticketId": "A-CMD-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-008-implement-database-command-register-principal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `register_principal`"
      }
    },
    {
      "ticketId": "A-CMD-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-009-implement-database-command-transition-principal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `transition_principal`"
      }
    },
    {
      "ticketId": "A-CMD-013",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-013-implement-database-command-grant-capability.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement database command grant_capability"
      }
    },
    {
      "ticketId": "A-CMD-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-014-implement-database-command-revoke-capability.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement database command `revoke_capability`"
      }
    },
    {
      "ticketId": "A-CMD-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-015-implement-database-command-create-organization.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `create_organization`"
      }
    },
    {
      "ticketId": "A-CMD-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-016-implement-database-command-transition-organization.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `transition_organization`"
      }
    },
    {
      "ticketId": "A-CMD-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-017-implement-database-command-create-workspace.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `create_workspace`"
      }
    },
    {
      "ticketId": "A-CMD-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-018-implement-database-command-transition-workspace.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `transition_workspace`"
      }
    },
    {
      "ticketId": "A-CMD-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-019-implement-database-command-register-object.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `register_object`"
      }
    },
    {
      "ticketId": "A-CMD-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-020-implement-database-command-relate-objects.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `relate_objects`"
      }
    },
    {
      "ticketId": "A-CMD-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-021-implement-database-command-end-object-relationship.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement database command `end_object_relationship`"
      }
    },
    {
      "ticketId": "A-CMD-022",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-022-implement-database-command-emit-event.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement internal typed `emit_event`"
      }
    },
    {
      "ticketId": "A-CMD-023",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-023-implement-database-command-correct-event-attribution.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `correct_event_attribution`"
      }
    },
    {
      "ticketId": "A-CMD-024",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-024-implement-canonical-multi-stream-event-append.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical multi-stream event append"
      }
    },
    {
      "ticketId": "A-DB-001",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-001-implement-canonical-schema-object-schema-versions-applied-component-migr.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `schema_versions`: Applied component migrations and checksums"
      }
    },
    {
      "ticketId": "A-DB-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-002-implement-canonical-schema-object-tenants-isolation-and-ownership-bounda.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `tenants`: Isolation and ownership boundary"
      }
    },
    {
      "ticketId": "A-DB-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-003-implement-canonical-schema-object-organizations-business-hierarchy-insid.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `organizations`: Business hierarchy inside a tenant"
      }
    },
    {
      "ticketId": "A-DB-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-004-implement-canonical-schema-object-workspaces-collaboration-domain-scopes.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `workspaces`: Collaboration/domain scopes"
      }
    },
    {
      "ticketId": "A-DB-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-005-implement-canonical-schema-object-principals-users-agents-and-services.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `principals`: Users, agents, and services"
      }
    },
    {
      "ticketId": "A-DB-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-006-implement-canonical-schema-object-tenant-memberships-tenant-role-and-lif.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `tenant_memberships`: Tenant role and lifecycle"
      }
    },
    {
      "ticketId": "A-DB-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-007-implement-canonical-schema-object-organization-memberships-organization.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `organization_memberships`: Organization-scoped role"
      }
    },
    {
      "ticketId": "A-DB-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-008-implement-canonical-schema-object-workspace-memberships-workspace-scoped.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `workspace_memberships`: Workspace-scoped role"
      }
    },
    {
      "ticketId": "A-DB-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-009-implement-canonical-schema-object-teams-group-assignment.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `teams`: Group assignment"
      }
    },
    {
      "ticketId": "A-DB-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-010-implement-canonical-schema-object-team-memberships-group-assignment.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `team_memberships`: Group assignment"
      }
    },
    {
      "ticketId": "A-DB-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-013-implement-canonical-schema-object-resource-refs-external-to-canonical-id.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `resource_refs`: External-to-canonical identity mapping"
      }
    },
    {
      "ticketId": "A-DB-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-014-implement-canonical-schema-object-capabilities-namespaced-operation-capa.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `capabilities`: Namespaced operation capabilities"
      }
    },
    {
      "ticketId": "A-DB-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-015-implement-canonical-schema-object-capability-grants-scoped-principal-age.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `capability_grants`: Scoped principal/installation authority"
      }
    },
    {
      "ticketId": "A-DB-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-016-implement-canonical-schema-object-tools-tool-identity-and-immutable-mani.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `tools`: Tool identity and immutable manifests"
      }
    },
    {
      "ticketId": "A-DB-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-017-implement-canonical-schema-object-tool-versions-tool-identity-and-immuta.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `tool_versions`: Tool identity and immutable manifests"
      }
    },
    {
      "ticketId": "A-DB-018",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-018-implement-canonical-schema-object-installation-tool-grants.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object installation_tool_grants"
      }
    },
    {
      "ticketId": "A-DB-019",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-019-implement-canonical-schema-object-object-types-versioned-first-class-obj.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `object_types`: Versioned first-class object semantics"
      }
    },
    {
      "ticketId": "A-DB-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-020-implement-canonical-schema-object-objects-common-identity-and-governance.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `objects`: Common identity and governance envelope"
      }
    },
    {
      "ticketId": "A-DB-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-021-implement-canonical-schema-object-object-relationship-types-allowed-rela.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `object_relationship_types`: Allowed relationship semantics"
      }
    },
    {
      "ticketId": "A-DB-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-022-implement-canonical-schema-object-object-relationships-temporal-object-g.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `object_relationships`: Temporal object graph"
      }
    },
    {
      "ticketId": "A-DB-023",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-023-implement-canonical-schema-object-object-access-grants-bounded-non-case.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `object_access_grants`: Bounded non-case object access"
      }
    },
    {
      "ticketId": "A-DB-024",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-024-implement-canonical-schema-object-event-types-namespaced-event-schemas.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement stable `event_types`"
      }
    },
    {
      "ticketId": "A-DB-025",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-025-implement-canonical-schema-object-events-immutable-event-envelope.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement the scoped immutable `events` envelope"
      }
    },
    {
      "ticketId": "A-DB-026",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-026-implement-canonical-schema-object-event-objects-immutable-multi-object-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement immutable `event_objects` assertions"
      }
    },
    {
      "ticketId": "A-DB-027",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-027-implement-canonical-schema-object-event-attribution-heads-effective-attr.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `event_attribution_heads` and `effective_event_objects`"
      }
    },
    {
      "ticketId": "A-DB-028",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-028-implement-canonical-schema-object-event-relationships-non-causal-derived.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement immutable `event_relationships`"
      }
    },
    {
      "ticketId": "A-DB-029",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-029-implement-canonical-schema-object-tenant-audit-stream-tenant-security-go.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical `tenant_audit_stream`"
      }
    },
    {
      "ticketId": "A-DB-030",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-030-implement-canonical-schema-object-audit-events-immutable-security-admini.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `audit_events`: Immutable security/administration ledger"
      }
    },
    {
      "ticketId": "A-DB-031",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-031-implement-canonical-schema-object-classification-profiles-versioned-data.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `classification_profiles`: Versioned data-handling rules"
      }
    },
    {
      "ticketId": "A-DB-032",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-032-implement-canonical-schema-object-classification-profile-versions-versio.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `classification_profile_versions`: Versioned data-handling rules"
      }
    },
    {
      "ticketId": "A-DB-033",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-033-implement-canonical-schema-object-retention-profiles-versioned-retention.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `retention_profiles`: Versioned retention/legal-hold rules"
      }
    },
    {
      "ticketId": "A-DB-034",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-034-implement-canonical-schema-object-retention-profile-versions-versioned-r.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `retention_profile_versions`: Versioned retention/legal-hold rules"
      }
    },
    {
      "ticketId": "A-DB-035",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-035-implement-canonical-schema-object-inbox-messages-inbound-deduplication.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `inbox_messages`: Inbound deduplication"
      }
    },
    {
      "ticketId": "A-DB-036",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-036-implement-canonical-schema-object-outbox-messages-transactional-publicat.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `outbox_messages`: Transactional publication"
      }
    },
    {
      "ticketId": "A-DB-037",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-037-implement-canonical-schema-object-idempotency-records-api-command-retry.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `idempotency_records`: API command retry results"
      }
    },
    {
      "ticketId": "A-DB-038",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-038-implement-canonical-schema-object-maintenance-claims-fenced-bounded-coor.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `maintenance_claims`: Fenced bounded coordinator work"
      }
    },
    {
      "ticketId": "A-DB-039",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-039-implement-canonical-schema-object-modules-installed-signed-modules.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `modules`: Installed signed modules"
      }
    },
    {
      "ticketId": "A-DB-040",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-040-implement-canonical-schema-object-module-versions-installed-signed-modul.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `module_versions`: Installed signed modules"
      }
    },
    {
      "ticketId": "A-DB-041",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-041-implement-canonical-schema-object-tenant-modules-installed-signed-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `tenant_modules`: Installed signed modules"
      }
    },
    {
      "ticketId": "A-DB-042",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-042-implement-canonical-schema-object-schema-catalog-agent-facing-schema-sem.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `schema_catalog`: Agent-facing schema semantics"
      }
    },
    {
      "ticketId": "A-DB-043",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-043-implement-canonical-schema-object-column-catalog-agent-facing-field-sema.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `column_catalog`: Agent-facing field semantics"
      }
    },
    {
      "ticketId": "A-DB-044",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-044-implement-canonical-schema-object-relationship-catalog-typed-relational.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `relationship_catalog`: Typed relational semantics"
      }
    },
    {
      "ticketId": "A-DB-045",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-045-implement-immutable-event-type-versions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement immutable `event_type_versions`"
      }
    },
    {
      "ticketId": "A-DB-046",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-046-implement-shared-event-stream-heads.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement shared `event_stream_heads`"
      }
    },
    {
      "ticketId": "A-DB-047",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-047-implement-platform-audit-stream.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement `platform_audit_stream`"
      }
    },
    {
      "ticketId": "A-DB-048",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-048-implement-event-publisher-links.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement typed `event_publishers` links"
      }
    },
    {
      "ticketId": "A-DB-049",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-049-implement-event-agent-definition-links.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement typed `event_agent_definitions` links"
      }
    },
    {
      "ticketId": "A-DB-050",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-050-implement-event-agent-version-links.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement typed `event_agent_versions` links"
      }
    },
    {
      "ticketId": "A-DB-051",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-051-implement-event-deployment-pool-links.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement typed `event_deployment_pools` links"
      }
    },
    {
      "ticketId": "A-DB-052",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-052-implement-event-pool-worker-links.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Implement typed `event_pool_workers` links"
      }
    },
    {
      "ticketId": "A-DEC-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-001-guard-resolved-decision-1-postgresql-17-is-the-canonical-shared-backend.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Guard resolved decision 1: PostgreSQL 17 is the canonical shared backend"
      }
    },
    {
      "ticketId": "A-DEC-002",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-002-guard-resolved-decision-2-agent-core-plus-one-governed-domain-schema-per.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Guard resolved decision 2: `core` plus one governed domain schema per tenant is the baseline"
      }
    },
    {
      "ticketId": "A-DEC-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-003-guard-resolved-decision-3-tenant-and-organization-are-distinct-concepts.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Guard resolved decision 3: Tenant and organization are distinct concepts"
      }
    },
    {
      "ticketId": "A-DEC-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-004-guard-resolved-decision-4-agent-specific-canonical-schemas-are-prohibite.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Guard resolved decision 4: Agent-specific canonical schemas are prohibited"
      }
    },
    {
      "ticketId": "A-DEC-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-005-guard-resolved-decision-5-important-entities-use-a-selective-object-regi.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Guard resolved decision 5: Important entities use a selective object registry; not every row is an object"
      }
    },
    {
      "ticketId": "A-DEC-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-009-guard-resolved-decision-9-current-projections-are-mutable-historical-fac.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Guard resolved decision 9: Current projections are mutable; historical facts are append-only"
      }
    },
    {
      "ticketId": "A-FR-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-001-trace-and-prove-fr-001-register-suspend-restore-and-tombstone-tenants-id.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Trace and prove FR-001: Register, suspend, restore, and tombstone tenants idempotently"
      }
    },
    {
      "ticketId": "A-FR-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-002-trace-and-prove-fr-002-represent-organization-hierarchy-and-scoped-membe.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Trace and prove FR-002: Represent organization hierarchy and scoped memberships without equating organization with tenant"
      }
    },
    {
      "ticketId": "A-FR-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-003-trace-and-prove-fr-003-create-workspaces-and-enforce-workspace-scoped-au.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Trace and prove FR-003: Create workspaces and enforce workspace-scoped authorization"
      }
    },
    {
      "ticketId": "A-FR-004",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-004-trace-and-prove-fr-004-register-immutable-agent-and-tool-versions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Trace and prove FR-004: Register immutable agent and tool versions"
      }
    },
    {
      "ticketId": "A-FR-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-005-trace-and-prove-fr-005-register-selected-first-class-objects-while-prese.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Trace and prove FR-005: Register selected first-class objects while preserving typed relational state"
      }
    },
    {
      "ticketId": "A-NFR-010",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-nfr-010-measure-and-prove-nfr-010-maintainability-forward-only-checksummed-migra.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 0,
        "profile": "baseline",
        "gateId": "A-091",
        "rationale": "Canonical §34 Stage 0 (authority and bootstrap); §18.8 baseline authority. Principal seed semantic: Measure and prove NFR-010 Maintainability: forward-only checksummed migrations and generated contracts prevent schema/API drift"
      }
    },
    {
      "ticketId": "A-PRO-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-002-enforce-prohibition-2-agentdb-must-not-store-tenant-business-state-only.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Enforce prohibition 2: AgentDb must not store tenant business state only in prompts, files, or generic JSON"
      }
    },
    {
      "ticketId": "A-PRO-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-003-enforce-prohibition-3-agentdb-must-not-turn-every-database-row-into-an-o.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Enforce prohibition 3: AgentDb must not turn every database row into an object"
      }
    },
    {
      "ticketId": "A-PRO-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-004-enforce-prohibition-4-agentdb-must-not-use-the-object-registry-as-eav.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Enforce prohibition 4: AgentDb must not use the object registry as EAV"
      }
    },
    {
      "ticketId": "A-PRO-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-005-enforce-prohibition-5-agentdb-must-not-treat-events-as-mutable-state-row.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Enforce prohibition 5: AgentDb must not treat events as mutable state rows"
      }
    },
    {
      "ticketId": "A-PRO-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-006-enforce-prohibition-6-agentdb-must-not-claim-exactly-once-external-effec.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Enforce prohibition 6: AgentDb must not claim exactly-once external effects"
      }
    },
    {
      "ticketId": "A-PRO-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-007-enforce-prohibition-7-agentdb-must-not-replay-historical-side-effects.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Enforce prohibition 7: AgentDb must not replay historical side effects"
      }
    },
    {
      "ticketId": "A-PRO-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-008-enforce-prohibition-8-agentdb-must-not-accept-arbitrary-unattributed-eve.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Enforce prohibition 8: AgentDb must not accept arbitrary unattributed event facts"
      }
    },
    {
      "ticketId": "A-PRO-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-009-enforce-prohibition-9-agentdb-must-not-trust-source-timestamps-for-strea.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Enforce prohibition 9: AgentDb must not trust source timestamps for stream order"
      }
    },
    {
      "ticketId": "A-PRO-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-010-enforce-prohibition-10-agentdb-must-not-trust-caller-supplied-tenant-ide.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Canonical §34 Stage 1 (identity, objects, and generic events); §18.8 baseline authority. Principal seed semantic: Enforce prohibition 10: AgentDb must not trust caller-supplied tenant identity"
      }
    }
  ],
  "stageAssignments": [
    {
      "id": "A-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-002-pin-node-js-22-and-postgresql-17-in-development-and-ci-configuration.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-003-select-and-lock-the-node-package-manager-and-dependency-lockfile-for-age.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-004-add-formatting-linting-and-type-check-commands-for-every-agentdb-package.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-005-add-unit-database-integration-contract-and-end-to-end-ci-jobs.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-006-build-the-postgresql-17-image-without-a-prepopulated-mutable-data-direct.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-007-encode-the-required-optional-and-prohibited-postgresql-extension-manifes.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-008-build-one-node-22-service-image-containing-agentdb-api-coordinator-migra.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-009-add-separate-schema-judge-and-migration-executor-entry-points-behind-dis.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-010-create-standalone-compose-services-for-postgresql-api-coordinator-object.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-011-add-strict-configuration-loading-and-startup-secret-validation-for-every.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-012-create-schema-versions-with-component-version-migration-checksum-applied.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-013-implement-the-one-shot-migrator-s-advisory-lock-and-version-checksum-pre.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-014-implement-extension-installation-with-deployment-only-authority-and-mani.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-015-create-the-agent-core-pgboss-trusted-support-and-empty-derived-namespace.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-016-create-all-canonical-database-roles-as-login-or-no-login-roles-exactly-a.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-017-split-api-and-coordinator-core-queue-credentials-and-connection-pools.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-018-add-common-sql-domains-helpers-for-uuids-utc-timestamptz-bounded-jsonb-v.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-019-implement-forward-only-migration-ordering-for-core-queue-catalog-seed-va.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-020-make-api-startup-verify-required-schema-and-extension-versions-without-r.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-021-implement-trusted-authentication-to-tenant-principal-resolution-at-the-a.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-022-implement-begin-request-with-transaction-local-tenant-principal-request.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-023-create-leak-safe-request-context-helper-functions-for-rls-policies.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-024-create-a-forced-rls-policy-template-with-both-using-and-with-check.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-025-add-a-migration-assertion-that-every-shared-tenant-table-has-direct-tena.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-026-implement-the-security-definer-function-baseline-generator-checker.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-028-implement-reusable-audit-timestamp-handling-without-hidden-business-writ.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-029-add-a-tenant-negative-database-test-harness-that-runs-every-query-and-co.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-030-add-a-role-grant-audit-test-that-rejects-owner-superuser-bypassrls-all-d.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-032",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-032-implement-opaque-immutable-tenant-schema-name-generation.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-033",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-033-implement-idempotent-provision-tenant-through-schema-baseline-modules-ca.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-034",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-034-implement-activate-tenant-with-compare-and-set-lifecycle-and-provisionin.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-035",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-035-implement-suspend-tenant-and-stop-new-claim-dispatch-ordering.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-036",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-036-implement-begin-tenant-deletion-with-tombstone-legal-hold-and-retention.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-037",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-037-implement-bounded-complete-tenant-deletion.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-038",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-038-implement-restore-tenant-with-higher-source-revision-retained-data-proof.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-039",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-039-create-organizations-with-same-tenant-parent-hierarchy-effective-dates-a.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-040",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-040-implement-create-organization-and-transition-organization-with-atomic-ob.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-041",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-041-add-cycle-safe-organization-hierarchy-mutation-under-an-appropriate-lock.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-042",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-042-create-workspaces-with-policy-retention-classification-versions-and-stat.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-043",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-043-implement-create-workspace-and-transition-workspace-with-atomic-object-r.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-044",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-044-implement-atomic-replace-default-workspace.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-045",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-045-enforce-default-workspace-live-reference-module-compatibility-and-legal.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-046",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-046-create-principals-with-kinds-lifecycle-source-revision-status-tombstone.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-047",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-047-create-tenant-memberships-organization-memberships-and-workspace-members.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-048",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-048-create-teams-and-team-memberships-with-tenant-preserving-constraints.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-049",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-049-implement-register-principal-and-transition-principal.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-053",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-053-create-stable-capabilities-and-scoped-capability-grants.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-054",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-054-implement-grant-capability-and-revoke-capability.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-055",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-055-create-tools-and-immutable-tool-versions-with-operation-schemas-risk-eff.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-056",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-056-create-installation-tool-grants-with-exact-version-scope-validity-quota-policy-and-revocation.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-057",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-057-create-resource-refs-with-the-canonical-external-identity-unique-key-and.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-058",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-058-create-versioned-object-types-with-class-module-storage-natural-key-poli.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-059",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-059-seed-the-canonical-always-object-backed-platform-object-types.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-060",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-061",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-061-implement-protected-register-object-with-atomic-typed-row-creation.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-062",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-062-add-subtype-guard-triggers-for-tenant-type-class-storage-target-and-inco.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-063",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-063-enforce-authoritative-workspace-organization-scope-on-objects.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-064",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-064-create-object-relationship-types-with-direction-inverse-label-allowed-ty.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-065",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-065-create-append-oriented-temporal-object-relationships.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-066",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-066-implement-relate-objects-and-end-object-relationship.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-067",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-067-create-time-bounded-object-access-grants.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-068",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-068-implement-effective-object-access-queries-without-arbitrary-graph-reacha.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-069",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-069-create-event-types-with-namespace-schema-version-payload-schema-owner-ca.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-070",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-071",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-071-implement-versioned-rfc-8785-sha-256-canonical-event-encoding-with-agent.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-072",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-072-create-immutable-event-objects-mutable-event-attribution-heads-and-effec.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-073",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-073-implement-target-event-locking-and-correct-event-attribution.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-074",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-074-create-append-only-event-relationships-with-provenance-confidence-observ.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-075",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-075-create-tenant-audit-stream-with-ordered-positions-and-hash-chain-fields.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-076",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-076-create-immutable-audit-events-as-an-event-extension-with-actor-role-oper.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-077",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-077-create-inbox-messages-with-source-identity-payload-commitment-processing.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-078",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-078-create-outbox-messages-with-stable-message-id-destination-payload-artifa.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-079",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-079-create-idempotency-records-keyed-by-tenant-principal-operation-and-key.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-080",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-081",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-081-implement-bounded-outbox-claim-publish-acknowledge-fail-and-retry-operat.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-082",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-083",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-083-implement-the-stable-error-envelope-with-code-safe-message-correlation-i.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-084",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-084-define-sdk-owned-json-schema-generation-and-generated-committed-openapi.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-085",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-085-enforce-camelcase-http-json-rfc-3339-utc-additive-response-tolerance-and.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-086",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-087",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-087-generate-the-first-language-neutral-client-and-python-runtime-facing-cli.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-088",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-088-implement-api-health-readiness-for-database-schema-extensions-and-comman.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-089",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-089-implement-coordinator-health-readiness-for-core-queue-pool-and-maintenan.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-090",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-090-add-standalone-restart-smoke-tests-for-database-api-coordinator-and-gene.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-091",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-091-add-the-complete-phase-a-two-tenant-isolation-suite.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-092",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-092-implement-explicit-read-policies-for-platform-global-catalog-rows-and-te.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-093",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-093-add-immutable-event-attribution-correction-audit-and-migration-checksum.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-094",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-094-create-classification-profiles-with-tenant-ownership-stable-identity-sta.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-095",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-095-create-immutable-classification-profile-versions-with-handling-residency.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-096",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-096-create-retention-profiles-with-tenant-ownership-stable-identity-status-a.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-097",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-097-create-immutable-retention-profile-versions-with-min-max-retention-legal.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-098",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-098-bind-tenant-and-workspace-profile-version-references-after-profile-table.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-099",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-099-create-the-modules-registry-with-stable-identity-signing-authority-statu.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-100",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-100-create-immutable-module-versions-with-manifest-signature-checksum-compat.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-101",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-101-create-tenant-modules-with-exact-installed-version-status-configuration.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-102",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-102-create-tenant-bound-schema-catalog-roots-with-exact-module-and-schema-ve.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-103",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-103-create-column-catalog-entries-and-schema-catalog-table-view-function-ent.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-104",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-104-create-the-read-only-relationship-catalog-view-over-authoritative-govern.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-105",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-105-seed-and-verify-the-minimal-signed-baseline-module-and-catalog-required.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-106",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-106-run-and-record-the-phase-a-gate.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-107",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-107-test-agentdb-event-v1-cross-language-golden-fixtures.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-108",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-108-test-canonical-multi-stream-event-append.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-API-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-001-implement-http-resource-v1-tenants.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-API-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-002-implement-http-resource-v1-organizations.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-API-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-003-implement-http-resource-v1-workspaces.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-API-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-004-implement-http-resource-v1-objects.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-API-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-005-implement-http-resource-v1-events.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-API-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-006-implement-http-resource-v1-agents.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-CMD-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-001-implement-database-command-provision-tenant.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-002-implement-database-command-activate-tenant.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-003-implement-database-command-suspend-tenant.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-004-implement-database-command-restore-tenant.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-005-implement-database-command-replace-default-workspace.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-006-implement-database-command-begin-tenant-deletion.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-007-implement-database-command-complete-tenant-deletion.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-008-implement-database-command-register-principal.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-009-implement-database-command-transition-principal.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-013-implement-database-command-grant-capability.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-CMD-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-014-implement-database-command-revoke-capability.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-CMD-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-015-implement-database-command-create-organization.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-016-implement-database-command-transition-organization.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-017-implement-database-command-create-workspace.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-018-implement-database-command-transition-workspace.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-019-implement-database-command-register-object.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-020-implement-database-command-relate-objects.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-021-implement-database-command-end-object-relationship.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-022-implement-database-command-emit-event.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-023-implement-database-command-correct-event-attribution.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-CMD-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-024-implement-canonical-multi-stream-event-append.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-001-implement-canonical-schema-object-schema-versions-applied-component-migr.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-002-implement-canonical-schema-object-tenants-isolation-and-ownership-bounda.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-003-implement-canonical-schema-object-organizations-business-hierarchy-insid.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-004-implement-canonical-schema-object-workspaces-collaboration-domain-scopes.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-005-implement-canonical-schema-object-principals-users-agents-and-services.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-006-implement-canonical-schema-object-tenant-memberships-tenant-role-and-lif.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-007-implement-canonical-schema-object-organization-memberships-organization.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-008-implement-canonical-schema-object-workspace-memberships-workspace-scoped.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-009-implement-canonical-schema-object-teams-group-assignment.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-010-implement-canonical-schema-object-team-memberships-group-assignment.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-013-implement-canonical-schema-object-resource-refs-external-to-canonical-id.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-014-implement-canonical-schema-object-capabilities-namespaced-operation-capa.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-DB-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-015-implement-canonical-schema-object-capability-grants-scoped-principal-age.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-DB-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-016-implement-canonical-schema-object-tools-tool-identity-and-immutable-mani.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-DB-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-017-implement-canonical-schema-object-tool-versions-tool-identity-and-immuta.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-DB-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-018-implement-canonical-schema-object-installation-tool-grants.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-DB-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-019-implement-canonical-schema-object-object-types-versioned-first-class-obj.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-020-implement-canonical-schema-object-objects-common-identity-and-governance.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-021-implement-canonical-schema-object-object-relationship-types-allowed-rela.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-022-implement-canonical-schema-object-object-relationships-temporal-object-g.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-023-implement-canonical-schema-object-object-access-grants-bounded-non-case.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-024-implement-canonical-schema-object-event-types-namespaced-event-schemas.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-025-implement-canonical-schema-object-events-immutable-event-envelope.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-026-implement-canonical-schema-object-event-objects-immutable-multi-object-a.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-027-implement-canonical-schema-object-event-attribution-heads-effective-attr.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-028-implement-canonical-schema-object-event-relationships-non-causal-derived.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-029-implement-canonical-schema-object-tenant-audit-stream-tenant-security-go.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-030-implement-canonical-schema-object-audit-events-immutable-security-admini.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-031-implement-canonical-schema-object-classification-profiles-versioned-data.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-032",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-032-implement-canonical-schema-object-classification-profile-versions-versio.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-033",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-033-implement-canonical-schema-object-retention-profiles-versioned-retention.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-034",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-034-implement-canonical-schema-object-retention-profile-versions-versioned-r.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-035",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-035-implement-canonical-schema-object-inbox-messages-inbound-deduplication.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-036",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-036-implement-canonical-schema-object-outbox-messages-transactional-publicat.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-037",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-037-implement-canonical-schema-object-idempotency-records-api-command-retry.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-038",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-038-implement-canonical-schema-object-maintenance-claims-fenced-bounded-coor.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-039",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-039-implement-canonical-schema-object-modules-installed-signed-modules.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-040",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-040-implement-canonical-schema-object-module-versions-installed-signed-modul.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-041",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-041-implement-canonical-schema-object-tenant-modules-installed-signed-module.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-042",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-042-implement-canonical-schema-object-schema-catalog-agent-facing-schema-sem.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-043",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-043-implement-canonical-schema-object-column-catalog-agent-facing-field-sema.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-044",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-044-implement-canonical-schema-object-relationship-catalog-typed-relational.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-045",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-045-implement-immutable-event-type-versions.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-046",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-046-implement-shared-event-stream-heads.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-047",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-047-implement-platform-audit-stream.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-048",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-048-implement-event-publisher-links.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-049",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-049-implement-event-agent-definition-links.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-050",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-050-implement-event-agent-version-links.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-051",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-051-implement-event-deployment-pool-links.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DB-052",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-052-implement-event-pool-worker-links.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DEC-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-001-guard-resolved-decision-1-postgresql-17-is-the-canonical-shared-backend.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DEC-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-002-guard-resolved-decision-2-agent-core-plus-one-governed-domain-schema-per.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-DEC-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-003-guard-resolved-decision-3-tenant-and-organization-are-distinct-concepts.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DEC-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-004-guard-resolved-decision-4-agent-specific-canonical-schemas-are-prohibite.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DEC-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-005-guard-resolved-decision-5-important-entities-use-a-selective-object-regi.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DEC-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-009-guard-resolved-decision-9-current-projections-are-mutable-historical-fac.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-FR-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-001-trace-and-prove-fr-001-register-suspend-restore-and-tombstone-tenants-id.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-FR-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-002-trace-and-prove-fr-002-represent-organization-hierarchy-and-scoped-membe.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-FR-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-003-trace-and-prove-fr-003-create-workspaces-and-enforce-workspace-scoped-au.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-FR-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-004-trace-and-prove-fr-004-register-immutable-agent-and-tool-versions.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-FR-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-005-trace-and-prove-fr-005-register-selected-first-class-objects-while-prese.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-NFR-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-nfr-010-measure-and-prove-nfr-010-maintainability-forward-only-checksummed-migra.md",
      "stage": 0,
      "profile": "baseline",
      "gateId": "A-091"
    },
    {
      "id": "A-PRO-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-002-enforce-prohibition-2-agentdb-must-not-store-tenant-business-state-only.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-PRO-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-003-enforce-prohibition-3-agentdb-must-not-turn-every-database-row-into-an-o.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-PRO-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-004-enforce-prohibition-4-agentdb-must-not-use-the-object-registry-as-eav.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-PRO-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-005-enforce-prohibition-5-agentdb-must-not-treat-events-as-mutable-state-row.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-PRO-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-006-enforce-prohibition-6-agentdb-must-not-claim-exactly-once-external-effec.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-PRO-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-007-enforce-prohibition-7-agentdb-must-not-replay-historical-side-effects.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-PRO-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-008-enforce-prohibition-8-agentdb-must-not-accept-arbitrary-unattributed-eve.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-PRO-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-009-enforce-prohibition-9-agentdb-must-not-trust-source-timestamps-for-strea.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-PRO-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-010-enforce-prohibition-10-agentdb-must-not-trust-caller-supplied-tenant-ide.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    }
  ]
}
```

## Authoritative operation matrix

The JSON operation ledger and this matrix are two renderings of the same inventory. Dependency, parent, gate, replacement, and unlock references were checked against the final task tree; no dangling, self-referential, conflicting, or stage-inverted blocking edge remains. Profile-sensitive baseline decisions remain assigned to the 001T baseline track for refinement by 001W.

| Ticket    | Disposition | Final path                                                                                                                                                                | Canonical sections                         | Dependency/gate result | Predecessor | Move/replacement |
| --------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ---------------------- | ----------- | ---------------- |
| A-001     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md`                       | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-002     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-002-pin-node-js-22-and-postgresql-17-in-development-and-ci-configuration.md`                          | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-003     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-003-select-and-lock-the-node-package-manager-and-dependency-lockfile-for-age.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-004     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-004-add-formatting-linting-and-type-check-commands-for-every-agentdb-package.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-005     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-005-add-unit-database-integration-contract-and-end-to-end-ci-jobs.md`                                 | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-006     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-006-build-the-postgresql-17-image-without-a-prepopulated-mutable-data-direct.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-007     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-007-encode-the-required-optional-and-prohibited-postgresql-extension-manifes.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-008     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-008-build-one-node-22-service-image-containing-agentdb-api-coordinator-migra.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-009     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-009-add-separate-schema-judge-and-migration-executor-entry-points-behind-dis.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-010     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-010-create-standalone-compose-services-for-postgresql-api-coordinator-object.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-011     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-011-add-strict-configuration-loading-and-startup-secret-validation-for-every.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-012     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-012-create-schema-versions-with-component-version-migration-checksum-applied.md`                      | §§6.4, 20.3, 28.3, 29.1                    | valid; stage 0/A-091   | —           | —                |
| A-013     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-013-implement-the-one-shot-migrator-s-advisory-lock-and-version-checksum-pre.md`                      | §§6.4, 20.3, 28.3, 29.1                    | valid; stage 0/A-091   | —           | —                |
| A-014     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-014-implement-extension-installation-with-deployment-only-authority-and-mani.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-015     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-015-create-the-agent-core-pgboss-trusted-support-and-empty-derived-namespace.md`                      | §§6.1–6.4, 20.1, 35 DEC-002                | valid; stage 0/A-091   | —           | —                |
| A-016     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-016-create-all-canonical-database-roles-as-login-or-no-login-roles-exactly-a.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-017     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-017-split-api-and-coordinator-core-queue-credentials-and-connection-pools.md`                         | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-018     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-018-add-common-sql-domains-helpers-for-uuids-utc-timestamptz-bounded-jsonb-v.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-019     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-019-implement-forward-only-migration-ordering-for-core-queue-catalog-seed-va.md`                      | §§6.4, 20.3, 28.3, 29.1                    | valid; stage 0/A-091   | —           | —                |
| A-020     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-020-make-api-startup-verify-required-schema-and-extension-versions-without-r.md`                      | §§6.4, 20.3, 28.3, 29.1                    | valid; stage 0/A-091   | —           | —                |
| A-021     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-021-implement-trusted-authentication-to-tenant-principal-resolution-at-the-a.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-022     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-022-implement-begin-request-with-transaction-local-tenant-principal-request.md`                       | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-023     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-023-create-leak-safe-request-context-helper-functions-for-rls-policies.md`                            | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-024     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-024-create-a-forced-rls-policy-template-with-both-using-and-with-check.md`                            | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-025     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-025-add-a-migration-assertion-that-every-shared-tenant-table-has-direct-tena.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-026     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-026-implement-the-security-definer-function-baseline-generator-checker.md`                            | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-027     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md`                       | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-028     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-028-implement-reusable-audit-timestamp-handling-without-hidden-business-writ.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-029     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-029-add-a-tenant-negative-database-test-harness-that-runs-every-query-and-co.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-030     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-030-add-a-role-grant-audit-test-that-rejects-owner-superuser-bypassrls-all-d.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-031     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-032     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-032-implement-opaque-immutable-tenant-schema-name-generation.md`                                      | §§6.1–6.4, 20.1, 35 DEC-002                | valid; stage 1/A-106   | —           | —                |
| A-033     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-033-implement-idempotent-provision-tenant-through-schema-baseline-modules-ca.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-034     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-034-implement-activate-tenant-with-compare-and-set-lifecycle-and-provisionin.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-035     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-035-implement-suspend-tenant-and-stop-new-claim-dispatch-ordering.md`                                 | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-036     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-036-implement-begin-tenant-deletion-with-tombstone-legal-hold-and-retention.md`                       | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-037     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-037-implement-bounded-complete-tenant-deletion.md`                                                    | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-038     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-038-implement-restore-tenant-with-higher-source-revision-retained-data-proof.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-039     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-039-create-organizations-with-same-tenant-parent-hierarchy-effective-dates-a.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-040     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-040-implement-create-organization-and-transition-organization-with-atomic-ob.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-041     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-041-add-cycle-safe-organization-hierarchy-mutation-under-an-appropriate-lock.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-042     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-042-create-workspaces-with-policy-retention-classification-versions-and-stat.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-043     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-043-implement-create-workspace-and-transition-workspace-with-atomic-object-r.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-044     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-044-implement-atomic-replace-default-workspace.md`                                                    | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-045     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-045-enforce-default-workspace-live-reference-module-compatibility-and-legal.md`                       | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-046     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-046-create-principals-with-kinds-lifecycle-source-revision-status-tombstone.md`                       | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-047     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-047-create-tenant-memberships-organization-memberships-and-workspace-members.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-048     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-048-create-teams-and-team-memberships-with-tenant-preserving-constraints.md`                          | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-049     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-049-implement-register-principal-and-transition-principal.md`                                         | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-053     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-053-create-stable-capabilities-and-scoped-capability-grants.md`                                       | §§7.3–7.8, 10, 20.3, 23.5                  | valid; stage 2/B-083   | 001Q/001R   | —                |
| A-054     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-054-implement-grant-capability-and-revoke-capability.md`                                              | §§7.3–7.8, 10, 20.3, 23.5                  | valid; stage 2/B-083   | 001Q/001R   | —                |
| A-055     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-055-create-tools-and-immutable-tool-versions-with-operation-schemas-risk-eff.md`                      | §§7.3–7.8, 10, 20.3, 23.5                  | valid; stage 2/B-083   | 001Q/001R   | —                |
| A-056     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-056-create-installation-tool-grants-with-exact-version-scope-validity-quota-policy-and-revocation.md` | §§7.3–7.8, 10, 20.3, 23.5                  | valid; stage 2/B-083   | 001Q/001R   | —                |
| A-057     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-057-create-resource-refs-with-the-canonical-external-identity-unique-key-and.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-058     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-058-create-versioned-object-types-with-class-module-storage-natural-key-poli.md`                      | §§8.2, 20.4                                | valid; stage 1/A-106   | —           | —                |
| A-059     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-059-seed-the-canonical-always-object-backed-platform-object-types.md`                                 | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-060     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-061     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-061-implement-protected-register-object-with-atomic-typed-row-creation.md`                            | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-062     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-062-add-subtype-guard-triggers-for-tenant-type-class-storage-target-and-inco.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-063     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-063-enforce-authoritative-workspace-organization-scope-on-objects.md`                                 | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-064     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-064-create-object-relationship-types-with-direction-inverse-label-allowed-ty.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-065     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-065-create-append-oriented-temporal-object-relationships.md`                                          | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-066     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-066-implement-relate-objects-and-end-object-relationship.md`                                          | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-067     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-067-create-time-bounded-object-access-grants.md`                                                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-068     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-068-implement-effective-object-access-queries-without-arbitrary-graph-reacha.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-069     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-069-create-event-types-with-namespace-schema-version-payload-schema-owner-ca.md`                      | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-070     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md`                      | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-071     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-071-implement-versioned-rfc-8785-sha-256-canonical-event-encoding-with-agent.md`                      | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-072     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-072-create-immutable-event-objects-mutable-event-attribution-heads-and-effec.md`                      | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-073     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-073-implement-target-event-locking-and-correct-event-attribution.md`                                  | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-074     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-074-create-append-only-event-relationships-with-provenance-confidence-observ.md`                      | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-075     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-075-create-tenant-audit-stream-with-ordered-positions-and-hash-chain-fields.md`                       | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-076     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-076-create-immutable-audit-events-as-an-event-extension-with-actor-role-oper.md`                      | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-077     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-077-create-inbox-messages-with-source-identity-payload-commitment-processing.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-078     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-078-create-outbox-messages-with-stable-message-id-destination-payload-artifa.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-079     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-079-create-idempotency-records-keyed-by-tenant-principal-operation-and-key.md`                        | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-080     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-081     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-081-implement-bounded-outbox-claim-publish-acknowledge-fail-and-retry-operat.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-082     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-083     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-083-implement-the-stable-error-envelope-with-code-safe-message-correlation-i.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-084     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-084-define-sdk-owned-json-schema-generation-and-generated-committed-openapi.md`                       | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-085     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-085-enforce-camelcase-http-json-rfc-3339-utc-additive-response-tolerance-and.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-086     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-087     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-087-generate-the-first-language-neutral-client-and-python-runtime-facing-cli.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-088     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-088-implement-api-health-readiness-for-database-schema-extensions-and-comman.md`                      | §§6.4, 20.3, 28.3, 29.1                    | valid; stage 0/A-091   | —           | —                |
| A-089     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-089-implement-coordinator-health-readiness-for-core-queue-pool-and-maintenan.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-090     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-090-add-standalone-restart-smoke-tests-for-database-api-coordinator-and-gene.md`                      | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-091     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-091-add-the-complete-phase-a-two-tenant-isolation-suite.md`                                           | Specification 1.1 directly cited by ticket | valid; stage 0/A-091   | 001U        | —                |
| A-092     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-092-implement-explicit-read-policies-for-platform-global-catalog-rows-and-te.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-093     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-093-add-immutable-event-attribution-correction-audit-and-migration-checksum.md`                       | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-094     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-094-create-classification-profiles-with-tenant-ownership-stable-identity-sta.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-095     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-095-create-immutable-classification-profile-versions-with-handling-residency.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-096     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-096-create-retention-profiles-with-tenant-ownership-stable-identity-status-a.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-097     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-097-create-immutable-retention-profile-versions-with-min-max-retention-legal.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-098     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-098-bind-tenant-and-workspace-profile-version-references-after-profile-table.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-099     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-099-create-the-modules-registry-with-stable-identity-signing-authority-statu.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-100     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-100-create-immutable-module-versions-with-manifest-signature-checksum-compat.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-101     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-101-create-tenant-modules-with-exact-installed-version-status-configuration.md`                       | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-102     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-102-create-tenant-bound-schema-catalog-roots-with-exact-module-and-schema-ve.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-103     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-103-create-column-catalog-entries-and-schema-catalog-table-view-function-ent.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-104     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-104-create-the-read-only-relationship-catalog-view-over-authoritative-govern.md`                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-105     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-105-seed-and-verify-the-minimal-signed-baseline-module-and-catalog-required.md`                       | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-106     | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-106-run-and-record-the-phase-a-gate.md`                                                               | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-107     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-107-test-agentdb-event-v1-cross-language-golden-fixtures.md`                                          | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-108     | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-108-test-canonical-multi-stream-event-append.md`                                                      | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-API-001 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-001-implement-http-resource-v1-tenants.md`                                                        | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-API-002 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-002-implement-http-resource-v1-organizations.md`                                                  | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-API-003 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-003-implement-http-resource-v1-workspaces.md`                                                     | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-API-004 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-004-implement-http-resource-v1-objects.md`                                                        | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-API-005 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-005-implement-http-resource-v1-events.md`                                                         | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-API-006 | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-api-006-implement-http-resource-v1-agents.md`                                                         | §§7.3–7.8, 10, 20.3, 23.5                  | valid; stage 2/B-083   | 001Q/001R   | —                |
| A-CMD-001 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-001-implement-database-command-provision-tenant.md`                                               | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-002 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-002-implement-database-command-activate-tenant.md`                                                | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-003 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-003-implement-database-command-suspend-tenant.md`                                                 | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-004 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-004-implement-database-command-restore-tenant.md`                                                 | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-005 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-005-implement-database-command-replace-default-workspace.md`                                      | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-006 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-006-implement-database-command-begin-tenant-deletion.md`                                          | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-007 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-007-implement-database-command-complete-tenant-deletion.md`                                       | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-008 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-008-implement-database-command-register-principal.md`                                             | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-009 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-009-implement-database-command-transition-principal.md`                                           | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-013 | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-013-implement-database-command-grant-capability.md`                                               | §§7.3–7.8, 10, 20.3, 23.5                  | valid; stage 2/B-083   | 001Q/001R   | —                |
| A-CMD-014 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-014-implement-database-command-revoke-capability.md`                                              | Specification 1.1 directly cited by ticket | valid; stage 2/B-083   | 001U        | —                |
| A-CMD-015 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-015-implement-database-command-create-organization.md`                                            | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-016 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-016-implement-database-command-transition-organization.md`                                        | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-017 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-017-implement-database-command-create-workspace.md`                                               | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-018 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-018-implement-database-command-transition-workspace.md`                                           | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-019 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-019-implement-database-command-register-object.md`                                                | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-020 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-020-implement-database-command-relate-objects.md`                                                 | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-021 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-021-implement-database-command-end-object-relationship.md`                                        | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-CMD-022 | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-022-implement-database-command-emit-event.md`                                                     | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-CMD-023 | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-023-implement-database-command-correct-event-attribution.md`                                      | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-CMD-024 | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-cmd-024-implement-canonical-multi-stream-event-append.md`                                             | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-001  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-001-implement-canonical-schema-object-schema-versions-applied-component-migr.md`                   | §§6.4, 20.3, 28.3, 29.1                    | valid; stage 1/A-106   | —           | —                |
| A-DB-002  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-002-implement-canonical-schema-object-tenants-isolation-and-ownership-bounda.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-003  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-003-implement-canonical-schema-object-organizations-business-hierarchy-insid.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-004  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-004-implement-canonical-schema-object-workspaces-collaboration-domain-scopes.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-005  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-005-implement-canonical-schema-object-principals-users-agents-and-services.md`                     | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-006  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-006-implement-canonical-schema-object-tenant-memberships-tenant-role-and-lif.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-007  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-007-implement-canonical-schema-object-organization-memberships-organization.md`                    | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-008  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-008-implement-canonical-schema-object-workspace-memberships-workspace-scoped.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-009  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-009-implement-canonical-schema-object-teams-group-assignment.md`                                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-010  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-010-implement-canonical-schema-object-team-memberships-group-assignment.md`                        | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-013  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-013-implement-canonical-schema-object-resource-refs-external-to-canonical-id.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-014  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-014-implement-canonical-schema-object-capabilities-namespaced-operation-capa.md`                   | Specification 1.1 directly cited by ticket | valid; stage 2/B-083   | 001U        | —                |
| A-DB-015  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-015-implement-canonical-schema-object-capability-grants-scoped-principal-age.md`                   | Specification 1.1 directly cited by ticket | valid; stage 2/B-083   | 001U        | —                |
| A-DB-016  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-016-implement-canonical-schema-object-tools-tool-identity-and-immutable-mani.md`                   | Specification 1.1 directly cited by ticket | valid; stage 2/B-083   | 001U        | —                |
| A-DB-017  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-017-implement-canonical-schema-object-tool-versions-tool-identity-and-immuta.md`                   | Specification 1.1 directly cited by ticket | valid; stage 2/B-083   | 001U        | —                |
| A-DB-018  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-018-implement-canonical-schema-object-installation-tool-grants.md`                                 | §§7.3–7.8, 10, 20.3, 23.5                  | valid; stage 2/B-083   | 001Q/001R   | —                |
| A-DB-019  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-019-implement-canonical-schema-object-object-types-versioned-first-class-obj.md`                   | §§8.2, 20.4                                | valid; stage 1/A-106   | —           | —                |
| A-DB-020  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-020-implement-canonical-schema-object-objects-common-identity-and-governance.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-021  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-021-implement-canonical-schema-object-object-relationship-types-allowed-rela.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-022  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-022-implement-canonical-schema-object-object-relationships-temporal-object-g.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-023  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-023-implement-canonical-schema-object-object-access-grants-bounded-non-case.md`                    | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-024  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-024-implement-canonical-schema-object-event-types-namespaced-event-schemas.md`                     | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-025  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-025-implement-canonical-schema-object-events-immutable-event-envelope.md`                          | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-026  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-026-implement-canonical-schema-object-event-objects-immutable-multi-object-a.md`                   | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-027  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-027-implement-canonical-schema-object-event-attribution-heads-effective-attr.md`                   | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-028  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-028-implement-canonical-schema-object-event-relationships-non-causal-derived.md`                   | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-029  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-029-implement-canonical-schema-object-tenant-audit-stream-tenant-security-go.md`                   | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-030  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-030-implement-canonical-schema-object-audit-events-immutable-security-admini.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-031  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-031-implement-canonical-schema-object-classification-profiles-versioned-data.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-032  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-032-implement-canonical-schema-object-classification-profile-versions-versio.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-033  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-033-implement-canonical-schema-object-retention-profiles-versioned-retention.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-034  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-034-implement-canonical-schema-object-retention-profile-versions-versioned-r.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-035  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-035-implement-canonical-schema-object-inbox-messages-inbound-deduplication.md`                     | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-036  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-036-implement-canonical-schema-object-outbox-messages-transactional-publicat.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-037  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-037-implement-canonical-schema-object-idempotency-records-api-command-retry.md`                    | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-038  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-038-implement-canonical-schema-object-maintenance-claims-fenced-bounded-coor.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-039  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-039-implement-canonical-schema-object-modules-installed-signed-modules.md`                         | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-040  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-040-implement-canonical-schema-object-module-versions-installed-signed-modul.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-041  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-041-implement-canonical-schema-object-tenant-modules-installed-signed-module.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-042  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-042-implement-canonical-schema-object-schema-catalog-agent-facing-schema-sem.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-043  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-043-implement-canonical-schema-object-column-catalog-agent-facing-field-sema.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-044  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-044-implement-canonical-schema-object-relationship-catalog-typed-relational.md`                    | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DB-045  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-045-implement-immutable-event-type-versions.md`                                                    | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-046  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-046-implement-shared-event-stream-heads.md`                                                        | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-047  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-047-implement-platform-audit-stream.md`                                                            | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-048  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-048-implement-event-publisher-links.md`                                                            | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-049  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-049-implement-event-agent-definition-links.md`                                                     | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-050  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-050-implement-event-agent-version-links.md`                                                        | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-051  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-051-implement-event-deployment-pool-links.md`                                                      | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DB-052  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-db-052-implement-event-pool-worker-links.md`                                                          | §§9.1–9.8, 20.5, 33.4                      | valid; stage 1/A-106   | 001S        | —                |
| A-DEC-001 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-001-guard-resolved-decision-1-postgresql-17-is-the-canonical-shared-backend.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DEC-002 | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-002-guard-resolved-decision-2-agent-core-plus-one-governed-domain-schema-per.md`                  | §§6.1–6.4, 20.1, 35 DEC-002                | valid; stage 0/A-091   | —           | —                |
| A-DEC-003 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-003-guard-resolved-decision-3-tenant-and-organization-are-distinct-concepts.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DEC-004 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-004-guard-resolved-decision-4-agent-specific-canonical-schemas-are-prohibite.md`                  | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DEC-005 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-005-guard-resolved-decision-5-important-entities-use-a-selective-object-regi.md`                  | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-DEC-009 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-dec-009-guard-resolved-decision-9-current-projections-are-mutable-historical-fac.md`                  | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-FR-001  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-001-trace-and-prove-fr-001-register-suspend-restore-and-tombstone-tenants-id.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-FR-002  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-002-trace-and-prove-fr-002-represent-organization-hierarchy-and-scoped-membe.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-FR-003  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-003-trace-and-prove-fr-003-create-workspaces-and-enforce-workspace-scoped-au.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-FR-004  | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-004-trace-and-prove-fr-004-register-immutable-agent-and-tool-versions.md`                          | §§7.3–7.8, 10, 20.3, 23.5                  | valid; stage 2/B-083   | 001Q/001R   | —                |
| A-FR-005  | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-fr-005-trace-and-prove-fr-005-register-selected-first-class-objects-while-prese.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-NFR-010 | rewrite     | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-nfr-010-measure-and-prove-nfr-010-maintainability-forward-only-checksummed-migra.md`                  | §§6.4, 20.3, 28.3, 29.1                    | valid; stage 0/A-091   | —           | —                |
| A-PRO-002 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-002-enforce-prohibition-2-agentdb-must-not-store-tenant-business-state-only.md`                   | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-PRO-003 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-003-enforce-prohibition-3-agentdb-must-not-turn-every-database-row-into-an-o.md`                  | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-PRO-004 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-004-enforce-prohibition-4-agentdb-must-not-use-the-object-registry-as-eav.md`                     | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-PRO-005 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-005-enforce-prohibition-5-agentdb-must-not-treat-events-as-mutable-state-row.md`                  | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-PRO-006 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-006-enforce-prohibition-6-agentdb-must-not-claim-exactly-once-external-effec.md`                  | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-PRO-007 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-007-enforce-prohibition-7-agentdb-must-not-replay-historical-side-effects.md`                     | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-PRO-008 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-008-enforce-prohibition-8-agentdb-must-not-accept-arbitrary-unattributed-eve.md`                  | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-PRO-009 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-009-enforce-prohibition-9-agentdb-must-not-trust-source-timestamps-for-strea.md`                  | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |
| A-PRO-010 | keep        | `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-pro-010-enforce-prohibition-10-agentdb-must-not-trust-caller-supplied-tenant-ide.md`                  | Specification 1.1 directly cited by ticket | valid; stage 1/A-106   | 001U        | —                |

## Reconciliation result

All 203 current non-README Phase A source tickets are classified exactly once and all 203 final tickets have one policy assignment. The 001Q/001R publication identity and compatibility projection, 001S generic-event contracts, and 001U trace regeneration are consumed rather than duplicated. A-091 and A-106 remain byte-identical 001T gates and are classified as keeps. No ticket was added, removed, or moved by this pass.
