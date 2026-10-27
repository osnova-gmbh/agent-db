# Historical schema-199 claim validation fixture

This test-only parser snapshots `packages/contracts/src/claim-resource-parse.ts`
from approved source `82f4993993d7c7a3a188fb19bbe84f3e3eea503b`. Its body and strict
checks are unchanged; only import paths and release/type bindings are localized.
The original schema-199 database advertises schema surface 194 and SDK 1/0.1.10.
`provenance.json` records the original file and unchanged shared-source hashes.

Only the two explicitly historical invoice/settings fixtures select this parser.
Their helper requires the actual database migration head to be 199, preserves the
server's raw release and token, and proves the current production parser rejects
that historical envelope. No release fields are rewritten. This does not claim
that the current SDK supports an old database. The real 199-to-210 retained-data
migration and immutable module compatibility limits remain in those tests.

Production parsing and package contracts do not import this fixture.
