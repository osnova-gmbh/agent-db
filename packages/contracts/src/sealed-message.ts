import { createHash, verify, type KeyObject } from 'node:crypto';
import { rfc8785 } from './events.js';
import type { MessageIntent } from './messaging.js';

export const MESSAGE_SUITE = 'agentdb-message-v1/X25519MLKEM768/ML-DSA-65/ChaCha20-Poly1305';
export interface MessageSender {
  tenantId: string;
  principalId: string;
}
export interface MessagePins {
  sender: KeyObject;
  recipient: Uint8Array;
}
export type SealedInput = {
  suite: typeof MESSAGE_SUITE;
  recipientKey: string;
  kem: string;
  ciphertext: string;
  tag: string;
  signature: string;
};

function encoded(value: unknown, length?: number): value is string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) return false;
  const bytes = Buffer.from(value, 'base64url');
  return (length === undefined || bytes.length === length) && bytes.toString('base64url') === value;
}

export function requireSealedInput(input: Record<string, unknown>): asserts input is SealedInput {
  if (
    Object.keys(input).length !== 6 ||
    input['suite'] !== MESSAGE_SUITE ||
    !encoded(input['recipientKey'], 32) ||
    !encoded(input['kem'], 1120) ||
    !encoded(input['ciphertext']) ||
    !encoded(input['tag'], 16) ||
    !encoded(input['signature'], 3309)
  )
    throw new Error('validation_failed');
}

export function messageKeyId(publicKey: Uint8Array): string {
  if (publicKey.length !== 1216) throw new Error('Invalid hybrid recipient key');
  return createHash('sha256').update(publicKey).digest('base64url');
}

// The authenticated sender and all routing fields are bound independently of JSON key order.
export function messageBinding(
  sender: MessageSender,
  intent: MessageIntent,
  recipientKey: string,
  kem: string,
) {
  if (!sender.tenantId || !sender.principalId) throw new Error('validation_failed');
  return Buffer.from(
    rfc8785([
      MESSAGE_SUITE,
      sender.tenantId,
      sender.principalId,
      intent.recipientId,
      intent.messageId,
      intent.operation,
      new Date(intent.expiresAt).toISOString(),
      intent.contextId ?? null,
      intent.taskId ?? null,
      intent.expectedVersion ?? null,
      recipientKey,
      kem,
    ]),
  );
}

export function signedMessageBytes(binding: Buffer, ciphertext: string, tag: string) {
  return Buffer.from(rfc8785([binding.toString('base64url'), ciphertext, tag]));
}

export function verifySealedMessage(
  sender: MessageSender,
  intent: MessageIntent,
  pins: MessagePins,
) {
  const input = intent.input;
  requireSealedInput(input);
  const binding = messageBinding(sender, intent, input.recipientKey, input.kem);
  if (
    pins.sender.type !== 'public' ||
    String(pins.sender.asymmetricKeyType) !== 'ml-dsa-65' ||
    input.recipientKey !== messageKeyId(pins.recipient) ||
    !verify(
      null,
      signedMessageBytes(binding, input.ciphertext, input.tag),
      pins.sender,
      Buffer.from(input.signature, 'base64url'),
    )
  )
    throw new Error('validation_failed');
  return binding;
}
