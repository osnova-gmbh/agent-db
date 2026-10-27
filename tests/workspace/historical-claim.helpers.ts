import { expect } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/index.ts';
import type { ClaimMaterializationStack } from './claim-materialization.helpers.ts';
import { parseClaimResource as parseHistoricalClaim } from './fixtures/historical-claim-schema199/parse.ts';
import { claimDispatch } from './work-lineage-settlement-kind.helpers.ts';

/** Validate the real old envelope only in explicitly historical schema-199 tests. */
export async function claimHistorical199AndParse(
  stack: ClaimMaterializationStack,
  dispatchId: string,
  key: string,
) {
  const head = await stack.ownerQuery('SELECT max(sequence) AS head FROM core.schema_migrations');
  expect(Number(head.rows[0]?.['head'])).toBe(199);
  const claim = await claimDispatch(stack, dispatchId, key);
  expect(claim.status, JSON.stringify(claim.body)).toBe(201);
  const resource = parseHistoricalClaim(claim.body);
  expect(() => parseClaimResource(claim.body)).toThrow('validation_failed');
  expect(claim.body['release']).toEqual(resource.release);
  expect(claim.body['token']).toBe(resource.token);
  expect(claim.body['tenantDerived']).toBe(true);
  return { claim, resource };
}
