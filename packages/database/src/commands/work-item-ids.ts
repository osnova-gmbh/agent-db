/**
 * The single core.queue calls its rows items: core commands answer `itemId`, `rootItemId`
 * and `supersedesItemId`, and core.finish_idempotency stores that same body for the
 * idempotent replay. The HTTP contract names these rows `workItemId`, `rootWorkItemId` and
 * `supersedesWorkItemId`. A queue row is also its own dispatch: core.cmd_claim_work answers
 * `dispatchId` with the row's item id.
 *
 * The contract names are added next to the stored keys, which every response schema
 * permits, so first answers and replays carry both. A contract name the body already
 * carries is left unchanged.
 */
const CONTRACT_NAMES: ReadonlyArray<readonly [from: string, to: string]> = [
  ['itemId', 'workItemId'],
  ['itemId', 'dispatchId'],
  ['rootItemId', 'rootWorkItemId'],
  ['supersedesItemId', 'supersedesWorkItemId'],
];

export function withContractWorkItemIds(body: Record<string, unknown>): Record<string, unknown> {
  const named: Record<string, unknown> = { ...body };
  for (const [from, to] of CONTRACT_NAMES) {
    const value = body[from];
    if (typeof value === 'string' && named[to] === undefined) named[to] = value;
  }
  return named;
}
