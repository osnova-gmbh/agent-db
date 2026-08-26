# 001V-E Phase E reconciliation evidence

```json
{
  "phase": "E",
  "sourceTicketCount": 91,
  "classifiedSourceTicketCount": 91,
  "evidenceRowCount": 94,
  "policyVersion": "agentdb-stage-policy/1.0.0",
  "policySha256": "f92b90f45c3e58f51ddd8abf7f71d3c22354b25e3fefaa660c13f06387df1e7e",
  "operationCount": 94,
  "dispositionCounts": {
    "keep": 42,
    "rewrite": 48,
    "move": 1,
    "remove": 0,
    "new": 3
  },
  "unassignedOperationCount": 0,
  "operationConflictCount": 0,
  "operationLedgerSha256": "9708e1eda3f77ac2d20a308df3ae930a9a5d0d43efddf69cb8037dedd0ea6d57",
  "finalTicketCount": 93,
  "stageAssignmentCount": 93,
  "unassignedStageAssignmentCount": 0,
  "stageAssignmentConflictCount": 0,
  "stageAssignmentLedgerSha256": "5c14cbe00d819a795f211f3ebadf52859b750c2706ba9a2008ca878dd45ec02f",
  "unassignedBlockingMismatchCount": 0,
  "operations": [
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
    }
  ],
  "stageAssignments": [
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
    }
  ]
}
```

## Reconciliation matrix

| Ticket    | Operation | Final profile       | Stage / gate | Predecessor and handoff                          |
| --------- | --------- | ------------------- | ------------ | ------------------------------------------------ |
| F-FR-040  | move      | baseline            | 6 / F-034    | 001U trace disposition; target written by 001V-D |
| E-001     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-002     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-003     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-004     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-005     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-006     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-007     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-008     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-009     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-010     | rewrite   | module-installation | 6 / F-034    | 001W profile-semantics handoff                   |
| E-011     | rewrite   | module-installation | 6 / F-034    | 001W profile-semantics handoff                   |
| E-012     | rewrite   | module-installation | 6 / F-034    | 001W profile-semantics handoff                   |
| E-013     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-014     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-015     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-016     | rewrite   | reference-modules   | 6 / F-034    | 001W profile-semantics handoff                   |
| E-017     | rewrite   | reference-modules   | 6 / F-034    | 001W profile-semantics handoff                   |
| E-018     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-019     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-020     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-021     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-022     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-023     | rewrite   | reference-modules   | 6 / F-034    | 001W profile-semantics handoff                   |
| E-024     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-025     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-026     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-027     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-028     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-029     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-030     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-031     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-032     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-033     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-034     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-035     | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-036     | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-037     | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-038     | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-039     | rewrite   | baseline            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-040     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-041     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-042     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-043     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-044     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-045     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-046     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-047     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-048     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-049     | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-050     | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-051     | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-052     | new       | baseline            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-053     | new       | baseline            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-API-001 | rewrite   | baseline            | 5 / D-064    | 001W profile-semantics handoff                   |
| E-API-002 | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-API-003 | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-API-004 | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-API-005 | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-API-006 | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-CMD-001 | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-002 | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-003 | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-004 | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-005 | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-006 | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-007 | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-008 | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-009 | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-010 | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-011 | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-012 | rewrite   | module-installation | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-013 | rewrite   | module-installation | 6 / F-034    | 001W profile-semantics handoff                   |
| E-CMD-014 | rewrite   | module-installation | 6 / F-034    | 001W profile-semantics handoff                   |
| E-DB-001  | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |
| E-DB-002  | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-DB-003  | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-DB-004  | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-DB-005  | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-DB-006  | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-DB-007  | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| E-DB-008  | rewrite   | ingestion-analytics | 6 / F-034    | 001W profile-semantics handoff                   |
| A-DEC-007 | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| B-DEC-017 | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| G-DEC-020 | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| G-DEC-021 | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| F-FR-034  | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| F-FR-035  | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| F-FR-038  | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| F-FR-039  | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| F-FR-041  | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-FR-065  | new       | baseline            | 6 / F-034    | 001W profile-semantics handoff                   |
| B-PRO-018 | keep      | baseline            | 6 / F-034    | 001T seed retained                               |
| E-QA-001  | rewrite   | learning            | 6 / F-034    | 001W profile-semantics handoff                   |

## Validation notes

- All 91 non-README source tickets have one classified operation; all 93 final tickets have one assignment.
- E-051 is a byte-identical keep. Its existing baseline-negative semantics record the signed baseline, optional-family absence, and `capability_not_installed` evidence handed to 001W and final membership authority 001D.
- The E-FR-040 move preserves its identity and mandatory evaluation meaning. This child records only the source disposition; 001V-D writes the Phase D target.
- Baseline catalog, reference-data, and evaluation tickets do not block on optional physical contracts. Optional positive work is assigned to a concrete 001T profile while final flags, acceptance, and absence semantics remain with 001W.
- Removed-ticket replacement validation is vacuously satisfied because this ledger contains no remove operation.
