# 001V-B Phase B reconciliation evidence

```json
{
  "phase": "B",
  "sourceTicketCount": 259,
  "classifiedSourceTicketCount": 259,
  "evidenceRowCount": 259,
  "policyVersion": "agentdb-stage-policy/1.0.0",
  "policySha256": "f92b90f45c3e58f51ddd8abf7f71d3c22354b25e3fefaa660c13f06387df1e7e",
  "operationCount": 259,
  "dispositionCounts": {
    "keep": 147,
    "rewrite": 36,
    "move": 76,
    "remove": 0,
    "new": 0
  },
  "unassignedOperationCount": 0,
  "operationConflictCount": 0,
  "operationLedgerSha256": "f0521fba94e4e0d2d318b3bae19d390bfc74232b9eeeacd06bc842d01df53960",
  "finalTicketCount": 183,
  "stageAssignmentCount": 183,
  "unassignedStageAssignmentCount": 0,
  "stageAssignmentConflictCount": 0,
  "stageAssignmentLedgerSha256": "5a24c59dcc66a89ab211d2785c35142f16d577c87ee7c36229bea2d052e56e05",
  "unassignedBlockingMismatchCount": 0,
  "operations": [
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
    }
  ],
  "stageAssignments": [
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
    }
  ]
}
```

## Reconciliation result

The discovered 259-ticket source tree is fully classified. Stage 2 retains the publication-to-restart vertical and mandatory fenced-attempt identity; Stage 3 retains park, redrive, dead-letter, checkpoint, and coordination hardening. Stage 4 case, task, schedule, and timer work is handed to the Phase C owner without writing target files. The immutable B-083 and B-111 gates were verified against 001T.

| Ticket    | Operation | Stage / profile / gate           | Predecessor | Result                                                                                                                                                                 |
| --------- | --------- | -------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B-027     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-028     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-029     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-030     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-031     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-032     | rewrite   | 3 / baseline-nonblocking / B-111 | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-033     | rewrite   | 3 / baseline-nonblocking / B-111 | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-034     | rewrite   | 3 / baseline / B-111             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-035     | rewrite   | 3 / baseline-nonblocking / B-111 | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-036     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-037     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-038     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-039     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-040     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-041     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-042     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-043     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-044     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-045     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-046     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-047     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-048     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-049     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-050     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-051     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-052     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-053     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-054     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-055     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-056     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-057     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-058     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-059     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-060     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-061     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-062     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-063     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-064     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-065     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-067     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-073     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-074     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-075     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-076     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-077     | rewrite   | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-078     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-079     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-080     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-081     | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-082     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-083     | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-084     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-085     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-086     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-087     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-088     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-089     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-090     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-091     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-092     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-093     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-094     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-095     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-096     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-097     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-098     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-099     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-100     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-101     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-102     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-103     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-104     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-105     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-106     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-107     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-108     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-109     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-110     | keep      | 2 / baseline / B-083             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-111     | keep      | 3 / baseline / B-111             | 001Q        | Final Phase B assignment                                                                                                                                               |
| B-API-003 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-API-004 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-API-005 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-API-006 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-API-007 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-API-008 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-API-009 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-API-010 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-API-011 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-API-012 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-API-013 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-014 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-015 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-016 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-017 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-018 | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-019 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-020 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-021 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-022 | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-023 | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-029 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-030 | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-031 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-032 | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-033 | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-034 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-035 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-036 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-037 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-038 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-039 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-040 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-041 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-CMD-042 | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-008  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-009  | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-010  | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-011  | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-015  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-016  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-017  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-018  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-019  | keep      | 3 / baseline-nonblocking / B-111 | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-020  | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-021  | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-022  | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-023  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-024  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-025  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-026  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-027  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-028  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-029  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-030  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-031  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-DB-032  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| A-DEC-006 | keep      | 1 / baseline / A-106             | 001U        | Final Phase B assignment                                                                                                                                               |
| A-DEC-008 | keep      | 1 / baseline / A-106             | 001U        | Final Phase B assignment                                                                                                                                               |
| A-DEC-010 | keep      | 1 / baseline / A-106             | 001U        | Final Phase B assignment                                                                                                                                               |
| A-DEC-011 | keep      | 1 / baseline / A-106             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-DEC-012 | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-DEC-022 | keep      | 3 / baseline / B-111             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-DEC-023 | keep      | 3 / baseline / B-111             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-DEC-024 | keep      | 3 / baseline / B-111             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-DEC-025 | keep      | 3 / baseline / B-111             | 001U        | Final Phase B assignment                                                                                                                                               |
| A-FR-006  | keep      | 1 / baseline / A-106             | 001U        | Final Phase B assignment                                                                                                                                               |
| A-FR-007  | keep      | 1 / baseline / A-106             | 001U        | Final Phase B assignment                                                                                                                                               |
| A-FR-008  | keep      | 1 / baseline / A-106             | 001U        | Final Phase B assignment                                                                                                                                               |
| A-FR-009  | keep      | 1 / baseline / A-106             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-016  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-017  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-018  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-020  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-021  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-049  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-050  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-051  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-052  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-053  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-054  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-055  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-056  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-057  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-058  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-059  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-060  | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-FR-061  | keep      | 3 / baseline / B-111             | 001U        | Final Phase B assignment                                                                                                                                               |
| A-PRO-001 | keep      | 1 / baseline / A-106             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-PRO-013 | keep      | 2 / baseline / B-083             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-PRO-019 | keep      | 3 / baseline / B-111             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-PRO-020 | keep      | 3 / baseline / B-111             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-PRO-021 | keep      | 3 / baseline / B-111             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-PRO-022 | keep      | 3 / baseline / B-111             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-PRO-023 | keep      | 3 / baseline / B-111             | 001U        | Final Phase B assignment                                                                                                                                               |
| B-QA-011  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-QA-012  | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-QA-015  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-QA-016  | keep      | 2 / baseline / B-083             | —           | Final Phase B assignment                                                                                                                                               |
| B-QA-017  | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-QA-018  | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-QA-019  | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-QA-021  | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-QA-022  | keep      | 3 / baseline / B-111             | —           | Final Phase B assignment                                                                                                                                               |
| B-001     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md     |
| B-002     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md    |
| B-003     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-003-add-protected-case-subtype-constraints-and-one-transaction-object-case-r.md    |
| B-004     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-004-create-immutable-case-state-versions-with-schema-version-cause-event-seq.md    |
| B-005     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-005-create-case-event-stream-and-per-case-sequence-hash-head-append-primitiv.md    |
| B-006     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-006-implement-atomic-create-case-including-object-projection-initial-state-c.md    |
| B-007     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-007-implement-the-canonical-case-status-transition-matrix-with-expected-vers.md    |
| B-008     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-008-implement-case-cancellation-core-semantics-for-dispatch-and-active-work.md     |
| B-009     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-009-implement-deterministic-evaluate-case-completion-with-current-task-owner.md    |
| B-010     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-010-implement-explicit-case-completion-through-the-completion-policy.md            |
| B-011     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-011-implement-authorized-reopen-case.md                                            |
| B-012     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-012-create-temporal-case-participants-with-canonical-roles-constraints-and-a.md    |
| B-013     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-013-enforce-exactly-one-active-owner-unless-the-pinned-case-type-policy-allo.md    |
| B-014     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-014-implement-atomic-owner-transfer-under-the-case-lock.md                         |
| B-015     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md        |
| B-016     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-016-implement-add-remove-participant-commands-with-role-capability-policy-an.md    |
| B-017     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-017-implement-get-case-search-state-completion-and-timeline-queries-using-ef.md    |
| B-018     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-018-add-v1-cases-participant-transition-state-completion-reopen-and-timeline.md    |
| B-019     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-019-create-object-backed-tasks-with-parent-status-contract-state-machine-pri.md    |
| B-020     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-020-create-temporal-task-assignments-for-principal-agent-team-and-capability.md    |
| B-021     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-021-enforce-singular-accountable-assignment-unless-the-task-kind-contract-en.md    |
| B-022     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-022-implement-assign-accept-release-and-atomic-accountable-transfer-commands.md    |
| B-023     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-023-create-typed-task-dependencies-with-deterministic-conditions-and-creatio.md    |
| B-024     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-024-implement-cycle-detection-under-a-case-advisory-lock.md                        |
| B-025     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-025-implement-explicit-policy-gated-cross-case-dependencies-with-deadlock-sa.md    |
| B-026     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-026-implement-create-task-add-task-dependency-and-transition-task.md               |
| B-066     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md    |
| B-068     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-068-test-case-object-identity-and-wrong-subtype-type-class-storage-rejection.md    |
| B-069     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-069-test-multi-object-case-relationships-and-normalized-authoritative-scope.md     |
| B-070     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-070-test-concurrent-case-commands-state-version-event-order-and-projection-a.md    |
| B-071     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-071-test-task-execution-success-completion-requirements-cancellation-and-reo.md    |
| B-072     | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-072-test-singular-plural-owner-and-accountable-overlap-policies.md                 |
| B-API-001 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-api-001-implement-http-resource-v1-cases.md                                        |
| B-API-002 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-api-002-implement-http-resource-v1-tasks.md                                        |
| B-CMD-001 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-001-implement-database-command-create-case.md                                  |
| B-CMD-002 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-002-implement-database-command-transition-case.md                              |
| B-CMD-003 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-003-implement-database-command-reopen-case.md                                  |
| B-CMD-004 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-004-implement-database-command-evaluate-case-completion.md                     |
| B-CMD-005 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-005-implement-database-command-add-case-participant.md                         |
| B-CMD-006 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-006-implement-database-command-remove-case-participant.md                      |
| B-CMD-007 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-007-implement-database-command-get-case.md                                     |
| B-CMD-008 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-008-implement-database-command-create-task.md                                  |
| B-CMD-009 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-009-implement-database-command-add-task-dependency.md                          |
| B-CMD-010 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-010-implement-database-command-transition-task.md                              |
| B-CMD-011 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-011-implement-database-command-assign-task.md                                  |
| B-CMD-012 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-012-implement-database-command-accept-task-assignment.md                       |
| B-CMD-013 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-013-implement-database-command-release-task-assignment.md                      |
| B-CMD-024 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-024-implement-database-command-create-schedule.md                              |
| B-CMD-025 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-025-implement-database-command-revise-schedule.md                              |
| B-CMD-026 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-026-implement-database-command-disable-schedule.md                             |
| B-CMD-027 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-027-implement-database-command-create-timer.md                                 |
| B-CMD-028 | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-cmd-028-implement-database-command-cancel-timer.md                                 |
| B-DB-001  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-001-implement-canonical-schema-object-case-types-case-state-lifecycle-comple.md |
| B-DB-002  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-002-implement-canonical-schema-object-cases-current-case-projection-and-stre.md |
| B-DB-003  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-003-implement-canonical-schema-object-case-participants-normalized-actors-an.md |
| B-DB-004  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-004-implement-canonical-schema-object-case-role-permissions-versioned-role-o.md |
| B-DB-005  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-005-implement-canonical-schema-object-case-access-grants-bounded-case-field.md  |
| B-DB-006  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-006-implement-canonical-schema-object-case-state-versions-immutable-case-sna.md |
| B-DB-007  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-007-implement-canonical-schema-object-case-event-stream-authoritative-per-ca.md |
| B-DB-012  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-012-implement-canonical-schema-object-tasks-durable-case-objectives.md          |
| B-DB-013  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-013-implement-canonical-schema-object-task-assignments-normalized-multi-acto.md |
| B-DB-014  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-db-014-implement-canonical-schema-object-task-dependencies-typed-dependency-gra.md |
| B-QA-001  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-001-verify-a-case-and-typed-domain-object-share-stable-object-identity-witho.md |
| B-QA-002  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-002-verify-a-subtype-row-with-the-wrong-object-type-class-storage-target-is.md  |
| B-QA-003  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-003-verify-one-case-links-to-multiple-customers-orders-invoices-and-one-obje.md |
| B-QA-004  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-004-verify-scope-owner-assignment-reads-have-one-normalized-authoritative-so.md |
| B-QA-005  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-005-verify-concurrent-case-commands-produce-one-winner-and-a-structured-conf.md |
| B-QA-006  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-006-verify-event-order-and-state-version-remain-atomic-with-projection-updat.md |
| B-QA-007  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-007-verify-task-or-execution-success-does-not-close-a-case.md                   |
| B-QA-008  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-008-verify-owner-accountable-overlap-is-rejected-when-the-active-case-task-c.md |
| B-QA-009  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-009-verify-completion-fails-until-every-deterministic-requirement-passes.md     |
| B-QA-010  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-010-verify-reopen-preserves-and-supersedes-prior-outcome.md                     |
| B-QA-013  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-013-verify-every-deterministic-post-fetch-rejection-reaches-its-specified-co.md |
| B-QA-014  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-014-verify-crash-at-every-replacement-dispatch-old-job-completion-boundary-l.md |
| B-QA-020  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-020-verify-crash-at-every-dispatch-outbox-action-boundary-preserves-durable.md  |
| B-QA-023  | move      | 4 / baseline / C-048             | —           | Phase C handoff: docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/b-qa-023-verify-restart-of-every-service-reconstructs-the-complete-timeline.md       |

## Dependency and gate audit

- Canonical authority: Specification 1.1 §§8.6–8.7, 11, 23.2–23.3, 24.3, 33.5, 33.10, and 34.
- B-077 no longer carries Stage 4 case/task prerequisites; it composes publication, query admission, run/grant/reservation, run-only work, dispatch, pool claim, attempt, execution, result, and restart.
- Every production execution is downstream of a current claim-created fenced attempt and must preserve parent, optional case, and pinned publication-routing identity.
- B-FR-019 is absent; 001U owns its C-FR-019 replacement. Cross-phase schedule/timer and Stage 4 moves are ledger-only handoffs.
- Source classification, final assignment, operation conflict, stage conflict, and blocking mismatch counts reconcile to zero.
