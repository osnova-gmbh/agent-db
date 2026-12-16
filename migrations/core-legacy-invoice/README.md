# Upgrade the deployed invoice review history

The two histories share their SQL through slot 199. The deployed invoice
review release used slots 200–229, while `main` now uses slots through 350. The archived
200–229 files are the original release files from commit
`43d2c79833744a5f261c1cd0338bbb341c06ace7`. Keep their names and contents.
AgentDB verifies the archived inventory and the recorded ledger before
applying any pending SQL.

- Databases on `main` use `migrations/core`. Slots 360–388 add the invoice
  release's changes from slots 201–229. Slot 390 combines the two checkpoint
  requeue implementations and applies the recovery freeze guard.
- Databases on the deployed invoice history keep slots 200–229. Slots
  259–274 apply the SQL from `main`'s slots 200–215 at new identities.
  Slots 275–305 replay the populated main slots from 217 through 350 in order,
  using the same SQL and checksums. They then apply slot 390 and the same subsequent files as `main`.

Selection uses the existing ledger. There is no setting to declare a
different history. The migrator retains each applied identity, checksum,
and timestamp. Fresh databases use `migrations/core`.

Before a deployment, qualify the new AgentDB and matching clients on an
isolated restore. The sealed invoice worker 0.1.34 expects schema surface
`000194__managed_decision_recovery` and SDK surface `1/0.1.10`. This release
publishes the canonical `000217__operator_bootstrap` and `1/0.1.12`
surfaces. The old client checks the release before claiming work. Plan a
coordinated client upgrade for those workers as part of any live cutover.
