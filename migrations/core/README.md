# `migrations/core`

Canonical Slice A corpus for immutable SQL files.

Filename grammar:

```text
NNNNNN__slug.sql
```

- `NNNNNN` is a unique six-digit canonical sequence starting at `000001`.
  Reserved slots may be absent while independently owned migrations are being
  delivered; discovered migrations are always applied in numeric order.
- `slug` is `[a-z][a-z0-9]*(?:_[a-z0-9]+)*`.
- Discovery normalizes UTF-8 BOM and CRLF/CR to LF only, then hashes SHA-256
  lowercase hex. No other bytes are trimmed.

Slice A objects (03-schema.md §3):

- `schema_migrations` — runner ledger
- `component_versions`
- `idempotency_records`

Reserved Slice A slot `000005` hardens the runner-created `schema_migrations`
table as an append-only ledger. Slots `000003` and `000004` are owned by their
separate schema tasks and are intentionally not filled here.
