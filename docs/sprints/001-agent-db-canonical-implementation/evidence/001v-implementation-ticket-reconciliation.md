# 001V implementation-ticket reconciliation

```json
{
  "phases": ["A", "B", "C", "D", "E", "F", "G"],
  "executionWaves": [["001V-A", "001V-B", "001V-E", "001V-F", "001V-G"], ["001V-C"], ["001V-D"]],
  "mergeOrder": ["001V-A", "001V-B", "001V-C", "001V-D", "001V-E", "001V-F", "001V-G"],
  "handoffs": ["001W", "001C", "001D", "001X"],
  "policyVersion": "agentdb-stage-policy/1.0.0",
  "policySha256": "f92b90f45c3e58f51ddd8abf7f71d3c22354b25e3fefaa660c13f06387df1e7e",
  "sourceTicketCount": 1032,
  "classifiedSourceTicketCount": 1032,
  "evidenceRowCount": 1134,
  "operationCount": 1057,
  "dispositionCounts": {
    "keep": 725,
    "rewrite": 228,
    "move": 77,
    "remove": 2,
    "new": 25
  },
  "perPhaseDispositionCounts": {
    "A": {
      "keep": 156,
      "rewrite": 47,
      "move": 0,
      "remove": 0,
      "new": 0
    },
    "B": {
      "keep": 147,
      "rewrite": 36,
      "move": 76,
      "remove": 0,
      "new": 0
    },
    "C": {
      "keep": 89,
      "rewrite": 16,
      "move": 76,
      "remove": 0,
      "new": 18
    },
    "D": {
      "keep": 141,
      "rewrite": 9,
      "move": 1,
      "remove": 0,
      "new": 3
    },
    "E": {
      "keep": 42,
      "rewrite": 48,
      "move": 1,
      "remove": 0,
      "new": 3
    },
    "F": {
      "keep": 9,
      "rewrite": 53,
      "move": 0,
      "remove": 0,
      "new": 1
    },
    "G": {
      "keep": 141,
      "rewrite": 19,
      "move": 0,
      "remove": 2,
      "new": 0
    }
  },
  "unassignedOperationCount": 0,
  "operationConflictCount": 0,
  "childOperationLedgerSha256": {
    "001V-A": "d1cb32e8f1ac6a7aefe6bc2f89e9fc49daede294b3d66281ee4dd2366806cc5a",
    "001V-B": "f0521fba94e4e0d2d318b3bae19d390bfc74232b9eeeacd06bc842d01df53960",
    "001V-C": "d1846d5c5483d6bba90e7c77d62923a139b89101cd3f97208e69b4d2bfe527d1",
    "001V-D": "9482f7bbfecaf00abd351a29cc5a773bd8733c293f417dc90883e5d044f3ad60",
    "001V-E": "9708e1eda3f77ac2d20a308df3ae930a9a5d0d43efddf69cb8037dedd0ea6d57",
    "001V-F": "097af81ac992b1a7f338bd3dc4bfbc736318bc2239ea8273556a5ecf7b5295b6",
    "001V-G": "f462460cc467f6c918fa90cf1b36c1ad2428592d7230e7ebd3e8d864556743bc"
  },
  "operationLedgerSha256": "495e072a8772a5c4daf739304954b801bfa88a29ab8a1448f2628a56a057aa52",
  "finalTicketCount": 1055,
  "stageAssignmentCount": 1055,
  "unassignedStageAssignmentCount": 0,
  "stageAssignmentConflictCount": 0,
  "childStageAssignmentLedgerSha256": {
    "001V-A": "872902670344a00574a7673ef67cf7c810329c02b18c0038fee83b81f0417dfc",
    "001V-B": "5a24c59dcc66a89ab211d2785c35142f16d577c87ee7c36229bea2d052e56e05",
    "001V-C": "17d20dd4ce8a1a868bbed2c88dbb620af80e128d97c4c4490a2f4f9e2b2e58c1",
    "001V-D": "1d09150cce7627baf0a6950fcf7369422d93a25a349c977735941045806d416d",
    "001V-E": "5c14cbe00d819a795f211f3ebadf52859b750c2706ba9a2008ca878dd45ec02f",
    "001V-F": "2a4df2e5890b43cd03134013def60d34f522057cddfa98b6a3a4293f1e4dffe9",
    "001V-G": "f381beb4a9855ed3b31eea832d34d942d3c742a243f07c1b38456bee70c61820"
  },
  "stageAssignmentLedgerSha256": "6063c72e76478be45ce542e524dca86b43d096b807952915350e57d6ccdf5b95",
  "mergedLedgerSha256": "e6488e0075ed2fb4992528ec699ac96cb705fa95de153463722676b8e257ccea",
  "completeOperationCoverage": true,
  "completeStageAssignmentCoverage": true,
  "completeCoverage": true,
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
    },
    {
      "ticketId": "B-027",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-027-create-object-backed-work-items-with-route-payload-reference-lifecycle-t.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate run-only, task-only, and run-plus-task work invariants"
      }
    },
    {
      "ticketId": "B-028",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-028-create-queue-dispatches-with-deterministic-transport-uuid-dispatch-numbe.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate deterministic semantic queue-dispatch identity"
      }
    },
    {
      "ticketId": "B-029",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate fenced attempts with claim-derived publication context"
      }
    },
    {
      "ticketId": "B-030",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate current-attempt fencing for every worker mutation"
      }
    },
    {
      "ticketId": "B-031",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate attempt-bound production executions"
      }
    },
    {
      "ticketId": "B-032",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-032-create-optional-sessions-with-case-artifact-access-and-no-canonical-trut.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline-nonblocking",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §§18.8/30 baseline-nonblocking track. Principal seed semantic: Preserve optional sessions as non-authoritative continuity"
      }
    },
    {
      "ticketId": "B-033",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-033-create-ordered-execution-steps.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline-nonblocking",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §§18.8/30 baseline-nonblocking track. Principal seed semantic: Preserve execution steps as a Stage 3-compatible projection"
      }
    },
    {
      "ticketId": "B-034",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Integrate immutable model-call intent and budget admission"
      }
    },
    {
      "ticketId": "B-035",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-035-create-normalized-tool-calls-with-exact-tool-version-grant-and-artifact.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline-nonblocking",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §§18.8/30 baseline-nonblocking track. Principal seed semantic: Preserve tool calls as exact-grant artifact-backed evidence"
      }
    },
    {
      "ticketId": "B-036",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate execution and run stream consumption"
      }
    },
    {
      "ticketId": "B-037",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate fenced execution and evidence commands"
      }
    },
    {
      "ticketId": "B-038",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-038-run-the-pg-boss-public-api-spike-for-deterministic-ids-fetch-touch-compl.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Verify the pinned `pg-boss` public API against Stage 2 identities"
      }
    },
    {
      "ticketId": "B-039",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Pin the exact passing `pg-boss` release"
      }
    },
    {
      "ticketId": "B-040",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-040-apply-the-pinned-queue-migration-with-agentdb-queue-migrator-only.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Apply the pinned queue migration with queue-migrator authority only"
      }
    },
    {
      "ticketId": "B-041",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-041-grant-least-privilege-queue-operations-to-queue-api-and-coordinator-role.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Grant least-privilege queue operations for Stage 2"
      }
    },
    {
      "ticketId": "B-042",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-042-benchmark-tenant-capability-risk-priority-queue-topologies-at-expected-s.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Benchmark Stage 2 shared-pool queue topology"
      }
    },
    {
      "ticketId": "B-043",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-043-implement-server-derived-internal-routing-from-authenticated-tenant-capa.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement server-derived Stage 2 internal routing"
      }
    },
    {
      "ticketId": "B-044",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-044-implement-deterministic-dispatch-creation-plus-outbox-publication-before.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement deterministic dispatch and outbox commit before queue send"
      }
    },
    {
      "ticketId": "B-045",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-045-implement-the-queue-adapter-s-supported-send-operation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement the pinned queue send adapter for admitted work"
      }
    },
    {
      "ticketId": "B-046",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-046-implement-the-queue-adapter-s-authorized-atomic-fetch-operation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement authorized atomic fetch for tenant and shared-pool claim"
      }
    },
    {
      "ticketId": "B-047",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-047-implement-exact-job-touch-complete-fail-lookup-and-redrive-adapter-opera.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement exact-job queue lifecycle adapter operations"
      }
    },
    {
      "ticketId": "B-048",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-048-implement-dispatch-work-from-semantic-work-through-dispatch-outbox.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate `dispatch_work` with run admission and deterministic transport"
      }
    },
    {
      "ticketId": "B-049",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate `claim_work` and `claim_pool_work` with fenced context"
      }
    },
    {
      "ticketId": "B-050",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-050-implement-pre-attempt-dispositions-for-already-settled-cancelled-dead-an.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement pre-attempt dispositions for already settled, cancelled, dead, and superseded work"
      }
    },
    {
      "ticketId": "B-051",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-051-implement-quarantine-for-missing-malformed-stale-or-tenant-mismatched-di.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement quarantine for missing, malformed, stale, or tenant-mismatched dispatch identity"
      }
    },
    {
      "ticketId": "B-052",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-052-implement-claimant-specific-denial-with-safe-release-or-one-committed-de.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement claimant-specific denial with safe release or one committed deterministic replacement dispatch"
      }
    },
    {
      "ticketId": "B-053",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-053-implement-exhausted-attempt-disposition-to-dead-plus-attention.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement exhausted-attempt disposition to `dead` plus attention"
      }
    },
    {
      "ticketId": "B-054",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-054-implement-transient-core-failure-disposition-with-no-attempt-creation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement transient core-failure disposition with no attempt creation"
      }
    },
    {
      "ticketId": "B-055",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-055-make-replacement-dispatch-old-job-completion-idempotent-across-every-cra.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Make replacement-dispatch/old-job completion idempotent across every crash boundary"
      }
    },
    {
      "ticketId": "B-056",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-056-implement-heartbeat-attempt-with-transport-touch-followed-by-locked-doma.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement `heartbeat_attempt` with transport touch followed by locked domain revalidation"
      }
    },
    {
      "ticketId": "B-057",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-057-implement-queue-core-lease-divergence-detection-and-reconciliation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement queue/core lease-divergence detection and reconciliation"
      }
    },
    {
      "ticketId": "B-058",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-058-implement-park-attempt-semantic-transaction-with-checkpoint-reference-wa.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement `park_attempt` semantic transaction with checkpoint reference, wait, continuation template, and events"
      }
    },
    {
      "ticketId": "B-059",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-059-implement-parked-job-redelivery-as-already-parked.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement parked-job redelivery as `already_parked`"
      }
    },
    {
      "ticketId": "B-060",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-060-implement-complete-attempt-and-fail-attempt-semantic-settlement.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement `complete_attempt` and `fail_attempt` semantic settlement"
      }
    },
    {
      "ticketId": "B-061",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-061-implement-settled-job-redelivery-as-already-settled.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement settled-job redelivery as `already_settled`"
      }
    },
    {
      "ticketId": "B-062",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-062-implement-cancel-work-with-projection-attempt-dispatch-and-case-policy-b.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement `cancel_work` with projection, attempt, dispatch, and case-policy behavior"
      }
    },
    {
      "ticketId": "B-063",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-063-implement-dead-letter-inspection-and-attention-creation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement dead-letter inspection and attention creation"
      }
    },
    {
      "ticketId": "B-064",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-064-implement-policy-authorized-redrive-using-a-new-semantic-dispatch-and-st.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement policy-authorized redrive using a new semantic dispatch and stable work identity"
      }
    },
    {
      "ticketId": "B-065",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-065-implement-missing-duplicate-vendor-job-reconciliation-from-semantic-disp.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement missing/duplicate vendor-job reconciliation from semantic dispatch state"
      }
    },
    {
      "ticketId": "B-067",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-067-implement-the-python-runtime-adapter-for-claim-execution-recording-heart.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement the Python runtime adapter for claim, execution recording, heartbeat, park, and settlement"
      }
    },
    {
      "ticketId": "B-073",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-073-test-concurrent-claims-and-cross-tenant-queue-isolation-starvation-resis.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Test concurrent claims and cross-tenant queue isolation/starvation resistance"
      }
    },
    {
      "ticketId": "B-074",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-074-test-every-deterministic-post-fetch-disposition-without-attempt-creation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Test every deterministic post-fetch disposition without attempt creation"
      }
    },
    {
      "ticketId": "B-075",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-075-test-replacement-heartbeat-park-and-settlement-crash-boundaries.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Test replacement, heartbeat, park, and settlement crash boundaries"
      }
    },
    {
      "ticketId": "B-076",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-076-test-expired-coordinator-claim-missing-duplicate-job-reconciliation-dead.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Test expired coordinator claim, missing/duplicate job reconciliation, dead-letter attention, and restart recovery"
      }
    },
    {
      "ticketId": "B-077",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement the first Stage 2 vertical path"
      }
    },
    {
      "ticketId": "B-078",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-078-create-queue-watermarks-as-tenant-scoped-optimistic-cursors-with-stable.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Create `queue_watermarks` as tenant-scoped optimistic cursors with stable route, position, version, and audit timestamps"
      }
    },
    {
      "ticketId": "B-079",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-079-implement-authorized-queue-watermark-read-update-queries-and-v1-queue-wa.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement authorized queue-watermark read/update queries and `/v1/queue/watermarks`"
      }
    },
    {
      "ticketId": "B-080",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-080-create-the-foundational-wait-conditions-schema-required-for-atomic-park.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Create the foundational `wait_conditions` schema required for atomic park without implementing Phase C wait-resolution behavior"
      }
    },
    {
      "ticketId": "B-081",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-081-create-the-foundational-checkpoints-schema-required-for-atomic-park-and.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Create the foundational `checkpoints` schema required for atomic park and later resume"
      }
    },
    {
      "ticketId": "B-082",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-082-implement-stale-attempt-expiry-replacement-claiming-and-monotonic-fencin.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement stale-attempt expiry, replacement claiming, and monotonic fencing-generation advance"
      }
    },
    {
      "ticketId": "B-083",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-083-run-and-record-the-phase-b-gate.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Release Stage 2 — executable publication/query vertical"
      }
    },
    {
      "ticketId": "B-084",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate governed publishers, stable definitions, and immutable agent versions"
      }
    },
    {
      "ticketId": "B-085",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-085-integrate-tenant-installations-deployments-pools-and-workers.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate tenant installations, deployments, pools, and worker identities"
      }
    },
    {
      "ticketId": "B-086",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-086-integrate-entitlement-and-quota-policy-snapshots.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate accepted entitlement and quota-policy snapshots"
      }
    },
    {
      "ticketId": "B-087",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate object-backed runs and exclusive run access grants"
      }
    },
    {
      "ticketId": "B-088",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-088-integrate-independent-run-and-model-call-reservations.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate independent run and model-call reservation lifecycles"
      }
    },
    {
      "ticketId": "B-089",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-089-integrate-deterministic-routing-and-atomic-accept-query.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate deterministic routing and atomic `accept_query`"
      }
    },
    {
      "ticketId": "B-090",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate run-only work, deterministic dispatch, pool claim, attempts, and executions"
      }
    },
    {
      "ticketId": "B-091",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-091-integrate-result-artifacts-context-model-settlement-and-restart.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate result artifacts, basic context evidence, model settlement, and restart"
      }
    },
    {
      "ticketId": "B-092",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-092-integrate-stage-2-publication-query-and-run-http-surface.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Integrate the Stage 2 publication, query, and run HTTP surface"
      }
    },
    {
      "ticketId": "B-093",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-093-implement-signed-publication-bundle-verification-adapter.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement signed publication-bundle verification adapter"
      }
    },
    {
      "ticketId": "B-094",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-094-implement-pool-worker-authentication-adapter.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement pool-worker authentication adapter"
      }
    },
    {
      "ticketId": "B-095",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-095-implement-external-control-plane-snapshot-adapter.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement external control-plane snapshot adapter"
      }
    },
    {
      "ticketId": "B-096",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-096-implement-grant-filtered-run-artifact-transfer-adapter.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement pre-authorized run artifact transfer adapter"
      }
    },
    {
      "ticketId": "B-097",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-097-implement-pinned-pricing-and-usage-meter-adapter.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement pinned pricing and usage-meter adapter"
      }
    },
    {
      "ticketId": "B-098",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-098-implement-deterministic-publication-route-resolver-adapter.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement deterministic publication-route resolver adapter"
      }
    },
    {
      "ticketId": "B-099",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-099-implement-shared-pool-queue-and-runtime-adapter.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement shared-pool queue and runtime adapter"
      }
    },
    {
      "ticketId": "B-100",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-100-implement-object-store-evidence-and-restart-adapter.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement object-store evidence and restart adapter"
      }
    },
    {
      "ticketId": "B-101",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-101-implement-generated-openapi-and-sdk-contract-adapter.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement generated OpenAPI and SDK contract adapter"
      }
    },
    {
      "ticketId": "B-102",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-102-test-publication-identity-signing-and-immutability.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Test publication identity, signing authority, and immutability"
      }
    },
    {
      "ticketId": "B-103",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-103-test-installation-deployment-pool-and-worker-compatibility.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Test installation, deployment, pool, and worker compatibility"
      }
    },
    {
      "ticketId": "B-104",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-104-test-snapshot-revision-tombstone-and-offline-dispatch.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Test snapshot revision, tombstone, and offline-resolution behavior"
      }
    },
    {
      "ticketId": "B-105",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-105-test-run-grant-isolation-and-nonleaking-disclosure.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Test run-grant isolation and nonleaking disclosure"
      }
    },
    {
      "ticketId": "B-106",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-106-test-reservation-races-independence-and-intent-idempotency.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Test reservation races, independence, and intent idempotency"
      }
    },
    {
      "ticketId": "B-107",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-107-test-accept-query-routing-replay-and-no-execution.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Test `accept_query` routing, replay, and no-execution invariants"
      }
    },
    {
      "ticketId": "B-108",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-108-test-shared-pool-claim-fencing-and-publication-context.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Test shared-pool claim fencing and publication context"
      }
    },
    {
      "ticketId": "B-109",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-109-test-result-artifact-model-settlement-and-restart-reconstruction.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Test result artifacts, model settlement, and restart reconstruction"
      }
    },
    {
      "ticketId": "B-110",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Test Stage 2 HTTP contracts, grants, and reservation-input denial"
      }
    },
    {
      "ticketId": "B-111",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-111-run-and-record-the-stage-3-coordination-hardening-gate.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Release Stage 3 — coordination hardening"
      }
    },
    {
      "ticketId": "B-API-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-003-implement-http-resource-v1-executions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/executions`"
      }
    },
    {
      "ticketId": "B-API-004",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-004-implement-http-resource-v1-queue-items.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/queue/items`"
      }
    },
    {
      "ticketId": "B-API-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-005-implement-publication-resources.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement publisher, definition, and immutable-version resources"
      }
    },
    {
      "ticketId": "B-API-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-006-implement-installation-deployment-pool-and-worker-resources.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement installation, deployment, pool, and worker resources"
      }
    },
    {
      "ticketId": "B-API-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-007-implement-control-plane-snapshot-acceptance-resources.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement authenticated control-plane snapshot acceptance resources"
      }
    },
    {
      "ticketId": "B-API-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-008-implement-run-grant-result-event-and-artifact-resources.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement run, grant, result, event, and artifact resources"
      }
    },
    {
      "ticketId": "B-API-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-009-implement-reservation-projection-resources.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement reservation projection resources"
      }
    },
    {
      "ticketId": "B-API-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-010-implement-post-v1-queries.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement `POST /v1/queries`"
      }
    },
    {
      "ticketId": "B-API-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-011-implement-pool-claim-and-attempt-execution-resources.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement pool claim and attempt-bound execution resources"
      }
    },
    {
      "ticketId": "B-API-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-012-implement-execution-context-and-result-evidence-resources.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement execution context and result-evidence resources"
      }
    },
    {
      "ticketId": "B-API-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-013-compose-the-stage-2-http-contract.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Compose the complete Stage 2 HTTP contract"
      }
    },
    {
      "ticketId": "B-CMD-014",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-014-implement-database-command-create-work-item.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement database command `create_work_item`"
      }
    },
    {
      "ticketId": "B-CMD-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-015-implement-database-command-dispatch-work.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement database command `dispatch_work`"
      }
    },
    {
      "ticketId": "B-CMD-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-016-implement-database-command-claim-work.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement database command `claim_work`"
      }
    },
    {
      "ticketId": "B-CMD-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-017-implement-database-command-heartbeat-attempt.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement database command `heartbeat_attempt`"
      }
    },
    {
      "ticketId": "B-CMD-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-018-implement-database-command-park-attempt.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement database command `park_attempt`"
      }
    },
    {
      "ticketId": "B-CMD-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-019-implement-database-command-complete-attempt.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement database command `complete_attempt`"
      }
    },
    {
      "ticketId": "B-CMD-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-020-implement-database-command-fail-attempt.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement database command `fail_attempt`"
      }
    },
    {
      "ticketId": "B-CMD-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-021-implement-database-command-cancel-work.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement database command `cancel_work`"
      }
    },
    {
      "ticketId": "B-CMD-022",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-022-implement-database-command-inspect-dead-letters.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement database command `inspect_dead_letters`"
      }
    },
    {
      "ticketId": "B-CMD-023",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-023-implement-database-command-authorize-redrive.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement database command `authorize_redrive`"
      }
    },
    {
      "ticketId": "B-CMD-029",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-029-implement-database-command-start-execution.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement database command `start_execution`"
      }
    },
    {
      "ticketId": "B-CMD-030",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-030-implement-database-command-record-execution-step.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement database command `record_execution_step`"
      }
    },
    {
      "ticketId": "B-CMD-031",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-031-implement-database-command-finish-execution.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement database command `finish_execution`"
      }
    },
    {
      "ticketId": "B-CMD-032",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-032-implement-database-command-record-model-call.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement database command `record_model_call`"
      }
    },
    {
      "ticketId": "B-CMD-033",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-033-implement-database-command-record-tool-call.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement database command `record_tool_call`"
      }
    },
    {
      "ticketId": "B-CMD-034",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-034-implement-publication-lifecycle-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement publication lifecycle commands"
      }
    },
    {
      "ticketId": "B-CMD-035",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-035-implement-installation-deployment-pool-and-worker-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement installation, deployment, pool, and worker commands"
      }
    },
    {
      "ticketId": "B-CMD-036",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-036-implement-entitlement-and-quota-snapshot-acceptance.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement entitlement and quota snapshot acceptance"
      }
    },
    {
      "ticketId": "B-CMD-037",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-037-implement-run-grant-and-grant-filtered-read-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement run, grant, and grant-filtered read commands"
      }
    },
    {
      "ticketId": "B-CMD-038",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-038-implement-reservation-and-model-call-budget-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement reservation and model-call budget commands"
      }
    },
    {
      "ticketId": "B-CMD-039",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-039-implement-atomic-accept-query.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement atomic `accept_query`"
      }
    },
    {
      "ticketId": "B-CMD-040",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement dispatch, claim, pool-claim, and attempt-context commands"
      }
    },
    {
      "ticketId": "B-CMD-041",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-041-implement-execution-context-and-result-evidence-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement execution, context, and result-evidence commands"
      }
    },
    {
      "ticketId": "B-CMD-042",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-042-implement-stage-2-resource-query-boundaries.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement Stage 2 resource-query boundaries"
      }
    },
    {
      "ticketId": "B-DB-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-008-implement-canonical-schema-object-execution-event-stream-authoritative-p.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement canonical `execution_event_stream`"
      }
    },
    {
      "ticketId": "B-DB-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-009-implement-canonical-schema-object-execution-steps-queryable-ordered-exec.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `execution_steps`: Queryable ordered execution projection"
      }
    },
    {
      "ticketId": "B-DB-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-010-implement-canonical-schema-object-model-calls-normalized-model-call-proj.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `model_calls`: Normalized model-call projection"
      }
    },
    {
      "ticketId": "B-DB-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-011-implement-canonical-schema-object-tool-calls-normalized-tool-call-projec.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `tool_calls`: Normalized tool-call projection"
      }
    },
    {
      "ticketId": "B-DB-015",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-015-implement-canonical-schema-object-work-items-semantic-dispatchable-work.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `work_items`: Semantic dispatchable work"
      }
    },
    {
      "ticketId": "B-DB-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-016-implement-canonical-schema-object-queue-dispatches-vendor-transport-mapp.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `queue_dispatches`: Vendor transport mappings"
      }
    },
    {
      "ticketId": "B-DB-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-017-implement-canonical-schema-object-work-attempts-fenced-claimed-efforts.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `work_attempts`: Fenced claimed efforts"
      }
    },
    {
      "ticketId": "B-DB-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-018-implement-canonical-schema-object-executions-agent-loop-run-projection.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `executions`: Agent-loop run projection"
      }
    },
    {
      "ticketId": "B-DB-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-019-implement-canonical-schema-object-sessions-optional-conversational-conti.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline-nonblocking",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §§18.8/30 baseline-nonblocking track. Principal seed semantic: Implement canonical schema object `sessions`: Optional conversational continuity"
      }
    },
    {
      "ticketId": "B-DB-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-020-implement-canonical-schema-object-checkpoints-immutable-resumable-state.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `checkpoints`: Immutable resumable-state records"
      }
    },
    {
      "ticketId": "B-DB-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-021-implement-canonical-schema-object-queue-watermarks-tenant-scoped-optimis.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `queue_watermarks`: Tenant-scoped optimistic cursors"
      }
    },
    {
      "ticketId": "B-DB-022",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-022-implement-canonical-schema-object-wait-conditions-durable-waits.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `wait_conditions`: Durable waits"
      }
    },
    {
      "ticketId": "B-DB-023",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-023-implement-publishers-definitions-and-immutable-agent-versions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement `publishers`, `agent_definitions`, and immutable `agent_versions`"
      }
    },
    {
      "ticketId": "B-DB-024",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-024-implement-installations-deployments-pools-and-worker-identities.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement installations, deployments, pools, and pool-worker identities"
      }
    },
    {
      "ticketId": "B-DB-025",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-025-implement-accepted-entitlement-and-quota-policy-snapshots.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement accepted entitlement and quota-policy snapshots"
      }
    },
    {
      "ticketId": "B-DB-026",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-026-implement-object-backed-runs-and-run-access-grants.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement object-backed runs and `run_access_grants`"
      }
    },
    {
      "ticketId": "B-DB-027",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-027-implement-independent-reservations-and-model-call-intents.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement independent reservations and immutable model-call intents"
      }
    },
    {
      "ticketId": "B-DB-028",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement query-admission constraints and idempotency commitments"
      }
    },
    {
      "ticketId": "B-DB-029",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement run-only work, dispatch, attempt, and execution routing invariants"
      }
    },
    {
      "ticketId": "B-DB-030",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-030-implement-stage-2-result-artifacts-and-basic-context-evidence.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement Stage 2 result artifacts and basic context evidence"
      }
    },
    {
      "ticketId": "B-DB-031",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-031-implement-stage-2-security-barrier-http-read-projections.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement Stage 2 security-barrier HTTP read projections"
      }
    },
    {
      "ticketId": "B-DB-032",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-032-implement-run-event-stream.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Implement canonical `run_event_stream`"
      }
    },
    {
      "ticketId": "A-DEC-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-006-guard-resolved-decision-6-every-case-is-a-business-object.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 DEC-006 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-DEC-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-008-guard-resolved-decision-8-events-use-one-immutable-envelope-multi-object.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 DEC-008 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-DEC-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-010-guard-resolved-decision-10-pg-boss-is-transport-only-and-is-exactly-pinn.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 DEC-010 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-DEC-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-011-guard-resolved-decision-11-work-item-dispatch-attempt-execution-session.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 DEC-011 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-DEC-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-012-guard-resolved-decision-12-worker-mutations-require-fencing.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 DEC-012 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-DEC-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-022-pg-boss-is-transport-only-and-is-exactly-pinned-after-protocol.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Specification 1.1 DEC-022 is principally delivered in Stage 3; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-DEC-023",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-023-worker-mutations-require-current-attempt-fencing-and-all-commands-use-on.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Specification 1.1 DEC-023 is principally delivered in Stage 3; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-DEC-024",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-024-external-actions-use-immutable-intent-stable-provider-operation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Specification 1.1 DEC-024 is principally delivered in Stage 3; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-DEC-025",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-025-preferences-are-soft-context-policies-invariants-and-state-machine-guard.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Specification 1.1 DEC-025 is principally delivered in Stage 3; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-FR-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-006-trace-and-prove-fr-006-represent-every-case-as-a-business-object.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 FR-006 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-FR-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-007-trace-and-prove-fr-007-relate-a-case-to-multiple-typed-business-objects.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 FR-007 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-FR-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-008-trace-and-prove-fr-008-store-current-case-projection-immutable-state-ver.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 FR-008 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-FR-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-009-trace-and-prove-fr-009-support-explicit-case-completion-cancellation-and.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 FR-009 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-016-trace-and-prove-fr-016-create-tasks-and-cycle-free-dependencies.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-016 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-017-trace-and-prove-fr-017-separate-work-dispatch-attempt-and-execution-iden.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-017 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-018-trace-and-prove-fr-018-claim-work-atomically-with-a-unique-attempt-token.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-018 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-020-trace-and-prove-fr-020-park-work-without-retaining-a-worker-or-active-le.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-020 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-021-trace-and-prove-fr-021-retry-and-dead-letter-transport-without-making-qu.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-021 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-049",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-049-preserve-publisher-key-stable-key-as-the-stable-external-definition-iden.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-049 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-050",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-050-bind-every-tenant-installation-to-one-operational-agent-principal-and-ev.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-050 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-051",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-051-authenticate-shared-pool-workers-without-prior-tenant-context-and-derive.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-051 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-052",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-052-represent-every-run-as-a-case-less-or-case-linked-control-object-distinc.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-052 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-053",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-053-use-run-access-grants-as-the-exclusive-run-acl-and-compose-it-with-event.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-053 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-054",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-054-reserve-usage-window-quota-and-active-run-occupancy-atomically-in-indepe.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-054 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-055",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-055-reserve-and-settle-worst-case-model-call-tokens-cost-with-immutable-inte.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-055 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-056",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-056-accept-a-query-by-atomically-creating-run-grant-reservations-work-dispat.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-056 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-057",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-057-enforce-run-only-task-only-and-run-plus-task-parent-case-and-publication.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-057 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-058",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-058-require-every-production-execution-to-inherit-constrained-case-task-run-.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-058 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-059",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-059-support-platform-and-tenant-events-in-one-envelope-typed-platform-attrib.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-059 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-060",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-060-publish-stable-type-identities-and-immutable-versions-under-one-platform.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 FR-060 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-FR-061",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-061-keep-inbox-receipt-case-intake-resolver-candidates-signals-and-bulk-inge.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Specification 1.1 FR-061 is principally delivered in Stage 3; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-PRO-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-001-enforce-prohibition-1-agentdb-must-not-collapse-a-case-into-one-executio.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 PRO-001 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-PRO-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-013-enforce-prohibition-13-agentdb-must-not-let-a-stale-worker-mutate-throug.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 PRO-013 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-PRO-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-019-enforce-prohibition-19-agentdb-must-not-equate-a-user-facing-case-with-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Specification 1.1 PRO-019 is principally delivered in Stage 3; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-PRO-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-020-agentdb-must-not-trust-caller-supplied-tenant-identity.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Specification 1.1 PRO-020 is principally delivered in Stage 3; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-PRO-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-021-agentdb-must-not-grant-ordinary-agents-direct-protected-table-dml-or-run.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Specification 1.1 PRO-021 is principally delivered in Stage 3; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-PRO-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-022-agentdb-must-not-use-prompts-as-security-or-policy-enforcement.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Specification 1.1 PRO-022 is principally delivered in Stage 3; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-PRO-023",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-023-agentdb-must-not-let-a-stale-worker-mutate-through-another-endpoint.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Specification 1.1 PRO-023 is principally delivered in Stage 3; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-QA-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-011-verify-concurrent-claim-returns-one-current-attempt.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Verify: Concurrent claim returns one current attempt"
      }
    },
    {
      "ticketId": "B-QA-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-012-verify-tenant-a-cannot-fetch-infer-delay-dead-letter-or-starve-tenant-b.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Verify: Tenant A cannot fetch, infer, delay, dead-letter, or starve tenant B transport work"
      }
    },
    {
      "ticketId": "B-QA-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-015-verify-an-expired-worker-is-fenced-from-every-command-not-only-settlemen.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Verify: An expired worker is fenced from every command, not only settlement"
      }
    },
    {
      "ticketId": "B-QA-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-016-verify-heartbeat-never-revives-a-replaced-attempt.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Canonical §34 Stage 2 (executable publication/query vertical); §18.8 baseline authority. Principal seed semantic: Verify: Heartbeat never revives a replaced attempt"
      }
    },
    {
      "ticketId": "B-QA-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-017-verify-queue-core-heartbeat-and-settlement-interruption-converges-throug.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Verify: Queue/core heartbeat and settlement interruption converges through the documented reconciliation protocol"
      }
    },
    {
      "ticketId": "B-QA-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-018-verify-crash-between-semantic-park-and-transport-completion-redelivers-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Verify: Crash between semantic park and transport completion redelivers as `already_parked` without executing work"
      }
    },
    {
      "ticketId": "B-QA-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-019-verify-an-expired-coordinator-claim-cannot-acknowledge-a-newer-outbox-ti.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Verify: An expired coordinator claim cannot acknowledge a newer outbox, timer, retention, or reconciliation claim"
      }
    },
    {
      "ticketId": "B-QA-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-021-verify-missing-duplicate-vendor-jobs-reconcile-to-semantic-dispatch-stat.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Verify: Missing/duplicate vendor jobs reconcile to semantic dispatch state"
      }
    },
    {
      "ticketId": "B-QA-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-022-verify-dead-letter-creates-attention-and-does-not-silently-fail-a-case.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 (coordination hardening); §18.8 baseline authority. Principal seed semantic: Verify: Dead-letter creates attention and does not silently fail a case"
      }
    },
    {
      "ticketId": "B-001",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Create versioned `case_types` with object type, state schema, state machine, completion policy, defaults, and module binding"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md"
    },
    {
      "ticketId": "B-002",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Create `cases` as an object-backed current projection with source uniqueness, stream head, outcome, errors, and version"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md"
    },
    {
      "ticketId": "B-003",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-003-add-protected-case-subtype-constraints-and-one-transaction-object-case-r.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Add protected case subtype constraints and one-transaction object/case registration"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-003-add-protected-case-subtype-constraints-and-one-transaction-object-case-r.md"
    },
    {
      "ticketId": "B-004",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-004-create-immutable-case-state-versions-with-schema-version-cause-event-seq.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Create immutable `case_state_versions` with schema version, cause event/sequence, creator, and hash"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-004-create-immutable-case-state-versions-with-schema-version-cause-event-seq.md"
    },
    {
      "ticketId": "B-005",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-005-create-case-event-stream-and-per-case-sequence-hash-head-append-primitiv.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Integrate case streams with unified event append"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-005-create-case-event-stream-and-per-case-sequence-hash-head-append-primitiv.md"
    },
    {
      "ticketId": "B-006",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-006-implement-atomic-create-case-including-object-projection-initial-state-c.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement atomic `create_case` including object, projection, initial state, `case.created`, attribution, stream position, and outbox"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-006-implement-atomic-create-case-including-object-projection-initial-state-c.md"
    },
    {
      "ticketId": "B-007",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-007-implement-the-canonical-case-status-transition-matrix-with-expected-vers.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement the canonical case status transition matrix with expected-version checks"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-007-implement-the-canonical-case-status-transition-matrix-with-expected-vers.md"
    },
    {
      "ticketId": "B-008",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-008-implement-case-cancellation-core-semantics-for-dispatch-and-active-work.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement case cancellation core semantics for dispatch and active work, plus typed extension hooks for later wait/action cancellation handlers"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-008-implement-case-cancellation-core-semantics-for-dispatch-and-active-work.md"
    },
    {
      "ticketId": "B-009",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-009-implement-deterministic-evaluate-case-completion-with-current-task-owner.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement deterministic `evaluate_case_completion` with current task/owner checks and a typed unmet-requirement registry for later phase checks"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-009-implement-deterministic-evaluate-case-completion-with-current-task-owner.md"
    },
    {
      "ticketId": "B-010",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-010-implement-explicit-case-completion-through-the-completion-policy.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement explicit case completion through the completion policy"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-010-implement-explicit-case-completion-through-the-completion-policy.md"
    },
    {
      "ticketId": "B-011",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-011-implement-authorized-reopen-case.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement authorized `reopen_case`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-011-implement-authorized-reopen-case.md"
    },
    {
      "ticketId": "B-012",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-012-create-temporal-case-participants-with-canonical-roles-constraints-and-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Create temporal `case_participants` with canonical roles, constraints, and attribution"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-012-create-temporal-case-participants-with-canonical-roles-constraints-and-a.md"
    },
    {
      "ticketId": "B-013",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-013-enforce-exactly-one-active-owner-unless-the-pinned-case-type-policy-allo.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Enforce exactly one active owner unless the pinned case-type policy allows plural ownership"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-013-enforce-exactly-one-active-owner-unless-the-pinned-case-type-policy-allo.md"
    },
    {
      "ticketId": "B-014",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-014-implement-atomic-owner-transfer-under-the-case-lock.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement atomic owner transfer under the case lock"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-014-implement-atomic-owner-transfer-under-the-case-lock.md"
    },
    {
      "ticketId": "B-015",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Create versioned `case_role_permissions` and scoped `case_access_grants`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md"
    },
    {
      "ticketId": "B-016",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-016-implement-add-remove-participant-commands-with-role-capability-policy-an.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement add/remove participant commands with role, capability, policy, and separation-of-duty checks"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-016-implement-add-remove-participant-commands-with-role-capability-policy-an.md"
    },
    {
      "ticketId": "B-017",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-017-implement-get-case-search-state-completion-and-timeline-queries-using-ef.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement `get_case`, search, state, completion, and timeline queries using effective access"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-017-implement-get-case-search-state-completion-and-timeline-queries-using-ef.md"
    },
    {
      "ticketId": "B-018",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-018-add-v1-cases-participant-transition-state-completion-reopen-and-timeline.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Add `/v1/cases` participant, transition, state, completion, reopen, and timeline routes"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-018-add-v1-cases-participant-transition-state-completion-reopen-and-timeline.md"
    },
    {
      "ticketId": "B-019",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-019-create-object-backed-tasks-with-parent-status-contract-state-machine-pri.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Create object-backed `tasks` with parent, status, contract, state-machine, priority, due time, and version"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-019-create-object-backed-tasks-with-parent-status-contract-state-machine-pri.md"
    },
    {
      "ticketId": "B-020",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-020-create-temporal-task-assignments-for-principal-agent-team-and-capability.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Create temporal `task_assignments` for principal, installation, team, and capability selectors"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-020-create-temporal-task-assignments-for-principal-agent-team-and-capability.md"
    },
    {
      "ticketId": "B-021",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-021-enforce-singular-accountable-assignment-unless-the-task-kind-contract-en.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Enforce singular accountable assignment unless the task-kind contract enables plural accountability"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-021-enforce-singular-accountable-assignment-unless-the-task-kind-contract-en.md"
    },
    {
      "ticketId": "B-022",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-022-implement-assign-accept-release-and-atomic-accountable-transfer-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement assign, accept, release, and atomic accountable-transfer commands"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-022-implement-assign-accept-release-and-atomic-accountable-transfer-commands.md"
    },
    {
      "ticketId": "B-023",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-023-create-typed-task-dependencies-with-deterministic-conditions-and-creatio.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Create typed `task_dependencies` with deterministic conditions and creation evidence"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-023-create-typed-task-dependencies-with-deterministic-conditions-and-creatio.md"
    },
    {
      "ticketId": "B-024",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-024-implement-cycle-detection-under-a-case-advisory-lock.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement cycle detection under a case advisory lock"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-024-implement-cycle-detection-under-a-case-advisory-lock.md"
    },
    {
      "ticketId": "B-025",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-025-implement-explicit-policy-gated-cross-case-dependencies-with-deadlock-sa.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement explicit policy-gated cross-case dependencies with deadlock-safe lock ordering"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-025-implement-explicit-policy-gated-cross-case-dependencies-with-deadlock-sa.md"
    },
    {
      "ticketId": "B-026",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-026-implement-create-task-add-task-dependency-and-transition-task.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement `create_task`, `add_task_dependency`, and `transition_task`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-026-implement-create-task-add-task-dependency-and-transition-task.md"
    },
    {
      "ticketId": "B-066",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Add `/v1/tasks`, dependencies, work, attempts, and queue claim/heartbeat/park/settlement routes"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md"
    },
    {
      "ticketId": "B-068",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-068-test-case-object-identity-and-wrong-subtype-type-class-storage-rejection.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Test case/object identity and wrong subtype/type/class/storage rejection"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-068-test-case-object-identity-and-wrong-subtype-type-class-storage-rejection.md"
    },
    {
      "ticketId": "B-069",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-069-test-multi-object-case-relationships-and-normalized-authoritative-scope.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Test multi-object case relationships and normalized authoritative scope/owner/assignment reads"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-069-test-multi-object-case-relationships-and-normalized-authoritative-scope.md"
    },
    {
      "ticketId": "B-070",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-070-test-concurrent-case-commands-state-version-event-order-and-projection-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Test concurrent case commands, state version, event order, and projection atomicity"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-070-test-concurrent-case-commands-state-version-event-order-and-projection-a.md"
    },
    {
      "ticketId": "B-071",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-071-test-task-execution-success-completion-requirements-cancellation-and-reo.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Test task/execution success, completion requirements, cancellation, and reopen semantics"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-071-test-task-execution-success-completion-requirements-cancellation-and-reo.md"
    },
    {
      "ticketId": "B-072",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-072-test-singular-plural-owner-and-accountable-overlap-policies.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Test singular/plural owner and accountable overlap policies"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-072-test-singular-plural-owner-and-accountable-overlap-policies.md"
    },
    {
      "ticketId": "B-API-001",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-api-001-implement-http-resource-v1-cases.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/cases`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-001-implement-http-resource-v1-cases.md"
    },
    {
      "ticketId": "B-API-002",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-api-002-implement-http-resource-v1-tasks.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/tasks`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-002-implement-http-resource-v1-tasks.md"
    },
    {
      "ticketId": "B-CMD-001",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-001-implement-database-command-create-case.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `create_case`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-001-implement-database-command-create-case.md"
    },
    {
      "ticketId": "B-CMD-002",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-002-implement-database-command-transition-case.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `transition_case`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-002-implement-database-command-transition-case.md"
    },
    {
      "ticketId": "B-CMD-003",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-003-implement-database-command-reopen-case.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `reopen_case`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-003-implement-database-command-reopen-case.md"
    },
    {
      "ticketId": "B-CMD-004",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-004-implement-database-command-evaluate-case-completion.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `evaluate_case_completion`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-004-implement-database-command-evaluate-case-completion.md"
    },
    {
      "ticketId": "B-CMD-005",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-005-implement-database-command-add-case-participant.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `add_case_participant`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-005-implement-database-command-add-case-participant.md"
    },
    {
      "ticketId": "B-CMD-006",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-006-implement-database-command-remove-case-participant.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `remove_case_participant`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-006-implement-database-command-remove-case-participant.md"
    },
    {
      "ticketId": "B-CMD-007",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-007-implement-database-command-get-case.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `get_case`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-007-implement-database-command-get-case.md"
    },
    {
      "ticketId": "B-CMD-008",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-008-implement-database-command-create-task.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `create_task`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-008-implement-database-command-create-task.md"
    },
    {
      "ticketId": "B-CMD-009",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-009-implement-database-command-add-task-dependency.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `add_task_dependency`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-009-implement-database-command-add-task-dependency.md"
    },
    {
      "ticketId": "B-CMD-010",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-010-implement-database-command-transition-task.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `transition_task`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-010-implement-database-command-transition-task.md"
    },
    {
      "ticketId": "B-CMD-011",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-011-implement-database-command-assign-task.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `assign_task`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-011-implement-database-command-assign-task.md"
    },
    {
      "ticketId": "B-CMD-012",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-012-implement-database-command-accept-task-assignment.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `accept_task_assignment`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-012-implement-database-command-accept-task-assignment.md"
    },
    {
      "ticketId": "B-CMD-013",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-013-implement-database-command-release-task-assignment.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `release_task_assignment`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-013-implement-database-command-release-task-assignment.md"
    },
    {
      "ticketId": "B-CMD-024",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-024-implement-database-command-create-schedule.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `create_schedule`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-024-implement-database-command-create-schedule.md"
    },
    {
      "ticketId": "B-CMD-025",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-025-implement-database-command-revise-schedule.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `revise_schedule`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-025-implement-database-command-revise-schedule.md"
    },
    {
      "ticketId": "B-CMD-026",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-026-implement-database-command-disable-schedule.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `disable_schedule`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-026-implement-database-command-disable-schedule.md"
    },
    {
      "ticketId": "B-CMD-027",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-027-implement-database-command-create-timer.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `create_timer`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-027-implement-database-command-create-timer.md"
    },
    {
      "ticketId": "B-CMD-028",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-028-implement-database-command-cancel-timer.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement database command `cancel_timer`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-028-implement-database-command-cancel-timer.md"
    },
    {
      "ticketId": "B-DB-001",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-001-implement-canonical-schema-object-case-types-case-state-lifecycle-comple.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `case_types`: Case state/lifecycle/completion contract"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-001-implement-canonical-schema-object-case-types-case-state-lifecycle-comple.md"
    },
    {
      "ticketId": "B-DB-002",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-002-implement-canonical-schema-object-cases-current-case-projection-and-stre.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `cases`: Current case projection and stream pointer"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-002-implement-canonical-schema-object-cases-current-case-projection-and-stre.md"
    },
    {
      "ticketId": "B-DB-003",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-003-implement-canonical-schema-object-case-participants-normalized-actors-an.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `case_participants`: Normalized actors and roles"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-003-implement-canonical-schema-object-case-participants-normalized-actors-an.md"
    },
    {
      "ticketId": "B-DB-004",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-004-implement-canonical-schema-object-case-role-permissions-versioned-role-o.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `case_role_permissions`: Versioned role-operation map"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-004-implement-canonical-schema-object-case-role-permissions-versioned-role-o.md"
    },
    {
      "ticketId": "B-DB-005",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-005-implement-canonical-schema-object-case-access-grants-bounded-case-field.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `case_access_grants`: Bounded case/field/evidence access"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-005-implement-canonical-schema-object-case-access-grants-bounded-case-field.md"
    },
    {
      "ticketId": "B-DB-006",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-006-implement-canonical-schema-object-case-state-versions-immutable-case-sna.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `case_state_versions`: Immutable case snapshots"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-006-implement-canonical-schema-object-case-state-versions-immutable-case-sna.md"
    },
    {
      "ticketId": "B-DB-007",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-007-implement-canonical-schema-object-case-event-stream-authoritative-per-ca.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement canonical `case_event_stream`"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-007-implement-canonical-schema-object-case-event-stream-authoritative-per-ca.md"
    },
    {
      "ticketId": "B-DB-012",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-012-implement-canonical-schema-object-tasks-durable-case-objectives.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `tasks`: Durable case objectives"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-012-implement-canonical-schema-object-tasks-durable-case-objectives.md"
    },
    {
      "ticketId": "B-DB-013",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-013-implement-canonical-schema-object-task-assignments-normalized-multi-acto.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `task_assignments`: Normalized multi-actor assignment history"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-013-implement-canonical-schema-object-task-assignments-normalized-multi-acto.md"
    },
    {
      "ticketId": "B-DB-014",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-014-implement-canonical-schema-object-task-dependencies-typed-dependency-gra.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `task_dependencies`: Typed dependency graph"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-014-implement-canonical-schema-object-task-dependencies-typed-dependency-gra.md"
    },
    {
      "ticketId": "B-QA-001",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-001-verify-a-case-and-typed-domain-object-share-stable-object-identity-witho.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: A case and typed domain object share stable object identity without storing domain state in the registry"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-001-verify-a-case-and-typed-domain-object-share-stable-object-identity-witho.md"
    },
    {
      "ticketId": "B-QA-002",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-002-verify-a-subtype-row-with-the-wrong-object-type-class-storage-target-is.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: A subtype row with the wrong object type/class/storage target is rejected"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-002-verify-a-subtype-row-with-the-wrong-object-type-class-storage-target-is.md"
    },
    {
      "ticketId": "B-QA-003",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-003-verify-one-case-links-to-multiple-customers-orders-invoices-and-one-obje.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: One case links to multiple customers/orders/invoices and one object may relate to multiple cases according to policy"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-003-verify-one-case-links-to-multiple-customers-orders-invoices-and-one-obje.md"
    },
    {
      "ticketId": "B-QA-004",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-004-verify-scope-owner-assignment-reads-have-one-normalized-authoritative-so.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: Scope/owner/assignment reads have one normalized authoritative source"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-004-verify-scope-owner-assignment-reads-have-one-normalized-authoritative-so.md"
    },
    {
      "ticketId": "B-QA-005",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-005-verify-concurrent-case-commands-produce-one-winner-and-a-structured-conf.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: Concurrent case commands produce one winner and a structured conflict"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-005-verify-concurrent-case-commands-produce-one-winner-and-a-structured-conf.md"
    },
    {
      "ticketId": "B-QA-006",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-006-verify-event-order-and-state-version-remain-atomic-with-projection-updat.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: Event order and state version remain atomic with projection updates"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-006-verify-event-order-and-state-version-remain-atomic-with-projection-updat.md"
    },
    {
      "ticketId": "B-QA-007",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-007-verify-task-or-execution-success-does-not-close-a-case.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: Task or execution success does not close a case"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-007-verify-task-or-execution-success-does-not-close-a-case.md"
    },
    {
      "ticketId": "B-QA-008",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-008-verify-owner-accountable-overlap-is-rejected-when-the-active-case-task-c.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: Owner/accountable overlap is rejected when the active case/task contract is singular. When plural responsibility is explicitly enabled, overlap is bounded by policy and the singular projection is unavailable rather than choosing arbitrarily"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-008-verify-owner-accountable-overlap-is-rejected-when-the-active-case-task-c.md"
    },
    {
      "ticketId": "B-QA-009",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-009-verify-completion-fails-until-every-deterministic-requirement-passes.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: Completion fails until every deterministic requirement passes"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-009-verify-completion-fails-until-every-deterministic-requirement-passes.md"
    },
    {
      "ticketId": "B-QA-010",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-010-verify-reopen-preserves-and-supersedes-prior-outcome.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: Reopen preserves and supersedes prior outcome"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-010-verify-reopen-preserves-and-supersedes-prior-outcome.md"
    },
    {
      "ticketId": "B-QA-013",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-013-verify-every-deterministic-post-fetch-rejection-reaches-its-specified-co.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: Every deterministic post-fetch rejection reaches its specified complete, quarantine, reschedule, or dead disposition without creating an attempt"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-013-verify-every-deterministic-post-fetch-rejection-reaches-its-specified-co.md"
    },
    {
      "ticketId": "B-QA-014",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-014-verify-crash-at-every-replacement-dispatch-old-job-completion-boundary-l.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: Crash at every replacement-dispatch/old-job-completion boundary leaves either the old job or one committed deterministic replacement"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-014-verify-crash-at-every-replacement-dispatch-old-job-completion-boundary-l.md"
    },
    {
      "ticketId": "B-QA-020",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-020-verify-crash-at-every-dispatch-outbox-action-boundary-preserves-durable.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: Crash at every dispatch/outbox/action boundary preserves durable recovery evidence and never blindly redispatches a non-idempotent effect. Where the provider offers neither idempotency nor status lookup, the action remains `unknown`/requires attention rather than claiming automatic convergence"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-020-verify-crash-at-every-dispatch-outbox-action-boundary-preserves-durable.md"
    },
    {
      "ticketId": "B-QA-023",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-023-verify-restart-of-every-service-reconstructs-the-complete-timeline.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 (cases and long-running coordination); §18.8 baseline authority. Principal seed semantic: Verify: Restart of every service reconstructs the complete timeline"
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-023-verify-restart-of-every-service-reconstructs-the-complete-timeline.md"
    },
    {
      "ticketId": "C-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-001-implement-wait-condition-lifecycle-behavior-over-the-foundational-wait-c.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement wait-condition lifecycle behavior over the foundational `wait_conditions` schema, including kind, predicate, correlation, idempotency, status, and version rules"
      }
    },
    {
      "ticketId": "C-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-002-implement-create-wait-satisfy-wait-and-cancel-wait.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement `create_wait`, `satisfy_wait`, and `cancel_wait`"
      }
    },
    {
      "ticketId": "C-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-003-implement-human-approval-wait-expiry-as-explicit-expiry-escalation-never.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement human-approval wait expiry as explicit expiry/escalation, never approval"
      }
    },
    {
      "ticketId": "C-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-004-implement-event-external-status-wait-matching-with-typed-correlation-key.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement event/external-status wait matching with typed correlation keys"
      }
    },
    {
      "ticketId": "C-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-005-create-versioned-schedules-with-timezone-misfire-template-validity-and-d.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create versioned `schedules` with timezone, misfire, template, validity, and deduplication"
      }
    },
    {
      "ticketId": "C-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-006-create-durable-one-occurrence-timers.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create durable one-occurrence `timers`"
      }
    },
    {
      "ticketId": "C-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-007-implement-create-revise-disable-schedule-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement create/revise/disable schedule commands"
      }
    },
    {
      "ticketId": "C-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-008-implement-create-cancel-timer-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement create/cancel timer commands"
      }
    },
    {
      "ticketId": "C-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-009-implement-fenced-due-timer-claim-and-one-continuation-dispatch.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement fenced due-timer claim and one continuation dispatch"
      }
    },
    {
      "ticketId": "C-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-010-prove-parked-waiting-work-retains-no-active-queue-lease-process-model-ca.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Prove parked/waiting work retains no active queue lease, process, model call, or transaction"
      }
    },
    {
      "ticketId": "C-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-011-create-signal-types-and-immutable-signal-type-versions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create `signal_types` and immutable `signal_type_versions`"
      }
    },
    {
      "ticketId": "C-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-012-create-object-backed-signals-with-source-recoverability-relationships-no.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create object-backed `signals` with source, recoverability, relationships, normalization hashes, status, and supersession"
      }
    },
    {
      "ticketId": "C-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-013-implement-bounded-normalizers-for-constraint-permission-policy-provider.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement bounded normalizers for constraint, permission, policy, provider, validation, deadline, schema, and webhook sources"
      }
    },
    {
      "ticketId": "C-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-014-implement-controller-routing-for-all-five-recoverability-classes.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement controller routing for all five recoverability classes"
      }
    },
    {
      "ticketId": "C-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-015-implement-ingest-signal-through-inbox-deduplication-and-typed-event-emis.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement `ingest_signal` through inbox deduplication and typed event emission"
      }
    },
    {
      "ticketId": "C-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-016-create-object-backed-attention-items-with-severity-owner-due-time-relati.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create object-backed `attention_items` with severity, owner, due time, relationships, and resolution state"
      }
    },
    {
      "ticketId": "C-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-017-implement-request-resolve-attention-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement request/resolve attention commands"
      }
    },
    {
      "ticketId": "C-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-018-create-append-only-object-backed-decisions-with-authority-policy-evidenc.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create append-only object-backed `decisions` with authority, policy, evidence, alternatives, concise rationale, interval, and supersession"
      }
    },
    {
      "ticketId": "C-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-019-implement-record-decision-and-supersession.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement `record_decision` and supersession"
      }
    },
    {
      "ticketId": "C-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-020-create-object-backed-handoffs-with-source-destination-scope-evidence-man.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create object-backed `handoffs` with source/destination, scope, evidence, manifest, lifecycle, and events"
      }
    },
    {
      "ticketId": "C-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-021-implement-create-accept-reject-expire-complete-handoff-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement create/accept/reject/expire/complete handoff commands"
      }
    },
    {
      "ticketId": "C-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-022-create-object-backed-communications-with-channel-participants-external-i.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create object-backed `communications` with channel, participants, external IDs, artifact versions, action reference, and lifecycle"
      }
    },
    {
      "ticketId": "C-023",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-023-implement-record-communication-and-inbound-deduplication.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement `record_communication` and inbound deduplication"
      }
    },
    {
      "ticketId": "C-024",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-024-create-object-backed-proposals-immutable-proposal-versions-and-ordered-t.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create object-backed `proposals`, immutable `proposal_versions`, and ordered typed `proposal_operations`"
      }
    },
    {
      "ticketId": "C-025",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-025-implement-create-revise-submit-withdraw-and-expiry-proposal-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement create, revise, submit, withdraw, and expiry proposal commands"
      }
    },
    {
      "ticketId": "C-026",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-026-implement-request-revision-accept-and-reject-proposal-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement request-revision, accept, and reject proposal commands"
      }
    },
    {
      "ticketId": "C-027",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-027-implement-competing-proposal-closure-according-to-a-versioned-selection.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement competing-proposal closure according to a versioned selection policy"
      }
    },
    {
      "ticketId": "C-028",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-028-create-preferences-and-preference-bindings-with-version-scope-priority-v.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create `preferences` and `preference_bindings` with version, scope, priority, validity, provenance, classification, and conflict rule"
      }
    },
    {
      "ticketId": "C-029",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create stable `policies`, immutable `policy_versions`, `policy_bindings`, and `policy_evaluations`"
      }
    },
    {
      "ticketId": "C-030",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-030-spike-and-select-the-bounded-deterministic-policy-guard-expression-engin.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Spike and select the bounded deterministic policy/guard expression engine"
      }
    },
    {
      "ticketId": "C-031",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-031-implement-policy-publication-checksum-test-vector-validation-and-signed.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement policy publication, checksum, test-vector validation, and signed evaluator registration"
      }
    },
    {
      "ticketId": "C-032",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-032-implement-deterministic-policy-binding-collection-and-conflict-resolutio.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement deterministic policy binding collection and conflict resolution"
      }
    },
    {
      "ticketId": "C-033",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-033-create-state-machines-immutable-state-machine-versions-state-machine-sta.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create `state_machines`, immutable `state_machine_versions`, `state_machine_states`, `state_machine_transitions`, `state_machine_bindings`, and optional `state_machine_instances`"
      }
    },
    {
      "ticketId": "C-034",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-034-implement-state-machine-publication-and-deterministic-validation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement state-machine publication and deterministic validation"
      }
    },
    {
      "ticketId": "C-035",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-035-implement-the-generic-atomic-transition-command.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement the generic atomic transition command"
      }
    },
    {
      "ticketId": "C-036",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-036-bind-canonical-case-task-work-action-and-governance-lifecycles-to-exact.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Bind canonical case, task, work, action, and governance lifecycles to exact machine/policy versions"
      }
    },
    {
      "ticketId": "C-037",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-037-implement-checkpoint-publication-and-validation-over-the-foundational-ch.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 baseline: Implement checkpoint publication and validation over the foundational `checkpoints` schema, including monotonic number, compatibility requirements, cursor, state artifact/hash, completed/pending effects, context manifest reference, and format version"
      }
    },
    {
      "ticketId": "C-038",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-038-implement-create-checkpoint-with-current-attempt-fencing.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 baseline: Implement `create_checkpoint` with current attempt fencing"
      }
    },
    {
      "ticketId": "C-039",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-039-implement-resume-format-and-runtime-model-tool-policy-module-catalog-sch.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 baseline: Implement resume-format and runtime/model/tool/policy/module/catalog/schema compatibility checks"
      }
    },
    {
      "ticketId": "C-040",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-040-implement-safe-resume-orchestration-from-checkpoint-and-current-canonica.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 baseline: Implement safe resume orchestration from checkpoint and current canonical truth"
      }
    },
    {
      "ticketId": "C-041",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-041-apply-the-fencing-validator-to-every-case-task-evidence-execution-wait-h.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 baseline: Apply fencing to every current Stage 4 worker mutation"
      }
    },
    {
      "ticketId": "C-042",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Build a six-month virtual-time scenario covering time/event/human waits, runtime replacement, reopen, dependency invalidation, and deterministic completion"
      }
    },
    {
      "ticketId": "C-043",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-043-test-email-webhook-upload-api-chat-and-schedule-ingress-convergence-on-o.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Test email, webhook, upload, API, chat, and schedule ingress convergence on one canonical case"
      }
    },
    {
      "ticketId": "C-044",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-044-test-proposal-immutability-revision-competing-version-closure-and-superv.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Test proposal immutability, revision, competing-version closure, and supervisor least privilege"
      }
    },
    {
      "ticketId": "C-045",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-045-test-policy-conflict-precedence-and-all-state-machine-transition-require.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Test policy conflict precedence and all state-machine transition requirements"
      }
    },
    {
      "ticketId": "C-046",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-046-implement-one-shared-tenant-bound-ingress-resolver-for-email-upload-api.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement one shared tenant-bound ingress resolver for email, upload, API, webhook, chat, and schedule sources"
      }
    },
    {
      "ticketId": "C-047",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-047-register-wait-communication-decision-attention-and-checkpoint-completion.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Register wait, communication, decision, attention, and checkpoint completion/cancellation checks with the typed case requirement registry"
      }
    },
    {
      "ticketId": "C-048",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-048-run-and-record-the-phase-c-gate.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Release Stage 4 — cases and long-running coordination"
      }
    },
    {
      "ticketId": "C-049",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-049-create-case-intakes-with-immutable-receipt-and-processing-identity.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create typed case_intakes with immutable receipt linkage and processing identity"
      }
    },
    {
      "ticketId": "C-050",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-050-create-case-resolution-candidates-with-versioned-resolution-evidence.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create case_resolution_candidates with versioned rules, scored evidence, and explicit disposition"
      }
    },
    {
      "ticketId": "C-051",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-051-create-immutable-case-state-facts.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Create immutable case_state_facts attributed to accepted typed commands and canonical events"
      }
    },
    {
      "ticketId": "C-052",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-052-implement-explicit-case-intake-resolution-lifecycle.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement inbox to intake to resolution-candidate processing with explicit acceptance, proposal, resolution, or quarantine"
      }
    },
    {
      "ticketId": "C-API-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-001-implement-http-resource-v1-communications.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement HTTP resource `/v1/communications`"
      }
    },
    {
      "ticketId": "C-API-002",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-002-implement-http-resource-v1-waits.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement HTTP resource /v1/waits"
      }
    },
    {
      "ticketId": "C-API-003",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-003-implement-http-resource-v1-signals.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement HTTP resource /v1/signals"
      }
    },
    {
      "ticketId": "C-API-004",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-004-implement-http-resource-v1-attention.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement HTTP resource /v1/attention"
      }
    },
    {
      "ticketId": "C-API-005",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-005-implement-http-resource-v1-decisions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement HTTP resource /v1/decisions"
      }
    },
    {
      "ticketId": "C-API-006",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-006-implement-http-resource-v1-handoffs.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement HTTP resource /v1/handoffs"
      }
    },
    {
      "ticketId": "C-API-007",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-007-implement-http-resource-v1-schedules.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement HTTP resource /v1/schedules"
      }
    },
    {
      "ticketId": "C-API-008",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-008-implement-http-resource-v1-timers.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement HTTP resource /v1/timers"
      }
    },
    {
      "ticketId": "C-API-009",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-009-implement-http-resource-v1-case-intakes.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement HTTP resource /v1/case-intakes and explicit resolution actions"
      }
    },
    {
      "ticketId": "C-CMD-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-001-implement-database-command-ingest-signal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `ingest_signal`"
      }
    },
    {
      "ticketId": "C-CMD-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-002-implement-database-command-create-checkpoint.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 baseline: Implement database command `create_checkpoint`"
      }
    },
    {
      "ticketId": "C-CMD-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-003-implement-database-command-create-wait.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `create_wait`"
      }
    },
    {
      "ticketId": "C-CMD-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-004-implement-database-command-satisfy-wait.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `satisfy_wait`"
      }
    },
    {
      "ticketId": "C-CMD-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-005-implement-database-command-cancel-wait.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `cancel_wait`"
      }
    },
    {
      "ticketId": "C-CMD-006",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-006-implement-database-command-request-attention.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `request_attention`"
      }
    },
    {
      "ticketId": "C-CMD-007",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-007-implement-database-command-resolve-attention.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `resolve_attention`"
      }
    },
    {
      "ticketId": "C-CMD-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-008-implement-database-command-record-decision.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `record_decision`"
      }
    },
    {
      "ticketId": "C-CMD-009",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-009-implement-database-command-create-handoff.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `create_handoff`"
      }
    },
    {
      "ticketId": "C-CMD-010",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-010-implement-database-command-accept-handoff.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `accept_handoff`"
      }
    },
    {
      "ticketId": "C-CMD-011",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-011-implement-database-command-reject-handoff.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `reject_handoff`"
      }
    },
    {
      "ticketId": "C-CMD-012",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-012-implement-database-command-create-proposal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `create_proposal`"
      }
    },
    {
      "ticketId": "C-CMD-013",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-013-implement-database-command-revise-proposal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `revise_proposal`"
      }
    },
    {
      "ticketId": "C-CMD-014",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-014-implement-database-command-submit-proposal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `submit_proposal`"
      }
    },
    {
      "ticketId": "C-CMD-015",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-015-implement-database-command-request-proposal-revision.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `request_proposal_revision`"
      }
    },
    {
      "ticketId": "C-CMD-016",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-016-implement-database-command-accept-proposal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `accept_proposal`"
      }
    },
    {
      "ticketId": "C-CMD-017",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-017-implement-database-command-reject-proposal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `reject_proposal`"
      }
    },
    {
      "ticketId": "C-CMD-018",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-018-implement-database-command-withdraw-proposal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `withdraw_proposal`"
      }
    },
    {
      "ticketId": "C-CMD-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-019-implement-database-command-record-communication.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command `record_communication`"
      }
    },
    {
      "ticketId": "C-CMD-020",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-020-implement-database-command-expire-handoff.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command expire_handoff"
      }
    },
    {
      "ticketId": "C-CMD-021",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-021-implement-database-command-complete-handoff.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command complete_handoff"
      }
    },
    {
      "ticketId": "C-CMD-022",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-022-implement-database-command-accept-case-intake.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command accept_case_intake"
      }
    },
    {
      "ticketId": "C-CMD-023",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-023-implement-database-command-propose-case-resolution.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command propose_case_resolution"
      }
    },
    {
      "ticketId": "C-CMD-024",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-024-implement-database-command-resolve-case-intake.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command resolve_case_intake"
      }
    },
    {
      "ticketId": "C-CMD-025",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-025-implement-database-command-quarantine-case-intake.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement database command quarantine_case_intake"
      }
    },
    {
      "ticketId": "C-DB-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-001-implement-canonical-schema-object-schedules-versioned-recurrence-definit.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `schedules`: Versioned recurrence definitions"
      }
    },
    {
      "ticketId": "C-DB-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-002-implement-canonical-schema-object-timers-durable-one-time-wakeups.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `timers`: Durable one-time wakeups"
      }
    },
    {
      "ticketId": "C-DB-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-003-implement-canonical-schema-object-communications-structured-inbound-outb.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `communications`: Structured inbound/outbound case history"
      }
    },
    {
      "ticketId": "C-DB-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-004-implement-canonical-schema-object-signal-types-versioned-normalization-c.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `signal_types`: Versioned normalization contracts"
      }
    },
    {
      "ticketId": "C-DB-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-005-implement-canonical-schema-object-signal-type-versions-versioned-normali.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `signal_type_versions`: Versioned normalization contracts"
      }
    },
    {
      "ticketId": "C-DB-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-006-implement-canonical-schema-object-signals-structured-deterministic-feedb.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `signals`: Structured deterministic feedback"
      }
    },
    {
      "ticketId": "C-DB-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-007-implement-canonical-schema-object-attention-items-requests-for-judgment.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `attention_items`: Requests for judgment"
      }
    },
    {
      "ticketId": "C-DB-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-008-implement-canonical-schema-object-decisions-immutable-governed-decisions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `decisions`: Immutable governed decisions"
      }
    },
    {
      "ticketId": "C-DB-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-009-implement-canonical-schema-object-handoffs-responsibility-transfer.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `handoffs`: Responsibility transfer"
      }
    },
    {
      "ticketId": "C-DB-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-010-implement-canonical-schema-object-proposals-version-bound-multi-agent-ch.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `proposals`: Version-bound multi-agent change proposals"
      }
    },
    {
      "ticketId": "C-DB-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-011-implement-canonical-schema-object-proposal-versions-version-bound-multi.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `proposal_versions`: Version-bound multi-agent change proposals"
      }
    },
    {
      "ticketId": "C-DB-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-012-implement-canonical-schema-object-proposal-operations-version-bound-mult.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `proposal_operations`: Version-bound multi-agent change proposals"
      }
    },
    {
      "ticketId": "C-DB-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-013-implement-canonical-schema-object-preferences-soft-versioned-guidance.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `preferences`: Soft versioned guidance"
      }
    },
    {
      "ticketId": "C-DB-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-014-implement-canonical-schema-object-preference-bindings-preference-scope.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `preference_bindings`: Preference scope"
      }
    },
    {
      "ticketId": "C-DB-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-015-implement-canonical-schema-object-policies-stable-identity-and-immutable.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `policies`: Stable identity and immutable rules"
      }
    },
    {
      "ticketId": "C-DB-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-016-implement-canonical-schema-object-policy-versions-stable-identity-and-im.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `policy_versions`: Stable identity and immutable rules"
      }
    },
    {
      "ticketId": "C-DB-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-017-implement-canonical-schema-object-policy-bindings-policy-scope.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `policy_bindings`: Policy scope"
      }
    },
    {
      "ticketId": "C-DB-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-018-implement-canonical-schema-object-policy-evaluations-reproducible-determ.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `policy_evaluations`: Reproducible deterministic results"
      }
    },
    {
      "ticketId": "C-DB-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-019-implement-canonical-schema-object-state-machines-lifecycle-definitions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `state_machines`: Lifecycle definitions"
      }
    },
    {
      "ticketId": "C-DB-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-020-implement-canonical-schema-object-state-machine-versions-lifecycle-defin.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `state_machine_versions`: Lifecycle definitions"
      }
    },
    {
      "ticketId": "C-DB-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-021-implement-canonical-schema-object-state-machine-states-states-per-immuta.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `state_machine_states`: States per immutable version"
      }
    },
    {
      "ticketId": "C-DB-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-022-implement-canonical-schema-object-state-machine-transitions-allowed-guar.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `state_machine_transitions`: Allowed guarded transitions"
      }
    },
    {
      "ticketId": "C-DB-023",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-023-implement-canonical-schema-object-state-machine-bindings-subject-lifecyc.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `state_machine_bindings`: Subject lifecycle selection"
      }
    },
    {
      "ticketId": "C-DB-024",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-024-implement-canonical-schema-object-state-machine-instances-module-defined.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Implement canonical schema object `state_machine_instances`: Module-defined current projections when needed"
      }
    },
    {
      "ticketId": "B-DEC-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-dec-015-guard-resolved-decision-15-state-machines-define-control-envelopes-not-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Guard DEC-015 — Runs, tasks, work, dispatch, attempts, executions, sessions, and actions are"
      }
    },
    {
      "ticketId": "C-FR-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-019-reject-every-stale-worker-originated-mutation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 baseline: Trace and prove FR-019 — Reject every stale worker-originated mutation"
      }
    },
    {
      "ticketId": "C-FR-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-022-trace-and-prove-fr-022-resume-from-checkpoints-and-current-canonical-sta.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 3,
        "profile": "baseline",
        "gateId": "B-111",
        "rationale": "Canonical §34 Stage 3 baseline: Trace and prove FR-022 — Resume from checkpoints and current canonical state."
      }
    },
    {
      "ticketId": "C-FR-026",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-026-trace-and-prove-fr-026-store-structured-communications-waits-signals-dec.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Trace and prove FR-026 — Store structured communications, waits, signals, decisions, attention, and handoffs"
      }
    },
    {
      "ticketId": "C-FR-028",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-028-trace-and-prove-fr-028-distinguish-preferences-from-enforceable-policies.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Trace and prove FR-028 — Distinguish preferences from enforceable policies and invariants"
      }
    },
    {
      "ticketId": "C-FR-029",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-029-trace-and-prove-fr-029-enforce-versioned-state-machine-transitions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Trace and prove FR-029 — Enforce versioned state-machine transitions"
      }
    },
    {
      "ticketId": "C-FR-030",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-030-trace-and-prove-fr-030-normalize-database-policy-tool-and-provider-feedb.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Trace and prove FR-030 — Normalize database, policy, tool, and provider feedback into signals"
      }
    },
    {
      "ticketId": "B-NFR-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-nfr-004-measure-and-prove-nfr-004-availability-no-long-running-case-requires-one.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Measure and prove NFR-004 — no long-running case requires one long-lived process or lease"
      }
    },
    {
      "ticketId": "B-PRO-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-pro-012-enforce-prohibition-12-agentdb-must-not-use-prompts-as-security-or-polic.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Enforce PRO-012 — AgentDb must not create a production execution before a fenced work attempt"
      }
    },
    {
      "ticketId": "C-PRO-030",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-pro-030-agentdb-must-not-equate-a-user-facing-case-with-a-permanent-agent-identi.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Enforce PRO-030 — AgentDb must not equate a user-facing case with a permanent agent identity"
      }
    },
    {
      "ticketId": "C-QA-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Verify: A six-month virtual-time case waits without active process or lease and resumes with a reproducible timeline"
      }
    },
    {
      "ticketId": "C-QA-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-qa-002-verify-email-webhook-upload-api-and-schedule-ingress-for-one-source-obje.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Verify: Email, webhook, upload, API, and schedule ingress for one source/object lifecycle converge on one case; ambiguous matching creates attention"
      }
    },
    {
      "ticketId": "C-QA-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-qa-003-verify-submitted-proposal-versions-and-operations-are-immutable-revision.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Canonical §34 Stage 4 baseline: Verify: Submitted proposal versions and operations are immutable; revision creates a superseding version, and acceptance revalidates its exact base versions"
      }
    },
    {
      "ticketId": "D-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-001-spike-and-select-standalone-object-storage-plus-envelope-encryption-impl.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Spike and select standalone object storage plus envelope-encryption implementation"
      }
    },
    {
      "ticketId": "D-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-002-implement-an-object-store-adapter-with-tenant-purpose-classification-awa.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement an object-store adapter with tenant/purpose/classification-aware put, get, verify, and delete-overlay operations"
      }
    },
    {
      "ticketId": "D-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-003-create-object-backed-artifacts-with-immutable-versions-size-uri-hash-sig.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create object-backed `artifacts` with immutable versions, size, URI, hash, signature, creator, source, classification, retention, legal hold, and publication state"
      }
    },
    {
      "ticketId": "D-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-004-create-artifact-links-to-all-canonical-target-types.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create `artifact_links` to all canonical target types"
      }
    },
    {
      "ticketId": "D-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-005-implement-bounded-artifact-upload-finalize-download-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement bounded artifact upload/finalize/download commands"
      }
    },
    {
      "ticketId": "D-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-006-implement-legal-hold-and-retention-overlays-without-rewriting-hashed-eve.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement legal-hold and retention overlays without rewriting hashed event fields"
      }
    },
    {
      "ticketId": "D-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-007-add-artifact-object-store-version-hash-reconciliation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Add artifact object-store version/hash reconciliation"
      }
    },
    {
      "ticketId": "D-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-008-create-versioned-context-items-with-authority-class-artifact-reference-h.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create versioned `context_items` with authority class, artifact/reference, hash, provenance, validity, supersession, classification, retention, and schema version"
      }
    },
    {
      "ticketId": "D-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-009-create-typed-context-links-to-objects-cases-tasks-artifacts-principals-p.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create typed `context_links` to objects, cases, tasks, artifacts, principals, policies, and domain resources"
      }
    },
    {
      "ticketId": "D-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-010-create-stable-context-policies-and-immutable-context-policy-versions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create stable `context_policies` and immutable `context_policy_versions`"
      }
    },
    {
      "ticketId": "D-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-011-create-context-policy-bindings-with-exact-scope-rank-priority-validity-p.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create `context_policy_bindings` with exact scope, rank, priority, validity, primary/overlay mode, and provenance"
      }
    },
    {
      "ticketId": "D-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-012-implement-primary-binding-resolution-in-the-canonical-thirteen-rank-orde.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement primary-binding resolution in the canonical thirteen-rank order"
      }
    },
    {
      "ticketId": "D-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-013-implement-mandatory-overlay-composition.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement mandatory-overlay composition"
      }
    },
    {
      "ticketId": "D-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-014-create-immutable-context-manifests-and-ordered-context-manifest-items.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create immutable `context_manifests` and ordered `context_manifest_items`"
      }
    },
    {
      "ticketId": "D-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-015-implement-create-context-manifest-with-authorization-selection-ranking-b.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement `create_context_manifest` with authorization, selection, ranking, budget, and resolution hash"
      }
    },
    {
      "ticketId": "D-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-016-implement-live-reference-reauthorization-before-compilation-and-trust-bo.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement live-reference reauthorization before compilation and trust-boundary use"
      }
    },
    {
      "ticketId": "D-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-017-create-immutable-compiled-context-snapshots-with-rendered-artifact-hash.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create immutable `compiled_context_snapshots` with rendered artifact/hash, template/compiler/model/tokenizer versions, counts, and redaction result"
      }
    },
    {
      "ticketId": "D-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-018-implement-record-compiled-context.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement `record_compiled_context`"
      }
    },
    {
      "ticketId": "D-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-019-implement-canonical-context-precedence-for-current-mode.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical context precedence for current mode"
      }
    },
    {
      "ticketId": "D-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-020-implement-historical-and-hybrid-context-modes-with-explicit-labels.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement historical and hybrid context modes with explicit labels"
      }
    },
    {
      "ticketId": "D-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-021-add-module-historical-strategy-registration-and-historical-version-unava.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Add module historical-strategy registration and `historical_version_unavailable`"
      }
    },
    {
      "ticketId": "D-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-022-add-v1-context-items-manifest-compiled-snapshot-and-authorized-context-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Add `/v1/context/items`, manifest, compiled-snapshot, and authorized context/artifact query routes"
      }
    },
    {
      "ticketId": "D-023",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-023-create-object-backed-actions-with-subject-scope-risk-intent-lifecycle-cu.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create object-backed `actions` with subject scope, risk, intent, lifecycle, current attempt, state machine, compensation link, preparer, and version"
      }
    },
    {
      "ticketId": "D-024",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-024-create-immutable-one-per-action-action-intents.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create immutable one-per-action `action_intents`"
      }
    },
    {
      "ticketId": "D-025",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-025-enforce-provider-account-operation-idempotency-effect-uniqueness-across.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Enforce provider/account/operation/idempotency effect uniqueness across principals and executions"
      }
    },
    {
      "ticketId": "D-026",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-026-create-one-action-provider-operations-row-per-action-with-stable-preallo.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create one `action_provider_operations` row per action with stable preallocated and provider-issued identity"
      }
    },
    {
      "ticketId": "D-027",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-027-create-fenced-action-attempts-for-dispatch-and-reconciliation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create fenced `action_attempts` for dispatch and reconciliation"
      }
    },
    {
      "ticketId": "D-028",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-028-implement-prepare-action-with-capability-risk-policy-state-input-intent.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement `prepare_action` with capability, risk, policy, state, input, intent, operation, and event atomicity"
      }
    },
    {
      "ticketId": "D-029",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-029-implement-approval-rejection-with-separation-of-duty-and-expiry.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement approval/rejection with separation of duty and expiry"
      }
    },
    {
      "ticketId": "D-030",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-030-implement-begin-action-attempt-with-full-revalidation-fenced-token-curre.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement `begin_action_attempt` with full revalidation, fenced token, current pointer, and `dispatching` commit"
      }
    },
    {
      "ticketId": "D-031",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-031-implement-provider-dispatch-through-exact-tool-account-binding-and-artif.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement provider dispatch through exact tool/account binding and artifact-backed evidence"
      }
    },
    {
      "ticketId": "D-032",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-032-implement-record-action-result-for-success-and-proved-failure.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement `record_action_result` for success and proved failure"
      }
    },
    {
      "ticketId": "D-033",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-033-implement-mark-action-unknown-after-possible-dispatch.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement `mark_action_unknown` after possible dispatch"
      }
    },
    {
      "ticketId": "D-034",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-034-implement-begin-action-reconciliation-with-its-own-fenced-attempt.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement `begin_action_reconciliation` with its own fenced attempt"
      }
    },
    {
      "ticketId": "D-035",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-035-implement-reconcile-action-for-applied-success-applied-failure-not-appli.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement `reconcile_action` for applied-success, applied-failure, not-applied, and still-ambiguous outcomes"
      }
    },
    {
      "ticketId": "D-036",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-036-implement-retry-after-proved-not-applied-using-a-new-attempt-and-the-sam.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement retry after proved `not_applied` using a new attempt and the same action/provider/idempotency identity"
      }
    },
    {
      "ticketId": "D-037",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-037-implement-signed-provider-callback-ingestion-through-inbox-and-unique-pr.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement signed provider callback ingestion through inbox and unique provider-operation resolution"
      }
    },
    {
      "ticketId": "D-038",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-038-implement-deterministic-callback-versus-reconciliation-precedence.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement deterministic callback-versus-reconciliation precedence"
      }
    },
    {
      "ticketId": "D-039",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-039-implement-cancel-action-for-pre-dispatch-states-only.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement `cancel_action` for pre-dispatch states only"
      }
    },
    {
      "ticketId": "D-040",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-040-implement-prepare-compensation-as-a-separately-authorized-new-action.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement `prepare_compensation` as a separately authorized new action"
      }
    },
    {
      "ticketId": "D-041",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-041-implement-compensation-supersession-and-original-action-projection-trans.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement compensation supersession and original-action projection transitions"
      }
    },
    {
      "ticketId": "D-042",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-042-add-v1-actions-prepare-approve-reject-attempt-result-unknown-reconcile-c.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Add `/v1/actions` prepare, approve/reject, attempt, result, unknown, reconcile, cancel, and compensate routes"
      }
    },
    {
      "ticketId": "D-043",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-043-implement-opaque-credential-account-handles-and-secret-manager-integrati.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement opaque credential/account handles and secret-manager integration"
      }
    },
    {
      "ticketId": "D-044",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-044-create-object-backed-evaluations-with-exact-target-version-evaluator-cri.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Create object-backed `evaluations` with exact target/version, evaluator, criteria, scores, verdict, confidence, evidence, lifecycle, and supersession"
      }
    },
    {
      "ticketId": "D-045",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-045-implement-record-evaluation-at-component-task-workflow-and-complete-case.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement `record_evaluation` at component, task, workflow, and complete-case levels"
      }
    },
    {
      "ticketId": "D-046",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-046-define-the-golden-case-dataset-format-for-state-inputs-documents-tasks-d.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Define the golden-case dataset format for state, inputs, documents, tasks, decisions, failures, actions, communications, and outcomes"
      }
    },
    {
      "ticketId": "D-047",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-047-select-and-record-the-first-production-domain-module-then-seed-its-golde.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Select and record the first production domain module, then seed its golden-case set"
      }
    },
    {
      "ticketId": "D-048",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-048-create-integrity-anchors-with-scope-range-encoding-root-signer-key-signa.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Integrate trusted immutable integrity anchors"
      }
    },
    {
      "ticketId": "D-049",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-049-implement-periodic-case-execution-and-tenant-audit-stream-anchoring.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement periodic canonical-stream anchoring"
      }
    },
    {
      "ticketId": "D-050",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-050-implement-stream-hash-anchor-verification-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement trusted stream/hash/anchor verification commands"
      }
    },
    {
      "ticketId": "D-051",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-051-implement-bounded-audited-retention-deletion-with-legal-hold-checks-tomb.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement bounded audited retention deletion"
      }
    },
    {
      "ticketId": "D-052",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-052-test-immutable-event-attribution-relationship-mutation-denial-and-correc.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify immutable event and correction integrity"
      }
    },
    {
      "ticketId": "D-053",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-053-test-concurrent-case-execution-ordering-canonical-encoding-multi-stream.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify concurrent multi-stream ordering and trusted-anchor detection"
      }
    },
    {
      "ticketId": "D-054",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-054-test-trace-retrieval-for-exact-agent-model-tool-policy-context-evidence.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Test trace retrieval for exact agent/model/tool/policy/context/evidence versions with secret exclusion"
      }
    },
    {
      "ticketId": "D-055",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-055-test-every-action-safety-scenario-intent-first-duplicate-effect-approval.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Test every action safety scenario: intent-first, duplicate effect, approval, timeout, reconcile, stale token, callback race, cancellation, and compensation"
      }
    },
    {
      "ticketId": "D-056",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-056-test-context-access-classification-precedence-budget-binding-conflict-ov.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Test context access, classification, precedence, budget, binding conflict, overlays, reproducibility, and historical failure"
      }
    },
    {
      "ticketId": "D-057",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-057-test-complete-case-evaluation-using-the-golden-case-including-required-e.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Test complete-case evaluation using the golden case, including required evidence and unresolved action/attention failures"
      }
    },
    {
      "ticketId": "D-058",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-058-implement-authorized-historical-queries-by-event-sequence-or-time-withou.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement authorized historical queries by event sequence or time without mutating projections"
      }
    },
    {
      "ticketId": "D-059",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-059-implement-a-versioned-deterministic-case-projection-reducer-that-writes.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement a versioned deterministic case projection reducer that writes only to an isolated candidate projection"
      }
    },
    {
      "ticketId": "D-060",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-060-implement-controlled-candidate-versus-live-comparison-and-coordinator-on.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement controlled candidate-versus-live comparison and coordinator-only projection replacement"
      }
    },
    {
      "ticketId": "D-061",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-061-implement-decision-replay-against-recorded-inputs-as-a-new-experiment-ev.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement decision replay against recorded inputs as a new experiment/evaluation"
      }
    },
    {
      "ticketId": "D-062",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-062-test-historical-query-projection-rebuild-decision-replay-and-execution-r.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Test historical query, projection rebuild, decision replay, and execution resume as four distinct operations"
      }
    },
    {
      "ticketId": "D-063",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-063-register-action-artifact-evaluation-evidence-and-context-completion-canc.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Register action, artifact, evaluation, evidence, and context completion/cancellation checks with the typed case requirement registry"
      }
    },
    {
      "ticketId": "D-064",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-064-run-and-record-the-phase-d-gate.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Release Stage 5 — actions, advanced context, and evidence"
      }
    },
    {
      "ticketId": "D-065",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-065-implement-fenced-artifact-upload-leases.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Fenced artifact-upload leases are mandatory Stage 5 coordination; leases remain mutable staging state and never canonical artifact truth."
      }
    },
    {
      "ticketId": "D-066",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-066-test-artifact-upload-lease-races-run-grants-and-event-lock-order.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Mandatory Stage 5 tests cover stale fencing, cleanup races, run-grant authorization, and canonical event lock ordering."
      }
    },
    {
      "ticketId": "D-067",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-067-fence-action-mutations-through-command-attempt-and-reconciliation-parents.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "001V-C action-mutation split belongs to mandatory Stage 5 safe-action command, attempt, and reconciliation integration."
      }
    },
    {
      "ticketId": "D-API-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-api-001-implement-http-resource-v1-context-items.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/context/items`"
      }
    },
    {
      "ticketId": "D-API-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-api-002-implement-http-resource-v1-artifacts.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/artifacts`"
      }
    },
    {
      "ticketId": "D-API-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-api-003-implement-http-resource-v1-actions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/actions`"
      }
    },
    {
      "ticketId": "D-CMD-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-001-implement-database-command-create-context-manifest.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `create_context_manifest`"
      }
    },
    {
      "ticketId": "D-CMD-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-002-implement-database-command-record-compiled-context.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `record_compiled_context`"
      }
    },
    {
      "ticketId": "D-CMD-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-003-implement-database-command-prepare-action.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `prepare_action`"
      }
    },
    {
      "ticketId": "D-CMD-004",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-004-implement-database-command-approve-action.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `approve_action`"
      }
    },
    {
      "ticketId": "D-CMD-005",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-005-implement-database-command-reject-action.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `reject_action`"
      }
    },
    {
      "ticketId": "D-CMD-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-006-implement-database-command-begin-action-attempt.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `begin_action_attempt`"
      }
    },
    {
      "ticketId": "D-CMD-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-007-implement-database-command-record-action-result.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `record_action_result`"
      }
    },
    {
      "ticketId": "D-CMD-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-008-implement-database-command-mark-action-unknown.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `mark_action_unknown`"
      }
    },
    {
      "ticketId": "D-CMD-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-009-implement-database-command-begin-action-reconciliation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `begin_action_reconciliation`"
      }
    },
    {
      "ticketId": "D-CMD-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-010-implement-database-command-reconcile-action.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `reconcile_action`"
      }
    },
    {
      "ticketId": "D-CMD-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-011-implement-database-command-cancel-action.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `cancel_action`"
      }
    },
    {
      "ticketId": "D-CMD-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-012-implement-database-command-prepare-compensation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `prepare_compensation`"
      }
    },
    {
      "ticketId": "D-CMD-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-013-implement-database-command-record-evaluation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement database command `record_evaluation`"
      }
    },
    {
      "ticketId": "D-DB-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-001-implement-canonical-schema-object-integrity-anchors-external-hash-chain.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement trusted `integrity_anchors`"
      }
    },
    {
      "ticketId": "D-DB-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-002-implement-canonical-schema-object-context-items-durable-versioned-contex.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `context_items`: Durable versioned context units"
      }
    },
    {
      "ticketId": "D-DB-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-003-implement-canonical-schema-object-context-links-typed-context-relationsh.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `context_links`: Typed context relationships"
      }
    },
    {
      "ticketId": "D-DB-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-004-implement-canonical-schema-object-context-policies-versioned-selection-r.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `context_policies`: Versioned selection/ranking/redaction/budget contracts"
      }
    },
    {
      "ticketId": "D-DB-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-005-implement-canonical-schema-object-context-policy-versions-versioned-sele.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `context_policy_versions`: Versioned selection/ranking/redaction/budget contracts"
      }
    },
    {
      "ticketId": "D-DB-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-006-implement-canonical-schema-object-context-policy-bindings-scoped-primary.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `context_policy_bindings`: Scoped primary/mandatory context-policy selection"
      }
    },
    {
      "ticketId": "D-DB-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-007-implement-canonical-schema-object-context-manifests-immutable-authorized.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `context_manifests`: Immutable authorized selections"
      }
    },
    {
      "ticketId": "D-DB-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-008-implement-canonical-schema-object-context-manifest-items-ordered-exact-i.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `context_manifest_items`: Ordered exact item versions"
      }
    },
    {
      "ticketId": "D-DB-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-009-implement-canonical-schema-object-compiled-context-snapshots-exact-rende.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `compiled_context_snapshots`: Exact rendered model/tool inputs"
      }
    },
    {
      "ticketId": "D-DB-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-010-implement-canonical-schema-object-artifacts-immutable-external-content-m.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `artifacts`: Immutable external content metadata"
      }
    },
    {
      "ticketId": "D-DB-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-011-implement-canonical-schema-object-artifact-links-evidence-relationships.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `artifact_links`: Evidence relationships"
      }
    },
    {
      "ticketId": "D-DB-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-012-implement-canonical-schema-object-evaluations-versioned-evidence-based-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `evaluations`: Versioned evidence-based assessment"
      }
    },
    {
      "ticketId": "D-DB-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-013-implement-canonical-schema-object-actions-external-effect-identity-and-c.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `actions`: External-effect identity and current lifecycle projection"
      }
    },
    {
      "ticketId": "D-DB-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-014-implement-canonical-schema-object-action-intents-immutable-provider-tool.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `action_intents`: Immutable provider/tool intent and safety contract"
      }
    },
    {
      "ticketId": "D-DB-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-015-implement-canonical-schema-object-action-provider-operations-stable-exte.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `action_provider_operations`: Stable external-effect/provider identity"
      }
    },
    {
      "ticketId": "D-DB-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-016-implement-canonical-schema-object-action-attempts-provider-dispatch-reco.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `action_attempts`: Provider dispatch/reconciliation attempts"
      }
    },
    {
      "ticketId": "B-DEC-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-dec-013-guard-resolved-decision-13-external-actions-use-intent-unknown-reconcili.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 DEC-013 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-DEC-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-dec-014-guard-resolved-decision-14-preferences-are-soft-context-policies-invaria.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 DEC-014 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-DEC-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-dec-018-guard-resolved-decision-18-opentelemetry-phoenix-is-not-canonical-truth.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 DEC-018 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-FR-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-010-trace-and-prove-fr-010-append-an-immutable-event-with-actor-time-schema.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 FR-010 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-FR-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-011-trace-and-prove-fr-011-attribute-one-event-to-multiple-objects.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 FR-011 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-FR-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-012-trace-and-prove-fr-012-allocate-authoritative-per-case-and-per-execution.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 FR-012 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-FR-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-013-trace-and-prove-fr-013-preserve-immutable-model-tool-action-context-evid.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 FR-013 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-FR-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-014-trace-and-prove-fr-014-correct-historical-facts-only-through-superseding.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 FR-014 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "A-FR-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-015-trace-and-prove-fr-015-verify-anchored-stream-integrity.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 1,
        "profile": "baseline",
        "gateId": "A-106",
        "rationale": "Specification 1.1 FR-015 is principally delivered in Stage 1; the phase directory is only storage."
      }
    },
    {
      "ticketId": "C-FR-023",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-023-trace-and-prove-fr-023-store-provenance-aware-context-items-and-links.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Specification 1.1 FR-023 is principally delivered in Stage 4; the phase directory is only storage."
      }
    },
    {
      "ticketId": "C-FR-024",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-024-trace-and-prove-fr-024-compile-an-authorized-budgeted-immutable-context.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Specification 1.1 FR-024 is principally delivered in Stage 4; the phase directory is only storage."
      }
    },
    {
      "ticketId": "C-FR-025",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-025-trace-and-prove-fr-025-record-the-exact-rendered-input-and-hash.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Specification 1.1 FR-025 is principally delivered in Stage 4; the phase directory is only storage."
      }
    },
    {
      "ticketId": "C-FR-027",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-027-trace-and-prove-fr-027-enforce-classification-and-case-object-access-dur.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 4,
        "profile": "baseline",
        "gateId": "C-048",
        "rationale": "Specification 1.1 FR-027 is principally delivered in Stage 4; the phase directory is only storage."
      }
    },
    {
      "ticketId": "D-FR-031",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-031-trace-and-prove-fr-031-persist-external-action-intent-before-provider-di.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Specification 1.1 FR-031 is principally delivered in Stage 5; the phase directory is only storage."
      }
    },
    {
      "ticketId": "D-FR-032",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-032-trace-and-prove-fr-032-represent-unknown-reconciliation-and-compensation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Specification 1.1 FR-032 is principally delivered in Stage 5; the phase directory is only storage."
      }
    },
    {
      "ticketId": "D-FR-033",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-033-trace-and-prove-fr-033-keep-secrets-outside-ordinary-database-strings-an.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Specification 1.1 FR-033 is principally delivered in Stage 5; the phase directory is only storage."
      }
    },
    {
      "ticketId": "F-FR-040",
      "operation": "move",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-040-trace-and-prove-fr-040-evaluate-complete-cases-and-preserve-versioned-evidence.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 FR-040 disposition from 001U; 001V-D owns the Phase D target and final Stage 5 reconciliation."
      },
      "sourcePath": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-040-trace-and-prove-fr-040-evaluate-complete-cases-and-preserve-versioned-ev.md"
    },
    {
      "ticketId": "B-NFR-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-nfr-003-measure-and-prove-nfr-003-integrity-constraints-hashes-idempotency-fenci.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 NFR-003 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "D-NFR-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-nfr-006-measure-and-prove-nfr-006-reproducibility-agent-model-tool-policy-schema.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Specification 1.1 NFR-006 is principally delivered in Stage 5; the phase directory is only storage."
      }
    },
    {
      "ticketId": "F-NFR-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-nfr-007-measure-and-prove-nfr-007-explainability-accepted-outcomes-can-be-traced.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Specification 1.1 NFR-007 is principally delivered in Stage 6; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-PRO-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-014-enforce-prohibition-14-agentdb-must-not-expose-provider-secrets-in-datab.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 PRO-014 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "B-PRO-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-015-enforce-prohibition-15-agentdb-must-not-treat-telemetry-or-vendor-queue.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 PRO-015 is principally delivered in Stage 2; the phase directory is only storage."
      }
    },
    {
      "ticketId": "D-PRO-024",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-024-agentdb-must-not-expose-provider-secrets-in-database-strings-or-traces.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Specification 1.1 PRO-024 is principally delivered in Stage 5; the phase directory is only storage."
      }
    },
    {
      "ticketId": "D-PRO-025",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-025-agentdb-must-not-treat-telemetry-or-vendor-queue-tables-as-canonical-his.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Specification 1.1 PRO-025 is principally delivered in Stage 5; the phase directory is only storage."
      }
    },
    {
      "ticketId": "D-PRO-026",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-026-agentdb-must-not-dual-write-canonical-resources-independently.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Specification 1.1 PRO-026 is principally delivered in Stage 5; the phase directory is only storage."
      }
    },
    {
      "ticketId": "D-QA-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-001-verify-attempts-to-update-delete-immutable-records-fail-under-every-runt.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Attempts to update/delete immutable records fail under every runtime role"
      }
    },
    {
      "ticketId": "D-QA-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-002-verify-attempts-to-mutate-event-attribution-or-relationship-assertions-f.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Attempts to mutate event attribution or relationship assertions fail"
      }
    },
    {
      "ticketId": "D-QA-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-003-verify-removing-a-correction-assertion-or-attribution-head-mismatch-is-d.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Removing a correction assertion or attribution head mismatch is detected by correction-event/audit-stream integrity verification"
      }
    },
    {
      "ticketId": "D-QA-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-004-verify-multi-object-event-attribution-is-queryable.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Multi-object event attribution is queryable"
      }
    },
    {
      "ticketId": "D-QA-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-005-verify-per-case-and-per-execution-ordering-survives-concurrent-writers-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Per-case and per-execution ordering survives concurrent writers and verifies against the specified canonical encoding"
      }
    },
    {
      "ticketId": "D-QA-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-006-verify-one-event-cannot-occupy-two-positions-in-the-same-stream-attribut.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: One event cannot occupy two positions in the same stream; attribution correction changes only the effective assertion view"
      }
    },
    {
      "ticketId": "D-QA-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-007-verify-corrections-append-rather-than-mutate.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Corrections append rather than mutate"
      }
    },
    {
      "ticketId": "D-QA-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-008-verify-stream-hash-verification-detects-mutation-when-checked-against-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Stream/hash verification detects mutation when checked against a trusted external anchor"
      }
    },
    {
      "ticketId": "D-QA-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-009-verify-trace-retrieval-identifies-exact-agent-model-tool-policy-context.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Trace retrieval identifies exact agent/model/tool/policy/context/evidence versions and excludes secrets"
      }
    },
    {
      "ticketId": "D-QA-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-010-verify-no-provider-call-occurs-before-committed-intent.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: No provider call occurs before committed intent"
      }
    },
    {
      "ticketId": "D-QA-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-011-verify-two-principals-cannot-prepare-the-same-provider-account-operation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Two principals cannot prepare the same provider/account/operation/idempotency effect twice"
      }
    },
    {
      "ticketId": "D-QA-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-012-verify-approval-and-separation-of-duty-block-dispatch.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Approval and separation of duty block dispatch"
      }
    },
    {
      "ticketId": "D-QA-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-013-verify-timeout-after-possible-dispatch-becomes-unknown.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Timeout after possible dispatch becomes `unknown`"
      }
    },
    {
      "ticketId": "D-QA-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-014-verify-non-idempotent-retry-is-blocked-until-reconciliation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Non-idempotent retry is blocked until reconciliation"
      }
    },
    {
      "ticketId": "D-QA-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-015-verify-a-not-applied-reconciliation-may-authorize-one-new-fenced-attempt.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: A `not_applied` reconciliation may authorize one new fenced attempt that reuses the same action/provider-operation/idempotency identity"
      }
    },
    {
      "ticketId": "D-QA-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-016-verify-a-stale-action-attempt-token-cannot-record-provider-result-or-rec.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: A stale action-attempt token cannot record provider result or reconciliation"
      }
    },
    {
      "ticketId": "D-QA-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-017-verify-provider-operation-intent-action-and-attempt-action-mismatches-ar.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Provider operation/intent/action and attempt/action mismatches are rejected by composite constraints"
      }
    },
    {
      "ticketId": "D-QA-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-018-verify-provider-callbacks-resolve-exactly-one-uniquely-constrained-provi.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Provider callbacks resolve exactly one uniquely constrained provider operation/action"
      }
    },
    {
      "ticketId": "D-QA-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-019-verify-a-delayed-provider-callback-racing-a-current-reconciliation-attem.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: A delayed provider callback racing a current reconciliation attempt converges under the action/provider-operation lock without losing evidence or accepting two outcomes"
      }
    },
    {
      "ticketId": "D-QA-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-020-verify-case-cancellation-never-labels-a-possibly-dispatched-effect-cance.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Case cancellation never labels a possibly dispatched effect `cancelled`"
      }
    },
    {
      "ticketId": "D-QA-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-021-verify-expired-human-approval-never-transitions-an-action-case-as-approv.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Expired human approval never transitions an action/case as approved"
      }
    },
    {
      "ticketId": "D-QA-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-022-verify-compensation-is-a-new-authorized-action-with-its-own-evidence.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Compensation is a new authorized action with its own evidence"
      }
    },
    {
      "ticketId": "D-QA-023",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-023-verify-at-most-one-nonterminal-compensation-targets-an-original-action-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: At most one nonterminal compensation targets an original action, and linked dispatch/success/failure/ambiguity drives the documented original projection"
      }
    },
    {
      "ticketId": "D-QA-024",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-024-verify-context-selection-respects-access-classification-precedence-and-b.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Context selection respects access, classification, precedence, and budget"
      }
    },
    {
      "ticketId": "D-QA-025",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-025-verify-equal-ranked-conflicting-primary-context-bindings-fail-closed-man.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Equal-ranked conflicting primary context bindings fail closed; mandatory overlays compose to the most restrictive result and the complete resolved set is present in the manifest"
      }
    },
    {
      "ticketId": "D-QA-026",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-026-verify-manifest-item-versions-and-compiled-input-hash-are-reproducible.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Manifest item versions and compiled input hash are reproducible"
      }
    },
    {
      "ticketId": "D-QA-027",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-027-verify-historical-and-current-context-are-visibly-distinct.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Historical and current context are visibly distinct"
      }
    },
    {
      "ticketId": "D-QA-028",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-028-verify-historical-compilation-pins-exact-resource-versions-and-fails-whe.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Historical compilation pins exact resource versions and fails when a module cannot prove them"
      }
    },
    {
      "ticketId": "D-QA-029",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-029-verify-summary-hypothesis-cannot-overwrite-canonical-state.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Summary/hypothesis cannot overwrite canonical state"
      }
    },
    {
      "ticketId": "D-QA-030",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-030-verify-large-data-is-passed-by-authorized-reference-not-bulk-prompt-embe.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical §34 Stage 5 (actions, advanced context, and evidence); §18.8 baseline authority. Principal seed semantic: Verify: Large data is passed by authorized reference, not bulk prompt embedding"
      }
    },
    {
      "ticketId": "E-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-001-populate-and-govern-semantic-schema-metadata-over-the-phase-a-catalog-fo.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Populate and govern semantic schema metadata over the Phase A catalog foundation, including physical target, owner/version, purpose, authority, mutability, registration, access, scale, status, and checksum"
      }
    },
    {
      "ticketId": "E-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-002-populate-and-govern-column-semantic-metadata-over-the-phase-a-catalog-fo.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Populate and govern column semantic metadata over the Phase A catalog foundation, including stable identity, type, units, sensitivity, meaning, quality, key/relationship, usage, and deprecation"
      }
    },
    {
      "ticketId": "E-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-003-expose-relationship-catalog-event-type-catalog-signal-type-catalog-polic.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Expose `relationship_catalog`, `event_type_catalog`, `signal_type_catalog`, `policy_catalog`, and `module_catalog` as read-only views over authoritative tables"
      }
    },
    {
      "ticketId": "E-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-004-implement-schema-introspection-plus-reviewed-semantic-annotation-refresh.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Implement schema introspection plus reviewed semantic annotation refresh"
      }
    },
    {
      "ticketId": "E-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-005-implement-one-bounded-versioned-catalog-bundle-artifact-for-tenant-works.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Implement one bounded versioned catalog-bundle artifact for tenant/workspace/module scope"
      }
    },
    {
      "ticketId": "E-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-006-add-v1-catalog-and-v1-catalog-bundle-routes-with-bounded-authorization.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Add `/v1/catalog` and `/v1/catalog/bundle` routes with bounded authorization"
      }
    },
    {
      "ticketId": "E-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-007-create-immutable-reference-sets-and-reference-values-with-validity-prove.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Create immutable `reference_sets` and `reference_values` with validity, provenance, override policy, and replacement links"
      }
    },
    {
      "ticketId": "E-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-008-implement-module-registry-lifecycle-and-installation-metadata-over-the-p.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Implement module registry lifecycle and installation metadata over the Phase A module tables"
      }
    },
    {
      "ticketId": "E-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-009-implement-module-signature-and-dependency-verification.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Implement module signature and dependency verification"
      }
    },
    {
      "ticketId": "E-010",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-010-implement-idempotent-install-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "module-installation",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the module-installation boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-011",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-011-implement-upgrade-module-with-tenant-module-lock-and-immutable-checksums.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "module-installation",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the module-installation boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-012",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-012-implement-policy-safe-disable-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "module-installation",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the module-installation boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-013-add-module-lint-rules-for-typed-columns-pks-natural-keys-fks-tenant-keys.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Add module lint rules for typed columns, PKs, natural keys, FKs, tenant keys, money/currency, bitemporal fields, lifecycle, catalog docs, derived separation, and bounded JSONB"
      }
    },
    {
      "ticketId": "E-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-014-add-read-contract-lint-rules-for-authorization-scope-keyset-pagination-b.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Add read-contract lint rules for authorization scope, keyset pagination, bounded scans, stable cursors, prepared set operations, examples, and indexes"
      }
    },
    {
      "ticketId": "E-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-015-add-historical-version-strategy-validation-for-every-context-addressable.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Add historical-version strategy validation for every context-addressable module object"
      }
    },
    {
      "ticketId": "E-016",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-016-build-the-shared-identity-party-organization-foundation-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "reference-modules",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the reference-modules boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-017",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-017-build-the-contact-and-address-module-on-the-shared-foundation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "reference-modules",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the reference-modules boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-018-build-the-optional-product-catalog-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 domain-modules track. Principal seed semantic: Build the optional product/catalog module"
      }
    },
    {
      "ticketId": "E-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-019-build-the-optional-order-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 domain-modules track. Principal seed semantic: Build the optional order module"
      }
    },
    {
      "ticketId": "E-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-020-build-the-optional-invoicing-payment-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 domain-modules track. Principal seed semantic: Build the optional invoicing/payment module"
      }
    },
    {
      "ticketId": "E-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-021-build-the-optional-project-deliverable-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 domain-modules track. Principal seed semantic: Build the optional project/deliverable module"
      }
    },
    {
      "ticketId": "E-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-022-build-the-optional-shipment-fulfilment-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 domain-modules track. Principal seed semantic: Build the optional shipment/fulfilment module"
      }
    },
    {
      "ticketId": "E-023",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-023-build-one-complete-procurement-or-service-operations-case-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "reference-modules",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the reference-modules boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-024",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-024-create-ingestion-sources-with-source-schema-version-identity-authorizati.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-025",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-025-create-idempotent-import-batches-with-checksum-time-range-status-key-cou.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-026",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-026-create-import-records-with-raw-artifact-payload-natural-key-source-event.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-027",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-027-implement-record-intent-and-raw-evidence-ingestion-steps.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-028",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-028-implement-validate-normalize-and-natural-identity-resolution-steps.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-029",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-029-implement-typed-domain-command-application-plus-event-provenance-append.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-030",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-030-implement-batch-source-accepted-rejected-duplicate-reconciliation-and-ra.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-031",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-031-create-derived-datasets-with-definition-tenant-classification-retention.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-032",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-032-create-dataset-builds-with-watermark-lineage-status-freshness-error-and.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-033",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-033-implement-rebuildable-process-mining-projections-from-canonical-events-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-034",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-034-implement-case-task-agent-action-evaluation-metrics-and-quality-anomaly.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-035",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-035-create-object-backed-learnings-with-evidence-hypothesis-scope-proposal-p.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-036",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-036-implement-propose-review-accept-reject-and-supersede-learning-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-037",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-037-implement-experiment-start-completion-failure-transitions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-038",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-038-implement-rollout-start-pause-resume-failure-and-completion-transitions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-039",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-039-add-v1-evals-v1-learnings-and-installed-module-routes.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the baseline boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-040",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-040-add-optional-authorized-hybrid-full-text-vector-retrieval-as-a-rebuildab.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 advanced-context track. Principal seed semantic: Add optional authorized hybrid full-text/vector retrieval as a rebuildable projection"
      }
    },
    {
      "ticketId": "E-041",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-041-add-optional-read-only-tenant-bound-cost-limited-text-to-sql.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 text-to-sql track. Principal seed semantic: Add optional read-only tenant-bound cost-limited text-to-SQL"
      }
    },
    {
      "ticketId": "E-042",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-042-add-optional-dynamic-interface-descriptors-generated-from-catalog-and-po.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 dynamic-interfaces track. Principal seed semantic: Add optional dynamic interface descriptors generated from catalog and policy"
      }
    },
    {
      "ticketId": "E-043",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-043-add-optional-graph-projection-for-relationship-exploration-process-minin.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 graph track. Principal seed semantic: Add optional graph projection for relationship exploration/process mining"
      }
    },
    {
      "ticketId": "E-044",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-044-add-optional-analytics-only-automated-derived-dataset-design.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 ingestion-analytics track. Principal seed semantic: Add optional analytics-only automated derived-dataset design"
      }
    },
    {
      "ticketId": "E-045",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-045-add-optional-experiments-comparing-exact-agent-model-tool-policy-schema.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 learning track. Principal seed semantic: Add optional experiments comparing exact agent/model/tool/policy/schema versions"
      }
    },
    {
      "ticketId": "E-046",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-046-add-optional-knowledge-learning-module-capability-negotiation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 learning track. Principal seed semantic: Add optional knowledge/learning module capability negotiation"
      }
    },
    {
      "ticketId": "E-047",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-047-test-typed-module-installation-catalog-physical-consistency-and-tenant-o.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 reference-modules track. Principal seed semantic: Test typed module installation, catalog/physical consistency, and tenant opt-in"
      }
    },
    {
      "ticketId": "E-048",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-048-test-ingestion-idempotency-quarantine-natural-key-mapping-provenance-and.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-049",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-049-test-derived-data-rebuild-stale-marking-lineage-policy-and-no-write-isol.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-050",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-050-test-every-learning-state-event-edge-including-failed-experiment-and-pau.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-051",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-051-run-and-record-the-phase-e-gate.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Verify Stage 6 baseline optional-capability absence"
      }
    },
    {
      "ticketId": "E-052",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-052-define-the-signed-capability-profile-manifest.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18.8, 20.10–20.11, 30, 33.7 and Stage 6 closes the explicit capability-profile prerequisite gap; final semantics remain with 001W."
      }
    },
    {
      "ticketId": "E-053",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-053-implement-capability-profile-acceptance-workflow.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18.8, 20.10–20.11, 30, 33.7 and Stage 6 closes the explicit capability-profile prerequisite gap; final semantics remain with 001W."
      }
    },
    {
      "ticketId": "E-API-001",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-api-001-implement-http-resource-v1-evals.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 5,
        "profile": "baseline",
        "gateId": "D-064",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the baseline boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-API-002",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-api-002-implement-http-resource-v1-learnings.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-API-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-api-003-implement-http-resource-v1-catalog.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/catalog`"
      }
    },
    {
      "ticketId": "E-API-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-api-004-implement-http-resource-v1-catalog-bundle.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Implement HTTP resource `/v1/catalog/bundle`"
      }
    },
    {
      "ticketId": "E-API-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-api-005-implement-http-resource-v1-knowledge-query.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 knowledge track. Principal seed semantic: Implement HTTP resource `/v1/knowledge/query`"
      }
    },
    {
      "ticketId": "E-API-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-api-006-implement-http-resource-v1-experiments.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §§18.8/30 experiments track. Principal seed semantic: Implement HTTP resource `/v1/experiments`"
      }
    },
    {
      "ticketId": "E-CMD-001",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-001-implement-database-command-propose-learning.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-002",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-002-implement-database-command-request-learning-review.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-003",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-003-implement-database-command-accept-learning.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-004",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-004-implement-database-command-reject-learning.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-005",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-005-implement-database-command-supersede-learning.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-006",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-006-implement-database-command-start-learning-experiment.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-007",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-007-implement-database-command-complete-learning-experiment.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-008",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-008-implement-database-command-start-learning-rollout.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-009",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-009-implement-database-command-pause-learning-rollout.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-010",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-010-implement-database-command-resume-learning-rollout.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-011",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-011-implement-database-command-complete-learning-rollout.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-012",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-012-implement-database-command-install-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "module-installation",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the module-installation boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-013",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-013-implement-database-command-upgrade-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "module-installation",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the module-installation boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-CMD-014",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-014-implement-database-command-disable-module.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "module-installation",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the module-installation boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-DB-001",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-001-implement-canonical-schema-object-learnings-governed-improvement-proposa.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-DB-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-002-implement-canonical-schema-object-reference-sets-versioned-controlled-vo.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `reference_sets`: Versioned controlled vocabularies"
      }
    },
    {
      "ticketId": "E-DB-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-003-implement-canonical-schema-object-reference-values-versioned-controlled.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical §34 Stage 6 (optional domain modules and governed evolution); §18.8 baseline authority. Principal seed semantic: Implement canonical schema object `reference_values`: Versioned controlled vocabularies"
      }
    },
    {
      "ticketId": "E-DB-004",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-004-implement-canonical-schema-object-ingestion-sources-authorized-source-co.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-DB-005",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-005-implement-canonical-schema-object-import-batches-idempotent-ingestion-un.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-DB-006",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-006-implement-canonical-schema-object-import-records-raw-to-canonical-reconc.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-DB-007",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-007-implement-canonical-schema-object-derived-datasets-versioned-analytical.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "E-DB-008",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-008-implement-canonical-schema-object-dataset-builds-watermark-lineage-and-r.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "ingestion-analytics",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the ingestion-analytics boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "A-DEC-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-dec-007-guard-resolved-decision-7-typed-tenant-tables-own-business-state-the-obj.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 Stage 6 baseline capability-profile prerequisite."
      }
    },
    {
      "ticketId": "B-DEC-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-dec-017-guard-resolved-decision-17-the-semantic-catalog-is-required.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 Stage 6 baseline capability-profile prerequisite."
      }
    },
    {
      "ticketId": "G-DEC-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-dec-020-guard-resolved-decision-20-factory-is-a-specialized-module-or-api-peer-n.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 Stage 6 baseline capability-profile prerequisite."
      }
    },
    {
      "ticketId": "G-DEC-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-dec-021-guard-resolved-decision-21-tenant-isolation-profiles-are-shared-cluster.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 Stage 6 baseline capability-profile prerequisite."
      }
    },
    {
      "ticketId": "F-FR-034",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-034-trace-and-prove-fr-034-maintain-an-agent-readable-semantic-schema-column.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 Stage 6 baseline capability-profile prerequisite."
      }
    },
    {
      "ticketId": "F-FR-035",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-035-trace-and-prove-fr-035-install-signed-versioned-tenant-modules.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 Stage 6 baseline capability-profile prerequisite."
      }
    },
    {
      "ticketId": "F-FR-038",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-038-trace-and-prove-fr-038-import-raw-data-idempotently-with-quarantine-and.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 Stage 6 baseline capability-profile prerequisite."
      }
    },
    {
      "ticketId": "F-FR-039",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-039-trace-and-prove-fr-039-build-derived-analytics-without-write-authority-o.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 Stage 6 baseline capability-profile prerequisite."
      }
    },
    {
      "ticketId": "F-FR-041",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-041-trace-and-prove-fr-041-store-learnings-as-governed-proposals-never-silen.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 Stage 6 baseline capability-profile prerequisite."
      }
    },
    {
      "ticketId": "E-FR-065",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-065-trace-and-prove-fr-065-capability-profile-negotiation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18.8, 20.10–20.11, 30, 33.7 and Stage 6 closes the explicit capability-profile prerequisite gap; final semantics remain with 001W."
      }
    },
    {
      "ticketId": "B-PRO-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-pro-018-enforce-prohibition-18-agentdb-must-not-silently-apply-learnings-or-sche.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 Stage 6 baseline capability-profile prerequisite."
      }
    },
    {
      "ticketId": "E-QA-001",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-qa-001-verify-every-learning-command-follows-the-specified-state-event-matrix-i.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "learning",
        "gateId": "F-034",
        "rationale": "Canonical specification 1.1 §§18–20, 30, 33.7 and Stage 6; reconciled to the learning boundary with final profile semantics handed to 001W."
      }
    },
    {
      "ticketId": "F-001",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-001-enforce-immutable-execution-mode-execution-or-schema-planning-and-exact.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-002",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-002-separate-execution-mode-schema-planning-judge-approver-and-migration-exe.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-003",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-003-create-schema-change-requests-with-business-need-tenant-module-scope-req.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-004",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-004-create-immutable-schema-change-revisions-with-base-versions-checksums-de.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-005",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-005-create-ordered-typed-schema-change-operations.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-006",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-006-create-schema-validation-runs-and-immutable-findings.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-007",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-007-create-schema-migration-runs-with-executor-approved-revision-base-cas-st.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-008",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-008-create-scratch-environments-with-isolated-namespace-database-owner-capab.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-009",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-009-spike-and-select-tenant-module-migration-runner-and-scratch-isolation-me.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-010",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-010-implement-scratch-provision-load-representative-data-statistics-validate.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-011",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-011-implement-schema-change-risk-classification-for-classes-1-4.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-012",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-012-implement-database-judge-protected-schema-rls-ownership-destructive-data.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-013",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-013-implement-semantic-catalog-compatibility-and-object-registration-checks.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-014",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-014-implement-operational-impact-estimates-for-locks-scans-runtime-disk-wal.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-015",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-015-run-module-representative-data-and-golden-case-tests-in-validation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-016",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-016-implement-revision-rebase-after-schema-catalog-module-drift.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-017",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-017-implement-submit-schema-change-and-submit-schema-revision.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-018",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-018-implement-record-schema-validation-for-judge-only-authority.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-019",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-019-implement-risk-based-approval-policy-and-approve-schema-revision.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-020",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-020-revalidate-exact-base-schema-catalog-module-versions-immediately-before.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-021",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-021-implement-restricted-executor-allowlist-and-one-approved-revision-scope.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-022",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-022-implement-expand-migration-orchestration.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-023",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-023-implement-bounded-resumable-backfill-orchestration.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-024",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-024-implement-constraint-validation-and-compatibility-observation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-025",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-025-implement-explicitly-authorized-contract-migration.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-026",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-026-implement-forward-fix-restore-recovery-recording-rather-than-trusting-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-027",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-027-refresh-semantic-catalog-and-compare-it-with-physical-schema-after-migra.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-028",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-028-run-post-migration-validation-and-record-success-recovery-governance-eve.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-029",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-029-add-schema-change-request-revision-validation-approval-routes.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-030",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-030-test-runtime-ddl-denial-and-execution-schema-planning-capability-separat.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Specification 1.1 §§18.6 and 33.8: retain baseline runtime-DDL denial while excluding Phase E learning verification and optional positive implementation."
      }
    },
    {
      "ticketId": "F-031",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-031-test-scratch-isolation-and-unsafe-protected-rls-destructive-judge-reject.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-032",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-032-test-immutable-revisions-operations-rebase-on-drift-and-concurrent-revis.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-033",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-033-test-physical-catalog-agreement-and-failed-migration-non-installation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-034",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-034-run-and-record-the-phase-f-gate.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "selected-capability",
        "gateId": "F-034",
        "rationale": "Immutable 001T Stage 6 selected-capability gate seed; bytes and seed assignment remain unchanged."
      }
    },
    {
      "ticketId": "F-035",
      "operation": "new",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-035-verify-baseline-governance-capability-absence.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Specification 1.1 requires mandatory runtime-DDL denial and capability_not_installed evidence while governance tables are absent."
      }
    },
    {
      "ticketId": "F-CMD-001",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-cmd-001-implement-database-command-submit-schema-change.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-CMD-002",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-cmd-002-implement-database-command-submit-schema-revision.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-CMD-003",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-cmd-003-implement-database-command-record-schema-validation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-CMD-004",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-cmd-004-implement-database-command-approve-schema-revision.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-DB-001",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-db-001-implement-canonical-schema-object-schema-change-requests-business-need-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-DB-002",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-db-002-implement-canonical-schema-object-schema-change-revisions-immutable-prop.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-DB-003",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-db-003-implement-canonical-schema-object-schema-change-operations-ordered-typed.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-DB-004",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-db-004-implement-canonical-schema-object-schema-validation-runs-judge-test-resu.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-DB-005",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-db-005-implement-canonical-schema-object-schema-migration-runs-restricted-execu.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-DB-006",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-db-006-implement-canonical-schema-object-scratch-environments-isolated-temporar.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "B-DEC-016",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-dec-016-guard-resolved-decision-16-runtime-ddl-is-prohibited-governed-agent-prop.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 baseline protection or trace remains runnable without accepted governance physical contracts."
      }
    },
    {
      "ticketId": "F-DEC-026",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-dec-026-runtime-ddl-is-prohibited-optional-governed-evolution-uses.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Specification 1.1 baseline protection or trace remains runnable without accepted governance physical contracts."
      }
    },
    {
      "ticketId": "F-DEC-027",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-dec-027-the-baseline-semantic-catalog-is-required-optional-governance-analytics.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Specification 1.1 baseline protection or trace remains runnable without accepted governance physical contracts."
      }
    },
    {
      "ticketId": "F-FR-036",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-fr-036-trace-and-prove-fr-036-allow-agent-proposed-schema-changes-through-scrat.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Specification 1.1 baseline protection or trace remains runnable without accepted governance physical contracts."
      }
    },
    {
      "ticketId": "F-FR-037",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-fr-037-trace-and-prove-fr-037-prevent-runtime-ddl-on-persistent-production-sche.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Specification 1.1 baseline protection or trace remains runnable without accepted governance physical contracts."
      }
    },
    {
      "ticketId": "B-PRO-011",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-pro-011-enforce-prohibition-11-agentdb-must-not-grant-ordinary-agents-direct-pro.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 2,
        "profile": "baseline",
        "gateId": "B-083",
        "rationale": "Specification 1.1 baseline protection or trace remains runnable without accepted governance physical contracts."
      }
    },
    {
      "ticketId": "F-PRO-027",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-pro-027-agentdb-must-not-treat-an-unaccepted-optional-capability-s-aspirational-.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Specification 1.1 baseline protection or trace remains runnable without accepted governance physical contracts."
      }
    },
    {
      "ticketId": "F-PRO-028",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-pro-028-agentdb-must-not-fabricate-migration-history.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Specification 1.1 baseline protection or trace remains runnable without accepted governance physical contracts."
      }
    },
    {
      "ticketId": "F-PRO-029",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-pro-029-agentdb-must-not-silently-apply-learnings-or-schema-changes.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Specification 1.1 baseline protection or trace remains runnable without accepted governance physical contracts."
      }
    },
    {
      "ticketId": "F-QA-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-001-verify-runtime-ddl-fails.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "baseline",
        "gateId": "F-034",
        "rationale": "Specification 1.1 baseline protection or trace remains runnable without accepted governance physical contracts."
      }
    },
    {
      "ticketId": "F-QA-002",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-002-verify-execution-mode-grants-cannot-propose-schema-changes-schema-planni.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-QA-003",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-003-verify-scratch-changes-cannot-reach-production-directly.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-QA-004",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-004-verify-unsafe-protected-rls-destructive-operations-are-rejected-by-the-j.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-QA-005",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-005-verify-approved-immutable-revisions-alone-can-be-executed.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-QA-006",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-006-verify-base-schema-catalog-drift-invalidates-validation-and-approval-bef.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-QA-007",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-007-verify-concurrent-revisions-serialize-safely.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-QA-008",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-008-verify-physical-schema-and-semantic-catalog-agree-before-activation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "F-QA-009",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-009-verify-a-failed-migration-cannot-report-installed-status.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 6,
        "profile": "governance",
        "gateId": "F-034",
        "rationale": "Specification 1.1 governed evolution is optional Stage 6 work requiring the accepted governance profile."
      }
    },
    {
      "ticketId": "G-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-001 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-002-publish-contract-fixtures-for-every-required-error-class-idempotency-beh.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-002 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-003-implement-legacy-context-as-immutable-request-metadata-without-using-it.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-003 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-004-implement-legacy-case-and-assignedagentids-projections-from-canonical-ca.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-004 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-005-implement-legacy-queueitem-status-retry-projection-from-work-current-att.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-005 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-006-retain-exact-legacy-kernel-routes-through-canonical-commands-queries.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-006 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-007-map-legacy-logical-queue-name-to-authorized-internal-routing.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-007 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-008-implement-hosted-ai-org-compatibility-facades-for-auth-shape-translation.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-008 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-009-implement-constrained-legacy-check-batch-find-or-create-claim-release-co.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-009 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-010-publish-support-horizons-replacements-release-notes-and-deprecation-tele.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-010 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-011-refuse-to-advertise-old-non-token-queue-clients-as-safe-for-concurrent-w.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-011 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-012-run-legacy-contract-tests-for-camelcase-cases-executions-read-only-batch.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-012 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-013",
      "operation": "remove",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-013-create-migration-cutovers-with-tenant-resource-family-source-target-auth.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-013 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      },
      "replacementTicketId": "B-DB-025"
    },
    {
      "ticketId": "G-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-014-implement-hosted-signed-short-lived-identity-assertion-verification-and.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-014 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-015-implement-atomic-source-outbox-lifecycle-synchronization-with-stable-ids.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-015 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-016-implement-explicit-higher-revision-hosted-identity-restore.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-016 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-017",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-017-build-repeatable-legacy-case-backfill-with-default-workspace-provisionin.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-017 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-018-map-justified-processed-agents-to-participants-task-assignments.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-018 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-019-map-reliable-retry-evidence-to-work-attempt-records-without-inventing-ev.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-019 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-020-import-legacy-execution-step-evidence-with-completeness-and-exact-known.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-020 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-021-append-one-case-imported-event-per-imported-case-with-source-revision-ch.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-021 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-022-implement-source-target-count-natural-key-timestamp-external-id-and-hash.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-022 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-023",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-023-implement-read-only-shadow-comparison.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-023 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-024",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-024-implement-ai-org-as-an-execution-provider-adapter-using-canonical-work-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-024 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-025",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-025-map-legacy-schedules-fan-out-items-parents-children-cursors-leases-to-ca.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-025 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-026",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-026-implement-stop-old-claimant-before-new-dispatch-cutover-ordering.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-026 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-027",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-027-implement-tenant-resource-family-compare-and-set-writer-cutover.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-027 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-028",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-028-implement-pre-semantic-cutover-rollback-and-shadow-rebuild.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-028 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-029",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-029-enforce-post-semantic-cutover-forward-fix-full-agentdb-restore-boundary.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-029 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-030",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-030-execute-contract-hardening-foundation-backfill-shadow-per-tenant-cutover.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-030 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-031",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-031-define-the-factory-module-api-mapping-to-generic-agentdb-object-case-tas.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-031 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-032",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-032-package-the-cohosted-factory-repository-objective-sprint-run-session-bra.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-032 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-033",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-033-implement-the-separate-factory-deployment-through-apis-and-resource-refs.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-033 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-034",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-034-verify-both-supported-factory-integration-profiles-against-the-same-cano.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-034 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-035",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-035-add-optional-derived-factory-repository-retrieval-and-process-mining-pro.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted-factory",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-035 to canonical Stage 7 on the hosted-factory profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-036",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-036-migrate-any-legacy-factory-schema-as-a-source-compatibility-surface-with.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-036 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-037",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-037-publish-the-complete-versioned-release-bundle-with-images-migrations-pin.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-037 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-038",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-038-add-standalone-hosted-shared-local-single-tenant-and-regulated-dedicated.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-038 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-039",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-039-document-and-enforce-that-sqlite-is-only-a-disposable-cache-test-export.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-039 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-040",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-040-implement-versioned-classification-retention-profile-lifecycle-commands.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-040 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-041",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-041-create-access-requests-and-object-backed-temporary-grants.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-041 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-042",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-042-implement-request-approve-issue-use-audit-expire-and-revoke-access-comma.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-042 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-043",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-043-implement-optional-direct-sql-principal-mapping-to-security-barrier-view.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted-direct-sql",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-043 to canonical Stage 7 on the hosted-direct-sql profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-044",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-044-implement-purpose-classification-object-scope-parity-tests-between-api-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted-direct-sql",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-044 to canonical Stage 7 on the hosted-direct-sql profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-045",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-045-implement-encryption-in-transit-storage-encryption-envelope-key-recovery.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-045 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-046",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-046-define-rpo-rto-retention-integrity-anchor-cadence-and-compliance-profile.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-046 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-047",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-047-implement-postgresql-physical-backup-and-point-in-time-recovery-automati.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-047 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-048",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-048-align-object-store-versioning-retention-and-encryption-key-recovery-with.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-048 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-049",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-049-start-restored-installations-in-recovery-read-only-mode-with-all-dispatc.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-049 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-050",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-050-reconcile-in-flight-actions-queue-dispatch-inbox-outbox-object-store-has.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-050 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-051",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-051-implement-authorized-recovery-complete-decision-and-controlled-runtime-u.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-051 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-052",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-052-implement-independent-retention-schedules-for-events-artifacts-traces-ra.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-052 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-053",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-053-benchmark-tenant-case-queue-time-access-paths-command-bounds-and-large-b.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-053 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-054",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-054-benchmark-event-audit-partitioning-and-implement-it-only-when-measured-t.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-054 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-055",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-055-implement-metrics-traces-for-api-auth-denial-queue-attempts-outbox-inbox.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-055 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-056",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-056-add-operational-alerts-and-slos-for-stale-work-long-waits-dead-letters-a.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-056 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-057",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-057-run-the-full-tenant-authorization-negative-matrix-including-lifecycle-de.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-057 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-058",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-058-run-migration-backfill-fan-out-independent-retry-shadow-divergence-and-s.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-058 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-059",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-059-run-backup-restore-dispatch-freeze-action-reconciliation-readiness-and-e.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-059 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-060",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-060-execute-a-canary-tenant-cutover-and-observe-the-configured-reconciliatio.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-060 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-061",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-061-complete-an-independent-least-privilege-rls-security-definer-secret-clas.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-061 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-062",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-062-complete-an-isolated-restore-drill-against-the-canary-release.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-062 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-063",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-063-verify-all-48-functional-requirements-with-trace-links-to-tasks-and-auto.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-063 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-064",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-064-verify-all-12-nonfunctional-requirements-with-measured-or-tested-evidenc.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-064 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-065",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-065-audit-the-21-resolved-decisions-against-schema-code-contracts-deployment.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-065 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-066",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-066-audit-all-implementation-spike-results-and-update-canonical-implementati.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-066 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-067",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-067-add-automated-architecture-tests-for-every-design-prohibition.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-067 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-068",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-068-verify-release-change-control-evidence-for-any-normative-change.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-068 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-069",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-069 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-070",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-070-run-the-complete-empty-install-upgrade-all-tests-canary-restore-performa.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-070 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-071",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-071-benchmark-integrity-anchor-cadence-independently-from-event-partitioning.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-071 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-072",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-072-run-and-record-the-phase-g-and-final-release-gate.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-072 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-API-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-api-001-implement-http-resource-v1-access-requests.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-API-001 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-CMD-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-cmd-001-implement-database-command-request-access.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-CMD-001 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-CMD-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-cmd-002-implement-database-command-approve-access.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-CMD-002 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-CMD-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-cmd-003-implement-database-command-issue-temporary-grant.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-CMD-003 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-CMD-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-cmd-004-implement-database-command-revoke-temporary-grant.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-CMD-004 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-DB-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-db-001-implement-canonical-schema-object-access-requests-purpose-bound-requests.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-DB-001 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-DB-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-db-002-implement-canonical-schema-object-temporary-grants-approved-expiring-lea.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-DB-002 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-DB-003",
      "operation": "remove",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-db-003-implement-canonical-schema-object-migration-cutovers-per-tenant-authorit.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-DB-003 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      },
      "replacementTicketId": "B-DB-025"
    },
    {
      "ticketId": "B-DEC-019",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-dec-019-guard-resolved-decision-19-cogit-sdk-openapi-is-the-public-compatibility.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns B-DEC-019 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-DEC-028",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-dec-028-semantic-migration-openapi-sdk-and-test-disagreement-blocks-release.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-DEC-028 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-DEC-029",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-dec-029-event-hashes-are-baseline-and-external-platform-tenant-case-run-executio.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-DEC-029 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-DEC-030",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-dec-030-tenant-isolation-profiles-are-shared-cluster-and-dedicated-database.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-DEC-030 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-DEC-031",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-dec-031-opentelemetry-phoenix-is-not-canonical-truth-and-factory-is-a-specialize.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-DEC-031 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-FR-042",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-042-trace-and-prove-fr-042-enforce-forced-rls-on-every-shared-tenant-table.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-FR-042 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-FR-043",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-043-trace-and-prove-fr-043-derive-request-tenant-principal-from-trusted-auth.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-FR-043 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-FR-044",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-044-trace-and-prove-fr-044-enforce-case-object-capability-policy-in-addition.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-FR-044 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-FR-045",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-045-trace-and-prove-fr-045-keep-queue-core-migration-and-backup-credentials.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-FR-045 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-FR-046",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-046-trace-and-prove-fr-046-preserve-compatible-cogit-sdk-serialization-and-l.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-FR-046 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-FR-047",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-047-trace-and-prove-fr-047-support-hosted-standalone-local-and-dedicated-dep.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-FR-047 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-FR-048",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-048-trace-and-prove-fr-048-request-approve-issue-expire-and-revoke-temporary.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-FR-048 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-FR-062",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-062-synchronize-external-identity-commercial-desired-state-through-monotonic.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-FR-062 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-FR-063",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-063-expose-v1-queries-v1-runs-publication-install-deploy-pool-resources-gran.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-FR-063 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-FR-064",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-064-keep-the-public-gateway-product-authentication-marketplace-ui-and-billin.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-FR-064 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-FR-065",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-065-advertise-one-baseline-capability-profile-and-return-capability-not-inst.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-FR-065 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-INV-001",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-INV-001 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "A-NFR-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-001-measure-and-prove-nfr-001-security-least-privilege-fail-closed-authoriza.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns A-NFR-001 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "A-NFR-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-002-measure-and-prove-nfr-002-durability-committed-canonical-state-survives.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns A-NFR-002 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "C-NFR-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-005-measure-and-prove-nfr-005-scalability-indexes-and-bounded-commands-suppo.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns C-NFR-005 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-NFR-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-008-measure-and-prove-nfr-008-privacy-purpose-classification-retention-redac.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-NFR-008 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-NFR-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-009-measure-and-prove-nfr-009-portability-the-http-sdk-contract-is-language.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-NFR-009 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-NFR-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-011-measure-and-prove-nfr-011-observability-failures-waits-stale-work-ambigu.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-NFR-011 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-NFR-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-012-measure-and-prove-nfr-012-recovery-documented-rpo-rto-and-tested-restore.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-NFR-012 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-NFR-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-013-quota-occupancy-and-budget-races-never-over-admit-across-api-replicas.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-NFR-013 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-NFR-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-014-canonical-encoding-deterministic-attribution-and-stream-lock-order-idemp.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-NFR-014 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-NFR-015",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-015-platform-tenant-case-run-execution-stream-roots-are-externally-anchored-.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-NFR-015 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-NFR-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-016-supported-tenant-schema-count-catalog-size-migration-fan-out-window-back.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-NFR-016 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-NFR-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-017-semantic-specification-migrations-schema-snapshots-openapi-sdk-fixtures-.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-NFR-017 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "B-PRO-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-pro-016-enforce-prohibition-16-agentdb-must-not-dual-write-canonical-resources-i.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns B-PRO-016 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "B-PRO-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-pro-017-enforce-prohibition-17-agentdb-must-not-fabricate-migration-history.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns B-PRO-017 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-001",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-001-verify-sdk-camelcase-payloads-round-trip-against-generated-openapi.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-001 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-002",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-002-verify-datetimes-additive-fields-status-values-errors-and-idempotency-ar.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-002 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-003",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-003-verify-legacy-cogit-clients-retain-documented-basic-case-execution-behav.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-003 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-004",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-004-verify-legacy-cases-check-batch-remains-read-only-and-tenant-scoped.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-004 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-005",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-005-verify-token-capable-clients-demonstrate-park-heartbeat-and-stale-attemp.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-005 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-006",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-006-verify-a-second-tenant-cannot-discover-read-mutate-infer-existence-or-li.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-006 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-007",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-007-verify-application-roles-are-non-superuser-non-owner-and-non-bypassrls.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-007 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-008",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-008-verify-missing-request-context-fails-closed.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-008 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-009",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-009-verify-a-provisioning-suspended-tenant-cannot-claim-or-execute-work.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-009 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-010",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-010-verify-tenant-lifecycle-rejects-stale-source-revisions-and-invalid-trans.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-010 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-011",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-011-verify-the-active-default-workspace-cannot-be-suspended-retired-deleted.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-011 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-012",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-012-verify-caller-supplied-tenant-ids-cannot-change-authenticated-scope.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-012 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-013",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-013-verify-organization-workspace-membership-cannot-bypass-case-object-permi.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-013 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-014",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-014-verify-revoked-participant-capability-tool-grant-or-attempt-immediately.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-014 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-015",
      "operation": "rewrite",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-015-verify-principal-agent-and-agent-version-mismatches-are-rejected-by-tena.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-015 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-016",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-016-verify-artifact-classification-and-separation-of-duty-are-negatively-tes.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-016 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-017",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-017-verify-an-access-requester-cannot-approve-or-issue-its-own-temporary-gra.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-017 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-018",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-018-verify-case-out-of-band-write-is-denied-unless-explicitly-case-scoped-ap.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-018 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-019",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-019-verify-direct-sql-sees-only-the-same-purpose-classification-object-scope.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-019 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-020",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-020-verify-a-multi-object-event-does-not-leak-hidden-objects-or-payload-fiel.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-020 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-021",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-021-verify-backfill-preserves-external-ids-counts-natural-keys-timestamps-an.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-021 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-022",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-022-verify-legacy-fan-out-maps-schedule-items-parent-children-cursor-to-the.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-022 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-023",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-023-verify-ai-org-and-pg-boss-cannot-create-independent-retries-for-one-non.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-023 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-024",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-024-verify-shadow-comparison-finds-deliberate-divergence.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-024 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-025",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-025-verify-cutover-has-one-writer.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-025 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-026",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-026-verify-backup-restore-reconstructs-db-object-store-references-and-queue.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-026 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-027",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-027-verify-restored-dispatch-remains-frozen-until-potentially-in-flight-exte.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-027 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-028",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-028-verify-readiness-fails-on-incompatible-migration-or-extension-versions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-028 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-029",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-029-verify-extension-verification-rejects-unmanifested-prohibited-extensions.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-029 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-030",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-030-duplicate-publisher-key-stable-key-definitions-are-rejected-before-and.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-030 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-031",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-031-platform-tenant-module-type-owners-satisfy-exact-owner-fk-exclusivity-an.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-031 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-032",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-032-published-agent-versions-are-immutable-installation-principals-are.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-032 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-033",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-033-two-principals-in-one-tenant-cannot-read-infer-cancel-list-events-for-or.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-033 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-034",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-034-generic-object-grants-cannot-target-runs-run-grants-still-cannot-bypass-.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-034 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-035",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-035-concurrent-usage-window-and-occupancy-requests-admit-exactly-the-allowed.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-035 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-036",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-036-query-retry-with-the-same-commitment-returns-the-same-run-grant.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-036 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-037",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-037-if-the-submitter-s-run-grant-is-revoked-replay-of-the-accepted-query-key.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-037 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-038",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-038-bare-publisherkey-stablekey-selection-resolves-exactly-one-authorized.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-038 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-039",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-039-query-acceptance-creates-no-execution-claim-creates-one-fenced-attempt-t.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-039 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-040",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-040-run-only-task-only-and-run-plus-task-tests-reject-every-missing-parent.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-040 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-041",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-041-a-run-event-cursor-remains-stable-across-multiple-executions-and-process.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-041 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-042",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-042-a-model-call-cannot-dispatch-without-sufficient-current-token-cost.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-042 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-043",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-043-out-of-order-external-identity-entitlement-and-deployment-revisions-cann.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-043 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-044",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-044-production-verification-fails-without-external-platform-tenant-case-run.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-044 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-045",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-045-baseline-installations-omit-unaccepted-optional-physical-contracts-and-r.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-045 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-046",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-046-generic-capability-temporary-object-grants-reject-run-scope.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-046 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-047",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-047-an-approved-run-scoped-access-request-can-create-only-a-bounded-run-acce.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-047 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-048",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-048-verify-the-public-gateway-boundary-and-absence-of-duplicate-operational-.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-048 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-049",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-049-verify-publication-of-the-supported-tenant-schema-operational-envelope.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-049 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-050",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-050-verify-the-proposal-013-process-modeler-end-to-end-query-flow.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-050 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
      }
    },
    {
      "ticketId": "G-QA-051",
      "operation": "keep",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-051-block-release-when-specification-migrations-openapi-sdk-fixtures-and-tes.md",
      "stageAssignment": {
        "policyVersion": "agentdb-stage-policy/1.0.0",
        "stage": 7,
        "profile": "hosted",
        "gateId": "G-072",
        "rationale": "Specification 1.1 assigns G-QA-051 to canonical Stage 7 on the hosted profile; the Phase G directory is storage only."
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
    },
    {
      "id": "B-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-027-create-object-backed-work-items-with-route-payload-reference-lifecycle-t.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-028-create-queue-dispatches-with-deterministic-transport-uuid-dispatch-numbe.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-032",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-032-create-optional-sessions-with-case-artifact-access-and-no-canonical-trut.md",
      "stage": 3,
      "profile": "baseline-nonblocking",
      "gateId": "B-111"
    },
    {
      "id": "B-033",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-033-create-ordered-execution-steps.md",
      "stage": 3,
      "profile": "baseline-nonblocking",
      "gateId": "B-111"
    },
    {
      "id": "B-034",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-035",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-035-create-normalized-tool-calls-with-exact-tool-version-grant-and-artifact.md",
      "stage": 3,
      "profile": "baseline-nonblocking",
      "gateId": "B-111"
    },
    {
      "id": "B-036",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-037",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-038",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-038-run-the-pg-boss-public-api-spike-for-deterministic-ids-fetch-touch-compl.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-039",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-040",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-040-apply-the-pinned-queue-migration-with-agentdb-queue-migrator-only.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-041",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-041-grant-least-privilege-queue-operations-to-queue-api-and-coordinator-role.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-042",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-042-benchmark-tenant-capability-risk-priority-queue-topologies-at-expected-s.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-043",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-043-implement-server-derived-internal-routing-from-authenticated-tenant-capa.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-044",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-044-implement-deterministic-dispatch-creation-plus-outbox-publication-before.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-045",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-045-implement-the-queue-adapter-s-supported-send-operation.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-046",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-046-implement-the-queue-adapter-s-authorized-atomic-fetch-operation.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-047",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-047-implement-exact-job-touch-complete-fail-lookup-and-redrive-adapter-opera.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-048",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-048-implement-dispatch-work-from-semantic-work-through-dispatch-outbox.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-049",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-050",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-050-implement-pre-attempt-dispositions-for-already-settled-cancelled-dead-an.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-051",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-051-implement-quarantine-for-missing-malformed-stale-or-tenant-mismatched-di.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-052",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-052-implement-claimant-specific-denial-with-safe-release-or-one-committed-de.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-053",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-053-implement-exhausted-attempt-disposition-to-dead-plus-attention.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-054",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-054-implement-transient-core-failure-disposition-with-no-attempt-creation.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-055",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-055-make-replacement-dispatch-old-job-completion-idempotent-across-every-cra.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-056",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-056-implement-heartbeat-attempt-with-transport-touch-followed-by-locked-doma.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-057",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-057-implement-queue-core-lease-divergence-detection-and-reconciliation.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-058",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-058-implement-park-attempt-semantic-transaction-with-checkpoint-reference-wa.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-059",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-059-implement-parked-job-redelivery-as-already-parked.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-060",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-060-implement-complete-attempt-and-fail-attempt-semantic-settlement.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-061",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-061-implement-settled-job-redelivery-as-already-settled.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-062",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-062-implement-cancel-work-with-projection-attempt-dispatch-and-case-policy-b.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-063",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-063-implement-dead-letter-inspection-and-attention-creation.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-064",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-064-implement-policy-authorized-redrive-using-a-new-semantic-dispatch-and-st.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-065",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-065-implement-missing-duplicate-vendor-job-reconciliation-from-semantic-disp.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-067",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-067-implement-the-python-runtime-adapter-for-claim-execution-recording-heart.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-073",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-073-test-concurrent-claims-and-cross-tenant-queue-isolation-starvation-resis.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-074",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-074-test-every-deterministic-post-fetch-disposition-without-attempt-creation.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-075",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-075-test-replacement-heartbeat-park-and-settlement-crash-boundaries.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-076",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-076-test-expired-coordinator-claim-missing-duplicate-job-reconciliation-dead.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-077",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-078",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-078-create-queue-watermarks-as-tenant-scoped-optimistic-cursors-with-stable.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-079",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-079-implement-authorized-queue-watermark-read-update-queries-and-v1-queue-wa.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-080",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-080-create-the-foundational-wait-conditions-schema-required-for-atomic-park.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-081",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-081-create-the-foundational-checkpoints-schema-required-for-atomic-park-and.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-082",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-082-implement-stale-attempt-expiry-replacement-claiming-and-monotonic-fencin.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-083",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-083-run-and-record-the-phase-b-gate.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-084",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-085",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-085-integrate-tenant-installations-deployments-pools-and-workers.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-086",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-086-integrate-entitlement-and-quota-policy-snapshots.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-087",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-088",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-088-integrate-independent-run-and-model-call-reservations.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-089",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-089-integrate-deterministic-routing-and-atomic-accept-query.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-090",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-091",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-091-integrate-result-artifacts-context-model-settlement-and-restart.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-092",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-092-integrate-stage-2-publication-query-and-run-http-surface.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-093",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-093-implement-signed-publication-bundle-verification-adapter.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-094",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-094-implement-pool-worker-authentication-adapter.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-095",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-095-implement-external-control-plane-snapshot-adapter.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-096",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-096-implement-grant-filtered-run-artifact-transfer-adapter.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-097",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-097-implement-pinned-pricing-and-usage-meter-adapter.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-098",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-098-implement-deterministic-publication-route-resolver-adapter.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-099",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-099-implement-shared-pool-queue-and-runtime-adapter.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-100",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-100-implement-object-store-evidence-and-restart-adapter.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-101",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-101-implement-generated-openapi-and-sdk-contract-adapter.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-102",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-102-test-publication-identity-signing-and-immutability.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-103",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-103-test-installation-deployment-pool-and-worker-compatibility.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-104",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-104-test-snapshot-revision-tombstone-and-offline-dispatch.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-105",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-105-test-run-grant-isolation-and-nonleaking-disclosure.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-106",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-106-test-reservation-races-independence-and-intent-idempotency.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-107",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-107-test-accept-query-routing-replay-and-no-execution.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-108",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-108-test-shared-pool-claim-fencing-and-publication-context.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-109",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-109-test-result-artifact-model-settlement-and-restart-reconstruction.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-110",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-111",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-111-run-and-record-the-stage-3-coordination-hardening-gate.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-API-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-003-implement-http-resource-v1-executions.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-API-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-004-implement-http-resource-v1-queue-items.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-API-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-005-implement-publication-resources.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-API-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-006-implement-installation-deployment-pool-and-worker-resources.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-API-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-007-implement-control-plane-snapshot-acceptance-resources.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-API-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-008-implement-run-grant-result-event-and-artifact-resources.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-API-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-009-implement-reservation-projection-resources.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-API-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-010-implement-post-v1-queries.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-API-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-011-implement-pool-claim-and-attempt-execution-resources.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-API-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-012-implement-execution-context-and-result-evidence-resources.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-API-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-api-013-compose-the-stage-2-http-contract.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-014-implement-database-command-create-work-item.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-015-implement-database-command-dispatch-work.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-016-implement-database-command-claim-work.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-017-implement-database-command-heartbeat-attempt.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-018-implement-database-command-park-attempt.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-CMD-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-019-implement-database-command-complete-attempt.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-020-implement-database-command-fail-attempt.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-021-implement-database-command-cancel-work.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-022-implement-database-command-inspect-dead-letters.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-CMD-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-023-implement-database-command-authorize-redrive.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-CMD-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-029-implement-database-command-start-execution.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-030-implement-database-command-record-execution-step.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-CMD-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-031-implement-database-command-finish-execution.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-032",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-032-implement-database-command-record-model-call.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-CMD-033",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-033-implement-database-command-record-tool-call.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-CMD-034",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-034-implement-publication-lifecycle-commands.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-035",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-035-implement-installation-deployment-pool-and-worker-commands.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-036",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-036-implement-entitlement-and-quota-snapshot-acceptance.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-037",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-037-implement-run-grant-and-grant-filtered-read-commands.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-038",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-038-implement-reservation-and-model-call-budget-commands.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-039",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-039-implement-atomic-accept-query.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-040",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-041",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-041-implement-execution-context-and-result-evidence-commands.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-CMD-042",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-cmd-042-implement-stage-2-resource-query-boundaries.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-008-implement-canonical-schema-object-execution-event-stream-authoritative-p.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-009-implement-canonical-schema-object-execution-steps-queryable-ordered-exec.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-DB-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-010-implement-canonical-schema-object-model-calls-normalized-model-call-proj.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-DB-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-011-implement-canonical-schema-object-tool-calls-normalized-tool-call-projec.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-DB-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-015-implement-canonical-schema-object-work-items-semantic-dispatchable-work.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-016-implement-canonical-schema-object-queue-dispatches-vendor-transport-mapp.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-017-implement-canonical-schema-object-work-attempts-fenced-claimed-efforts.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-018-implement-canonical-schema-object-executions-agent-loop-run-projection.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-019-implement-canonical-schema-object-sessions-optional-conversational-conti.md",
      "stage": 3,
      "profile": "baseline-nonblocking",
      "gateId": "B-111"
    },
    {
      "id": "B-DB-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-020-implement-canonical-schema-object-checkpoints-immutable-resumable-state.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-DB-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-021-implement-canonical-schema-object-queue-watermarks-tenant-scoped-optimis.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-DB-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-022-implement-canonical-schema-object-wait-conditions-durable-waits.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-DB-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-023-implement-publishers-definitions-and-immutable-agent-versions.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-024-implement-installations-deployments-pools-and-worker-identities.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-025-implement-accepted-entitlement-and-quota-policy-snapshots.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-026-implement-object-backed-runs-and-run-access-grants.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-027-implement-independent-reservations-and-model-call-intents.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-030-implement-stage-2-result-artifacts-and-basic-context-evidence.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-031-implement-stage-2-security-barrier-http-read-projections.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DB-032",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-db-032-implement-run-event-stream.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-DEC-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-006-guard-resolved-decision-6-every-case-is-a-business-object.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DEC-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-008-guard-resolved-decision-8-events-use-one-immutable-envelope-multi-object.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DEC-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-010-guard-resolved-decision-10-pg-boss-is-transport-only-and-is-exactly-pinn.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-DEC-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-011-guard-resolved-decision-11-work-item-dispatch-attempt-execution-session.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "B-DEC-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-012-guard-resolved-decision-12-worker-mutations-require-fencing.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DEC-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-022-pg-boss-is-transport-only-and-is-exactly-pinned-after-protocol.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-DEC-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-023-worker-mutations-require-current-attempt-fencing-and-all-commands-use-on.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-DEC-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-024-external-actions-use-immutable-intent-stable-provider-operation.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-DEC-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-dec-025-preferences-are-soft-context-policies-invariants-and-state-machine-guard.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "A-FR-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-006-trace-and-prove-fr-006-represent-every-case-as-a-business-object.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-FR-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-007-trace-and-prove-fr-007-relate-a-case-to-multiple-typed-business-objects.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-FR-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-008-trace-and-prove-fr-008-store-current-case-projection-immutable-state-ver.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-FR-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-009-trace-and-prove-fr-009-support-explicit-case-completion-cancellation-and.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "B-FR-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-016-trace-and-prove-fr-016-create-tasks-and-cycle-free-dependencies.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-017-trace-and-prove-fr-017-separate-work-dispatch-attempt-and-execution-iden.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-018-trace-and-prove-fr-018-claim-work-atomically-with-a-unique-attempt-token.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-020-trace-and-prove-fr-020-park-work-without-retaining-a-worker-or-active-le.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-021-trace-and-prove-fr-021-retry-and-dead-letter-transport-without-making-qu.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-049",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-049-preserve-publisher-key-stable-key-as-the-stable-external-definition-iden.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-050",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-050-bind-every-tenant-installation-to-one-operational-agent-principal-and-ev.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-051",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-051-authenticate-shared-pool-workers-without-prior-tenant-context-and-derive.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-052",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-052-represent-every-run-as-a-case-less-or-case-linked-control-object-distinc.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-053",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-053-use-run-access-grants-as-the-exclusive-run-acl-and-compose-it-with-event.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-054",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-054-reserve-usage-window-quota-and-active-run-occupancy-atomically-in-indepe.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-055",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-055-reserve-and-settle-worst-case-model-call-tokens-cost-with-immutable-inte.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-056",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-056-accept-a-query-by-atomically-creating-run-grant-reservations-work-dispat.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-057",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-057-enforce-run-only-task-only-and-run-plus-task-parent-case-and-publication.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-058",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-058-require-every-production-execution-to-inherit-constrained-case-task-run-.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-059",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-059-support-platform-and-tenant-events-in-one-envelope-typed-platform-attrib.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-060",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-060-publish-stable-type-identities-and-immutable-versions-under-one-platform.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-FR-061",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-fr-061-keep-inbox-receipt-case-intake-resolver-candidates-signals-and-bulk-inge.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "A-PRO-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-001-enforce-prohibition-1-agentdb-must-not-collapse-a-case-into-one-executio.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "B-PRO-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-013-enforce-prohibition-13-agentdb-must-not-let-a-stale-worker-mutate-throug.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-PRO-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-019-enforce-prohibition-19-agentdb-must-not-equate-a-user-facing-case-with-a.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-PRO-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-020-agentdb-must-not-trust-caller-supplied-tenant-identity.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-PRO-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-021-agentdb-must-not-grant-ordinary-agents-direct-protected-table-dml-or-run.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-PRO-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-022-agentdb-must-not-use-prompts-as-security-or-policy-enforcement.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-PRO-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-023-agentdb-must-not-let-a-stale-worker-mutate-through-another-endpoint.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-QA-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-011-verify-concurrent-claim-returns-one-current-attempt.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-QA-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-012-verify-tenant-a-cannot-fetch-infer-delay-dead-letter-or-starve-tenant-b.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-QA-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-015-verify-an-expired-worker-is-fenced-from-every-command-not-only-settlemen.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-QA-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-016-verify-heartbeat-never-revives-a-replaced-attempt.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-QA-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-017-verify-queue-core-heartbeat-and-settlement-interruption-converges-throug.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-QA-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-018-verify-crash-between-semantic-park-and-transport-completion-redelivers-a.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-QA-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-019-verify-an-expired-coordinator-claim-cannot-acknowledge-a-newer-outbox-ti.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-QA-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-021-verify-missing-duplicate-vendor-jobs-reconcile-to-semantic-dispatch-stat.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-QA-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-qa-022-verify-dead-letter-creates-attention-and-does-not-silently-fail-a-case.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "B-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-003-add-protected-case-subtype-constraints-and-one-transaction-object-case-r.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-004-create-immutable-case-state-versions-with-schema-version-cause-event-seq.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-005-create-case-event-stream-and-per-case-sequence-hash-head-append-primitiv.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-006-implement-atomic-create-case-including-object-projection-initial-state-c.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-007-implement-the-canonical-case-status-transition-matrix-with-expected-vers.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-008-implement-case-cancellation-core-semantics-for-dispatch-and-active-work.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-009-implement-deterministic-evaluate-case-completion-with-current-task-owner.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-010-implement-explicit-case-completion-through-the-completion-policy.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-011-implement-authorized-reopen-case.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-012-create-temporal-case-participants-with-canonical-roles-constraints-and-a.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-013-enforce-exactly-one-active-owner-unless-the-pinned-case-type-policy-allo.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-014-implement-atomic-owner-transfer-under-the-case-lock.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-016-implement-add-remove-participant-commands-with-role-capability-policy-an.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-017-implement-get-case-search-state-completion-and-timeline-queries-using-ef.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-018-add-v1-cases-participant-transition-state-completion-reopen-and-timeline.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-019-create-object-backed-tasks-with-parent-status-contract-state-machine-pri.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-020-create-temporal-task-assignments-for-principal-agent-team-and-capability.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-021-enforce-singular-accountable-assignment-unless-the-task-kind-contract-en.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-022-implement-assign-accept-release-and-atomic-accountable-transfer-commands.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-023-create-typed-task-dependencies-with-deterministic-conditions-and-creatio.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-024-implement-cycle-detection-under-a-case-advisory-lock.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-025-implement-explicit-policy-gated-cross-case-dependencies-with-deadlock-sa.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-026-implement-create-task-add-task-dependency-and-transition-task.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-066",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-068",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-068-test-case-object-identity-and-wrong-subtype-type-class-storage-rejection.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-069",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-069-test-multi-object-case-relationships-and-normalized-authoritative-scope.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-070",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-070-test-concurrent-case-commands-state-version-event-order-and-projection-a.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-071",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-071-test-task-execution-success-completion-requirements-cancellation-and-reo.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-072",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-072-test-singular-plural-owner-and-accountable-overlap-policies.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-API-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-api-001-implement-http-resource-v1-cases.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-API-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-api-002-implement-http-resource-v1-tasks.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-001-implement-database-command-create-case.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-002-implement-database-command-transition-case.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-003-implement-database-command-reopen-case.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-004-implement-database-command-evaluate-case-completion.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-005-implement-database-command-add-case-participant.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-006-implement-database-command-remove-case-participant.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-007-implement-database-command-get-case.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-008-implement-database-command-create-task.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-009-implement-database-command-add-task-dependency.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-010-implement-database-command-transition-task.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-011-implement-database-command-assign-task.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-012-implement-database-command-accept-task-assignment.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-013-implement-database-command-release-task-assignment.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-024-implement-database-command-create-schedule.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-025-implement-database-command-revise-schedule.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-026-implement-database-command-disable-schedule.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-027-implement-database-command-create-timer.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-CMD-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-028-implement-database-command-cancel-timer.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-DB-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-001-implement-canonical-schema-object-case-types-case-state-lifecycle-comple.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-DB-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-002-implement-canonical-schema-object-cases-current-case-projection-and-stre.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-DB-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-003-implement-canonical-schema-object-case-participants-normalized-actors-an.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-DB-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-004-implement-canonical-schema-object-case-role-permissions-versioned-role-o.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-DB-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-005-implement-canonical-schema-object-case-access-grants-bounded-case-field.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-DB-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-006-implement-canonical-schema-object-case-state-versions-immutable-case-sna.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-DB-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-007-implement-canonical-schema-object-case-event-stream-authoritative-per-ca.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-DB-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-012-implement-canonical-schema-object-tasks-durable-case-objectives.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-DB-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-013-implement-canonical-schema-object-task-assignments-normalized-multi-acto.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-DB-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-014-implement-canonical-schema-object-task-dependencies-typed-dependency-gra.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-001-verify-a-case-and-typed-domain-object-share-stable-object-identity-witho.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-002-verify-a-subtype-row-with-the-wrong-object-type-class-storage-target-is.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-003-verify-one-case-links-to-multiple-customers-orders-invoices-and-one-obje.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-004-verify-scope-owner-assignment-reads-have-one-normalized-authoritative-so.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-005-verify-concurrent-case-commands-produce-one-winner-and-a-structured-conf.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-006-verify-event-order-and-state-version-remain-atomic-with-projection-updat.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-007-verify-task-or-execution-success-does-not-close-a-case.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-008-verify-owner-accountable-overlap-is-rejected-when-the-active-case-task-c.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-009-verify-completion-fails-until-every-deterministic-requirement-passes.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-010-verify-reopen-preserves-and-supersedes-prior-outcome.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-013-verify-every-deterministic-post-fetch-rejection-reaches-its-specified-co.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-014-verify-crash-at-every-replacement-dispatch-old-job-completion-boundary-l.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-020-verify-crash-at-every-dispatch-outbox-action-boundary-preserves-durable.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-QA-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-023-verify-restart-of-every-service-reconstructs-the-complete-timeline.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-001-implement-wait-condition-lifecycle-behavior-over-the-foundational-wait-c.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-002-implement-create-wait-satisfy-wait-and-cancel-wait.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-003-implement-human-approval-wait-expiry-as-explicit-expiry-escalation-never.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-004-implement-event-external-status-wait-matching-with-typed-correlation-key.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-005-create-versioned-schedules-with-timezone-misfire-template-validity-and-d.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-006-create-durable-one-occurrence-timers.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-007-implement-create-revise-disable-schedule-commands.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-008-implement-create-cancel-timer-commands.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-009-implement-fenced-due-timer-claim-and-one-continuation-dispatch.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-010-prove-parked-waiting-work-retains-no-active-queue-lease-process-model-ca.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-011-create-signal-types-and-immutable-signal-type-versions.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-012-create-object-backed-signals-with-source-recoverability-relationships-no.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-013-implement-bounded-normalizers-for-constraint-permission-policy-provider.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-014-implement-controller-routing-for-all-five-recoverability-classes.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-015-implement-ingest-signal-through-inbox-deduplication-and-typed-event-emis.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-016-create-object-backed-attention-items-with-severity-owner-due-time-relati.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-017-implement-request-resolve-attention-commands.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-018-create-append-only-object-backed-decisions-with-authority-policy-evidenc.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-019-implement-record-decision-and-supersession.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-020-create-object-backed-handoffs-with-source-destination-scope-evidence-man.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-021-implement-create-accept-reject-expire-complete-handoff-commands.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-022-create-object-backed-communications-with-channel-participants-external-i.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-023-implement-record-communication-and-inbound-deduplication.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-024-create-object-backed-proposals-immutable-proposal-versions-and-ordered-t.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-025-implement-create-revise-submit-withdraw-and-expiry-proposal-commands.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-026-implement-request-revision-accept-and-reject-proposal-commands.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-027-implement-competing-proposal-closure-according-to-a-versioned-selection.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-028-create-preferences-and-preference-bindings-with-version-scope-priority-v.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-030-spike-and-select-the-bounded-deterministic-policy-guard-expression-engin.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-031-implement-policy-publication-checksum-test-vector-validation-and-signed.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-032",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-032-implement-deterministic-policy-binding-collection-and-conflict-resolutio.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-033",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-033-create-state-machines-immutable-state-machine-versions-state-machine-sta.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-034",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-034-implement-state-machine-publication-and-deterministic-validation.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-035",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-035-implement-the-generic-atomic-transition-command.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-036",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-036-bind-canonical-case-task-work-action-and-governance-lifecycles-to-exact.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-037",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-037-implement-checkpoint-publication-and-validation-over-the-foundational-ch.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "C-038",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-038-implement-create-checkpoint-with-current-attempt-fencing.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "C-039",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-039-implement-resume-format-and-runtime-model-tool-policy-module-catalog-sch.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "C-040",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-040-implement-safe-resume-orchestration-from-checkpoint-and-current-canonica.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "C-041",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-041-apply-the-fencing-validator-to-every-case-task-evidence-execution-wait-h.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "C-042",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-043",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-043-test-email-webhook-upload-api-chat-and-schedule-ingress-convergence-on-o.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-044",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-044-test-proposal-immutability-revision-competing-version-closure-and-superv.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-045",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-045-test-policy-conflict-precedence-and-all-state-machine-transition-require.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-046",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-046-implement-one-shared-tenant-bound-ingress-resolver-for-email-upload-api.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-047",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-047-register-wait-communication-decision-attention-and-checkpoint-completion.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-048",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-048-run-and-record-the-phase-c-gate.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-049",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-049-create-case-intakes-with-immutable-receipt-and-processing-identity.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-050",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-050-create-case-resolution-candidates-with-versioned-resolution-evidence.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-051",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-051-create-immutable-case-state-facts.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-052",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-052-implement-explicit-case-intake-resolution-lifecycle.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-API-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-001-implement-http-resource-v1-communications.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-API-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-002-implement-http-resource-v1-waits.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-API-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-003-implement-http-resource-v1-signals.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-API-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-004-implement-http-resource-v1-attention.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-API-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-005-implement-http-resource-v1-decisions.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-API-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-006-implement-http-resource-v1-handoffs.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-API-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-007-implement-http-resource-v1-schedules.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-API-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-008-implement-http-resource-v1-timers.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-API-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-009-implement-http-resource-v1-case-intakes.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-001-implement-database-command-ingest-signal.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-002-implement-database-command-create-checkpoint.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "C-CMD-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-003-implement-database-command-create-wait.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-004-implement-database-command-satisfy-wait.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-005-implement-database-command-cancel-wait.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-006-implement-database-command-request-attention.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-007-implement-database-command-resolve-attention.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-008-implement-database-command-record-decision.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-009-implement-database-command-create-handoff.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-010-implement-database-command-accept-handoff.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-011-implement-database-command-reject-handoff.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-012-implement-database-command-create-proposal.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-013-implement-database-command-revise-proposal.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-014-implement-database-command-submit-proposal.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-015-implement-database-command-request-proposal-revision.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-016-implement-database-command-accept-proposal.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-017-implement-database-command-reject-proposal.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-018-implement-database-command-withdraw-proposal.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-019-implement-database-command-record-communication.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-020-implement-database-command-expire-handoff.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-021-implement-database-command-complete-handoff.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-022-implement-database-command-accept-case-intake.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-023-implement-database-command-propose-case-resolution.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-024-implement-database-command-resolve-case-intake.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-CMD-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-025-implement-database-command-quarantine-case-intake.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-001-implement-canonical-schema-object-schedules-versioned-recurrence-definit.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-002-implement-canonical-schema-object-timers-durable-one-time-wakeups.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-003-implement-canonical-schema-object-communications-structured-inbound-outb.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-004-implement-canonical-schema-object-signal-types-versioned-normalization-c.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-005-implement-canonical-schema-object-signal-type-versions-versioned-normali.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-006-implement-canonical-schema-object-signals-structured-deterministic-feedb.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-007-implement-canonical-schema-object-attention-items-requests-for-judgment.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-008-implement-canonical-schema-object-decisions-immutable-governed-decisions.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-009-implement-canonical-schema-object-handoffs-responsibility-transfer.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-010-implement-canonical-schema-object-proposals-version-bound-multi-agent-ch.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-011-implement-canonical-schema-object-proposal-versions-version-bound-multi.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-012-implement-canonical-schema-object-proposal-operations-version-bound-mult.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-013-implement-canonical-schema-object-preferences-soft-versioned-guidance.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-014-implement-canonical-schema-object-preference-bindings-preference-scope.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-015-implement-canonical-schema-object-policies-stable-identity-and-immutable.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-016-implement-canonical-schema-object-policy-versions-stable-identity-and-im.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-017-implement-canonical-schema-object-policy-bindings-policy-scope.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-018-implement-canonical-schema-object-policy-evaluations-reproducible-determ.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-019-implement-canonical-schema-object-state-machines-lifecycle-definitions.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-020-implement-canonical-schema-object-state-machine-versions-lifecycle-defin.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-021-implement-canonical-schema-object-state-machine-states-states-per-immuta.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-022-implement-canonical-schema-object-state-machine-transitions-allowed-guar.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-023-implement-canonical-schema-object-state-machine-bindings-subject-lifecyc.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-DB-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-024-implement-canonical-schema-object-state-machine-instances-module-defined.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-DEC-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-dec-015-guard-resolved-decision-15-state-machines-define-control-envelopes-not-a.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-FR-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-019-reject-every-stale-worker-originated-mutation.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "C-FR-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-022-trace-and-prove-fr-022-resume-from-checkpoints-and-current-canonical-sta.md",
      "stage": 3,
      "profile": "baseline",
      "gateId": "B-111"
    },
    {
      "id": "C-FR-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-026-trace-and-prove-fr-026-store-structured-communications-waits-signals-dec.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-FR-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-028-trace-and-prove-fr-028-distinguish-preferences-from-enforceable-policies.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-FR-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-029-trace-and-prove-fr-029-enforce-versioned-state-machine-transitions.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-FR-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-030-trace-and-prove-fr-030-normalize-database-policy-tool-and-provider-feedb.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-NFR-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-nfr-004-measure-and-prove-nfr-004-availability-no-long-running-case-requires-one.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "B-PRO-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-pro-012-enforce-prohibition-12-agentdb-must-not-use-prompts-as-security-or-polic.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-PRO-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-pro-030-agentdb-must-not-equate-a-user-facing-case-with-a-permanent-agent-identi.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-QA-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-QA-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-qa-002-verify-email-webhook-upload-api-and-schedule-ingress-for-one-source-obje.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-QA-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-qa-003-verify-submitted-proposal-versions-and-operations-are-immutable-revision.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "D-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-001-spike-and-select-standalone-object-storage-plus-envelope-encryption-impl.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-002-implement-an-object-store-adapter-with-tenant-purpose-classification-awa.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-003-create-object-backed-artifacts-with-immutable-versions-size-uri-hash-sig.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-004-create-artifact-links-to-all-canonical-target-types.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-005-implement-bounded-artifact-upload-finalize-download-commands.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-006-implement-legal-hold-and-retention-overlays-without-rewriting-hashed-eve.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-007-add-artifact-object-store-version-hash-reconciliation.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-008-create-versioned-context-items-with-authority-class-artifact-reference-h.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-009-create-typed-context-links-to-objects-cases-tasks-artifacts-principals-p.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-010-create-stable-context-policies-and-immutable-context-policy-versions.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-011-create-context-policy-bindings-with-exact-scope-rank-priority-validity-p.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-012-implement-primary-binding-resolution-in-the-canonical-thirteen-rank-orde.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-013-implement-mandatory-overlay-composition.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-014-create-immutable-context-manifests-and-ordered-context-manifest-items.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-015-implement-create-context-manifest-with-authorization-selection-ranking-b.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-016-implement-live-reference-reauthorization-before-compilation-and-trust-bo.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-017-create-immutable-compiled-context-snapshots-with-rendered-artifact-hash.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-018-implement-record-compiled-context.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-019-implement-canonical-context-precedence-for-current-mode.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-020-implement-historical-and-hybrid-context-modes-with-explicit-labels.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-021-add-module-historical-strategy-registration-and-historical-version-unava.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-022-add-v1-context-items-manifest-compiled-snapshot-and-authorized-context-a.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-023-create-object-backed-actions-with-subject-scope-risk-intent-lifecycle-cu.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-024-create-immutable-one-per-action-action-intents.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-025-enforce-provider-account-operation-idempotency-effect-uniqueness-across.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-026-create-one-action-provider-operations-row-per-action-with-stable-preallo.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-027-create-fenced-action-attempts-for-dispatch-and-reconciliation.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-028-implement-prepare-action-with-capability-risk-policy-state-input-intent.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-029-implement-approval-rejection-with-separation-of-duty-and-expiry.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-030-implement-begin-action-attempt-with-full-revalidation-fenced-token-curre.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-031-implement-provider-dispatch-through-exact-tool-account-binding-and-artif.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-032",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-032-implement-record-action-result-for-success-and-proved-failure.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-033",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-033-implement-mark-action-unknown-after-possible-dispatch.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-034",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-034-implement-begin-action-reconciliation-with-its-own-fenced-attempt.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-035",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-035-implement-reconcile-action-for-applied-success-applied-failure-not-appli.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-036",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-036-implement-retry-after-proved-not-applied-using-a-new-attempt-and-the-sam.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-037",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-037-implement-signed-provider-callback-ingestion-through-inbox-and-unique-pr.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-038",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-038-implement-deterministic-callback-versus-reconciliation-precedence.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-039",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-039-implement-cancel-action-for-pre-dispatch-states-only.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-040",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-040-implement-prepare-compensation-as-a-separately-authorized-new-action.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-041",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-041-implement-compensation-supersession-and-original-action-projection-trans.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-042",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-042-add-v1-actions-prepare-approve-reject-attempt-result-unknown-reconcile-c.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-043",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-043-implement-opaque-credential-account-handles-and-secret-manager-integrati.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-044",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-044-create-object-backed-evaluations-with-exact-target-version-evaluator-cri.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-045",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-045-implement-record-evaluation-at-component-task-workflow-and-complete-case.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-046",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-046-define-the-golden-case-dataset-format-for-state-inputs-documents-tasks-d.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-047",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-047-select-and-record-the-first-production-domain-module-then-seed-its-golde.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-048",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-048-create-integrity-anchors-with-scope-range-encoding-root-signer-key-signa.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-049",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-049-implement-periodic-case-execution-and-tenant-audit-stream-anchoring.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-050",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-050-implement-stream-hash-anchor-verification-commands.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-051",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-051-implement-bounded-audited-retention-deletion-with-legal-hold-checks-tomb.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-052",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-052-test-immutable-event-attribution-relationship-mutation-denial-and-correc.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-053",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-053-test-concurrent-case-execution-ordering-canonical-encoding-multi-stream.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-054",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-054-test-trace-retrieval-for-exact-agent-model-tool-policy-context-evidence.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-055",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-055-test-every-action-safety-scenario-intent-first-duplicate-effect-approval.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-056",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-056-test-context-access-classification-precedence-budget-binding-conflict-ov.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-057",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-057-test-complete-case-evaluation-using-the-golden-case-including-required-e.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-058",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-058-implement-authorized-historical-queries-by-event-sequence-or-time-withou.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-059",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-059-implement-a-versioned-deterministic-case-projection-reducer-that-writes.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-060",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-060-implement-controlled-candidate-versus-live-comparison-and-coordinator-on.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-061",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-061-implement-decision-replay-against-recorded-inputs-as-a-new-experiment-ev.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-062",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-062-test-historical-query-projection-rebuild-decision-replay-and-execution-r.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-063",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-063-register-action-artifact-evaluation-evidence-and-context-completion-canc.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-064",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-064-run-and-record-the-phase-d-gate.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-065",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-065-implement-fenced-artifact-upload-leases.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-066",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-066-test-artifact-upload-lease-races-run-grants-and-event-lock-order.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-067",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-067-fence-action-mutations-through-command-attempt-and-reconciliation-parents.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-API-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-api-001-implement-http-resource-v1-context-items.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-API-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-api-002-implement-http-resource-v1-artifacts.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-API-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-api-003-implement-http-resource-v1-actions.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-001-implement-database-command-create-context-manifest.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-002-implement-database-command-record-compiled-context.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-003-implement-database-command-prepare-action.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-004-implement-database-command-approve-action.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-005-implement-database-command-reject-action.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-006-implement-database-command-begin-action-attempt.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-007-implement-database-command-record-action-result.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-008-implement-database-command-mark-action-unknown.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-009-implement-database-command-begin-action-reconciliation.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-010-implement-database-command-reconcile-action.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-011-implement-database-command-cancel-action.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-012-implement-database-command-prepare-compensation.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-CMD-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-013-implement-database-command-record-evaluation.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-001-implement-canonical-schema-object-integrity-anchors-external-hash-chain.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-002-implement-canonical-schema-object-context-items-durable-versioned-contex.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-003-implement-canonical-schema-object-context-links-typed-context-relationsh.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-004-implement-canonical-schema-object-context-policies-versioned-selection-r.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-005-implement-canonical-schema-object-context-policy-versions-versioned-sele.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-006-implement-canonical-schema-object-context-policy-bindings-scoped-primary.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-007-implement-canonical-schema-object-context-manifests-immutable-authorized.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-008-implement-canonical-schema-object-context-manifest-items-ordered-exact-i.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-009-implement-canonical-schema-object-compiled-context-snapshots-exact-rende.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-010-implement-canonical-schema-object-artifacts-immutable-external-content-m.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-011-implement-canonical-schema-object-artifact-links-evidence-relationships.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-012-implement-canonical-schema-object-evaluations-versioned-evidence-based-a.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-013-implement-canonical-schema-object-actions-external-effect-identity-and-c.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-014-implement-canonical-schema-object-action-intents-immutable-provider-tool.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-015-implement-canonical-schema-object-action-provider-operations-stable-exte.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-DB-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-016-implement-canonical-schema-object-action-attempts-provider-dispatch-reco.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "B-DEC-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-dec-013-guard-resolved-decision-13-external-actions-use-intent-unknown-reconcili.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DEC-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-dec-014-guard-resolved-decision-14-preferences-are-soft-context-policies-invaria.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-DEC-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-dec-018-guard-resolved-decision-18-opentelemetry-phoenix-is-not-canonical-truth.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "A-FR-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-010-trace-and-prove-fr-010-append-an-immutable-event-with-actor-time-schema.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-FR-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-011-trace-and-prove-fr-011-attribute-one-event-to-multiple-objects.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-FR-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-012-trace-and-prove-fr-012-allocate-authoritative-per-case-and-per-execution.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-FR-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-013-trace-and-prove-fr-013-preserve-immutable-model-tool-action-context-evid.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-FR-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-014-trace-and-prove-fr-014-correct-historical-facts-only-through-superseding.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "A-FR-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-015-trace-and-prove-fr-015-verify-anchored-stream-integrity.md",
      "stage": 1,
      "profile": "baseline",
      "gateId": "A-106"
    },
    {
      "id": "C-FR-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-023-trace-and-prove-fr-023-store-provenance-aware-context-items-and-links.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-FR-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-024-trace-and-prove-fr-024-compile-an-authorized-budgeted-immutable-context.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-FR-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-025-trace-and-prove-fr-025-record-the-exact-rendered-input-and-hash.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "C-FR-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-027-trace-and-prove-fr-027-enforce-classification-and-case-object-access-dur.md",
      "stage": 4,
      "profile": "baseline",
      "gateId": "C-048"
    },
    {
      "id": "D-FR-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-031-trace-and-prove-fr-031-persist-external-action-intent-before-provider-di.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-FR-032",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-032-trace-and-prove-fr-032-represent-unknown-reconciliation-and-compensation.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-FR-033",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-033-trace-and-prove-fr-033-keep-secrets-outside-ordinary-database-strings-an.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "F-FR-040",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-040-trace-and-prove-fr-040-evaluate-complete-cases-and-preserve-versioned-evidence.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "B-NFR-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-nfr-003-measure-and-prove-nfr-003-integrity-constraints-hashes-idempotency-fenci.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "D-NFR-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-nfr-006-measure-and-prove-nfr-006-reproducibility-agent-model-tool-policy-schema.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "F-NFR-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-nfr-007-measure-and-prove-nfr-007-explainability-accepted-outcomes-can-be-traced.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "B-PRO-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-014-enforce-prohibition-14-agentdb-must-not-expose-provider-secrets-in-datab.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "B-PRO-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-015-enforce-prohibition-15-agentdb-must-not-treat-telemetry-or-vendor-queue.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "D-PRO-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-024-agentdb-must-not-expose-provider-secrets-in-database-strings-or-traces.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-PRO-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-025-agentdb-must-not-treat-telemetry-or-vendor-queue-tables-as-canonical-his.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-PRO-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-026-agentdb-must-not-dual-write-canonical-resources-independently.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-001-verify-attempts-to-update-delete-immutable-records-fail-under-every-runt.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-002-verify-attempts-to-mutate-event-attribution-or-relationship-assertions-f.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-003-verify-removing-a-correction-assertion-or-attribution-head-mismatch-is-d.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-004-verify-multi-object-event-attribution-is-queryable.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-005-verify-per-case-and-per-execution-ordering-survives-concurrent-writers-a.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-006-verify-one-event-cannot-occupy-two-positions-in-the-same-stream-attribut.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-007-verify-corrections-append-rather-than-mutate.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-008-verify-stream-hash-verification-detects-mutation-when-checked-against-a.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-009-verify-trace-retrieval-identifies-exact-agent-model-tool-policy-context.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-010-verify-no-provider-call-occurs-before-committed-intent.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-011-verify-two-principals-cannot-prepare-the-same-provider-account-operation.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-012-verify-approval-and-separation-of-duty-block-dispatch.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-013-verify-timeout-after-possible-dispatch-becomes-unknown.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-014-verify-non-idempotent-retry-is-blocked-until-reconciliation.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-015-verify-a-not-applied-reconciliation-may-authorize-one-new-fenced-attempt.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-016-verify-a-stale-action-attempt-token-cannot-record-provider-result-or-rec.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-017-verify-provider-operation-intent-action-and-attempt-action-mismatches-ar.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-018-verify-provider-callbacks-resolve-exactly-one-uniquely-constrained-provi.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-019-verify-a-delayed-provider-callback-racing-a-current-reconciliation-attem.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-020-verify-case-cancellation-never-labels-a-possibly-dispatched-effect-cance.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-021-verify-expired-human-approval-never-transitions-an-action-case-as-approv.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-022-verify-compensation-is-a-new-authorized-action-with-its-own-evidence.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-023-verify-at-most-one-nonterminal-compensation-targets-an-original-action-a.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-024-verify-context-selection-respects-access-classification-precedence-and-b.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-025-verify-equal-ranked-conflicting-primary-context-bindings-fail-closed-man.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-026-verify-manifest-item-versions-and-compiled-input-hash-are-reproducible.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-027-verify-historical-and-current-context-are-visibly-distinct.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-028-verify-historical-compilation-pins-exact-resource-versions-and-fails-whe.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-029-verify-summary-hypothesis-cannot-overwrite-canonical-state.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "D-QA-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-030-verify-large-data-is-passed-by-authorized-reference-not-bulk-prompt-embe.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "E-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-001-populate-and-govern-semantic-schema-metadata-over-the-phase-a-catalog-fo.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-002-populate-and-govern-column-semantic-metadata-over-the-phase-a-catalog-fo.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-003-expose-relationship-catalog-event-type-catalog-signal-type-catalog-polic.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-004-implement-schema-introspection-plus-reviewed-semantic-annotation-refresh.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-005-implement-one-bounded-versioned-catalog-bundle-artifact-for-tenant-works.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-006-add-v1-catalog-and-v1-catalog-bundle-routes-with-bounded-authorization.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-007-create-immutable-reference-sets-and-reference-values-with-validity-prove.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-008-implement-module-registry-lifecycle-and-installation-metadata-over-the-p.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-009-implement-module-signature-and-dependency-verification.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-010-implement-idempotent-install-module.md",
      "stage": 6,
      "profile": "module-installation",
      "gateId": "F-034"
    },
    {
      "id": "E-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-011-implement-upgrade-module-with-tenant-module-lock-and-immutable-checksums.md",
      "stage": 6,
      "profile": "module-installation",
      "gateId": "F-034"
    },
    {
      "id": "E-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-012-implement-policy-safe-disable-module.md",
      "stage": 6,
      "profile": "module-installation",
      "gateId": "F-034"
    },
    {
      "id": "E-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-013-add-module-lint-rules-for-typed-columns-pks-natural-keys-fks-tenant-keys.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-014-add-read-contract-lint-rules-for-authorization-scope-keyset-pagination-b.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-015-add-historical-version-strategy-validation-for-every-context-addressable.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-016-build-the-shared-identity-party-organization-foundation-module.md",
      "stage": 6,
      "profile": "reference-modules",
      "gateId": "F-034"
    },
    {
      "id": "E-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-017-build-the-contact-and-address-module-on-the-shared-foundation.md",
      "stage": 6,
      "profile": "reference-modules",
      "gateId": "F-034"
    },
    {
      "id": "E-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-018-build-the-optional-product-catalog-module.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-019-build-the-optional-order-module.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-020-build-the-optional-invoicing-payment-module.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-021-build-the-optional-project-deliverable-module.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-022-build-the-optional-shipment-fulfilment-module.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-023-build-one-complete-procurement-or-service-operations-case-module.md",
      "stage": 6,
      "profile": "reference-modules",
      "gateId": "F-034"
    },
    {
      "id": "E-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-024-create-ingestion-sources-with-source-schema-version-identity-authorizati.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-025-create-idempotent-import-batches-with-checksum-time-range-status-key-cou.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-026-create-import-records-with-raw-artifact-payload-natural-key-source-event.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-027-implement-record-intent-and-raw-evidence-ingestion-steps.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-028-implement-validate-normalize-and-natural-identity-resolution-steps.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-029-implement-typed-domain-command-application-plus-event-provenance-append.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-030-implement-batch-source-accepted-rejected-duplicate-reconciliation-and-ra.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-031-create-derived-datasets-with-definition-tenant-classification-retention.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-032",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-032-create-dataset-builds-with-watermark-lineage-status-freshness-error-and.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-033",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-033-implement-rebuildable-process-mining-projections-from-canonical-events-a.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-034",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-034-implement-case-task-agent-action-evaluation-metrics-and-quality-anomaly.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-035",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-035-create-object-backed-learnings-with-evidence-hypothesis-scope-proposal-p.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-036",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-036-implement-propose-review-accept-reject-and-supersede-learning-commands.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-037",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-037-implement-experiment-start-completion-failure-transitions.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-038",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-038-implement-rollout-start-pause-resume-failure-and-completion-transitions.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-039",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-039-add-v1-evals-v1-learnings-and-installed-module-routes.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-040",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-040-add-optional-authorized-hybrid-full-text-vector-retrieval-as-a-rebuildab.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-041",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-041-add-optional-read-only-tenant-bound-cost-limited-text-to-sql.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-042",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-042-add-optional-dynamic-interface-descriptors-generated-from-catalog-and-po.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-043",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-043-add-optional-graph-projection-for-relationship-exploration-process-minin.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-044",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-044-add-optional-analytics-only-automated-derived-dataset-design.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-045",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-045-add-optional-experiments-comparing-exact-agent-model-tool-policy-schema.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-046",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-046-add-optional-knowledge-learning-module-capability-negotiation.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-047",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-047-test-typed-module-installation-catalog-physical-consistency-and-tenant-o.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-048",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-048-test-ingestion-idempotency-quarantine-natural-key-mapping-provenance-and.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-049",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-049-test-derived-data-rebuild-stale-marking-lineage-policy-and-no-write-isol.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-050",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-050-test-every-learning-state-event-edge-including-failed-experiment-and-pau.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-051",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-051-run-and-record-the-phase-e-gate.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-052",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-052-define-the-signed-capability-profile-manifest.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-053",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-053-implement-capability-profile-acceptance-workflow.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-API-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-api-001-implement-http-resource-v1-evals.md",
      "stage": 5,
      "profile": "baseline",
      "gateId": "D-064"
    },
    {
      "id": "E-API-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-api-002-implement-http-resource-v1-learnings.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-API-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-api-003-implement-http-resource-v1-catalog.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-API-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-api-004-implement-http-resource-v1-catalog-bundle.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-API-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-api-005-implement-http-resource-v1-knowledge-query.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-API-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-api-006-implement-http-resource-v1-experiments.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-001-implement-database-command-propose-learning.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-002-implement-database-command-request-learning-review.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-003-implement-database-command-accept-learning.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-004-implement-database-command-reject-learning.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-005-implement-database-command-supersede-learning.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-006-implement-database-command-start-learning-experiment.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-007-implement-database-command-complete-learning-experiment.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-008-implement-database-command-start-learning-rollout.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-009-implement-database-command-pause-learning-rollout.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-010-implement-database-command-resume-learning-rollout.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-011-implement-database-command-complete-learning-rollout.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-012-implement-database-command-install-module.md",
      "stage": 6,
      "profile": "module-installation",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-013-implement-database-command-upgrade-module.md",
      "stage": 6,
      "profile": "module-installation",
      "gateId": "F-034"
    },
    {
      "id": "E-CMD-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-cmd-014-implement-database-command-disable-module.md",
      "stage": 6,
      "profile": "module-installation",
      "gateId": "F-034"
    },
    {
      "id": "E-DB-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-001-implement-canonical-schema-object-learnings-governed-improvement-proposa.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "E-DB-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-002-implement-canonical-schema-object-reference-sets-versioned-controlled-vo.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-DB-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-003-implement-canonical-schema-object-reference-values-versioned-controlled.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-DB-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-004-implement-canonical-schema-object-ingestion-sources-authorized-source-co.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-DB-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-005-implement-canonical-schema-object-import-batches-idempotent-ingestion-un.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-DB-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-006-implement-canonical-schema-object-import-records-raw-to-canonical-reconc.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-DB-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-007-implement-canonical-schema-object-derived-datasets-versioned-analytical.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "E-DB-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-db-008-implement-canonical-schema-object-dataset-builds-watermark-lineage-and-r.md",
      "stage": 6,
      "profile": "ingestion-analytics",
      "gateId": "F-034"
    },
    {
      "id": "A-DEC-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-dec-007-guard-resolved-decision-7-typed-tenant-tables-own-business-state-the-obj.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "B-DEC-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-dec-017-guard-resolved-decision-17-the-semantic-catalog-is-required.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "G-DEC-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-dec-020-guard-resolved-decision-20-factory-is-a-specialized-module-or-api-peer-n.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "G-DEC-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-dec-021-guard-resolved-decision-21-tenant-isolation-profiles-are-shared-cluster.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-FR-034",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-034-trace-and-prove-fr-034-maintain-an-agent-readable-semantic-schema-column.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-FR-035",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-035-trace-and-prove-fr-035-install-signed-versioned-tenant-modules.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-FR-038",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-038-trace-and-prove-fr-038-import-raw-data-idempotently-with-quarantine-and.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-FR-039",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-039-trace-and-prove-fr-039-build-derived-analytics-without-write-authority-o.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-FR-041",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-041-trace-and-prove-fr-041-store-learnings-as-governed-proposals-never-silen.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-FR-065",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-fr-065-trace-and-prove-fr-065-capability-profile-negotiation.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "B-PRO-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-pro-018-enforce-prohibition-18-agentdb-must-not-silently-apply-learnings-or-sche.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "E-QA-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-qa-001-verify-every-learning-command-follows-the-specified-state-event-matrix-i.md",
      "stage": 6,
      "profile": "learning",
      "gateId": "F-034"
    },
    {
      "id": "F-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-001-enforce-immutable-execution-mode-execution-or-schema-planning-and-exact.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-002-separate-execution-mode-schema-planning-judge-approver-and-migration-exe.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-003-create-schema-change-requests-with-business-need-tenant-module-scope-req.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-004-create-immutable-schema-change-revisions-with-base-versions-checksums-de.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-005-create-ordered-typed-schema-change-operations.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-006-create-schema-validation-runs-and-immutable-findings.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-007-create-schema-migration-runs-with-executor-approved-revision-base-cas-st.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-008-create-scratch-environments-with-isolated-namespace-database-owner-capab.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-009-spike-and-select-tenant-module-migration-runner-and-scratch-isolation-me.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-010-implement-scratch-provision-load-representative-data-statistics-validate.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-011-implement-schema-change-risk-classification-for-classes-1-4.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-012-implement-database-judge-protected-schema-rls-ownership-destructive-data.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-013-implement-semantic-catalog-compatibility-and-object-registration-checks.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-014-implement-operational-impact-estimates-for-locks-scans-runtime-disk-wal.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-015-run-module-representative-data-and-golden-case-tests-in-validation.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-016-implement-revision-rebase-after-schema-catalog-module-drift.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-017-implement-submit-schema-change-and-submit-schema-revision.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-018-implement-record-schema-validation-for-judge-only-authority.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-019-implement-risk-based-approval-policy-and-approve-schema-revision.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-020-revalidate-exact-base-schema-catalog-module-versions-immediately-before.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-021-implement-restricted-executor-allowlist-and-one-approved-revision-scope.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-022-implement-expand-migration-orchestration.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-023-implement-bounded-resumable-backfill-orchestration.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-024-implement-constraint-validation-and-compatibility-observation.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-025-implement-explicitly-authorized-contract-migration.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-026-implement-forward-fix-restore-recovery-recording-rather-than-trusting-a.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-027-refresh-semantic-catalog-and-compare-it-with-physical-schema-after-migra.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-028-run-post-migration-validation-and-record-success-recovery-governance-eve.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-029-add-schema-change-request-revision-validation-approval-routes.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-030-test-runtime-ddl-denial-and-execution-schema-planning-capability-separat.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-031-test-scratch-isolation-and-unsafe-protected-rls-destructive-judge-reject.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-032",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-032-test-immutable-revisions-operations-rebase-on-drift-and-concurrent-revis.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-033",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-033-test-physical-catalog-agreement-and-failed-migration-non-installation.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-034",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-034-run-and-record-the-phase-f-gate.md",
      "stage": 6,
      "profile": "selected-capability",
      "gateId": "F-034"
    },
    {
      "id": "F-035",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-035-verify-baseline-governance-capability-absence.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-CMD-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-cmd-001-implement-database-command-submit-schema-change.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-CMD-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-cmd-002-implement-database-command-submit-schema-revision.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-CMD-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-cmd-003-implement-database-command-record-schema-validation.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-CMD-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-cmd-004-implement-database-command-approve-schema-revision.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-DB-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-db-001-implement-canonical-schema-object-schema-change-requests-business-need-a.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-DB-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-db-002-implement-canonical-schema-object-schema-change-revisions-immutable-prop.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-DB-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-db-003-implement-canonical-schema-object-schema-change-operations-ordered-typed.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-DB-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-db-004-implement-canonical-schema-object-schema-validation-runs-judge-test-resu.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-DB-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-db-005-implement-canonical-schema-object-schema-migration-runs-restricted-execu.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-DB-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-db-006-implement-canonical-schema-object-scratch-environments-isolated-temporar.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "B-DEC-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-dec-016-guard-resolved-decision-16-runtime-ddl-is-prohibited-governed-agent-prop.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "F-DEC-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-dec-026-runtime-ddl-is-prohibited-optional-governed-evolution-uses.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-DEC-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-dec-027-the-baseline-semantic-catalog-is-required-optional-governance-analytics.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-FR-036",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-fr-036-trace-and-prove-fr-036-allow-agent-proposed-schema-changes-through-scrat.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-FR-037",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-fr-037-trace-and-prove-fr-037-prevent-runtime-ddl-on-persistent-production-sche.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "B-PRO-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-pro-011-enforce-prohibition-11-agentdb-must-not-grant-ordinary-agents-direct-pro.md",
      "stage": 2,
      "profile": "baseline",
      "gateId": "B-083"
    },
    {
      "id": "F-PRO-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-pro-027-agentdb-must-not-treat-an-unaccepted-optional-capability-s-aspirational-.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-PRO-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-pro-028-agentdb-must-not-fabricate-migration-history.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-PRO-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-pro-029-agentdb-must-not-silently-apply-learnings-or-schema-changes.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-QA-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-001-verify-runtime-ddl-fails.md",
      "stage": 6,
      "profile": "baseline",
      "gateId": "F-034"
    },
    {
      "id": "F-QA-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-002-verify-execution-mode-grants-cannot-propose-schema-changes-schema-planni.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-QA-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-003-verify-scratch-changes-cannot-reach-production-directly.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-QA-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-004-verify-unsafe-protected-rls-destructive-operations-are-rejected-by-the-j.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-QA-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-005-verify-approved-immutable-revisions-alone-can-be-executed.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-QA-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-006-verify-base-schema-catalog-drift-invalidates-validation-and-approval-bef.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-QA-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-007-verify-concurrent-revisions-serialize-safely.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-QA-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-008-verify-physical-schema-and-semantic-catalog-agree-before-activation.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "F-QA-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-qa-009-verify-a-failed-migration-cannot-report-installed-status.md",
      "stage": 6,
      "profile": "governance",
      "gateId": "F-034"
    },
    {
      "id": "G-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-002-publish-contract-fixtures-for-every-required-error-class-idempotency-beh.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-003-implement-legacy-context-as-immutable-request-metadata-without-using-it.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-004-implement-legacy-case-and-assignedagentids-projections-from-canonical-ca.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-005-implement-legacy-queueitem-status-retry-projection-from-work-current-att.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-006-retain-exact-legacy-kernel-routes-through-canonical-commands-queries.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-007-map-legacy-logical-queue-name-to-authorized-internal-routing.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-008-implement-hosted-ai-org-compatibility-facades-for-auth-shape-translation.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-009-implement-constrained-legacy-check-batch-find-or-create-claim-release-co.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-010-publish-support-horizons-replacements-release-notes-and-deprecation-tele.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-011-refuse-to-advertise-old-non-token-queue-clients-as-safe-for-concurrent-w.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-012-run-legacy-contract-tests-for-camelcase-cases-executions-read-only-batch.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-014-implement-hosted-signed-short-lived-identity-assertion-verification-and.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-015-implement-atomic-source-outbox-lifecycle-synchronization-with-stable-ids.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-016-implement-explicit-higher-revision-hosted-identity-restore.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-017-build-repeatable-legacy-case-backfill-with-default-workspace-provisionin.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-018-map-justified-processed-agents-to-participants-task-assignments.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-019-map-reliable-retry-evidence-to-work-attempt-records-without-inventing-ev.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-020-import-legacy-execution-step-evidence-with-completeness-and-exact-known.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-021-append-one-case-imported-event-per-imported-case-with-source-revision-ch.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-022-implement-source-target-count-natural-key-timestamp-external-id-and-hash.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-023-implement-read-only-shadow-comparison.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-024-implement-ai-org-as-an-execution-provider-adapter-using-canonical-work-a.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-025-map-legacy-schedules-fan-out-items-parents-children-cursors-leases-to-ca.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-026-implement-stop-old-claimant-before-new-dispatch-cutover-ordering.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-027-implement-tenant-resource-family-compare-and-set-writer-cutover.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-028-implement-pre-semantic-cutover-rollback-and-shadow-rebuild.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-029-enforce-post-semantic-cutover-forward-fix-full-agentdb-restore-boundary.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-030-execute-contract-hardening-foundation-backfill-shadow-per-tenant-cutover.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-031-define-the-factory-module-api-mapping-to-generic-agentdb-object-case-tas.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-032",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-032-package-the-cohosted-factory-repository-objective-sprint-run-session-bra.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-033",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-033-implement-the-separate-factory-deployment-through-apis-and-resource-refs.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-034",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-034-verify-both-supported-factory-integration-profiles-against-the-same-cano.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-035",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-035-add-optional-derived-factory-repository-retrieval-and-process-mining-pro.md",
      "stage": 7,
      "profile": "hosted-factory",
      "gateId": "G-072"
    },
    {
      "id": "G-036",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-036-migrate-any-legacy-factory-schema-as-a-source-compatibility-surface-with.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-037",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-037-publish-the-complete-versioned-release-bundle-with-images-migrations-pin.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-038",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-038-add-standalone-hosted-shared-local-single-tenant-and-regulated-dedicated.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-039",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-039-document-and-enforce-that-sqlite-is-only-a-disposable-cache-test-export.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-040",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-040-implement-versioned-classification-retention-profile-lifecycle-commands.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-041",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-041-create-access-requests-and-object-backed-temporary-grants.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-042",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-042-implement-request-approve-issue-use-audit-expire-and-revoke-access-comma.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-043",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-043-implement-optional-direct-sql-principal-mapping-to-security-barrier-view.md",
      "stage": 7,
      "profile": "hosted-direct-sql",
      "gateId": "G-072"
    },
    {
      "id": "G-044",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-044-implement-purpose-classification-object-scope-parity-tests-between-api-a.md",
      "stage": 7,
      "profile": "hosted-direct-sql",
      "gateId": "G-072"
    },
    {
      "id": "G-045",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-045-implement-encryption-in-transit-storage-encryption-envelope-key-recovery.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-046",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-046-define-rpo-rto-retention-integrity-anchor-cadence-and-compliance-profile.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-047",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-047-implement-postgresql-physical-backup-and-point-in-time-recovery-automati.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-048",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-048-align-object-store-versioning-retention-and-encryption-key-recovery-with.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-049",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-049-start-restored-installations-in-recovery-read-only-mode-with-all-dispatc.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-050",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-050-reconcile-in-flight-actions-queue-dispatch-inbox-outbox-object-store-has.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-051",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-051-implement-authorized-recovery-complete-decision-and-controlled-runtime-u.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-052",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-052-implement-independent-retention-schedules-for-events-artifacts-traces-ra.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-053",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-053-benchmark-tenant-case-queue-time-access-paths-command-bounds-and-large-b.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-054",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-054-benchmark-event-audit-partitioning-and-implement-it-only-when-measured-t.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-055",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-055-implement-metrics-traces-for-api-auth-denial-queue-attempts-outbox-inbox.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-056",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-056-add-operational-alerts-and-slos-for-stale-work-long-waits-dead-letters-a.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-057",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-057-run-the-full-tenant-authorization-negative-matrix-including-lifecycle-de.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-058",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-058-run-migration-backfill-fan-out-independent-retry-shadow-divergence-and-s.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-059",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-059-run-backup-restore-dispatch-freeze-action-reconciliation-readiness-and-e.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-060",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-060-execute-a-canary-tenant-cutover-and-observe-the-configured-reconciliatio.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-061",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-061-complete-an-independent-least-privilege-rls-security-definer-secret-clas.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-062",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-062-complete-an-isolated-restore-drill-against-the-canary-release.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-063",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-063-verify-all-48-functional-requirements-with-trace-links-to-tasks-and-auto.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-064",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-064-verify-all-12-nonfunctional-requirements-with-measured-or-tested-evidenc.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-065",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-065-audit-the-21-resolved-decisions-against-schema-code-contracts-deployment.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-066",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-066-audit-all-implementation-spike-results-and-update-canonical-implementati.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-067",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-067-add-automated-architecture-tests-for-every-design-prohibition.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-068",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-068-verify-release-change-control-evidence-for-any-normative-change.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-069",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-070",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-070-run-the-complete-empty-install-upgrade-all-tests-canary-restore-performa.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-071",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-071-benchmark-integrity-anchor-cadence-independently-from-event-partitioning.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-072",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-072-run-and-record-the-phase-g-and-final-release-gate.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-API-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-api-001-implement-http-resource-v1-access-requests.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-CMD-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-cmd-001-implement-database-command-request-access.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-CMD-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-cmd-002-implement-database-command-approve-access.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-CMD-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-cmd-003-implement-database-command-issue-temporary-grant.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-CMD-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-cmd-004-implement-database-command-revoke-temporary-grant.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-DB-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-db-001-implement-canonical-schema-object-access-requests-purpose-bound-requests.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-DB-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-db-002-implement-canonical-schema-object-temporary-grants-approved-expiring-lea.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "B-DEC-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-dec-019-guard-resolved-decision-19-cogit-sdk-openapi-is-the-public-compatibility.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-DEC-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-dec-028-semantic-migration-openapi-sdk-and-test-disagreement-blocks-release.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-DEC-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-dec-029-event-hashes-are-baseline-and-external-platform-tenant-case-run-executio.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-DEC-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-dec-030-tenant-isolation-profiles-are-shared-cluster-and-dedicated-database.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-DEC-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-dec-031-opentelemetry-phoenix-is-not-canonical-truth-and-factory-is-a-specialize.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-FR-042",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-042-trace-and-prove-fr-042-enforce-forced-rls-on-every-shared-tenant-table.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-FR-043",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-043-trace-and-prove-fr-043-derive-request-tenant-principal-from-trusted-auth.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-FR-044",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-044-trace-and-prove-fr-044-enforce-case-object-capability-policy-in-addition.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-FR-045",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-045-trace-and-prove-fr-045-keep-queue-core-migration-and-backup-credentials.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-FR-046",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-046-trace-and-prove-fr-046-preserve-compatible-cogit-sdk-serialization-and-l.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-FR-047",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-047-trace-and-prove-fr-047-support-hosted-standalone-local-and-dedicated-dep.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-FR-048",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-048-trace-and-prove-fr-048-request-approve-issue-expire-and-revoke-temporary.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-FR-062",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-062-synchronize-external-identity-commercial-desired-state-through-monotonic.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-FR-063",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-063-expose-v1-queries-v1-runs-publication-install-deploy-pool-resources-gran.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-FR-064",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-064-keep-the-public-gateway-product-authentication-marketplace-ui-and-billin.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-FR-065",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-fr-065-advertise-one-baseline-capability-profile-and-return-capability-not-inst.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-INV-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "A-NFR-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-001-measure-and-prove-nfr-001-security-least-privilege-fail-closed-authoriza.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "A-NFR-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-002-measure-and-prove-nfr-002-durability-committed-canonical-state-survives.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "C-NFR-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-005-measure-and-prove-nfr-005-scalability-indexes-and-bounded-commands-suppo.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-NFR-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-008-measure-and-prove-nfr-008-privacy-purpose-classification-retention-redac.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-NFR-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-009-measure-and-prove-nfr-009-portability-the-http-sdk-contract-is-language.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-NFR-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-011-measure-and-prove-nfr-011-observability-failures-waits-stale-work-ambigu.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-NFR-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-012-measure-and-prove-nfr-012-recovery-documented-rpo-rto-and-tested-restore.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-NFR-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-013-quota-occupancy-and-budget-races-never-over-admit-across-api-replicas.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-NFR-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-014-canonical-encoding-deterministic-attribution-and-stream-lock-order-idemp.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-NFR-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-015-platform-tenant-case-run-execution-stream-roots-are-externally-anchored-.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-NFR-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-016-supported-tenant-schema-count-catalog-size-migration-fan-out-window-back.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-NFR-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-nfr-017-semantic-specification-migrations-schema-snapshots-openapi-sdk-fixtures-.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "B-PRO-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-pro-016-enforce-prohibition-16-agentdb-must-not-dual-write-canonical-resources-i.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "B-PRO-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-pro-017-enforce-prohibition-17-agentdb-must-not-fabricate-migration-history.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-001",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-001-verify-sdk-camelcase-payloads-round-trip-against-generated-openapi.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-002",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-002-verify-datetimes-additive-fields-status-values-errors-and-idempotency-ar.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-003",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-003-verify-legacy-cogit-clients-retain-documented-basic-case-execution-behav.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-004",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-004-verify-legacy-cases-check-batch-remains-read-only-and-tenant-scoped.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-005",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-005-verify-token-capable-clients-demonstrate-park-heartbeat-and-stale-attemp.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-006",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-006-verify-a-second-tenant-cannot-discover-read-mutate-infer-existence-or-li.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-007",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-007-verify-application-roles-are-non-superuser-non-owner-and-non-bypassrls.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-008",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-008-verify-missing-request-context-fails-closed.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-009",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-009-verify-a-provisioning-suspended-tenant-cannot-claim-or-execute-work.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-010",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-010-verify-tenant-lifecycle-rejects-stale-source-revisions-and-invalid-trans.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-011",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-011-verify-the-active-default-workspace-cannot-be-suspended-retired-deleted.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-012",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-012-verify-caller-supplied-tenant-ids-cannot-change-authenticated-scope.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-013",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-013-verify-organization-workspace-membership-cannot-bypass-case-object-permi.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-014",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-014-verify-revoked-participant-capability-tool-grant-or-attempt-immediately.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-015",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-015-verify-principal-agent-and-agent-version-mismatches-are-rejected-by-tena.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-016",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-016-verify-artifact-classification-and-separation-of-duty-are-negatively-tes.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-017",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-017-verify-an-access-requester-cannot-approve-or-issue-its-own-temporary-gra.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-018",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-018-verify-case-out-of-band-write-is-denied-unless-explicitly-case-scoped-ap.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-019",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-019-verify-direct-sql-sees-only-the-same-purpose-classification-object-scope.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-020",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-020-verify-a-multi-object-event-does-not-leak-hidden-objects-or-payload-fiel.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-021",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-021-verify-backfill-preserves-external-ids-counts-natural-keys-timestamps-an.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-022",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-022-verify-legacy-fan-out-maps-schedule-items-parent-children-cursor-to-the.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-023",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-023-verify-ai-org-and-pg-boss-cannot-create-independent-retries-for-one-non.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-024",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-024-verify-shadow-comparison-finds-deliberate-divergence.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-025",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-025-verify-cutover-has-one-writer.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-026",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-026-verify-backup-restore-reconstructs-db-object-store-references-and-queue.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-027",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-027-verify-restored-dispatch-remains-frozen-until-potentially-in-flight-exte.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-028",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-028-verify-readiness-fails-on-incompatible-migration-or-extension-versions.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-029",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-029-verify-extension-verification-rejects-unmanifested-prohibited-extensions.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-030",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-030-duplicate-publisher-key-stable-key-definitions-are-rejected-before-and.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-031",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-031-platform-tenant-module-type-owners-satisfy-exact-owner-fk-exclusivity-an.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-032",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-032-published-agent-versions-are-immutable-installation-principals-are.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-033",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-033-two-principals-in-one-tenant-cannot-read-infer-cancel-list-events-for-or.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-034",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-034-generic-object-grants-cannot-target-runs-run-grants-still-cannot-bypass-.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-035",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-035-concurrent-usage-window-and-occupancy-requests-admit-exactly-the-allowed.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-036",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-036-query-retry-with-the-same-commitment-returns-the-same-run-grant.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-037",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-037-if-the-submitter-s-run-grant-is-revoked-replay-of-the-accepted-query-key.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-038",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-038-bare-publisherkey-stablekey-selection-resolves-exactly-one-authorized.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-039",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-039-query-acceptance-creates-no-execution-claim-creates-one-fenced-attempt-t.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-040",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-040-run-only-task-only-and-run-plus-task-tests-reject-every-missing-parent.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-041",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-041-a-run-event-cursor-remains-stable-across-multiple-executions-and-process.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-042",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-042-a-model-call-cannot-dispatch-without-sufficient-current-token-cost.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-043",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-043-out-of-order-external-identity-entitlement-and-deployment-revisions-cann.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-044",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-044-production-verification-fails-without-external-platform-tenant-case-run.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-045",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-045-baseline-installations-omit-unaccepted-optional-physical-contracts-and-r.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-046",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-046-generic-capability-temporary-object-grants-reject-run-scope.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-047",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-047-an-approved-run-scoped-access-request-can-create-only-a-bounded-run-acce.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-048",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-048-verify-the-public-gateway-boundary-and-absence-of-duplicate-operational-.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-049",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-049-verify-publication-of-the-supported-tenant-schema-operational-envelope.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-050",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-050-verify-the-proposal-013-process-modeler-end-to-end-query-flow.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    },
    {
      "id": "G-QA-051",
      "path": "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-qa-051-block-release-when-specification-migrations-openapi-sdk-fixtures-and-tes.md",
      "stage": 7,
      "profile": "hosted",
      "gateId": "G-072"
    }
  ]
}
```

## Child evidence and reproduced totals

- [001V-A](./001v-a-phase-a-reconciliation.md)
- [001V-B](./001v-b-phase-b-reconciliation.md)
- [001V-C](./001v-c-phase-c-reconciliation.md)
- [001V-D](./001v-d-phase-d-reconciliation.md)
- [001V-E](./001v-e-phase-e-reconciliation.md)
- [001V-F](./001v-f-phase-f-reconciliation.md)
- [001V-G](./001v-g-phase-g-reconciliation.md)

| Phase | Source | Classified | Rows | Final | Keep | Rewrite | Move | Remove | New | Operation SHA-256                                                  | Assignment SHA-256                                                 |
| ----- | -----: | ---------: | ---: | ----: | ---: | ------: | ---: | -----: | --: | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| A     |    203 |        203 |  203 |   203 |  156 |      47 |    0 |      0 |   0 | `d1cb32e8f1ac6a7aefe6bc2f89e9fc49daede294b3d66281ee4dd2366806cc5a` | `872902670344a00574a7673ef67cf7c810329c02b18c0038fee83b81f0417dfc` |
| B     |    259 |        259 |  259 |   183 |  147 |      36 |   76 |      0 |   0 | `f0521fba94e4e0d2d318b3bae19d390bfc74232b9eeeacd06bc842d01df53960` | `5a24c59dcc66a89ab211d2785c35142f16d577c87ee7c36229bea2d052e56e05` |
| C     |    105 |        105 |  199 |   199 |   89 |      16 |   76 |      0 |  18 | `d1846d5c5483d6bba90e7c77d62923a139b89101cd3f97208e69b4d2bfe527d1` | `17d20dd4ce8a1a868bbed2c88dbb620af80e128d97c4c4490a2f4f9e2b2e58c1` |
| D     |    150 |        150 |  154 |   154 |  141 |       9 |    1 |      0 |   3 | `9482f7bbfecaf00abd351a29cc5a773bd8733c293f417dc90883e5d044f3ad60` | `1d09150cce7627baf0a6950fcf7369422d93a25a349c977735941045806d416d` |
| E     |     91 |         91 |   94 |    93 |   42 |      48 |    1 |      0 |   3 | `9708e1eda3f77ac2d20a308df3ae930a9a5d0d43efddf69cb8037dedd0ea6d57` | `5c14cbe00d819a795f211f3ebadf52859b750c2706ba9a2008ca878dd45ec02f` |
| F     |     62 |         62 |   63 |    63 |    9 |      53 |    0 |      0 |   1 | `097af81ac992b1a7f338bd3dc4bfbc736318bc2239ea8273556a5ecf7b5295b6` | `2a4df2e5890b43cd03134013def60d34f522057cddfa98b6a3a4293f1e4dffe9` |
| G     |    162 |        162 |  162 |   160 |  141 |      19 |    0 |      2 |   0 | `f462460cc467f6c918fa90cf1b36c1ad2428592d7230e7ebd3e8d864556743bc` | `f381beb4a9855ed3b31eea832d34d942d3c742a243f07c1b38456bee70c61820` |

The seven child summaries match policy `agentdb-stage-policy/1.0.0` and policy checksum `f92b90f45c3e58f51ddd8abf7f71d3c22354b25e3fefaa660c13f06387df1e7e`. Their exact operation and assignment schemas, deterministic ordering, recorded totals, ledger checksums, and zero-conflict claims validate. The aggregate covers 1,032 source/classified tickets and 1,134 pre-coalescing evidence rows. Canonical A→G merging coalesces only byte-equivalent cross-phase move records, yielding 1,057 operations.

## Coverage and integrity validation

Dynamic discovery of every non-README Phase A–G ticket found 1,055 final tickets. Each has exactly one non-remove operation and one exact five-field Stage 0–7 assignment; removed IDs have no final assignment. Every source ticket has one primary disposition and every missing ticket has a `new` disposition. Active IDs and paths, policy identities, assignments, and replacement dispositions have zero conflicts.

All cross-phase move pairs have identical source and target evidence. Every removal carries exactly one replacement or explicit no-replacement reason, and replacements resolve to final assignments. Canonical specification 1.1 citations were validated as semantic authority; historical split documents and stale embedded excerpts are not used. Dependency validation found no dangling IDs, self-dependencies, parent/required-leaf composition errors, stage inversions, optional-to-baseline inversions, invalid move targets, gate-membership errors, or aggregate-suite membership gaps. The cross-phase mismatch ledger is empty: every known mismatch has an owner and resolution ticket, and the blocking count is zero.

The eight 001T-owned gates each have exactly one `keep` operation at the seeded path. Their current bytes match their seeded content checksums, and no gate is moved, removed, rewritten, or replaced.

## Required readiness findings

- **A:** Reusable foundation and corrected migration/identity, object-type version, event, and Stage 0/1 gate work are assigned.
- **B:** Stage 2 publication/query/run/admission, attempt-before-execution, Stage 3 hardening, and the Stage 4 case reslice are assigned.
- **C:** Exact command parents, intake/resolution, immutable provenance, stream prerequisites, and the complete coordination gate are assigned.
- **D:** Event streams, completion registry, action command parents, fenced artifact upload leases, and complete Stage 5/release gates are assigned.
- **E:** Mandatory baseline catalog/evaluation and optional modules, ingestion, analytics, and learning are separated and assigned; profile details remain deferred to 001W.
- **F:** Optional governed evolution and mandatory baseline runtime DDL plus the `capability_not_installed` negative path are assigned; profile details remain deferred to 001W.
- **G:** Release aggregation, the operational envelope, one-writer migration/cutover, and the public product/auth/billing boundary are assigned.

## Execution and handoffs

Validated execution waves are `{001V-A, 001V-B, 001V-E, 001V-F, 001V-G} → {001V-C} → {001V-D}`; target children consumed the checksummed source move ledgers. The merged ledger checksum is `e6488e0075ed2fb4992528ec699ac96cb705fa95de153463722676b8e257ccea`. It is handed off to 001W, 001C, 001D, and 001X in their declared dependency sequence. This evidence does not make downstream tickets ready early: 001C remains subject to the README-defined 001A/001W sequence. README, counts, registries, gate lists, overview tables, and the 001X final stage map remain unchanged and 001X-owned.
