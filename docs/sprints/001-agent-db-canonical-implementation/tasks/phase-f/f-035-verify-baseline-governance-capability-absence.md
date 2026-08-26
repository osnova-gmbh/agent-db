# F-035: Verify baseline governance capability absence

**Phase:** F — Governed evolution  
**Track:** Mandatory baseline negative  
**Kind:** `acceptance-test`  
**Optional:** `no`<br>
**Profile:** `baseline`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-064`](../phase-d/d-064-run-and-record-the-phase-d-gate.md), [`F-QA-001`](f-qa-001-verify-runtime-ddl-fails.md)<br>
**Unlocks:** Phase 0 `001D` gate-membership materialization  
**Canonical source:** AgentDb Canonical Specification 1.1, `§§18.6, 18.8, 23.10, 33.8, 34 Stage 6` and resolved decisions 26–27<br>
**Profile handoff:** `001W` supplies the profile-acceptance ticket and final absence semantics; `001D` places this mandatory negative in the effective gate membership.

## Objective

Prove the mandatory baseline remains safe when governed schema evolution is not installed. This test runs against the baseline catalog after the Stage 5 gate and must not install, migrate, seed, or otherwise depend on governance tables.

## Required behavior

- Runtime DDL attempted through the least-privileged runtime boundary fails and leaves the physical schema and semantic catalog unchanged.
- Every governed schema-change command and HTTP route returns the stable `capability_not_installed` result when governance tables are absent.
- Command and route adapters reject before querying an optional governance relation, so absence never leaks as a database relation error.
- Execution and schema-planning authorities remain distinct; this ticket does not repeat Phase E learning-command verification.

## Acceptance criteria

- [ ] The fixture contains the accepted baseline catalog and no governance tables.
- [ ] Runtime DDL denial is asserted with no forbidden side effect.
- [ ] Submit-change, submit-revision, record-validation, and approve-revision commands return `capability_not_installed`.
- [ ] All governed schema-change routes return the same non-leaking capability result.
- [ ] The focused suite runs before any governance profile acceptance and has no optional-to-baseline dependency.
- [ ] Evidence records the Stage 5 gate, baseline catalog checksum, absent governance relations, commands/routes exercised, and unchanged catalog checksum.

## Validation and handoff

Record the exact test command and machine-readable result for `001D`. The positive governed-evolution suite may run only after the `001W`-supplied profile-acceptance ticket; this mandatory negative remains baseline evidence.
