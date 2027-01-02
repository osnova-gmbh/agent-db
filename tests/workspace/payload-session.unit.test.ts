import { generateKeyPairSync } from 'node:crypto';
import { expect, it } from 'vitest';
import {
  offerPayloadSession,
  joinPayloadSession,
  verifyPayloadOffer,
  verifyPayloadReply,
} from '../../packages/sdk/src/payload-session.js';

const route = { tenantId: 'tenant', agentId: 'agent', clientId: 'client' };
const agent = generateKeyPairSync('ml-dsa-65' as never);
const client = generateKeyPairSync('ml-dsa-65' as never);
const keys = { agent: agent.publicKey, client: client.publicKey };
const algorithm = 'chacha20-poly1305';
function setup() {
  const receiver = offerPayloadSession(route, keys, agent.privateKey, algorithm);
  const sender = joinPayloadSession(route, keys, client.privateKey, algorithm, receiver.offer);
  return { receiver, sender };
}
it('relays opaque frames in both directions after one handshake', () => {
  const { receiver, sender } = setup();
  const runtime = receiver.accept(sender.reply);
  for (const value of ['one', 'two']) {
    const frame = JSON.parse(JSON.stringify(sender.channel.seal(Buffer.from(value))));
    expect(runtime.open(frame).toString()).toBe(value);
    expect(sender.channel.open(runtime.seal(Buffer.from(value))).toString()).toBe(value);
  }
  runtime.close();
  expect(() => runtime.seal(Buffer.alloc(1))).toThrow();
});
it('rejects duplicate handshakes, replay, sequence reuse and corrupted frames', () => {
  const { receiver, sender } = setup();
  const runtime = receiver.accept(sender.reply);
  expect(() => receiver.accept(sender.reply)).toThrow();
  const frame = sender.channel.seal(Buffer.from('payload'));
  expect(() => runtime.open({ ...frame, ciphertext: 'AAAA' })).toThrow();
  expect(() => runtime.open({ ...frame, tag: 'AAAA' })).toThrow();
  expect(runtime.open(frame).toString()).toBe('payload');
  expect(() => runtime.open(frame)).toThrow();
  expect(() => runtime.open({ ...frame, sequence: 1 })).toThrow();
});
it('requires the pinned route, signed hybrid share and exact suite', () => {
  const { receiver, sender } = setup();
  const { offer } = receiver;
  for (const other of [
    { ...route, tenantId: 'other' },
    { ...route, agentId: 'other' },
  ]) {
    expect(() => joinPayloadSession(other, keys, client.privateKey, algorithm, offer)).toThrow();
  }
  expect(() =>
    joinPayloadSession(route, keys, client.privateKey, algorithm, { ...offer, share: 'AAAA' }),
  ).toThrow();
  expect(() =>
    joinPayloadSession(
      route,
      { ...keys, agent: generateKeyPairSync('ml-dsa-65' as never).publicKey },
      client.privateKey,
      algorithm,
      offer,
    ),
  ).toThrow();
  expect(() => receiver.accept({ ...sender.reply, share: 'AAAA' })).toThrow();
  expect(() => receiver.accept({ ...sender.reply, context: 'X25519' })).toThrow();
  expect(() =>
    offerPayloadSession(route, keys, agent.privateKey, 'aes-128-gcm' as never),
  ).toThrow();
});

it('resolves both SPKI pins and refuses missing or ambiguous registry results', async () => {
  const { resolvePayloadKeys } = await import('../../packages/database/src/payload-keys.js');
  const rows = Object.entries(keys).map(([role, key]) => ({
    role,
    public_key_spki: key.export({ format: 'der', type: 'spki' }),
  }));
  const db = { query: async () => ({ rows }) } as unknown as Parameters<
    typeof resolvePayloadKeys
  >[0];
  const resolved = await resolvePayloadKeys(db, route);
  expect(resolved.agent.equals(agent.publicKey)).toBe(true);
  expect(resolved.client.equals(client.publicKey)).toBe(true);
  rows.pop();
  await expect(resolvePayloadKeys(db, route)).rejects.toThrow();
  rows.push(...rows);
  await expect(resolvePayloadKeys(db, route)).rejects.toThrow();
});

it('refuses AES-GCM when OpenSSL CPU capability overrides could disable hardware AES', () => {
  const previous = process.env['OPENSSL_ia32cap'];
  process.env['OPENSSL_ia32cap'] = '~0x200000200000000';
  try {
    expect(() => offerPayloadSession(route, keys, agent.privateKey, 'aes-256-gcm')).toThrow(
      'Hardware AES-GCM required',
    );
  } finally {
    if (previous === undefined) delete process.env['OPENSSL_ia32cap'];
    else process.env['OPENSSL_ia32cap'] = previous;
  }
});
it('lets a relay verify offers and replies without keys of its own, refusing downgrades', () => {
  const { receiver, sender } = setup();
  const { offer } = receiver;
  expect(verifyPayloadOffer(route, keys, offer)).toBe(algorithm);
  expect(() => verifyPayloadOffer(route, keys, offer, ['aes-256-gcm'])).toThrow(
    'Payload session downgrade refused',
  );
  expect(() => verifyPayloadOffer({ ...route, clientId: 'other' }, keys, offer)).toThrow(
    'Payload session downgrade refused',
  );
  const truncated = offer.share.slice(0, -4);
  expect(() => verifyPayloadOffer(route, keys, { ...offer, share: truncated })).toThrow(
    'Malformed payload handshake',
  );
  expect(() =>
    joinPayloadSession(route, keys, client.privateKey, algorithm, { ...offer, share: truncated }),
  ).toThrow('Malformed payload handshake');
  const swapped = { ...offer, signature: sender.reply.signature };
  expect(() => verifyPayloadOffer(route, keys, swapped)).toThrow('Invalid handshake signature');
  verifyPayloadReply(keys, offer, sender.reply);
  expect(() =>
    verifyPayloadReply(keys, offer, { ...sender.reply, session: offer.share.slice(0, 43) }),
  ).toThrow();
  expect(() =>
    verifyPayloadReply({ ...keys, client: agent.publicKey }, offer, sender.reply),
  ).toThrow('Invalid handshake signature');
});
