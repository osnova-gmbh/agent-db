# Mandatory post-quantum transport (T1019)

These are code and deployment configuration changes; no agent prompts change.
JWT verification uses `node:crypto.verify(null, ...)` and accepts only RFC 9964
`AKP` keys with `ML-DSA-65` or `ML-DSA-87`. Classical policy entries fail with
`unsupported_algorithm`, even if an operator lists them as allowed algorithms.
Public-key and signature lengths are checked before native verification.

Node 24.23.0, pnpm 10.28.0 and PostgreSQL 17 are required for verification.
The PG17 image uses Debian trixie/OpenSSL 3.5 and a pinned 17.12 source archive.
`infra/postgres/pq-groups.patch` replaces PG17's legacy `EC_KEY` group parser with
`SSL_CTX_set1_groups_list`: upstream PG17 rejects `X25519MLKEM768` as an
unrecognized curve. This image refuses TLS startup unless the configured range
is TLS 1.3, the group is exactly X25519MLKEM768 and the private key is ML-DSA-65/87.
The source checksum, runtime base digest and patch are committed for review.
The rebuild retains the official server feature flags, including XML, LLVM JIT,
ICU, compression and installed procedural-language/extension compatibility.

Production runtime pools require `AGENTDB_PG_TLS_CA_FILE`, validate the hostname
and enrolled ML-DSA certificate chain, and set only TLS 1.3/X25519MLKEM768.
Explicit deployment mode `test` permits existing local plaintext fixtures.

For production PostgreSQL, combine `infra/compose/standalone.yaml` with
`infra/compose/pq.yaml`. Supply `AGENTDB_PG_TLS_DIR` containing `server.crt`,
`server.key`, and `ca.crt`; supply `AGENTDB_API_TLS_DIR` with the API's own
certificate and key. Start it through the launcher, which supplies every name:
`node scripts/agentdb.mjs compose -- -f pq.yaml up -d --wait` (paths are relative to
`infra/compose`). The services reach PostgreSQL at host `AGENTDB_DB_HOST` (`db` for new stacks,
`postgres` for a stack migrated from `.env.standalone`); the server certificate must name that
host. Private keys must satisfy PostgreSQL's ownership/mode rules
and be readable only by the intended service. Never commit operator key material.
The HBA profile rejects every non-TLS TCP connection and uses SCRAM over TLS.
Migration, runtime pg-boss clients, queue installation and verification use the same strict client policy
and enrolled root through `AGENTDB_PG_TLS_CA_FILE`; system-root or classical
transport fallback is not used.

The exported Node server helper `pqServerTls(env)` validates the API certificate
and key and returns TLS 1.3/X25519MLKEM768 options. The packaged API runtime passes
these options through `createApi` to the native HTTPS server. Missing production
certificate/key files fail startup. Explicit test mode retains local HTTP fixtures.

Live transport verification:

```sh
pnpm build
docker build -t agentdb-postgres:pq-t1019 infra/postgres
node tests/transport/pq.integration.mjs
```

The integration check creates temporary test keys, verifies PostgreSQL 17's
`pg_stat_ssl` and the negotiated group, exercises the actual Node API health endpoint, and
requires plaintext/TLS 1.2/classical-group attempts to fail. It removes its
container and certificate directory. This is installed transport evidence;
it does not exercise AgentDb schema migrations, tenant operations or live models.

Exports for downstream work: `PQ_TLS_POLICY`, `pqPostgresTls`, `pqServerTls` from
`@agentdb/platform-runtime`; `JwkMlDsaPublicKey.alg` now permits both accepted
ML-DSA variants. `JwkRsaPublicKey` is removed. No contracts, OpenAPI, SDK hashes,
schema migrations or shared contract barrels change.
