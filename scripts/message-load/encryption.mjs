import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { generateMessageRecipient, sealMessage } from '../../packages/sdk/dist/index.js';

export function loadSenders(records, recipientId) {
  return new Map(
    records.map(
      ({ token, tenantId, principalId, signingKeyFile, recipientKey, recipientId: id }) => {
        if (!token || !tenantId || !principalId || !recipientId || id !== recipientId)
          throw new Error('Expected sender identity and recipient pin for each token');
        return [
          token,
          {
            tenantId,
            principalId,
            recipientId,
            signingKey: createPrivateKey(readFileSync(signingKeyFile)),
            recipient: Buffer.from(recipientKey, 'base64url'),
          },
        ];
      },
    ),
  );
}

export function fixtureSenders(identities, recipientId) {
  const recipient = generateMessageRecipient();
  const pins = [];
  const senders = new Map();
  for (const { token, tenantId, principalId } of identities) {
    const { publicKey, privateKey } = generateKeyPairSync('ml-dsa-65');
    senders.set(token, {
      tenantId,
      principalId,
      recipientId,
      signingKey: privateKey,
      recipient: recipient.publicKey,
    });
    pins.push({
      tenantId,
      principalId,
      sender: publicKey.export({ format: 'pem', type: 'spki' }),
      recipient: Buffer.from(recipient.publicKey).toString('base64url'),
    });
  }
  return { senders, pins, recipient };
}

export function sealLoadMessage(target, token, messageId, expiresAt, input) {
  const keys = target.senders.get(token);
  if (!keys || keys.recipientId !== target.recipient)
    throw new Error('Missing message recipient pin');
  return sealMessage(
    keys,
    { recipientId: target.recipient, messageId, operation: target.operation, input, expiresAt },
    keys.signingKey,
    keys.recipient,
  );
}
