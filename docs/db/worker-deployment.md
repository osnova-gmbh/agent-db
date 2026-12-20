# Worker deployment on PostgreSQL 17

The publisher endpoint accepts no tenant identifier. A platform request without tenant context can create a publisher only when exactly one tenant is active. Definitions, versions and pools inherit the tenant from their parent. The first worker registered in a pool is named `cogit-worker`, the Cogit CLI default. Subsequent workers use their worker IDs as names.

Send only SHA-256 digests in the installation successor's `workerTokens` array. The worker sends its original random token as a bearer credential. The API resolves the digest against active workers and deployments for each request. Rotation invalidates the previous credential at commit. The resulting tenant, worker and default pool come from the database.

The configured `AGENTDB_WORKER_CREDENTIAL` remains required for legacy service authentication and startup readiness. It identifies `AGENTDB_WORKER_PRINCIPAL_ID`. Keep that credential separate from installation tokens. Only installation credentials bind a tenant and worker automatically.

Standalone Compose runs module control in a separate process with the migrator login. Only this process and the API share the private socket volume. An operator running the API directly can configure `AGENTDB_MODULE_SOCKET` or provide the migrator login to the server process. Only trusted platform administrators should submit SQL. The current module runner executes it with owner authority.

Run `node scripts/core-function-inventory.mjs` from the repository root to compare TypeScript calls with SQL declarations. The contract test compares this output to `docs/db/core-function-inventory.txt`. Entries marked missing are unresolved baseline gaps. New gaps and removals change the contract. The scan checks names, not signatures or behavior.
