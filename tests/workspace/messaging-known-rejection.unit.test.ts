import { describe, expect, it } from 'vitest';
import type { RequestIdentity } from '@agentdb/application';
import {
  externalDelivery,
  type ExternalMessageRecipient,
} from '../../packages/database/src/messaging/external.ts';

const identity: RequestIdentity = { scope: 'tenant', tenantId: 't', principalId: 'p' };
const intent = {
  recipientId: 'lab',
  messageId: 'm',
  operation: 'op.v1',
  input: {},
  expiresAt: '2030-01-01T00:00:00.000Z',
};
const recipient = (error: unknown): ExternalMessageRecipient => ({
  id: 'lab',
  destinationId: 'a'.repeat(64),
  operations: ['op.v1'],
  validate: (input) => input,
  acceptOrInspect: async () => {
    throw error;
  },
});
const rejection = (code: string) => Object.assign(new Error(code), { code, rejected: true });
const signal = new AbortController().signal;

describe('external known rejections', () => {
  it.each(['policy_denied', 'validation_failed', 'permission_denied'])(
    'settles a first delivery refused with %s as rejected',
    async (code) => {
      await expect(
        externalDelivery(recipient(rejection(code)), identity)(intent, signal),
      ).resolves.toEqual({
        accepted: false,
        reason: code,
      });
    },
  );

  it('keeps unknown or unmarked failures retryable', async () => {
    for (const error of [
      new Error('network'),
      Object.assign(new Error('x'), { code: 'policy_denied' }),
      rejection('internal_error'),
    ])
      await expect(externalDelivery(recipient(error), identity)(intent, signal)).rejects.toBe(
        error,
      );
  });

  it('never treats a refusal as final once the peer holds a receipt', async () => {
    const error = rejection('policy_denied');
    await expect(
      externalDelivery(recipient(error), identity)(intent, signal, { nativeWorkId: 'w' }),
    ).rejects.toBe(error);
  });

  it('never treats a refusal as final after an earlier, possibly committed attempt', async () => {
    const error = rejection('policy_denied');
    await expect(
      externalDelivery(recipient(error), identity)(intent, signal, null, { priorAttempt: true }),
    ).rejects.toBe(error);
    await expect(
      externalDelivery(recipient(error), identity)(intent, signal, null, { priorAttempt: false }),
    ).resolves.toEqual({ accepted: false, reason: 'policy_denied' });
  });

  it('passes accepted receipts through', async () => {
    const ok: ExternalMessageRecipient = {
      ...recipient(null),
      acceptOrInspect: async () => ({ state: 'queued' }),
    };
    await expect(externalDelivery(ok, identity)(intent, signal)).resolves.toEqual({
      accepted: true,
      receipt: { state: 'queued' },
    });
  });
});
