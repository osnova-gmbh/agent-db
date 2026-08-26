# E-052: Define the signed capability-profile manifest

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

Define the canonical, checksummed capability-profile manifest consumed by migrations, catalog advertisement, OpenAPI, and SDK generation. The manifest records selections but does not itself install optional families. 001W finalizes flags and absence semantics.

## Acceptance criteria

- The baseline remains installable with every unaccepted optional family physically absent.
- Manifest and acceptance evidence is deterministic, tenant-bound, signed, and checksummed.
- Runtime DDL cannot become migration authority.
- Final profile flags and absence semantics remain an explicit 001W handoff.
