# 001V-F Phase F reconciliation evidence

```json
{
  "phase": "F",
  "sourceTicketCount": 62,
  "classifiedSourceTicketCount": 62,
  "evidenceRowCount": 63,
  "policyVersion": "agentdb-stage-policy/1.0.0",
  "policySha256": "f92b90f45c3e58f51ddd8abf7f71d3c22354b25e3fefaa660c13f06387df1e7e",
  "operationCount": 63,
  "dispositionCounts": {
    "keep": 9,
    "rewrite": 53,
    "move": 0,
    "remove": 0,
    "new": 1
  },
  "unassignedOperationCount": 0,
  "operationConflictCount": 0,
  "operationLedgerSha256": "097af81ac992b1a7f338bd3dc4bfbc736318bc2239ea8273556a5ecf7b5295b6",
  "finalTicketCount": 63,
  "stageAssignmentCount": 63,
  "unassignedStageAssignmentCount": 0,
  "stageAssignmentConflictCount": 0,
  "stageAssignmentLedgerSha256": "2a4df2e5890b43cd03134013def60d34f522057cddfa98b6a3a4293f1e4dffe9",
  "unassignedBlockingMismatchCount": 0,
  "operations": [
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
    }
  ],
  "stageAssignments": [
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
    }
  ]
}
```

## Authoritative reconciliation matrix

| Ticket    | Operation | Stage/profile/gate              | Canonical authority                                                                                | Dependency/gate result                                                              | Predecessor and handoff                                                                                                                          |
| --------- | --------- | ------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| F-001     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-002     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-003     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-004     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-005     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-006     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-007     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-008     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-009     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-010     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-011     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-012     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-013     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-014     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-015     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-016     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-017     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-018     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-019     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-020     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-021     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-022     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-023     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-024     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-025     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-026     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-027     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-028     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-029     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-030     | rewrite   | 6 / baseline / F-034            | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | No optional-to-baseline blocking edge                                               | no owned-output change required                                                                                                                  |
| F-031     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-032     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-033     | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-034     | keep      | 6 / selected-capability / F-034 | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Immutable gate; membership deferred to 001D                                         | 001T byte-identical keep (SHA-256 `54c646821685ca9b86049930f89736bc9e6077431cf9dc7ac3757bc264d53e02`); 001W profile and 001D membership handoffs |
| F-035     | new       | 6 / baseline / F-034            | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate + baseline catalog; governance tables absent                           | 001W absence semantics; 001D mandatory-negative membership                                                                                       |
| F-CMD-001 | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-CMD-002 | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-CMD-003 | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-CMD-004 | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-DB-001  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-DB-002  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-DB-003  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-DB-004  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-DB-005  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-DB-006  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| B-DEC-016 | rewrite   | 2 / baseline / B-083            | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | No optional-to-baseline blocking edge                                               | 001U disposition consumed; no owned-output change required                                                                                       |
| F-DEC-026 | keep      | 6 / baseline / F-034            | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | No optional-to-baseline blocking edge                                               | 001U disposition consumed; no owned-output change required                                                                                       |
| F-DEC-027 | keep      | 6 / baseline / F-034            | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | No optional-to-baseline blocking edge                                               | 001U disposition consumed; no owned-output change required                                                                                       |
| F-FR-036  | keep      | 6 / baseline / F-034            | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | No optional-to-baseline blocking edge                                               | 001U disposition consumed; no owned-output change required                                                                                       |
| F-FR-037  | keep      | 6 / baseline / F-034            | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | No optional-to-baseline blocking edge                                               | 001U disposition consumed; no owned-output change required                                                                                       |
| B-PRO-011 | rewrite   | 2 / baseline / B-083            | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | No optional-to-baseline blocking edge                                               | 001U disposition consumed; no owned-output change required                                                                                       |
| F-PRO-027 | keep      | 6 / baseline / F-034            | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | No optional-to-baseline blocking edge                                               | 001U disposition consumed; no owned-output change required                                                                                       |
| F-PRO-028 | keep      | 6 / baseline / F-034            | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | No optional-to-baseline blocking edge                                               | 001U disposition consumed; no owned-output change required                                                                                       |
| F-PRO-029 | keep      | 6 / baseline / F-034            | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | No optional-to-baseline blocking edge                                               | 001U disposition consumed; no owned-output change required                                                                                       |
| F-QA-001  | keep      | 6 / baseline / F-034            | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | No optional-to-baseline blocking edge                                               | no owned-output change required                                                                                                                  |
| F-QA-002  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-QA-003  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-QA-004  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-QA-005  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-QA-006  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-QA-007  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-QA-008  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |
| F-QA-009  | rewrite   | 6 / governance / F-034          | Specification 1.1 §§18.6, 18.8, 20.10, 23.10, 33.8, §34 Stage 6, and decisions 26–27 as applicable | Stage 5 gate, baseline catalog, then 001W acceptance; no baseline physical contract | 001W profile refinement handoff                                                                                                                  |

## Conclusions

- Baseline migrations omit governance tables, commands, and routes. Every governance assignment requires the `001W`-supplied accepted profile after `D-064` and the accepted baseline catalog.
- `F-030` covers runtime-DDL denial and execution/schema-planning separation without Phase E learning-command verification.
- New mandatory baseline `F-035` proves DDL denial and `capability_not_installed` for every governed command and route while governance relations are absent.
- `F-034` is byte-identical. `001W` owns profile semantics and Phase 0 `001D` owns positive and mandatory-negative membership.
- Final `001U` FR/DEC/PRO identities and assignments are consumed without editing predecessor evidence. There are no moves, removals, conflicts, unassigned mismatches, or optional-to-baseline blocking dependencies.
