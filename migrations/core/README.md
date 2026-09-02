# `migrations/core`

Canonical Slice A corpus for immutable SQL files.

Filename grammar:

```text
NNNNNN__slug.sql
```

- `NNNNNN` is a positive six-digit assigned sequence. Reserved slots may leave
  gaps; discovered migrations still execute in strictly increasing order.
- `slug` is `[a-z][a-z0-9]*(?:_[a-z0-9]+)*`.
- Discovery normalizes UTF-8 BOM and CRLF/CR to LF only, then hashes SHA-256
  lowercase hex. No other bytes are trimmed.

Slice A objects (03-schema.md §3):

- `schema_migrations` — immutable runner ledger (`000005__schema_migrations`)
- `component_versions`
- `idempotency_records`
