# `migrations/core`

Forward-only core migration corpus governed by `docs/agentdb-build-spec.md`.

Filename grammar:

```text
NNNNNN__slug.sql
```

- `NNNNNN` is a unique positive six-digit slot (`000001` through `999999`).
  Gaps are reserved and valid; populated slots execute in ascending numeric order.
- `slug` is `[a-z][a-z0-9]*(?:_[a-z0-9]+)*`.
- Discovery normalizes UTF-8 BOM and CRLF/CR to LF only, then hashes SHA-256
  lowercase hex. No other bytes are trimmed.

M0 foundation objects:

- `schema_migrations` — runner ledger
- `component_versions`
- `idempotency_records`

M1 identity, objects, and events occupy slots `000008` through `000017`.
M2 publication, query, run, and worker claim occupy slots `000018` through `000031`.
