# E-FR-065: Trace and prove FR-065 capability-profile negotiation

**Phase:** E — storage grouping only  
**Canonical stage:** 6  
**Track/profile:** baseline  
**Owning Stage gate:** `F-034`  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` on `001W` profile-semantics handoff  
**Dependencies:** [`D-064`](../phase-d/d-064-run-and-record-the-phase-d-gate.md)  
**Canonical source:** AgentDb Canonical Specification 1.1 §§18.8, 20.10–20.11, 30, 33.7, 34 Stage 6

## Objective

Verify the consolidated specification 1.1 capability-profile contract: advertised signed manifests, explicit acceptance, absence of unaccepted physical/API contracts, and stable `capability_not_installed` responses. This is verification, not a duplicate profile implementation; 001W supplies final semantics.

## Acceptance criteria

- The baseline remains installable with every unaccepted optional family physically absent.
- Manifest and acceptance evidence is deterministic, tenant-bound, signed, and checksummed.
- Runtime DDL cannot become migration authority.
- Final profile flags and absence semantics remain an explicit 001W handoff.
