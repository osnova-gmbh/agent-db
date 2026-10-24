# Cogit Runtime policy module

`cogit.runtime-policy` provides the fenced-worker command `checkpoint.evaluate` with contract `runtime.checkpoint.v1`. It uses the existing canonical `core.policy_versions`, `core.policy_bindings`, `core.policy_evaluations` and admitted `core.run_module_dependencies` policy pins. It creates no competing policy table or approval ledger.

Installation uses the normal AgentDB module deployment mechanism with an operator-approved exact module artifact digest. Workers must declare that same database package and export contract. Policy parameters are centrally managed `allowedRisks`, `approvalRisks` and `deniedOperations`. Default parameters permit read/write risks and require review for financial/external/destructive operations. The template never receives authority to publish policy parameters or grant itself capabilities.

A checkpoint contains commitments to the agent manifest, intrinsic operation requirements, exact input and observed result. The server derives tenant/principal/run/attempt identity from the fenced execution, checks currently active capability grants and binding revocation, and returns canonical evaluation references. Admitted policy versions are immutable; binding deactivation still takes effect at the next checkpoint.

Runtime evaluates pre/post execution and tool/action boundaries plus continuation checkpoints. It must treat any denied, malformed or unavailable authority response as fatal. Approval receipts use the existing human-decision and durable-operation contracts. An unkeyed operation that requires approval is rejected before dispatch until a safe prepared-versus-dispatched journal contract exists; this module does not claim exactly-once arbitrary code execution.

`tests/workspace/runtime-policy.postgres.test.ts` exercises the real PostgreSQL module. Its optional held worker fixture and `scripts/runtime-policy-fixture-operator.mjs` are local acceptance tooling only, guarded to a dedicated disposable test database and endpoint. They are not production deployment commands.
