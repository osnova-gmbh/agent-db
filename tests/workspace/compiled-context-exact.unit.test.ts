import { createHash, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CommandError } from '../../packages/database/src/sql.ts';
import { recordCompiledContext } from '../../packages/database/src/commands/compiled-context-exact.ts';
import { CONFIG_DIGEST, REDACTION_DIGEST } from './compiled-context-exact.helpers.ts';

const MANIFEST = '11111111-1111-4111-8111-111111111111';
const ARTIFACT = '33333333-3333-4333-8333-333333333333';
const ITEM = '44444444-4444-4444-8444-444444444444';

function baseInput(idempotencyKey: string) {
  return {
    manifestId: MANIFEST,
    snapshotId: randomUUID(),
    renderedArtifactId: ARTIFACT,
    renderedSha256: 'a'.repeat(64),
    templateVersion: 1,
    compilerVersion: 1,
    configurationDigest: CONFIG_DIGEST,
    redactionPolicyVersion: 1,
    redactionResult: { redactedFieldCount: 0, digest: REDACTION_DIGEST },
    policyBindingVersions: [{ policyKey: 'default', policyVersion: 1 }],
    tokenCount: 0,
    itemVersions: [
      {
        itemId: ITEM,
        itemVersion: 1,
        authorityClass: 'evidence',
        sha256: 'b'.repeat(64),
      },
    ],
    idempotencyKey,
    requestHash: createHash('sha256').update(idempotencyKey, 'utf8').digest(),
  };
}

describe('recordCompiledContext unit', () => {
  it('throws CommandError when SQL returns no row', async () => {
    const client = {
      query: async () => ({ rows: [] as Record<string, unknown>[] }),
    };
    await expect(recordCompiledContext(client, baseInput('unit-no-row'))).rejects.toMatchObject({
      code: 'not_found',
      detail: 'cmd_record_compiled_context',
    });
    await expect(recordCompiledContext(client, baseInput('unit-null-body'))).rejects.toBeInstanceOf(
      CommandError,
    );
  });
});
