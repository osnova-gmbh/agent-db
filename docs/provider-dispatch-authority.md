# Provider dispatch authority

Migration 000114 adds a generic provider bridge for immutable artifact-backed actions. Invoice/provider behavior remains in the library package.

## Worker surface

- Prepare an action with inputArtifactId, exact inputSha256 and up to 32 finalized inputAttachments commitments. Manifest JSON is limited to 1,000,000 bytes; attachments to 5,000,000 bytes each.
- Preparation requires a current execution and attempt plus an installed tenant action.execute capability. Artifacts must already be authorized to that execution's run.
- GET /v1/worker/attempts/{attemptId}/actions/{actionId} reads a same-work action. POST .../actions/lookup queries by provider/account/operation/idempotency key without an Idempotency-Key header.
- Responses contain canonical input and current-attempt evidence commitments. Historical evidence remains retained. Workers receive no provider dispatch tokens.

## Host configuration and approval

AGENTDB_ACTION_PROVIDERS_JSON configures tenant/provider/account aliases, canonical resourceKey, fixed HTTPS provider endpoint, AgentDb base URL and operation policy. Plain HTTP is loopback-only in test mode. Alias and operation mappings are immutable after registration. Existing host approve/reject commands enforce approval; workers cannot approve their actions.

The coordinator claims one action at a time so its five-minute authority is used immediately. It sends {dispatchContextUrl, dispatchToken} to the configured provider /dispatch or /status endpoint. Redirects and automatic mutation retries are disabled. Responses are bounded to 64 KiB; network failures remain unknown.

## Provider-only surface

A short-lived opaque bearer token grants access to one current action attempt under /v1/provider-dispatches/{attemptId}:

- GET returns committed action context.
- GET /artifacts/{artifactId}/bytes reads only the manifest, explicit attachments or bound evidence, up to 5 MB.
- POST /validate checks generation and inputSha256.
- POST /consume atomically consumes dispatch authority once. Reconciliation cannot consume.
- POST /evidence finalizes bounded JSON with exact SHA256. Replay reuses finalized bytes without rewriting consumed upload handles.

Reads and evidence finalization recheck authority after object-store access. Terminal success requires current-attempt evidence; dispatch success also requires consumed authority. The worker must independently verify domain result evidence before reporting financial success.

## Uncertainty and resource quarantine

Consumption quarantines the canonical external resource. Unknown results and expired executors retain that reservation across aliases and tenants using the same resource key. Reconciliation is read-only. A not-applied assertion cannot authorize retry while an older writer may still execute.

Only the coordinator-role host operation core.cmd_confirm_provider_executor_stopped(action, attempt, generation, reason) can attest that an older dispatch executor has stopped. There is no worker HTTP endpoint for this attestation. Elapsed time and an absent read-back result do not release quarantine.

A terminal action wakes only the processing item explicitly awaiting that action. Settlement checks the terminal-before-pause race; repeated wake checks are idempotent.

## Validation

- Real PostgreSQL/API authority suite: 4 tests, including approval, concurrent consumption, replay, scope, stale attempts, quarantine, wake races and blocked-resource scheduling.
- Real binary-artifact suite: 6 tests, including canonical reuse and missing-object rejection.
- Provider HTTP transport suite: 3 tests for fixed endpoints, redirects, uncertain responses and bounds.
- Full contract suite: 162 tests. TypeScript build, lint and generated contract drift check pass.

Provider effects used deterministic local fixtures. These checks make no claim about live provider mutation behavior.
