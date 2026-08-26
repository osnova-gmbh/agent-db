# 001V-D Phase D reconciliation evidence

```json
{
  "phase": "D",
  "sourceTicketCount": 150,
  "classifiedSourceTicketCount": 150,
  "evidenceRowCount": 154,
  "policyVersion": "agentdb-stage-policy/1.0.0",
  "policySha256": "f92b90f45c3e58f51ddd8abf7f71d3c22354b25e3fefaa660c13f06387df1e7e",
  "operationCount": 154,
  "dispositionCounts": { "keep": 141, "rewrite": 9, "move": 1, "remove": 0, "new": 3 },
  "unassignedOperationCount": 0,
  "operationConflictCount": 0,
  "operationLedgerSha256": "9482f7bbfecaf00abd351a29cc5a773bd8733c293f417dc90883e5d044f3ad60",
  "finalTicketCount": 154,
  "stageAssignmentCount": 154,
  "unassignedStageAssignmentCount": 0,
  "stageAssignmentConflictCount": 0,
  "stageAssignmentLedgerSha256": "1d09150cce7627baf0a6950fcf7369422d93a25a349c977735941045806d416d",
  "unassignedBlockingMismatchCount": 0,
  "operations": [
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
    }
  ],
  "stageAssignments": [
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
    }
  ]
}
```

## Authoritative reconciliation matrix

| Ticket    | Operation | Stage assignment     | Result and predecessor                            | Final path                                                                                                                                                  |
| --------- | --------- | -------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-001     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-001-spike-and-select-standalone-object-storage-plus-envelope-encryption-impl.md          |
| D-002     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-002-implement-an-object-store-adapter-with-tenant-purpose-classification-awa.md          |
| D-003     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-003-create-object-backed-artifacts-with-immutable-versions-size-uri-hash-sig.md          |
| D-004     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-004-create-artifact-links-to-all-canonical-target-types.md                               |
| D-005     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-005-implement-bounded-artifact-upload-finalize-download-commands.md                      |
| D-006     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-006-implement-legal-hold-and-retention-overlays-without-rewriting-hashed-eve.md          |
| D-007     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-007-add-artifact-object-store-version-hash-reconciliation.md                             |
| D-008     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-008-create-versioned-context-items-with-authority-class-artifact-reference-h.md          |
| D-009     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-009-create-typed-context-links-to-objects-cases-tasks-artifacts-principals-p.md          |
| D-010     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-010-create-stable-context-policies-and-immutable-context-policy-versions.md              |
| D-011     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-011-create-context-policy-bindings-with-exact-scope-rank-priority-validity-p.md          |
| D-012     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-012-implement-primary-binding-resolution-in-the-canonical-thirteen-rank-orde.md          |
| D-013     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-013-implement-mandatory-overlay-composition.md                                           |
| D-014     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-014-create-immutable-context-manifests-and-ordered-context-manifest-items.md             |
| D-015     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-015-implement-create-context-manifest-with-authorization-selection-ranking-b.md          |
| D-016     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-016-implement-live-reference-reauthorization-before-compilation-and-trust-bo.md          |
| D-017     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-017-create-immutable-compiled-context-snapshots-with-rendered-artifact-hash.md           |
| D-018     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-018-implement-record-compiled-context.md                                                 |
| D-019     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-019-implement-canonical-context-precedence-for-current-mode.md                           |
| D-020     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-020-implement-historical-and-hybrid-context-modes-with-explicit-labels.md                |
| D-021     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-021-add-module-historical-strategy-registration-and-historical-version-unava.md          |
| D-022     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-022-add-v1-context-items-manifest-compiled-snapshot-and-authorized-context-a.md          |
| D-023     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-023-create-object-backed-actions-with-subject-scope-risk-intent-lifecycle-cu.md          |
| D-024     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-024-create-immutable-one-per-action-action-intents.md                                    |
| D-025     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-025-enforce-provider-account-operation-idempotency-effect-uniqueness-across.md           |
| D-026     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-026-create-one-action-provider-operations-row-per-action-with-stable-preallo.md          |
| D-027     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-027-create-fenced-action-attempts-for-dispatch-and-reconciliation.md                     |
| D-028     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-028-implement-prepare-action-with-capability-risk-policy-state-input-intent.md           |
| D-029     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-029-implement-approval-rejection-with-separation-of-duty-and-expiry.md                   |
| D-030     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-030-implement-begin-action-attempt-with-full-revalidation-fenced-token-curre.md          |
| D-031     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-031-implement-provider-dispatch-through-exact-tool-account-binding-and-artif.md          |
| D-032     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-032-implement-record-action-result-for-success-and-proved-failure.md                     |
| D-033     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-033-implement-mark-action-unknown-after-possible-dispatch.md                             |
| D-034     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-034-implement-begin-action-reconciliation-with-its-own-fenced-attempt.md                 |
| D-035     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-035-implement-reconcile-action-for-applied-success-applied-failure-not-appli.md          |
| D-036     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-036-implement-retry-after-proved-not-applied-using-a-new-attempt-and-the-sam.md          |
| D-037     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-037-implement-signed-provider-callback-ingestion-through-inbox-and-unique-pr.md          |
| D-038     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-038-implement-deterministic-callback-versus-reconciliation-precedence.md                 |
| D-039     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-039-implement-cancel-action-for-pre-dispatch-states-only.md                              |
| D-040     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-040-implement-prepare-compensation-as-a-separately-authorized-new-action.md              |
| D-041     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-041-implement-compensation-supersession-and-original-action-projection-trans.md          |
| D-042     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-042-add-v1-actions-prepare-approve-reject-attempt-result-unknown-reconcile-c.md          |
| D-043     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-043-implement-opaque-credential-account-handles-and-secret-manager-integrati.md          |
| D-044     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-044-create-object-backed-evaluations-with-exact-target-version-evaluator-cri.md          |
| D-045     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-045-implement-record-evaluation-at-component-task-workflow-and-complete-case.md          |
| D-046     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-046-define-the-golden-case-dataset-format-for-state-inputs-documents-tasks-d.md          |
| D-047     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-047-select-and-record-the-first-production-domain-module-then-seed-its-golde.md          |
| D-048     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-048-create-integrity-anchors-with-scope-range-encoding-root-signer-key-signa.md          |
| D-049     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-049-implement-periodic-case-execution-and-tenant-audit-stream-anchoring.md               |
| D-050     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-050-implement-stream-hash-anchor-verification-commands.md                                |
| D-051     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-051-implement-bounded-audited-retention-deletion-with-legal-hold-checks-tomb.md          |
| D-052     | rewrite   | 5 / baseline / D-064 | Canonical 1.1 dependency/gate rewrite             | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-052-test-immutable-event-attribution-relationship-mutation-denial-and-correc.md          |
| D-053     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-053-test-concurrent-case-execution-ordering-canonical-encoding-multi-stream.md           |
| D-054     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-054-test-trace-retrieval-for-exact-agent-model-tool-policy-context-evidence.md           |
| D-055     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-055-test-every-action-safety-scenario-intent-first-duplicate-effect-approval.md          |
| D-056     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-056-test-context-access-classification-precedence-budget-binding-conflict-ov.md          |
| D-057     | rewrite   | 5 / baseline / D-064 | Canonical 1.1 dependency/gate rewrite             | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-057-test-complete-case-evaluation-using-the-golden-case-including-required-e.md          |
| D-058     | rewrite   | 5 / baseline / D-064 | Canonical 1.1 dependency/gate rewrite             | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-058-implement-authorized-historical-queries-by-event-sequence-or-time-withou.md          |
| D-059     | rewrite   | 5 / baseline / D-064 | Canonical 1.1 dependency/gate rewrite             | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-059-implement-a-versioned-deterministic-case-projection-reducer-that-writes.md           |
| D-060     | rewrite   | 5 / baseline / D-064 | Canonical 1.1 dependency/gate rewrite             | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-060-implement-controlled-candidate-versus-live-comparison-and-coordinator-on.md          |
| D-061     | rewrite   | 5 / baseline / D-064 | Canonical 1.1 dependency/gate rewrite             | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-061-implement-decision-replay-against-recorded-inputs-as-a-new-experiment-ev.md          |
| D-062     | rewrite   | 5 / baseline / D-064 | Canonical 1.1 dependency/gate rewrite             | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-062-test-historical-query-projection-rebuild-decision-replay-and-execution-r.md          |
| D-063     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-063-register-action-artifact-evaluation-evidence-and-context-completion-canc.md          |
| D-064     | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-064-run-and-record-the-phase-d-gate.md                                                   |
| D-065     | new       | 5 / baseline / D-064 | Canonical 1.1 missing mandatory work              | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-065-implement-fenced-artifact-upload-leases.md                                           |
| D-066     | new       | 5 / baseline / D-064 | Canonical 1.1 missing mandatory work              | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-066-test-artifact-upload-lease-races-run-grants-and-event-lock-order.md                  |
| D-067     | new       | 5 / baseline / D-064 | Canonical 1.1 missing mandatory work              | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-067-fence-action-mutations-through-command-attempt-and-reconciliation-parents.md         |
| D-API-001 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-api-001-implement-http-resource-v1-context-items.md                                      |
| D-API-002 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-api-002-implement-http-resource-v1-artifacts.md                                          |
| D-API-003 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-api-003-implement-http-resource-v1-actions.md                                            |
| D-CMD-001 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-001-implement-database-command-create-context-manifest.md                            |
| D-CMD-002 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-002-implement-database-command-record-compiled-context.md                            |
| D-CMD-003 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-003-implement-database-command-prepare-action.md                                     |
| D-CMD-004 | rewrite   | 5 / baseline / D-064 | Canonical 1.1 dependency/gate rewrite             | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-004-implement-database-command-approve-action.md                                     |
| D-CMD-005 | rewrite   | 5 / baseline / D-064 | Canonical 1.1 dependency/gate rewrite             | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-005-implement-database-command-reject-action.md                                      |
| D-CMD-006 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-006-implement-database-command-begin-action-attempt.md                               |
| D-CMD-007 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-007-implement-database-command-record-action-result.md                               |
| D-CMD-008 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-008-implement-database-command-mark-action-unknown.md                                |
| D-CMD-009 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-009-implement-database-command-begin-action-reconciliation.md                        |
| D-CMD-010 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-010-implement-database-command-reconcile-action.md                                   |
| D-CMD-011 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-011-implement-database-command-cancel-action.md                                      |
| D-CMD-012 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-012-implement-database-command-prepare-compensation.md                               |
| D-CMD-013 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-cmd-013-implement-database-command-record-evaluation.md                                  |
| D-DB-001  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-001-implement-canonical-schema-object-integrity-anchors-external-hash-chain.md        |
| D-DB-002  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-002-implement-canonical-schema-object-context-items-durable-versioned-contex.md       |
| D-DB-003  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-003-implement-canonical-schema-object-context-links-typed-context-relationsh.md       |
| D-DB-004  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-004-implement-canonical-schema-object-context-policies-versioned-selection-r.md       |
| D-DB-005  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-005-implement-canonical-schema-object-context-policy-versions-versioned-sele.md       |
| D-DB-006  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-006-implement-canonical-schema-object-context-policy-bindings-scoped-primary.md       |
| D-DB-007  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-007-implement-canonical-schema-object-context-manifests-immutable-authorized.md       |
| D-DB-008  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-008-implement-canonical-schema-object-context-manifest-items-ordered-exact-i.md       |
| D-DB-009  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-009-implement-canonical-schema-object-compiled-context-snapshots-exact-rende.md       |
| D-DB-010  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-010-implement-canonical-schema-object-artifacts-immutable-external-content-m.md       |
| D-DB-011  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-011-implement-canonical-schema-object-artifact-links-evidence-relationships.md        |
| D-DB-012  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-012-implement-canonical-schema-object-evaluations-versioned-evidence-based-a.md       |
| D-DB-013  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-013-implement-canonical-schema-object-actions-external-effect-identity-and-c.md       |
| D-DB-014  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-014-implement-canonical-schema-object-action-intents-immutable-provider-tool.md       |
| D-DB-015  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-015-implement-canonical-schema-object-action-provider-operations-stable-exte.md       |
| D-DB-016  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-db-016-implement-canonical-schema-object-action-attempts-provider-dispatch-reco.md       |
| B-DEC-013 | keep      | 2 / baseline / B-083 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-dec-013-guard-resolved-decision-13-external-actions-use-intent-unknown-reconcili.md      |
| B-DEC-014 | keep      | 2 / baseline / B-083 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-dec-014-guard-resolved-decision-14-preferences-are-soft-context-policies-invaria.md      |
| B-DEC-018 | keep      | 2 / baseline / B-083 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-dec-018-guard-resolved-decision-18-opentelemetry-phoenix-is-not-canonical-truth.md       |
| A-FR-010  | keep      | 1 / baseline / A-106 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-010-trace-and-prove-fr-010-append-an-immutable-event-with-actor-time-schema.md        |
| A-FR-011  | keep      | 1 / baseline / A-106 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-011-trace-and-prove-fr-011-attribute-one-event-to-multiple-objects.md                 |
| A-FR-012  | keep      | 1 / baseline / A-106 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-012-trace-and-prove-fr-012-allocate-authoritative-per-case-and-per-execution.md       |
| A-FR-013  | keep      | 1 / baseline / A-106 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-013-trace-and-prove-fr-013-preserve-immutable-model-tool-action-context-evid.md       |
| A-FR-014  | keep      | 1 / baseline / A-106 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-014-trace-and-prove-fr-014-correct-historical-facts-only-through-superseding.md       |
| A-FR-015  | keep      | 1 / baseline / A-106 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-015-trace-and-prove-fr-015-verify-anchored-stream-integrity.md                        |
| C-FR-023  | keep      | 4 / baseline / C-048 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-023-trace-and-prove-fr-023-store-provenance-aware-context-items-and-links.md          |
| C-FR-024  | keep      | 4 / baseline / C-048 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-024-trace-and-prove-fr-024-compile-an-authorized-budgeted-immutable-context.md        |
| C-FR-025  | keep      | 4 / baseline / C-048 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-025-trace-and-prove-fr-025-record-the-exact-rendered-input-and-hash.md                |
| C-FR-027  | keep      | 4 / baseline / C-048 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-027-trace-and-prove-fr-027-enforce-classification-and-case-object-access-dur.md       |
| D-FR-031  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-031-trace-and-prove-fr-031-persist-external-action-intent-before-provider-di.md       |
| D-FR-032  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-032-trace-and-prove-fr-032-represent-unknown-reconciliation-and-compensation.md       |
| D-FR-033  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-033-trace-and-prove-fr-033-keep-secrets-outside-ordinary-database-strings-an.md       |
| F-FR-040  | move      | 6 / baseline / F-034 | 001V-E byte-equivalent move                       | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-fr-040-trace-and-prove-fr-040-evaluate-complete-cases-and-preserve-versioned-evidence.md |
| B-NFR-003 | keep      | 2 / baseline / B-083 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-nfr-003-measure-and-prove-nfr-003-integrity-constraints-hashes-idempotency-fenci.md      |
| D-NFR-006 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-nfr-006-measure-and-prove-nfr-006-reproducibility-agent-model-tool-policy-schema.md      |
| F-NFR-007 | keep      | 6 / baseline / F-034 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-nfr-007-measure-and-prove-nfr-007-explainability-accepted-outcomes-can-be-traced.md      |
| B-PRO-014 | keep      | 2 / baseline / B-083 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-014-enforce-prohibition-14-agentdb-must-not-expose-provider-secrets-in-datab.md      |
| B-PRO-015 | keep      | 2 / baseline / B-083 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-015-enforce-prohibition-15-agentdb-must-not-treat-telemetry-or-vendor-queue.md       |
| D-PRO-024 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-024-agentdb-must-not-expose-provider-secrets-in-database-strings-or-traces.md        |
| D-PRO-025 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-025-agentdb-must-not-treat-telemetry-or-vendor-queue-tables-as-canonical-his.md      |
| D-PRO-026 | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-pro-026-agentdb-must-not-dual-write-canonical-resources-independently.md                 |
| D-QA-001  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-001-verify-attempts-to-update-delete-immutable-records-fail-under-every-runt.md       |
| D-QA-002  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-002-verify-attempts-to-mutate-event-attribution-or-relationship-assertions-f.md       |
| D-QA-003  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-003-verify-removing-a-correction-assertion-or-attribution-head-mismatch-is-d.md       |
| D-QA-004  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-004-verify-multi-object-event-attribution-is-queryable.md                             |
| D-QA-005  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-005-verify-per-case-and-per-execution-ordering-survives-concurrent-writers-a.md       |
| D-QA-006  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-006-verify-one-event-cannot-occupy-two-positions-in-the-same-stream-attribut.md       |
| D-QA-007  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-007-verify-corrections-append-rather-than-mutate.md                                   |
| D-QA-008  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-008-verify-stream-hash-verification-detects-mutation-when-checked-against-a.md        |
| D-QA-009  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-009-verify-trace-retrieval-identifies-exact-agent-model-tool-policy-context.md        |
| D-QA-010  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-010-verify-no-provider-call-occurs-before-committed-intent.md                         |
| D-QA-011  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-011-verify-two-principals-cannot-prepare-the-same-provider-account-operation.md       |
| D-QA-012  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-012-verify-approval-and-separation-of-duty-block-dispatch.md                          |
| D-QA-013  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-013-verify-timeout-after-possible-dispatch-becomes-unknown.md                         |
| D-QA-014  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-014-verify-non-idempotent-retry-is-blocked-until-reconciliation.md                    |
| D-QA-015  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-015-verify-a-not-applied-reconciliation-may-authorize-one-new-fenced-attempt.md       |
| D-QA-016  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-016-verify-a-stale-action-attempt-token-cannot-record-provider-result-or-rec.md       |
| D-QA-017  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-017-verify-provider-operation-intent-action-and-attempt-action-mismatches-ar.md       |
| D-QA-018  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-018-verify-provider-callbacks-resolve-exactly-one-uniquely-constrained-provi.md       |
| D-QA-019  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-019-verify-a-delayed-provider-callback-racing-a-current-reconciliation-attem.md       |
| D-QA-020  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-020-verify-case-cancellation-never-labels-a-possibly-dispatched-effect-cance.md       |
| D-QA-021  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-021-verify-expired-human-approval-never-transitions-an-action-case-as-approv.md       |
| D-QA-022  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-022-verify-compensation-is-a-new-authorized-action-with-its-own-evidence.md           |
| D-QA-023  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-023-verify-at-most-one-nonterminal-compensation-targets-an-original-action-a.md       |
| D-QA-024  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-024-verify-context-selection-respects-access-classification-precedence-and-b.md       |
| D-QA-025  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-025-verify-equal-ranked-conflicting-primary-context-bindings-fail-closed-man.md       |
| D-QA-026  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-026-verify-manifest-item-versions-and-compiled-input-hash-are-reproducible.md         |
| D-QA-027  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-027-verify-historical-and-current-context-are-visibly-distinct.md                     |
| D-QA-028  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-028-verify-historical-compilation-pins-exact-resource-versions-and-fails-whe.md       |
| D-QA-029  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-029-verify-summary-hypothesis-cannot-overwrite-canonical-state.md                     |
| D-QA-030  | keep      | 5 / baseline / D-064 | Canonical 1.1 and predecessor assignment retained | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-qa-030-verify-large-data-is-passed-by-authorized-reference-not-bulk-prompt-embe.md       |

## Immutable gate verification and 001D membership handoff

`D-064` remains byte-identical to the 001T SHA-256 `17506b48b70954f5710f1d85ceff8f6f049c4ea25115c17ad4baea1aab16124a` and has exactly one `keep` operation. 001D must materialize this exact required member set (135 mandatory Stage 5 baseline leaves; gate ticket excluded):

- `D-001`
- `D-002`
- `D-003`
- `D-004`
- `D-005`
- `D-006`
- `D-007`
- `D-008`
- `D-009`
- `D-010`
- `D-011`
- `D-012`
- `D-013`
- `D-014`
- `D-015`
- `D-016`
- `D-017`
- `D-018`
- `D-019`
- `D-020`
- `D-021`
- `D-022`
- `D-023`
- `D-024`
- `D-025`
- `D-026`
- `D-027`
- `D-028`
- `D-029`
- `D-030`
- `D-031`
- `D-032`
- `D-033`
- `D-034`
- `D-035`
- `D-036`
- `D-037`
- `D-038`
- `D-039`
- `D-040`
- `D-041`
- `D-042`
- `D-043`
- `D-044`
- `D-045`
- `D-046`
- `D-047`
- `D-048`
- `D-049`
- `D-050`
- `D-051`
- `D-052`
- `D-053`
- `D-054`
- `D-055`
- `D-056`
- `D-057`
- `D-058`
- `D-059`
- `D-060`
- `D-061`
- `D-062`
- `D-063`
- `D-065`
- `D-066`
- `D-067`
- `D-API-001`
- `D-API-002`
- `D-API-003`
- `D-CMD-001`
- `D-CMD-002`
- `D-CMD-003`
- `D-CMD-004`
- `D-CMD-005`
- `D-CMD-006`
- `D-CMD-007`
- `D-CMD-008`
- `D-CMD-009`
- `D-CMD-010`
- `D-CMD-011`
- `D-CMD-012`
- `D-CMD-013`
- `D-DB-001`
- `D-DB-002`
- `D-DB-003`
- `D-DB-004`
- `D-DB-005`
- `D-DB-006`
- `D-DB-007`
- `D-DB-008`
- `D-DB-009`
- `D-DB-010`
- `D-DB-011`
- `D-DB-012`
- `D-DB-013`
- `D-DB-014`
- `D-DB-015`
- `D-DB-016`
- `D-FR-031`
- `D-FR-032`
- `D-FR-033`
- `D-NFR-006`
- `D-PRO-024`
- `D-PRO-025`
- `D-PRO-026`
- `D-QA-001`
- `D-QA-002`
- `D-QA-003`
- `D-QA-004`
- `D-QA-005`
- `D-QA-006`
- `D-QA-007`
- `D-QA-008`
- `D-QA-009`
- `D-QA-010`
- `D-QA-011`
- `D-QA-012`
- `D-QA-013`
- `D-QA-014`
- `D-QA-015`
- `D-QA-016`
- `D-QA-017`
- `D-QA-018`
- `D-QA-019`
- `D-QA-020`
- `D-QA-021`
- `D-QA-022`
- `D-QA-023`
- `D-QA-024`
- `D-QA-025`
- `D-QA-026`
- `D-QA-027`
- `D-QA-028`
- `D-QA-029`
- `D-QA-030`

This set includes `D-058`–`D-062`, every other mandatory Stage 5 acceptance leaf, and the new lease, concurrency, and action-mutation leaves. D-064 itself was not changed.

## Predecessor and move evidence

- 001S supplies the unified append implementation, `event_stream_heads`, and `run_event_stream` required by `D-052` and `D-066`.
- 001V-C retains `C-041` at Stage 3 and hands its action-mutation split to `D-067`, with command, attempt, approval, provider-operation, and reconciliation parents.
- The `F-FR-040` operation above is byte-equivalent to 001V-E: the same ID, source/target paths, policy, stage, profile, gate, rationale, field order, and sourcePath.

All counts reconcile; both ledgers are sorted and checksummed; every unassigned, conflict, and blocking-mismatch counter is zero.
