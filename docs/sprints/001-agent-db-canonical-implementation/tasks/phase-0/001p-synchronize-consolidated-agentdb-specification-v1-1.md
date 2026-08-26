---
id: 001P
phase: '0'
stage: null
executionPhase: '0'
kind: implementation
optional: false
profile: control-plane
controlPlane: true
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: false
dependencies: []
unlocks:
  - 001B
  - 001O
  - 001Q
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources:
  - manifest:normative
  - normative:canonical-spec
migrationSlot: null
---

# 001P: Synchronize consolidated AgentDb specification v1.1

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `completed`  
**Dependencies:** —  
**Unlocks:** [`001B`](001b-fix-normative-source-link-and-broken-markdown-links.md), [`001Q`](001q-regenerate-publication-model-tickets.md), [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)

## Objective

Pin a byte-identical copy of the AgentDb Canonical Specification 1.1 inside
this repository so every agent, CI job, and task generator uses one standalone,
checksummed semantic authority.

## Canonical source

- Repository: `osnova-gmbh/cogit-core`
- Path: `docs/proposals/012-agent-db/agent.db -- full spec.md`
- Documentation commit: `22f2d479`
- Version: `1.1`
- Consolidated: `2026-08-25`
- SHA-256:
  `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Scope

### In scope

- Copy the canonical file byte-for-byte to
  `docs/normative/agent.db -- full spec.md`.
- Record version, origin, source commit, and checksum in
  `docs/normative-manifest.json`.
- Add a release-blocking checksum validator.
- Make the consolidated file the sole semantic authority in repository
  documentation.
- Mark the old Proposal 012 root and seven split documents as historical
  implementation/provenance inputs.
- Preserve the Stage 0 Slice A contract as a narrower implementation subset,
  not as competing semantics.

### Out of scope

- Rewriting the historical split documents.
- Regenerating A–G ticket excerpts; `001V` owns that pass.
- Implementing publication, event, run, or profile contracts.

## Acceptance criteria

- [x] `docs/normative/agent.db -- full spec.md` is byte-identical to the
      cogit-core source at `22f2d479`.
- [x] `node scripts/check-normative-spec.mjs` exits zero.
- [x] Origin comparison exits zero when `COGIT_CORE_ROOT` is set.
- [x] README and normative index identify specification 1.1 as the sole
      semantic authority.
- [x] Historical split documents carry supersession banners.
- [x] Sprint 001 records old embedded excerpts as non-authoritative until
      `001V`.

## Resource ownership

- `normative:canonical-spec`
- `contract:normative-manifest`
- `script:normative-check`
