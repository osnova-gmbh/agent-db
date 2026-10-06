import { bindBaselineEnv } from './postgres-baseline.env.ts';
import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CONFIG_DIGEST,
  createCompiledContextExactEnv,
  ownerQuery,
  REDACTION_DIGEST,
} from './compiled-context-exact.helpers.ts';
import {
  startCompiledContextExactStack,
  stopCompiledContextExactStack,
} from './compiled-context-exact.stack.ts';

const stackEnv = createCompiledContextExactEnv('mal', 55792);
const owner = (text: string, values?: unknown[]) => ownerQuery(text, values, stackEnv);
const ITEM = '44444444-4444-4444-8444-444444444444';
const baseRedaction = { redactedFieldCount: 0, digest: REDACTION_DIGEST };
const baseBindings = [{ policyKey: 'default', policyVersion: 1 }];
const baseItems = [
  {
    itemId: ITEM,
    itemVersion: 1,
    authorityClass: 'evidence',
    sha256: 'b'.repeat(64),
  },
];

async function expectPayloadValidation(redaction: unknown, bindings: unknown, items: unknown) {
  await expect(
    owner(`SELECT core.assert_compiled_exact_payload($1::jsonb, $2::jsonb, $3::jsonb)`, [
      JSON.stringify(redaction),
      JSON.stringify(bindings),
      JSON.stringify(items),
    ]),
  ).rejects.toMatchObject({ code: 'P0001', message: 'validation_failed' });
}

describe('compiled context exact malformed SQL payloads', () => {
  let pilot: PilotDatabase | undefined;
  beforeAll(async () => {
    pilot = await bindBaselineEnv(stackEnv);
    await startCompiledContextExactStack(stackEnv, pilot);
  }, 240_000);

  afterAll(async () => {
    await stopCompiledContextExactStack(stackEnv, pilot);
  }, 120_000);

  it('rejects half-present policy binding pairs with validation_failed', async () => {
    await expectPayloadValidation(
      baseRedaction,
      [{ policyKey: 'default', policyVersion: 1, bindingKey: 'slot' }],
      baseItems,
    );
    await expectPayloadValidation(
      baseRedaction,
      [{ policyKey: 'default', policyVersion: 1, bindingVersion: 2 }],
      baseItems,
    );
  }, 30_000);

  it('rejects malformed binding and item field types before numeric casts', async () => {
    await expectPayloadValidation(baseRedaction, [{ policyKey: 1, policyVersion: 1 }], baseItems);
    await expectPayloadValidation(
      baseRedaction,
      [{ policyKey: 'default', policyVersion: '1' }],
      baseItems,
    );
    await expectPayloadValidation(baseRedaction, baseBindings, [{ ...baseItems[0], itemId: 1 }]);
    await expectPayloadValidation(baseRedaction, baseBindings, [
      { ...baseItems[0], itemId: 'not-a-uuid' },
    ]);
    await expectPayloadValidation(baseRedaction, baseBindings, [
      { ...baseItems[0], itemVersion: '1' },
    ]);
    await expectPayloadValidation(baseRedaction, baseBindings, [
      { ...baseItems[0], authorityClass: 9 },
    ]);
    await expectPayloadValidation(baseRedaction, baseBindings, [{ ...baseItems[0], sha256: 1 }]);
    await expectPayloadValidation(
      { redactedFieldCount: '0', digest: REDACTION_DIGEST },
      baseBindings,
      baseItems,
    );
    await expectPayloadValidation(
      { redactedFieldCount: 0, redactedTokenCount: '1', digest: REDACTION_DIGEST },
      baseBindings,
      baseItems,
    );
  }, 30_000);

  it('rejects non-string digests without invalid_text_representation', async () => {
    await expectPayloadValidation({ redactedFieldCount: 0, digest: 1 }, baseBindings, baseItems);
    await expectPayloadValidation(baseRedaction, baseBindings, [
      { ...baseItems[0], sha256: CONFIG_DIGEST.slice(0, 32) },
    ]);
  }, 30_000);
});
