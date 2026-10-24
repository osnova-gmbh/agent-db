# Cogit Runtime policy module

`cogit.runtime-policy` provides the fenced-worker command `checkpoint.evaluate` with contract `runtime.checkpoint.v1`. It uses the existing canonical `core.policy_versions`, `core.policy_bindings`, `core.policy_evaluations` and admitted `core.run_module_dependencies` policy pins. It creates no competing policy table or approval ledger.

Installation uses the normal AgentDB module deployment mechanism with an operator-approved exact module artifact digest. Workers must declare that same database package and export contract. Policy parameters are centrally managed `allowedRisks`, `approvalRisks` and `deniedOperations`. Default parameters permit read/write risks and require review for financial/external/destructive operations. The template never receives authority to publish policy parameters or grant itself capabilities.

A checkpoint contains commitments to the agent manifest, intrinsic operation requirements, exact input and observed result. The server derives tenant/principal/run/attempt identity from the fenced execution, checks currently active capability grants and binding revocation, and returns canonical evaluation references. Admitted policy versions are immutable; binding deactivation still takes effect at the next checkpoint.

Runtime evaluates pre/post execution and tool/action boundaries plus continuation checkpoints. It must treat any denied, malformed or unavailable authority response as fatal. Approval receipts use the existing human-decision and durable-operation contracts. An unkeyed operation that requires approval is rejected before dispatch until a safe prepared-versus-dispatched journal contract exists; this module does not claim exactly-once arbitrary code execution.

`tests/workspace/runtime-policy.postgres.test.ts` exercises the real PostgreSQL module. Its optional held worker fixture and `scripts/runtime-policy-fixture-operator.mjs` are local acceptance tooling only, guarded to a dedicated disposable test database and endpoint. They are not production deployment commands.

## Continuation capability cohort

This candidate requires core schema migration 202. The authenticated
`GET /v1/worker/module-readiness` response adds optional
`runtimeContinuationFormats`. Only after the existing exact-cohort checks pass
may Runtime use the advertised `cogit.runtime.continuation.v2` format; absence
retains v1 writing. The schema compatibility label remains unchanged, so it must
not be used to infer this capability.

Migration 202 changes code/protocol, not prompts. It preserves migration 193's
pinned-checkpoint, execution-output and ancestor-lineage checks. A compact v2
checkpoint names one nonempty JSON index of at most 1 MiB and up to 400 sorted,
unique `[UUID, SHA256, size]` grants, each with fixed JSON media type and at most
1 MiB. The entire grant list must validate before any reference is returned.
Index contents never confer transitive read access. Runtime separately verifies
the downloaded index hash, length, exact identity/revision and artifact closure;
the existing 64 KiB root-checkpoint limit remains in force.

The candidate policy manifest digest after its `minSchema: 202` change is
`141e0989cbf89d08052db9c578cf4e083d41f63754e7ec91000069bc8b72ab80`.
The immutable policy SQL is unchanged. Historical invoice package compatibility
ceilings are unchanged.
