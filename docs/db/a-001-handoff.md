# A-001 package-boundary handoff

AgentDb now has thirteen logical workspace boundaries: `@agentdb/contracts`,
`application`, `database`, `api`, `coordinator`, `queue-pgboss`,
`artifact-store`, `sdk`, `runtime-adapters`, `module-kit`, `observability`,
`deployment`, and `test-support` (all under the `@agentdb/` scope).

Every package supports its root (`.`) entry point. Deployment additionally
supports `./api`, `./coordinator`, `./migrate`, and `./verify` as empty
composition stubs that do not import the `@agentdb/api` or
`@agentdb/coordinator` services. Those services export reusable `createApi` / `createCoordinator` factories
from the public root (`dist/main.js`) without auto-starting. Existing process
shells live on `dist/bin.js` (`pnpm start` and runtime/pg17 gates). Export
maps have no wildcard or internal paths, and packages publish only `dist`.

The enforceable dependency contract is
`tests/architecture/package-graph.json`; its workspace test checks names,
exports, allowed/required/forbidden edges, production isolation from test
support, and acyclicity. Type-level coverage keeps process command and artifact
capabilities non-assignable.

Validation commands are `pnpm build`, `pnpm test:unit`, and
`pnpm import-smoke`. Concrete SQL adapters, HTTP routes, pg-boss supervision,
object-store integrations, generated wire schemas/clients, credentials, and
runtime behavior remain intentionally deferred.
