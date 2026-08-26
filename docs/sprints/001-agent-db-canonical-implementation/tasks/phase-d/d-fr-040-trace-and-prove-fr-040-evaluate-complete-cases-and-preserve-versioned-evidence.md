---
id: F-FR-040
phase: D
stage: 6
executionPhase: D
kind: traceability
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - C-047
  - D-044
  - D-045
  - D-057
  - D-063
unlocks:
  - F-034
  - G-063
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# F-FR-040: Trace and prove FR-040 evaluate complete cases and preserve versioned evidence

**Phase:** D — Safe effects, context, and evidence
**Track:** Functional requirement trace
**Kind:** `traceability`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `C-047`, `D-044`, `D-045`, `D-057`, `D-063`
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** `D-064`
**Canonical source:** AgentDb Canonical Specification 1.1, FR-040, §§9.6, 19.3, 21, and 34 Stage 5

## Objective

Trace and prove FR-040: evaluate complete cases rather than isolated model responses, and preserve
the exact versioned evidence needed to reproduce the accepted outcome.

## Required proof

1. Evaluate the complete case against the exact completion-policy version and completion-registry
   command integration delivered by `C-047`.
2. Pin the case, task, execution, action, artifact, context, evaluator, criteria, model, tool, policy,
   and schema versions used by the evaluation.
3. Preserve immutable evidence links, scores, verdict, confidence, finalization, and supersession;
   reevaluation creates a new linked version and never rewrites the prior evaluation.
4. Fail completion when required evidence is absent, an action remains ambiguous or unreconciled, a
   high-severity attention item remains open, or a mandatory communication/domain invariant fails.
5. Demonstrate deterministic retrieval of the exact accepted outcome and its evidence after current
   projections or evaluator versions change.

## Acceptance criteria

- The golden-case positive control closes only through the public completion command and produces a
  finalized complete-case evaluation with all required versioned evidence.
- Each missing/failed prerequisite blocks closure without manufacturing a successful evaluation.
- Replay retrieves the original evidence and verdict without silently substituting current state.
- `D-057` and `D-063` executable evidence is linked into the mandatory Stage 5 release handoff.

## Cross-phase move

001V-E moved this ticket from
`tasks/phase-e/e-fr-040-trace-and-prove-fr-040-evaluate-complete-cases-and-preserve-versioned-ev.md`;
001V-D materializes this target and reproduces the predecessor's move operation byte-for-byte in its
reconciliation ledger.
