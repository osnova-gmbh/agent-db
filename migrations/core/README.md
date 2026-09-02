# `migrations/core`

Canonical Slice A corpus for immutable SQL files.

Filename grammar:

```text
NNNNNN__slug.sql
```

- `NNNNNN` is a unique positive six-digit slot from `000001` through `999999`.
  Reserved slots may leave gaps; discovery and execution use ascending numeric
  slot order.
- `slug` is `[a-z][a-z0-9]*(?:_[a-z0-9]+)*`.
- Discovery normalizes UTF-8 BOM and CRLF/CR to LF only, then hashes SHA-256
  lowercase hex. No other bytes are trimmed.

Slice A objects (03-schema.md §3):

- `schema_migrations` — runner ledger
- `component_versions`
- `idempotency_records`
