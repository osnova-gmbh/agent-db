# D12 AgentDb model spend contract for Runtime R10

Migration 000190, admission/reservation SQL, worker/reconciliation HTTP routes, and run-claim projection are integrated with D09–D11. The generated surface is schema 000190, SDK 1/0.1.9, and OpenAPI digest `2ab26f7ee8b077ee2572c2c131fc416267ae82f96bb278b5b67a4cf357774827`; the canonical Python candidate has matching provenance. Local real PostgreSQL proofs pass for human decisions (10/10), model spend (5/5), and cold migration (2/2). R10 can consume the operations and fixtures below.

## Admission and reviewed price authority

- An AgentDb owner inserts a reviewed `core.model_price_versions` row. The row pins a version, currency, per-model input/output rates expressed as decimal strings per million tokens, reviewer, and database-computed content digest. It cannot be updated or deleted. No provider pricing service is queried.
- A tenant administrator publishes `settingsKey=model-spend`, `schemaKey=model.spend.v1` through the existing `/v1/agent-settings` command. Its values are exactly `currency`, `priceVersion`, and decimal-string `maxRunCost`. AgentDb accepts only a registered reviewed price version with the same currency. The existing immutable settings revision and CAS rules apply.
- Every new run receives an immutable `core.run_model_spend` admission row. It pins the installation, settings revision/digest, reviewed price version, currency, and cap. If no policy existed at admission, the cap is zero; a later policy cannot enlarge that run. Historic runs are backfilled at zero because their admission policy cannot be reconstructed.
- `/v1/queries` optionally accepts `modelSpend: {currency, maxCost}`. This is a caller reduction of the installation cap. A larger amount, different currency, missing policy, unknown key, exponent notation, or more than 12 fractional decimal places fails. Other admission paths capture the policy cap without a caller reduction.

## Worker call commitments

The worker HTTP operations use an attempt token and the current execution fence:

| Action         | Path                                                                                   | Body                                                                                                                                                                          |
| -------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reserve        | `POST /v1/worker/executions/{executionId}/model-spend/reservations`                    | `generation`, stable `callId` and `requestId`, `requestSha256`, `modelKey`, pinned `priceVersion` and `currency`, conservative integer `maxInputTokens` and `maxOutputTokens` |
| Settle         | `POST /v1/worker/executions/{executionId}/model-spend/reservations/{callId}/settle`    | `generation`, integer `actualInputTokens` and `actualOutputTokens`, `evidenceSha256`                                                                                          |
| Mark uncertain | `POST /v1/worker/executions/{executionId}/model-spend/reservations/{callId}/uncertain` | `generation`, `reasonSha256`                                                                                                                                                  |
| Reconcile      | `POST /v1/runs/{runId}/model-spend/reservations/{callId}/reconcile`                    | exact old `attemptId`, `generation`, `expectedReasonSha256`, `outcome`, actual token counts, finalized `evidenceArtifactId` and `evidenceSha256`                              |

Reservation cost is computed by AgentDb from reviewed decimal rates and integer maximum tokens, rounded **up** to 12 fractional places. Under a lock on the immutable run budget row, AgentDb adds the new bound to all unresolved reservations and settled actual cost. The total cannot exceed the admission cap. Identical stable call commitments and settlements replay; changed commitments or evidence conflict. A timeout leaves the bound held even if the worker cannot report an uncertainty marker. A marked uncertain call cannot be directly settled. Explicit tenant-admin reconciliation requires the exact old attempt, a finalized tenant artifact, and the old attempt no longer active. It matches an existing worker reason or immutably pins the administrator's reason on a previously unmarked call. Unknown usage never releases its bound without that adjudication.

The cost ledger is one row per run and spans steps, attempts, fallback models, and D10 resume successors retaining that run ID. Current run claims expose the pinned installation, settings version/hash, cap, currency, price version, spent amount, outstanding amount, and available amount as decimal strings. The focused real PostgreSQL resume proof shows the successor preserves the same budget identity, exact v2 checkpoint, prior execution, outstanding reservation, and available balance while the stale attempt cannot reserve.

## Existing SDK float bridge

Money on the wire is always a decimal string. `decimalMoneyFromFloat(value, direction)` reads the **exact IEEE-754 value** with integer arithmetic and quantizes to 12 fractional places. The caller cap uses `direction='down'`; a legacy monetary upper bound uses `direction='up'`. NaN, infinity, negative values, and values at or above one trillion are rejected. For example, a binary float displayed as `0.3` becomes `0.299999999999` for a caller cap and `0.3` for an upper bound. Runtime should prefer a decimal-string input when available and must not multiply floating point model rates to decide affordability. AgentDb computes the authoritative bound from reviewed rates and integer tokens.

## R10 fixture cases

1. Publish reviewed USD rates and a policy, admit a run with a lower cap, then change the policy. The old run retains its original price version and cap. Reject raised caps, currency mismatch, missing policy, and unreviewed prices.
2. Start a fenced execution and race two distinct reservations whose sum exceeds the run cap. Exactly one succeeds. Replay that exact call; reject a changed call or reused request identity.
3. Settle with actual usage below the bound, replay the exact evidence, and reject changed evidence or usage above the committed token maxima. New reservations use released headroom.
4. Mark a call uncertain. A direct settlement fails and the full bound remains committed. Reconciliation fails while the old attempt is active or if the reason/evidence fence differs; a tenant administrator can resolve it after the old attempt ends with a finalized tenant adjudication artifact. AgentDb verifies the artifact's tenant, finalization, and digest; the administrator owns its substantive evidence. If the worker crashed before marking, the administrator must pin a reason with the same old-attempt and artifact fence; active calls still cannot release funds.
5. On D10 resume, assert the same run budget and reviewed price version in the successor claim. A stale prior attempt cannot reserve or settle. Unknown usage still blocks capacity across the resumed attempt.

This protocol records and limits model-call spend. It does not invoice, bill, or purchase model capacity.
