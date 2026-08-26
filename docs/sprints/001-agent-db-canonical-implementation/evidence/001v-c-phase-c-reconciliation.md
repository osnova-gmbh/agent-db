# 001V-C Phase C reconciliation evidence

```json
{
  "phase": "C",
  "sourceTicketCount": 105,
  "classifiedSourceTicketCount": 105,
  "evidenceRowCount": 199,
  "policyVersion": "agentdb-stage-policy/1.0.0",
  "policySha256": "f92b90f45c3e58f51ddd8abf7f71d3c22354b25e3fefaa660c13f06387df1e7e",
  "operationCount": 199,
  "dispositionCounts": {
    "keep": 89,
    "rewrite": 16,
    "move": 76,
    "remove": 0,
    "new": 18
  },
  "unassignedOperationCount": 0,
  "operationConflictCount": 0,
  "operationLedgerSha256": "d1846d5c5483d6bba90e7c77d62923a139b89101cd3f97208e69b4d2bfe527d1",
  "finalTicketCount": 199,
  "stageAssignmentCount": 199,
  "unassignedStageAssignmentCount": 0,
  "stageAssignmentConflictCount": 0,
  "stageAssignmentLedgerSha256": "17d20dd4ce8a1a868bbed2c88dbb620af80e128d97c4c4490a2f4f9e2b2e58c1",
  "unassignedBlockingMismatchCount": 0,
  "operations": [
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
    }
  ],
  "stageAssignments": [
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
    }
  ]
}
```

## Reconciliation matrix

| Ticket    | Operation | Stage / gate | Final path                                                                                                                                             | Owner or basis       |
| --------- | --------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| B-001     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md      | 001V-B               |
| B-002     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md     | 001V-B               |
| B-003     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-003-add-protected-case-subtype-constraints-and-one-transaction-object-case-r.md     | 001V-B               |
| B-004     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-004-create-immutable-case-state-versions-with-schema-version-cause-event-seq.md     | 001V-B               |
| B-005     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-005-create-case-event-stream-and-per-case-sequence-hash-head-append-primitiv.md     | 001V-B               |
| B-006     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-006-implement-atomic-create-case-including-object-projection-initial-state-c.md     | 001V-B               |
| B-007     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-007-implement-the-canonical-case-status-transition-matrix-with-expected-vers.md     | 001V-B               |
| B-008     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-008-implement-case-cancellation-core-semantics-for-dispatch-and-active-work.md      | 001V-B               |
| B-009     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-009-implement-deterministic-evaluate-case-completion-with-current-task-owner.md     | 001V-B               |
| B-010     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-010-implement-explicit-case-completion-through-the-completion-policy.md             | 001V-B               |
| B-011     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-011-implement-authorized-reopen-case.md                                             | 001V-B               |
| B-012     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-012-create-temporal-case-participants-with-canonical-roles-constraints-and-a.md     | 001V-B               |
| B-013     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-013-enforce-exactly-one-active-owner-unless-the-pinned-case-type-policy-allo.md     | 001V-B               |
| B-014     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-014-implement-atomic-owner-transfer-under-the-case-lock.md                          | 001V-B               |
| B-015     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md         | 001V-B               |
| B-016     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-016-implement-add-remove-participant-commands-with-role-capability-policy-an.md     | 001V-B               |
| B-017     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-017-implement-get-case-search-state-completion-and-timeline-queries-using-ef.md     | 001V-B               |
| B-018     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-018-add-v1-cases-participant-transition-state-completion-reopen-and-timeline.md     | 001V-B               |
| B-019     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-019-create-object-backed-tasks-with-parent-status-contract-state-machine-pri.md     | 001V-B               |
| B-020     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-020-create-temporal-task-assignments-for-principal-agent-team-and-capability.md     | 001V-B               |
| B-021     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-021-enforce-singular-accountable-assignment-unless-the-task-kind-contract-en.md     | 001V-B               |
| B-022     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-022-implement-assign-accept-release-and-atomic-accountable-transfer-commands.md     | 001V-B               |
| B-023     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-023-create-typed-task-dependencies-with-deterministic-conditions-and-creatio.md     | 001V-B               |
| B-024     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-024-implement-cycle-detection-under-a-case-advisory-lock.md                         | 001V-B               |
| B-025     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-025-implement-explicit-policy-gated-cross-case-dependencies-with-deadlock-sa.md     | 001V-B               |
| B-026     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-026-implement-create-task-add-task-dependency-and-transition-task.md                | 001V-B               |
| B-066     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md     | 001V-B               |
| B-068     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-068-test-case-object-identity-and-wrong-subtype-type-class-storage-rejection.md     | 001V-B               |
| B-069     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-069-test-multi-object-case-relationships-and-normalized-authoritative-scope.md      | 001V-B               |
| B-070     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-070-test-concurrent-case-commands-state-version-event-order-and-projection-a.md     | 001V-B               |
| B-071     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-071-test-task-execution-success-completion-requirements-cancellation-and-reo.md     | 001V-B               |
| B-072     | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-072-test-singular-plural-owner-and-accountable-overlap-policies.md                  | 001V-B               |
| B-API-001 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-api-001-implement-http-resource-v1-cases.md                                         | 001V-B               |
| B-API-002 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-api-002-implement-http-resource-v1-tasks.md                                         | 001V-B               |
| B-CMD-001 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-001-implement-database-command-create-case.md                                   | 001V-B               |
| B-CMD-002 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-002-implement-database-command-transition-case.md                               | 001V-B               |
| B-CMD-003 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-003-implement-database-command-reopen-case.md                                   | 001V-B               |
| B-CMD-004 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-004-implement-database-command-evaluate-case-completion.md                      | 001V-B               |
| B-CMD-005 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-005-implement-database-command-add-case-participant.md                          | 001V-B               |
| B-CMD-006 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-006-implement-database-command-remove-case-participant.md                       | 001V-B               |
| B-CMD-007 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-007-implement-database-command-get-case.md                                      | 001V-B               |
| B-CMD-008 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-008-implement-database-command-create-task.md                                   | 001V-B               |
| B-CMD-009 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-009-implement-database-command-add-task-dependency.md                           | 001V-B               |
| B-CMD-010 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-010-implement-database-command-transition-task.md                               | 001V-B               |
| B-CMD-011 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-011-implement-database-command-assign-task.md                                   | 001V-B               |
| B-CMD-012 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-012-implement-database-command-accept-task-assignment.md                        | 001V-B               |
| B-CMD-013 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-013-implement-database-command-release-task-assignment.md                       | 001V-B               |
| B-CMD-024 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-024-implement-database-command-create-schedule.md                               | 001V-B               |
| B-CMD-025 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-025-implement-database-command-revise-schedule.md                               | 001V-B               |
| B-CMD-026 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-026-implement-database-command-disable-schedule.md                              | 001V-B               |
| B-CMD-027 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-027-implement-database-command-create-timer.md                                  | 001V-B               |
| B-CMD-028 | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-028-implement-database-command-cancel-timer.md                                  | 001V-B               |
| B-DB-001  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-001-implement-canonical-schema-object-case-types-case-state-lifecycle-comple.md  | 001V-B               |
| B-DB-002  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-002-implement-canonical-schema-object-cases-current-case-projection-and-stre.md  | 001V-B               |
| B-DB-003  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-003-implement-canonical-schema-object-case-participants-normalized-actors-an.md  | 001V-B               |
| B-DB-004  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-004-implement-canonical-schema-object-case-role-permissions-versioned-role-o.md  | 001V-B               |
| B-DB-005  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-005-implement-canonical-schema-object-case-access-grants-bounded-case-field.md   | 001V-B               |
| B-DB-006  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-006-implement-canonical-schema-object-case-state-versions-immutable-case-sna.md  | 001V-B               |
| B-DB-007  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-007-implement-canonical-schema-object-case-event-stream-authoritative-per-ca.md  | 001V-B               |
| B-DB-012  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-012-implement-canonical-schema-object-tasks-durable-case-objectives.md           | 001V-B               |
| B-DB-013  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-013-implement-canonical-schema-object-task-assignments-normalized-multi-acto.md  | 001V-B               |
| B-DB-014  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-014-implement-canonical-schema-object-task-dependencies-typed-dependency-gra.md  | 001V-B               |
| B-QA-001  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-001-verify-a-case-and-typed-domain-object-share-stable-object-identity-witho.md  | 001V-B               |
| B-QA-002  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-002-verify-a-subtype-row-with-the-wrong-object-type-class-storage-target-is.md   | 001V-B               |
| B-QA-003  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-003-verify-one-case-links-to-multiple-customers-orders-invoices-and-one-obje.md  | 001V-B               |
| B-QA-004  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-004-verify-scope-owner-assignment-reads-have-one-normalized-authoritative-so.md  | 001V-B               |
| B-QA-005  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-005-verify-concurrent-case-commands-produce-one-winner-and-a-structured-conf.md  | 001V-B               |
| B-QA-006  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-006-verify-event-order-and-state-version-remain-atomic-with-projection-updat.md  | 001V-B               |
| B-QA-007  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-007-verify-task-or-execution-success-does-not-close-a-case.md                    | 001V-B               |
| B-QA-008  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-008-verify-owner-accountable-overlap-is-rejected-when-the-active-case-task-c.md  | 001V-B               |
| B-QA-009  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-009-verify-completion-fails-until-every-deterministic-requirement-passes.md      | 001V-B               |
| B-QA-010  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-010-verify-reopen-preserves-and-supersedes-prior-outcome.md                      | 001V-B               |
| B-QA-013  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-013-verify-every-deterministic-post-fetch-rejection-reaches-its-specified-co.md  | 001V-B               |
| B-QA-014  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-014-verify-crash-at-every-replacement-dispatch-old-job-completion-boundary-l.md  | 001V-B               |
| B-QA-020  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-020-verify-crash-at-every-dispatch-outbox-action-boundary-preserves-durable.md   | 001V-B               |
| B-QA-023  | move      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-023-verify-restart-of-every-service-reconstructs-the-complete-timeline.md        | 001V-B               |
| C-001     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-001-implement-wait-condition-lifecycle-behavior-over-the-foundational-wait-c.md     | 001T / canonical 1.1 |
| C-002     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-002-implement-create-wait-satisfy-wait-and-cancel-wait.md                           | 001T / canonical 1.1 |
| C-003     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-003-implement-human-approval-wait-expiry-as-explicit-expiry-escalation-never.md     | 001T / canonical 1.1 |
| C-004     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-004-implement-event-external-status-wait-matching-with-typed-correlation-key.md     | 001T / canonical 1.1 |
| C-005     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-005-create-versioned-schedules-with-timezone-misfire-template-validity-and-d.md     | 001T / canonical 1.1 |
| C-006     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-006-create-durable-one-occurrence-timers.md                                         | 001T / canonical 1.1 |
| C-007     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-007-implement-create-revise-disable-schedule-commands.md                            | 001T / canonical 1.1 |
| C-008     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-008-implement-create-cancel-timer-commands.md                                       | 001T / canonical 1.1 |
| C-009     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-009-implement-fenced-due-timer-claim-and-one-continuation-dispatch.md               | 001T / canonical 1.1 |
| C-010     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-010-prove-parked-waiting-work-retains-no-active-queue-lease-process-model-ca.md     | 001T / canonical 1.1 |
| C-011     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-011-create-signal-types-and-immutable-signal-type-versions.md                       | 001T / canonical 1.1 |
| C-012     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-012-create-object-backed-signals-with-source-recoverability-relationships-no.md     | 001T / canonical 1.1 |
| C-013     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-013-implement-bounded-normalizers-for-constraint-permission-policy-provider.md      | 001T / canonical 1.1 |
| C-014     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-014-implement-controller-routing-for-all-five-recoverability-classes.md             | 001T / canonical 1.1 |
| C-015     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-015-implement-ingest-signal-through-inbox-deduplication-and-typed-event-emis.md     | 001T / canonical 1.1 |
| C-016     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-016-create-object-backed-attention-items-with-severity-owner-due-time-relati.md     | 001T / canonical 1.1 |
| C-017     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-017-implement-request-resolve-attention-commands.md                                 | 001T / canonical 1.1 |
| C-018     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-018-create-append-only-object-backed-decisions-with-authority-policy-evidenc.md     | 001T / canonical 1.1 |
| C-019     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-019-implement-record-decision-and-supersession.md                                   | 001T / canonical 1.1 |
| C-020     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-020-create-object-backed-handoffs-with-source-destination-scope-evidence-man.md     | 001T / canonical 1.1 |
| C-021     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-021-implement-create-accept-reject-expire-complete-handoff-commands.md              | 001T / canonical 1.1 |
| C-022     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-022-create-object-backed-communications-with-channel-participants-external-i.md     | 001T / canonical 1.1 |
| C-023     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-023-implement-record-communication-and-inbound-deduplication.md                     | 001T / canonical 1.1 |
| C-024     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-024-create-object-backed-proposals-immutable-proposal-versions-and-ordered-t.md     | 001T / canonical 1.1 |
| C-025     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-025-implement-create-revise-submit-withdraw-and-expiry-proposal-commands.md         | 001T / canonical 1.1 |
| C-026     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-026-implement-request-revision-accept-and-reject-proposal-commands.md               | 001T / canonical 1.1 |
| C-027     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-027-implement-competing-proposal-closure-according-to-a-versioned-selection.md      | 001T / canonical 1.1 |
| C-028     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-028-create-preferences-and-preference-bindings-with-version-scope-priority-v.md     | 001T / canonical 1.1 |
| C-029     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md     | 001T / canonical 1.1 |
| C-030     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-030-spike-and-select-the-bounded-deterministic-policy-guard-expression-engin.md     | 001T / canonical 1.1 |
| C-031     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-031-implement-policy-publication-checksum-test-vector-validation-and-signed.md      | 001T / canonical 1.1 |
| C-032     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-032-implement-deterministic-policy-binding-collection-and-conflict-resolutio.md     | 001T / canonical 1.1 |
| C-033     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-033-create-state-machines-immutable-state-machine-versions-state-machine-sta.md     | 001T / canonical 1.1 |
| C-034     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-034-implement-state-machine-publication-and-deterministic-validation.md             | 001T / canonical 1.1 |
| C-035     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-035-implement-the-generic-atomic-transition-command.md                              | 001T / canonical 1.1 |
| C-036     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-036-bind-canonical-case-task-work-action-and-governance-lifecycles-to-exact.md      | 001T / canonical 1.1 |
| C-037     | rewrite   | 3 / B-111    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-037-implement-checkpoint-publication-and-validation-over-the-foundational-ch.md     | 001V-C correction    |
| C-038     | keep      | 3 / B-111    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-038-implement-create-checkpoint-with-current-attempt-fencing.md                     | 001T / canonical 1.1 |
| C-039     | keep      | 3 / B-111    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-039-implement-resume-format-and-runtime-model-tool-policy-module-catalog-sch.md     | 001T / canonical 1.1 |
| C-040     | rewrite   | 3 / B-111    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-040-implement-safe-resume-orchestration-from-checkpoint-and-current-canonica.md     | 001V-C correction    |
| C-041     | rewrite   | 3 / B-111    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-041-apply-the-fencing-validator-to-every-case-task-evidence-execution-wait-h.md     | 001V-C correction    |
| C-042     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md      | 001T / canonical 1.1 |
| C-043     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-043-test-email-webhook-upload-api-chat-and-schedule-ingress-convergence-on-o.md     | 001T / canonical 1.1 |
| C-044     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-044-test-proposal-immutability-revision-competing-version-closure-and-superv.md     | 001T / canonical 1.1 |
| C-045     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-045-test-policy-conflict-precedence-and-all-state-machine-transition-require.md     | 001T / canonical 1.1 |
| C-046     | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-046-implement-one-shared-tenant-bound-ingress-resolver-for-email-upload-api.md      | 001V-C correction    |
| C-047     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-047-register-wait-communication-decision-attention-and-checkpoint-completion.md     | 001T / canonical 1.1 |
| C-048     | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-048-run-and-record-the-phase-c-gate.md                                              | 001T / canonical 1.1 |
| C-049     | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-049-create-case-intakes-with-immutable-receipt-and-processing-identity.md           | 001T / canonical 1.1 |
| C-050     | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-050-create-case-resolution-candidates-with-versioned-resolution-evidence.md         | 001T / canonical 1.1 |
| C-051     | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-051-create-immutable-case-state-facts.md                                            | 001T / canonical 1.1 |
| C-052     | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-052-implement-explicit-case-intake-resolution-lifecycle.md                          | 001T / canonical 1.1 |
| C-API-001 | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-001-implement-http-resource-v1-communications.md                                | 001T / canonical 1.1 |
| C-API-002 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-002-implement-http-resource-v1-waits.md                                         | 001T / canonical 1.1 |
| C-API-003 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-003-implement-http-resource-v1-signals.md                                       | 001T / canonical 1.1 |
| C-API-004 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-004-implement-http-resource-v1-attention.md                                     | 001T / canonical 1.1 |
| C-API-005 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-005-implement-http-resource-v1-decisions.md                                     | 001T / canonical 1.1 |
| C-API-006 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-006-implement-http-resource-v1-handoffs.md                                      | 001T / canonical 1.1 |
| C-API-007 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-007-implement-http-resource-v1-schedules.md                                     | 001T / canonical 1.1 |
| C-API-008 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-008-implement-http-resource-v1-timers.md                                        | 001T / canonical 1.1 |
| C-API-009 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-api-009-implement-http-resource-v1-case-intakes.md                                  | 001T / canonical 1.1 |
| C-CMD-001 | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-001-implement-database-command-ingest-signal.md                                 | 001T / canonical 1.1 |
| C-CMD-002 | keep      | 3 / B-111    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-002-implement-database-command-create-checkpoint.md                             | 001T / canonical 1.1 |
| C-CMD-003 | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-003-implement-database-command-create-wait.md                                   | 001T / canonical 1.1 |
| C-CMD-004 | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-004-implement-database-command-satisfy-wait.md                                  | 001T / canonical 1.1 |
| C-CMD-005 | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-005-implement-database-command-cancel-wait.md                                   | 001T / canonical 1.1 |
| C-CMD-006 | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-006-implement-database-command-request-attention.md                             | 001V-C correction    |
| C-CMD-007 | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-007-implement-database-command-resolve-attention.md                             | 001V-C correction    |
| C-CMD-008 | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-008-implement-database-command-record-decision.md                               | 001T / canonical 1.1 |
| C-CMD-009 | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-009-implement-database-command-create-handoff.md                                | 001V-C correction    |
| C-CMD-010 | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-010-implement-database-command-accept-handoff.md                                | 001V-C correction    |
| C-CMD-011 | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-011-implement-database-command-reject-handoff.md                                | 001V-C correction    |
| C-CMD-012 | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-012-implement-database-command-create-proposal.md                               | 001V-C correction    |
| C-CMD-013 | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-013-implement-database-command-revise-proposal.md                               | 001V-C correction    |
| C-CMD-014 | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-014-implement-database-command-submit-proposal.md                               | 001V-C correction    |
| C-CMD-015 | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-015-implement-database-command-request-proposal-revision.md                     | 001V-C correction    |
| C-CMD-016 | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-016-implement-database-command-accept-proposal.md                               | 001V-C correction    |
| C-CMD-017 | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-017-implement-database-command-reject-proposal.md                               | 001V-C correction    |
| C-CMD-018 | rewrite   | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-018-implement-database-command-withdraw-proposal.md                             | 001V-C correction    |
| C-CMD-019 | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-019-implement-database-command-record-communication.md                          | 001T / canonical 1.1 |
| C-CMD-020 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-020-implement-database-command-expire-handoff.md                                | 001T / canonical 1.1 |
| C-CMD-021 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-021-implement-database-command-complete-handoff.md                              | 001T / canonical 1.1 |
| C-CMD-022 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-022-implement-database-command-accept-case-intake.md                            | 001T / canonical 1.1 |
| C-CMD-023 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-023-implement-database-command-propose-case-resolution.md                       | 001T / canonical 1.1 |
| C-CMD-024 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-024-implement-database-command-resolve-case-intake.md                           | 001T / canonical 1.1 |
| C-CMD-025 | new       | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-cmd-025-implement-database-command-quarantine-case-intake.md                        | 001T / canonical 1.1 |
| C-DB-001  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-001-implement-canonical-schema-object-schedules-versioned-recurrence-definit.md  | 001T / canonical 1.1 |
| C-DB-002  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-002-implement-canonical-schema-object-timers-durable-one-time-wakeups.md         | 001T / canonical 1.1 |
| C-DB-003  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-003-implement-canonical-schema-object-communications-structured-inbound-outb.md  | 001T / canonical 1.1 |
| C-DB-004  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-004-implement-canonical-schema-object-signal-types-versioned-normalization-c.md  | 001T / canonical 1.1 |
| C-DB-005  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-005-implement-canonical-schema-object-signal-type-versions-versioned-normali.md  | 001T / canonical 1.1 |
| C-DB-006  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-006-implement-canonical-schema-object-signals-structured-deterministic-feedb.md  | 001T / canonical 1.1 |
| C-DB-007  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-007-implement-canonical-schema-object-attention-items-requests-for-judgment.md   | 001T / canonical 1.1 |
| C-DB-008  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-008-implement-canonical-schema-object-decisions-immutable-governed-decisions.md  | 001T / canonical 1.1 |
| C-DB-009  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-009-implement-canonical-schema-object-handoffs-responsibility-transfer.md        | 001T / canonical 1.1 |
| C-DB-010  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-010-implement-canonical-schema-object-proposals-version-bound-multi-agent-ch.md  | 001T / canonical 1.1 |
| C-DB-011  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-011-implement-canonical-schema-object-proposal-versions-version-bound-multi.md   | 001T / canonical 1.1 |
| C-DB-012  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-012-implement-canonical-schema-object-proposal-operations-version-bound-mult.md  | 001T / canonical 1.1 |
| C-DB-013  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-013-implement-canonical-schema-object-preferences-soft-versioned-guidance.md     | 001T / canonical 1.1 |
| C-DB-014  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-014-implement-canonical-schema-object-preference-bindings-preference-scope.md    | 001T / canonical 1.1 |
| C-DB-015  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-015-implement-canonical-schema-object-policies-stable-identity-and-immutable.md  | 001T / canonical 1.1 |
| C-DB-016  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-016-implement-canonical-schema-object-policy-versions-stable-identity-and-im.md  | 001T / canonical 1.1 |
| C-DB-017  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-017-implement-canonical-schema-object-policy-bindings-policy-scope.md            | 001T / canonical 1.1 |
| C-DB-018  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-018-implement-canonical-schema-object-policy-evaluations-reproducible-determ.md  | 001T / canonical 1.1 |
| C-DB-019  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-019-implement-canonical-schema-object-state-machines-lifecycle-definitions.md    | 001T / canonical 1.1 |
| C-DB-020  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-020-implement-canonical-schema-object-state-machine-versions-lifecycle-defin.md  | 001T / canonical 1.1 |
| C-DB-021  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-021-implement-canonical-schema-object-state-machine-states-states-per-immuta.md  | 001T / canonical 1.1 |
| C-DB-022  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-022-implement-canonical-schema-object-state-machine-transitions-allowed-guar.md  | 001T / canonical 1.1 |
| C-DB-023  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-023-implement-canonical-schema-object-state-machine-bindings-subject-lifecyc.md  | 001T / canonical 1.1 |
| C-DB-024  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-db-024-implement-canonical-schema-object-state-machine-instances-module-defined.md  | 001T / canonical 1.1 |
| B-DEC-015 | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-dec-015-guard-resolved-decision-15-state-machines-define-control-envelopes-not-a.md | 001T / canonical 1.1 |
| C-FR-019  | keep      | 3 / B-111    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-019-reject-every-stale-worker-originated-mutation.md                             | 001T / canonical 1.1 |
| C-FR-022  | keep      | 3 / B-111    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-022-trace-and-prove-fr-022-resume-from-checkpoints-and-current-canonical-sta.md  | 001T / canonical 1.1 |
| C-FR-026  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-026-trace-and-prove-fr-026-store-structured-communications-waits-signals-dec.md  | 001T / canonical 1.1 |
| C-FR-028  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-028-trace-and-prove-fr-028-distinguish-preferences-from-enforceable-policies.md  | 001T / canonical 1.1 |
| C-FR-029  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-029-trace-and-prove-fr-029-enforce-versioned-state-machine-transitions.md        | 001T / canonical 1.1 |
| C-FR-030  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-fr-030-trace-and-prove-fr-030-normalize-database-policy-tool-and-provider-feedb.md  | 001T / canonical 1.1 |
| B-NFR-004 | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-nfr-004-measure-and-prove-nfr-004-availability-no-long-running-case-requires-one.md | 001T / canonical 1.1 |
| B-PRO-012 | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-pro-012-enforce-prohibition-12-agentdb-must-not-use-prompts-as-security-or-polic.md | 001T / canonical 1.1 |
| C-PRO-030 | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-pro-030-agentdb-must-not-equate-a-user-facing-case-with-a-permanent-agent-identi.md | 001T / canonical 1.1 |
| C-QA-001  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md  | 001T / canonical 1.1 |
| C-QA-002  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-qa-002-verify-email-webhook-upload-api-and-schedule-ingress-for-one-source-obje.md  | 001T / canonical 1.1 |
| C-QA-003  | keep      | 4 / C-048    | docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/c-qa-003-verify-submitted-proposal-versions-and-operations-are-immutable-revision.md  | 001T / canonical 1.1 |

## Dependency and semantic results

- Command parents and dependencies are exact: C-CMD-006–007 → C-017; C-CMD-009–011 → C-021; C-CMD-012–014 → C-025; C-CMD-015–018 → C-026. The same mapping is handed to 001X for README rows.
- C-037 and C-040 permit null context-manifest linkage in Stage 4, preserve immutable checkpoint provenance, rebuild from current canonical truth, and unlock D-062's full-resume proof.
- C-041 fences every current case/task/evidence-link/execution/wait/handoff/attention/decision/checkpoint/attempt path. Action preparation and mutation are a Stage 5 split handoff to 001V-D (proposed D-065); this is not a second ticket operation because C-041 remains the rewritten Stage 3 ticket.
- C-046 and C-049–C-052 require inbox → case_intakes → case_resolution_candidates → explicit acceptance, proposal, resolution, or quarantine while keeping receipt, intake, signal, and bulk-ingestion identities separate.
- Event prerequisites are consumed from 001S outputs A-DB-046 (event_stream_heads), B-DB-032 (run_event_stream), and A-DB-047 (platform_audit_stream); Phase C creates no competing stream contract.
- The 76 B-source move operations above are byte-equivalent to 001V-B. C-FR-019 remains at its 001U path, depends on C-041, is assigned Stage 3/B-111, and no B-FR-019 move is duplicated.
- C-048 remains byte-identical at SHA-256 929533ae5867d1eb7650ac262637c64cb97799990407cb5332560d0ba4f42086 and has exactly one keep operation.

## 001D Stage 4 gate-membership handoff

C-048's proposed complete baseline member set (excluding the gate ticket itself) is:

B-001, B-002, B-003, B-004, B-005, B-006, B-007, B-008, B-009, B-010, B-011, B-012, B-013, B-014, B-015, B-016, B-017, B-018, B-019, B-020, B-021, B-022, B-023, B-024, B-025, B-026, B-066, B-068, B-069, B-070, B-071, B-072, B-API-001, B-API-002, B-CMD-001, B-CMD-002, B-CMD-003, B-CMD-004, B-CMD-005, B-CMD-006, B-CMD-007, B-CMD-008, B-CMD-009, B-CMD-010, B-CMD-011, B-CMD-012, B-CMD-013, B-CMD-024, B-CMD-025, B-CMD-026, B-CMD-027, B-CMD-028, B-DB-001, B-DB-002, B-DB-003, B-DB-004, B-DB-005, B-DB-006, B-DB-007, B-DB-012, B-DB-013, B-DB-014, B-QA-001, B-QA-002, B-QA-003, B-QA-004, B-QA-005, B-QA-006, B-QA-007, B-QA-008, B-QA-009, B-QA-010, B-QA-013, B-QA-014, B-QA-020, B-QA-023, C-001, C-002, C-003, C-004, C-005, C-006, C-007, C-008, C-009, C-010, C-011, C-012, C-013, C-014, C-015, C-016, C-017, C-018, C-019, C-020, C-021, C-022, C-023, C-024, C-025, C-026, C-027, C-028, C-029, C-030, C-031, C-032, C-033, C-034, C-035, C-036, C-042, C-043, C-044, C-045, C-046, C-047, C-049, C-050, C-051, C-052, C-API-001, C-API-002, C-API-003, C-API-004, C-API-005, C-API-006, C-API-007, C-API-008, C-API-009, C-CMD-001, C-CMD-003, C-CMD-004, C-CMD-005, C-CMD-006, C-CMD-007, C-CMD-008, C-CMD-009, C-CMD-010, C-CMD-011, C-CMD-012, C-CMD-013, C-CMD-014, C-CMD-015, C-CMD-016, C-CMD-017, C-CMD-018, C-CMD-019, C-CMD-020, C-CMD-021, C-CMD-022, C-CMD-023, C-CMD-024, C-CMD-025, C-DB-001, C-DB-002, C-DB-003, C-DB-004, C-DB-005, C-DB-006, C-DB-007, C-DB-008, C-DB-009, C-DB-010, C-DB-011, C-DB-012, C-DB-013, C-DB-014, C-DB-015, C-DB-016, C-DB-017, C-DB-018, C-DB-019, C-DB-020, C-DB-021, C-DB-022, C-DB-023, C-DB-024, B-DEC-015, C-FR-026, C-FR-028, C-FR-029, C-FR-030, B-NFR-004, B-PRO-012, C-PRO-030, C-QA-001, C-QA-002, C-QA-003

001D owns materializing this list into the gate registry. This reconciliation does not edit C-048.

## Aggregate handoffs

- 001V receives the operation and final-assignment ledgers and their SHA-256 values from the fenced summary.
- 001W receives the baseline profile assignments; no profile remains unassigned.
- 001X receives the command-parent README-row delta and final paths/counts; no README or derived registry was edited here.
- 001V-D receives the C-041 action-mutation split described above and owns any Phase D target ticket/path.
