# G-057: Run the tenant authorization and run-grant negative matrix

**Kind:** `verification-aggregate`
**Canonical source:** AgentDb specification `1.1`
**Dependencies:** every leaf and gate listed below
**requiredLeaves:** []
**gateMemberships:** ["G-072"]

## Objective

Run route mismatch and both run-grant scope behaviors, including nonleaking denial and absence of forbidden grant rows.

## Required dependencies

- [`G-QA-015`](g-qa-015-verify-principal-agent-and-agent-version-mismatches-are-rejected-by-tena.md)
- [`G-QA-046`](g-qa-046-generic-capability-temporary-object-grants-reject-run-scope.md)
- [`G-QA-047`](g-qa-047-an-approved-run-scoped-access-request-can-create-only-a-bounded-run-acce.md)

## Validation

```powershell
node scripts/check-normative-spec.mjs
```

This aggregate fails on a missing, duplicate, skipped, contradictory, or non-executable dependency. Record commands, exit codes, artifacts, and release-blocking failures.
