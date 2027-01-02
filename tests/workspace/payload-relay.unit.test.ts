import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, sign, type KeyObject } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect as connectTcp } from 'node:net';
import { connect, type Server, type TLSSocket } from 'node:tls';
import { Pool } from 'pg';
import { afterEach, expect, it, vi } from 'vitest';
import { assertValidDeploymentConfig, loadDeploymentConfig } from '@agentdb/deployment';
import { buildApiRuntime } from '../../services/agentdb/src/wiring/api-runtime.ts';
import {
  connectPayloadRelay,
  createPayloadRelay,
  MAX_RELAY_HELLO_BYTES,
  MAX_RELAY_PRE_JOIN_BYTES,
  type PayloadRelayConnection,
  type PayloadRelayOptions,
  type RelayMessage,
  type RelayRole,
} from '../../packages/platform-runtime/src/payload-relay.ts';
import { PQ_TLS_POLICY } from '../../packages/platform-runtime/src/pq-tls.ts';
import {
  joinPayloadSession,
  offerPayloadSession,
  type PayloadAlgorithm,
  type PayloadKeys,
  type SignedShare,
} from '../../packages/sdk/src/payload-session.ts';
import {
  parsePayloadRelayPort,
  relayPoolConfig,
  startPayloadRelay,
} from '../../services/agentdb/src/wiring/payload-relay-runtime.ts';

// End to end through the relay over real loopback TLS: hybrid TLS hops, envelope sessions
// signed with the endpoints' ML-DSA-65 keys, and the end-to-end payload session inside.
// ChaCha20-Poly1305 keeps the payload cipher independent of the host's AES support.
const cipher: PayloadAlgorithm = 'chacha20-poly1305';
const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const step of cleanup.splice(0).reverse()) step();
  vi.unstubAllEnvs();
});

function identity() {
  const privateKey = createPrivateKey(
    execFileSync('openssl', ['genpkey', '-algorithm', 'ML-DSA-65']),
  );
  return { privateKey, publicKey: createPublicKey(privateKey) };
}

const client = identity();
const agent = identity();
const stranger = identity();
const route = { tenantId: 'tenant-a', agentId: 'agent-a', clientId: 'client-a' };
const keys: PayloadKeys = { client: client.publicKey, agent: agent.publicKey };

const dir = mkdtempSync(join(tmpdir(), 'payload-relay-'));
const certFile = join(dir, 'cert.pem');
const keyFile = join(dir, 'key.pem');
execFileSync('openssl', [
  'req',
  '-x509',
  '-newkey',
  'ML-DSA-65',
  '-nodes',
  '-days',
  '1',
  '-subj',
  '/CN=example.com',
  '-addext',
  'subjectAltName=DNS:example.com',
  '-keyout',
  keyFile,
  '-out',
  certFile,
]);
const ca = readFileSync(certFile);
process.once('exit', () => rmSync(dir, { recursive: true, force: true }));

interface Relay {
  port: number;
  /** The relay's server-side sockets, in the order their TLS handshakes completed. */
  accepted: TLSSocket[];
  refused: { reason: string; role: RelayRole | undefined }[];
  agentWaiting(): Promise<void>;
}

async function startRelay(extra: Partial<PayloadRelayOptions> = {}): Promise<Relay> {
  const refused: Relay['refused'] = [];
  let waiting = Promise.withResolvers<void>();
  const server: Server = createPayloadRelay({
    env: { AGENTDB_TLS_CERT_FILE: certFile, AGENTDB_TLS_KEY_FILE: keyFile },
    resolveKeys: async (candidate) => {
      if (JSON.stringify(candidate) !== JSON.stringify(route)) throw new Error('Unknown route');
      return keys;
    },
    ...extra,
    onAgentWaiting: () => waiting.resolve(),
    onRefused: (error, role) => refused.push({ reason: error.message, role }),
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  cleanup.push(() => server.close());
  const accepted: TLSSocket[] = [];
  server.on('secureConnection', (socket: TLSSocket) => accepted.push(socket));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no relay address');
  return {
    port: address.port,
    accepted,
    refused,
    async agentWaiting() {
      await waiting.promise;
      waiting = Promise.withResolvers<void>();
    },
  };
}

async function enter(
  relay: Relay,
  role: RelayRole,
  signingKey: KeyObject,
  target = route,
): Promise<PayloadRelayConnection> {
  const connection = await connectPayloadRelay({
    host: '127.0.0.1',
    port: relay.port,
    ca,
    servername: 'example.com',
    role,
    route: target,
    signingKey,
  });
  cleanup.push(() => connection.close());
  return connection;
}

async function expectMessage<T extends RelayMessage['type']>(
  connection: PayloadRelayConnection,
  type: T,
): Promise<Extract<RelayMessage, { type: T }>> {
  const message = await connection.next();
  expect(message.type).toBe(type);
  return message as Extract<RelayMessage, { type: T }>;
}

/** Pairs an agent and a client and runs the handshake up to the agent's signed offer. */
async function paired(relay: Relay) {
  const agentSide = await enter(relay, 'agent', agent.privateKey);
  await relay.agentWaiting();
  const clientSide = await enter(relay, 'client', client.privateKey);
  await expectMessage(agentSide, 'open');
  return { agentSide, clientSide };
}

function closedWithin(connection: PayloadRelayConnection) {
  return expect(connection.next()).rejects.toThrow('Relay connection closed');
}

function encode(...values: unknown[]) {
  return Buffer.from(JSON.stringify(values));
}

it('forwards a signed payload session end to end in both directions', async () => {
  const relay = await startRelay();
  const { agentSide, clientSide } = await paired(relay);
  const offerer = offerPayloadSession(route, keys, agent.privateKey, cipher);
  agentSide.post({ type: 'offer', offer: offerer.offer });

  const { offer } = await expectMessage(clientSide, 'offer');
  expect(offer).toEqual(offerer.offer);
  const joined = joinPayloadSession(route, keys, client.privateKey, cipher, offer);
  clientSide.post({ type: 'reply', reply: joined.reply });
  clientSide.post({ type: 'frame', frame: joined.channel.seal(Buffer.from('request-1')) });
  clientSide.post({ type: 'frame', frame: joined.channel.seal(Buffer.from('request-2')) });

  const { reply } = await expectMessage(agentSide, 'reply');
  const channel = offerer.accept(reply);
  for (const expected of ['request-1', 'request-2']) {
    const { frame } = await expectMessage(agentSide, 'frame');
    expect(channel.open(frame).toString()).toBe(expected);
  }
  agentSide.post({ type: 'frame', frame: channel.seal(Buffer.from('response-1')) });
  const { frame } = await expectMessage(clientSide, 'frame');
  expect(joined.channel.open(frame).toString()).toBe('response-1');
  expect(relay.refused).toEqual([]);
});

it('refuses an offer with a forged agent signature before it reaches the client', async () => {
  const relay = await startRelay();
  const { agentSide, clientSide } = await paired(relay);
  const forged = offerPayloadSession(route, keys, stranger.privateKey, cipher).offer;
  agentSide.post({ type: 'offer', offer: forged });
  await closedWithin(clientSide);
  await closedWithin(agentSide);
  expect(relay.refused).toEqual([{ reason: 'Invalid handshake signature', role: 'agent' }]);
});

it('refuses downgraded offers even when the agent signed them', async () => {
  // A cipher the relay does not allow.
  const aesOnly = await startRelay({ allowedAlgorithms: ['aes-256-gcm'] });
  const first = await paired(aesOnly);
  first.agentSide.post({
    type: 'offer',
    offer: offerPayloadSession(route, keys, agent.privateKey, cipher).offer,
  });
  await closedWithin(first.clientSide);
  expect(aesOnly.refused).toEqual([{ reason: 'Payload session downgrade refused', role: 'agent' }]);

  // A weaker suite label, correctly signed by the registered agent key.
  const relay = await startRelay();
  const second = await paired(relay);
  const genuine = offerPayloadSession(route, keys, agent.privateKey, cipher).offer;
  const pins = [keys.client, keys.agent].map((key) =>
    key.export({ type: 'spki', format: 'der' }).toString('base64url'),
  );
  const context = encode(
    'agentdb/v1/X25519/ML-DSA-65',
    cipher,
    route.tenantId,
    route.agentId,
    route.clientId,
    ...pins,
  ).toString('base64url');
  const downgraded: SignedShare = {
    ...genuine,
    context,
    signature: sign(
      null,
      encode('offer', context, genuine.session, genuine.share),
      agent.privateKey,
    ).toString('base64url'),
  };
  second.agentSide.post({ type: 'offer', offer: downgraded });
  await closedWithin(second.clientSide);
  expect(relay.refused).toEqual([{ reason: 'Payload session downgrade refused', role: 'agent' }]);
});

it('refuses a reply with a forged client signature before it reaches the agent', async () => {
  const relay = await startRelay();
  const { agentSide, clientSide } = await paired(relay);
  const offerer = offerPayloadSession(route, keys, agent.privateKey, cipher);
  agentSide.post({ type: 'offer', offer: offerer.offer });
  const { offer } = await expectMessage(clientSide, 'offer');
  const forged = joinPayloadSession(route, keys, stranger.privateKey, cipher, offer);
  clientSide.post({ type: 'reply', reply: forged.reply });
  await closedWithin(agentSide);
  await closedWithin(clientSide);
  expect(relay.refused).toEqual([{ reason: 'Invalid handshake signature', role: 'client' }]);
});

it('refuses a hop signed with an unregistered key without using up the waiting agent', async () => {
  const relay = await startRelay();
  const agentSide = await enter(relay, 'agent', agent.privateKey);
  await relay.agentWaiting();
  const impostor = await enter(relay, 'client', stranger.privateKey);
  await closedWithin(impostor);
  expect(relay.refused).toEqual([{ reason: 'Invalid envelope signature', role: 'client' }]);

  const clientSide = await enter(relay, 'client', client.privateKey);
  await expectMessage(agentSide, 'open');
  const offerer = offerPayloadSession(route, keys, agent.privateKey, cipher);
  agentSide.post({ type: 'offer', offer: offerer.offer });
  expect((await expectMessage(clientSide, 'offer')).offer).toEqual(offerer.offer);
});

it('refuses unknown routes, a second agent, and a client with no agent', async () => {
  const relay = await startRelay();
  const unknown = await enter(relay, 'client', client.privateKey, { ...route, tenantId: 'other' });
  await closedWithin(unknown);
  const lonely = await enter(relay, 'client', client.privateKey);
  await closedWithin(lonely);
  await enter(relay, 'agent', agent.privateKey);
  await relay.agentWaiting();
  const second = await enter(relay, 'agent', agent.privateKey);
  await closedWithin(second);
  expect(relay.refused).toEqual([
    { reason: 'Unknown route', role: 'client' },
    { reason: 'No agent waiting on this route', role: 'client' },
    { reason: 'Agent already waiting on this route', role: 'agent' },
  ]);
});

it('refuses frames before the handshake, replayed frames, and an offer out of turn', async () => {
  const early = await startRelay();
  const first = await paired(early);
  const offerer = offerPayloadSession(route, keys, agent.privateKey, cipher);
  first.agentSide.post({
    type: 'frame',
    frame: { sequence: 0, ciphertext: 'AA', tag: 'A'.repeat(22) },
  });
  await closedWithin(first.clientSide);
  expect(early.refused).toEqual([{ reason: 'Relay frame refused', role: 'agent' }]);

  const relay = await startRelay();
  const { agentSide, clientSide } = await paired(relay);
  agentSide.post({ type: 'offer', offer: offerer.offer });
  const { offer } = await expectMessage(clientSide, 'offer');
  const joined = joinPayloadSession(route, keys, client.privateKey, cipher, offer);
  clientSide.post({ type: 'reply', reply: joined.reply });
  const frame = joined.channel.seal(Buffer.from('once'));
  clientSide.post({ type: 'frame', frame });
  clientSide.post({ type: 'frame', frame });
  const channel = offerer.accept((await expectMessage(agentSide, 'reply')).reply);
  expect(channel.open((await expectMessage(agentSide, 'frame')).frame).toString()).toBe('once');
  await closedWithin(agentSide);
  expect(relay.refused).toEqual([{ reason: 'Relay frame refused', role: 'client' }]);

  const turn = await startRelay();
  const third = await paired(turn);
  third.clientSide.post({ type: 'offer', offer: offerer.offer });
  await closedWithin(third.agentSide);
  expect(turn.refused).toEqual([{ reason: 'Unexpected relay message', role: 'client' }]);
});

it('delivers a frame altered in transit only as an end-to-end decryption failure', async () => {
  const relay = await startRelay();
  const { agentSide, clientSide } = await paired(relay);
  const offerer = offerPayloadSession(route, keys, agent.privateKey, cipher);
  agentSide.post({ type: 'offer', offer: offerer.offer });
  const joined = joinPayloadSession(
    route,
    keys,
    client.privateKey,
    cipher,
    (await expectMessage(clientSide, 'offer')).offer,
  );
  clientSide.post({ type: 'reply', reply: joined.reply });
  const sealed = joined.channel.seal(Buffer.from('payload'));
  const bytes = Buffer.from(sealed.ciphertext, 'base64url');
  bytes[0]! ^= 1;
  clientSide.post({ type: 'frame', frame: { ...sealed, ciphertext: bytes.toString('base64url') } });
  const channel = offerer.accept((await expectMessage(agentSide, 'reply')).reply);
  const { frame } = await expectMessage(agentSide, 'frame');
  expect(() => channel.open(frame)).toThrow();
});

it('refuses classical, AES-128 and TLS 1.2 clients at the TLS handshake', async () => {
  const relay = await startRelay();
  for (const downgrade of [
    { ecdhCurve: 'X25519' },
    { ciphers: 'TLS_AES_128_GCM_SHA256' },
    { maxVersion: 'TLSv1.2' as const, minVersion: 'TLSv1.2' as const },
  ]) {
    const socket = connect({
      host: '127.0.0.1',
      port: relay.port,
      ca,
      servername: 'example.com',
      ...downgrade,
    });
    cleanup.push(() => socket.destroy());
    const [error] = (await once(socket, 'error')) as [Error];
    expect(error).toBeInstanceOf(Error);
  }
});

/** Runs the handshake through the relay and returns both ends of the payload channel. */
async function established(relay: Relay) {
  const { agentSide, clientSide } = await paired(relay);
  const offerer = offerPayloadSession(route, keys, agent.privateKey, cipher);
  agentSide.post({ type: 'offer', offer: offerer.offer });
  const joined = joinPayloadSession(
    route,
    keys,
    client.privateKey,
    cipher,
    (await expectMessage(clientSide, 'offer')).offer,
  );
  clientSide.post({ type: 'reply', reply: joined.reply });
  const channel = offerer.accept((await expectMessage(agentSide, 'reply')).reply);
  return { agentSide, clientSide, agentChannel: channel, clientChannel: joined.channel };
}

it('stops reading a sender behind a stalled receiver and closes the pair, holding a bounded buffer', async () => {
  const relay = await startRelay({ maxPendingBytes: 1 << 20, stallTimeoutMs: 1_000 });
  const { agentSide, clientSide, agentChannel } = await established(relay);
  clientSide.socket.pause(); // The client stops reading.
  const started = Date.now();
  const chunk = Buffer.alloc(256 * 1024, 7);
  for (let i = 0; i < 48; i++) agentSide.post({ type: 'frame', frame: agentChannel.seal(chunk) });
  await new Promise((resolve) => setTimeout(resolve, 300));
  // The relay stopped reading the agent, so the backlog stays with the agent, not the relay.
  expect(agentSide.socket.writableLength).toBeGreaterThan(4 << 20);
  // The relay destroys the pair with the agent's backlog unread, so the agent sees a reset.
  await expect(agentSide.next()).rejects.toThrow(/Relay connection closed|ECONNRESET|EPIPE/);
  expect(Date.now() - started).toBeLessThan(10_000);
  expect(relay.refused).toEqual([{ reason: 'Relay receiver stalled', role: 'agent' }]);
  clientSide.socket.resume();
  if (!clientSide.socket.destroyed) await once(clientSide.socket, 'close');
});

it('keeps forwarding once a slow receiver drains', async () => {
  const relay = await startRelay({ maxPendingBytes: 8 << 20, stallTimeoutMs: 5_000 });
  const { agentSide, clientSide, agentChannel, clientChannel } = await established(relay);
  clientSide.socket.pause();
  const chunk = Buffer.alloc(256 * 1024, 3);
  for (let i = 0; i < 12; i++) agentSide.post({ type: 'frame', frame: agentChannel.seal(chunk) });
  await new Promise((resolve) => setTimeout(resolve, 300));
  clientSide.socket.resume();
  for (let i = 0; i < 12; i++)
    expect(clientChannel.open((await expectMessage(clientSide, 'frame')).frame)).toEqual(chunk);
  expect(relay.refused).toEqual([]);
});

it('ends idle authenticated pairs and unresponsive sockets when the API runtime stops the relay', async () => {
  const runtime = await startPayloadRelay(
    {
      AGENTDB_PAYLOAD_RELAY_PORT: '0',
      AGENTDB_API_HOST: '127.0.0.1',
      AGENTDB_TLS_CERT_FILE: certFile,
      AGENTDB_TLS_KEY_FILE: keyFile,
    },
    {} as Pool,
    undefined,
    { resolveKeys: async () => keys, shutdownGraceMs: 1_000 },
  );
  if (!runtime) throw new Error('relay not started');
  const relay = { port: runtime.address().port } as Relay;
  const agentSide = await enter(relay, 'agent', agent.privateKey);
  const opened = agentSide.next();
  let clientSide: PayloadRelayConnection | undefined;
  for (let attempt = 0; !clientSide; attempt++) {
    const candidate = await enter(relay, 'client', client.privateKey);
    const outcome = await Promise.race([
      opened.then(() => 'paired'),
      candidate.next().then(
        () => 'message',
        () => 'closed',
      ),
    ]);
    if (outcome === 'paired') clientSide = candidate;
    else if (attempt > 20) throw new Error('client never paired');
    else await new Promise((resolve) => setTimeout(resolve, 100));
  }
  // A peer that never closes its side: only the grace period ends it.
  const stubborn = connectTcp({ host: '127.0.0.1', port: relay.port, allowHalfOpen: true });
  cleanup.push(() => stubborn.destroy());
  await once(stubborn, 'connect');

  const started = Date.now();
  const peersClosed = Promise.all(
    [agentSide, clientSide].map((side) =>
      once(side.socket, 'close').then(() => Date.now() - started),
    ),
  );
  await runtime.close();
  const elapsed = Date.now() - started;
  // Cooperative peers are ended at once; only the stubborn socket waits for the grace period.
  for (const closedAfter of await peersClosed) expect(closedAfter).toBeLessThan(500);
  expect(elapsed).toBeGreaterThanOrEqual(900);
  expect(elapsed).toBeLessThan(3_000);
  await expect(agentSide.next()).rejects.toThrow('Relay connection closed');
  await expect(clientSide.next()).rejects.toThrow('Relay connection closed');
});

it('leaves no listeners behind across repeated pause and drain cycles', async () => {
  const relay = await startRelay();
  const { agentSide, clientSide, agentChannel, clientChannel } = await established(relay);
  const agentRelaySocket = relay.accepted[0]!; // The agent joined first.
  const baseline = agentRelaySocket.listenerCount('close');
  let pauses = 0;
  const pause = agentRelaySocket.pause.bind(agentRelaySocket);
  agentRelaySocket.pause = () => {
    pauses++;
    return pause();
  };
  // A 64 KiB frame exceeds the socket's high-water mark, so every forward pauses the agent
  // until the client drains it.
  const chunk = Buffer.alloc(64 * 1024, 5);
  for (let cycle = 0; cycle < 25; cycle++) {
    agentSide.post({ type: 'frame', frame: agentChannel.seal(chunk) });
    expect(clientChannel.open((await expectMessage(clientSide, 'frame')).frame)).toEqual(chunk);
  }
  expect(pauses).toBeGreaterThanOrEqual(20);
  expect(agentRelaySocket.listenerCount('close')).toBeLessThanOrEqual(baseline);
  expect(relay.refused).toEqual([]);
});

it('refuses connections over the handshake cap and bounds the key lookups they start', async () => {
  let lookups = 0;
  const blocked: (() => void)[] = [];
  const relay = await startRelay({
    maxPendingHandshakes: 2,
    resolveKeys: () => {
      lookups++;
      return new Promise((_, reject) => blocked.push(() => reject(new Error('Unknown route'))));
    },
  });
  const until = async (condition: () => boolean) => {
    for (let i = 0; i < 200 && !condition(); i++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    expect(condition()).toBe(true);
  };
  const open = async () => {
    try {
      return await enter(relay, 'client', client.privateKey);
    } catch {
      return undefined; // Refused before the TLS handshake completed.
    }
  };
  const held = [await open(), await open()];
  await until(() => lookups === 2);
  for (let i = 0; i < 3; i++) await open();
  await until(() => relay.refused.length === 3);
  expect(relay.refused).toEqual(
    Array(3).fill({ reason: 'Relay handshake limit reached', role: undefined }),
  );
  expect(lookups).toBe(2);
  // Once the pending lookups end, their connections close and free the slots.
  for (const release of blocked.splice(0)) release();
  for (const connection of held) if (connection) await closedWithin(connection);
  await open();
  await until(() => lookups === 3);
});

/** Opens a bare hybrid TLS connection to the relay, below the relay protocol. */
async function rawTls(relay: Relay): Promise<TLSSocket> {
  const socket = connect({
    ...PQ_TLS_POLICY,
    host: '127.0.0.1',
    port: relay.port,
    ca,
    servername: 'example.com',
  });
  cleanup.push(() => socket.destroy());
  await once(socket, 'secureConnect');
  return socket;
}

async function until(condition: () => boolean) {
  for (let i = 0; i < 300 && !condition(); i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  expect(condition()).toBe(true);
}

it('refuses a hello larger than 4 KiB before buffering it or looking up keys', async () => {
  let lookups = 0;
  const relay = await startRelay({
    resolveKeys: async () => {
      lookups++;
      return keys;
    },
  });
  // Only the 4-byte length header: the relay refuses on the announced size, so an
  // unauthenticated peer cannot make it hold up to the 1 MiB frame limit.
  const header = Buffer.alloc(4);
  header.writeUInt32BE(MAX_RELAY_HELLO_BYTES + 1);
  const oversized = await rawTls(relay);
  oversized.write(header);
  await once(oversized, 'close');
  expect(relay.refused).toEqual([{ reason: 'Relay frame size refused', role: undefined }]);
  expect(lookups).toBe(0);
  // A hello padded to exactly the limit is still read (and refused only as malformed).
  const padded = Buffer.from(
    JSON.stringify({ protocol: 'agentdb-relay-v1', role: 'client', pad: '' }),
  );
  const atLimit = Buffer.alloc(MAX_RELAY_HELLO_BYTES, 0x20);
  padded.copy(atLimit);
  header.writeUInt32BE(atLimit.length);
  const exact = await rawTls(relay);
  exact.write(Buffer.concat([header, atLimit]));
  await once(exact, 'close');
  expect(relay.refused.at(-1)).toEqual({ reason: 'Malformed relay hello', role: undefined });
  // Real endpoints are unaffected.
  await established(relay);
  expect(lookups).toBe(2);
});

it('refuses hellos beyond the concurrent key lookup limit while real endpoints still pair', async () => {
  const other = { ...route, clientId: 'client-b' };
  let inFlight = 0;
  let peak = 0;
  const blocked: (() => void)[] = [];
  const relay = await startRelay({
    maxConcurrentLookups: 2,
    resolveKeys: async (candidate) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      try {
        if (candidate.clientId === other.clientId)
          await new Promise<void>((resolve) => blocked.push(resolve));
        return keys;
      } finally {
        inFlight--;
      }
    },
  });
  // Two slow lookups fill the limit; the third hello is refused with a reason.
  const slow = [
    await enter(relay, 'client', client.privateKey, other),
    await enter(relay, 'client', client.privateKey, other),
  ];
  await until(() => blocked.length === 2);
  const refusedLookup = await enter(relay, 'client', client.privateKey, other);
  await closedWithin(refusedLookup);
  expect(relay.refused).toEqual([{ reason: 'Relay key lookup limit reached', role: 'client' }]);
  // One slot frees; a real agent and client pair through it while the other lookup hangs.
  blocked.shift()!();
  await closedWithin(slow[0]!); // No agent waits on that route.
  const { agentSide, clientSide, agentChannel, clientChannel } = await established(relay);
  const payload = Buffer.from('still pairing');
  agentSide.post({ type: 'frame', frame: agentChannel.seal(payload) });
  expect(clientChannel.open((await expectMessage(clientSide, 'frame')).frame)).toEqual(payload);
  expect(peak).toBe(2);
  blocked.shift()!();
  await closedWithin(slow[1]!);
});

it('caps open connections and reports the dropped ones', async () => {
  const relay = await startRelay({ maxConnections: 2 });
  const held = [await rawTls(relay), await rawTls(relay)];
  const dropped = connectTcp({ host: '127.0.0.1', port: relay.port });
  cleanup.push(() => dropped.destroy());
  await once(dropped, 'close');
  await until(() => relay.refused.length === 1);
  expect(relay.refused).toEqual([{ reason: 'Relay connection limit reached', role: undefined }]);
  for (const socket of held) socket.destroy();
});

it('refuses a record over 16 KiB before the join is authenticated, then allows 1 MiB frames', async () => {
  const relay = await startRelay();
  const frame = (body: Buffer) => {
    const header = Buffer.alloc(4);
    header.writeUInt32BE(body.length);
    return Buffer.concat([header, body]);
  };
  const hello = frame(
    Buffer.from(JSON.stringify({ protocol: 'agentdb-relay-v1', role: 'agent', ...route })),
  );
  // A valid hello, then only the header of an oversized "join": refused on the announced
  // size, before the relay buffers it (earlier, up to four 1 MiB records were accepted).
  const header = Buffer.alloc(4);
  header.writeUInt32BE(MAX_RELAY_PRE_JOIN_BYTES + 1);
  const early = await rawTls(relay);
  early.write(Buffer.concat([hello, header]));
  await once(early, 'close');
  expect(relay.refused).toEqual([{ reason: 'Relay frame size refused', role: 'agent' }]);
  // Once joined, a paired session still carries frames far above the pre-join limit.
  const { agentSide, clientSide, agentChannel, clientChannel } = await established(relay);
  const big = Buffer.alloc(256 * 1024, 7);
  clientSide.post({ type: 'frame', frame: clientChannel.seal(big) });
  expect(agentChannel.open((await expectMessage(agentSide, 'frame')).frame)).toEqual(big);
  expect(relay.refused).toHaveLength(1);
});

it('looks keys up through its own pool, never the core pool it is given', async () => {
  let coreUsed = 0;
  const corePool = {
    // Settings only: the relay copies them into a pool of its own. Nothing listens on port 9.
    options: { host: '127.0.0.1', port: 9, user: 'agentdb_api', database: 'agentdb', min: 2 },
    connect: () => {
      coreUsed++;
      throw new Error('core pool used');
    },
    query: () => {
      coreUsed++;
      throw new Error('core pool used');
    },
  } as unknown as Pool;
  const reasons: string[] = [];
  const runtime = await startPayloadRelay(
    {
      AGENTDB_PAYLOAD_RELAY_PORT: '0',
      AGENTDB_API_HOST: '127.0.0.1',
      AGENTDB_TLS_CERT_FILE: certFile,
      AGENTDB_TLS_KEY_FILE: keyFile,
    },
    corePool,
    { log: (entry) => reasons.push(String(entry.attributes?.['reason'])) } as never,
  );
  if (!runtime) throw new Error('relay not started');
  const uuid = '00000000-0000-4000-8000-00000000000';
  const connection = await enter(
    { port: runtime.address().port } as Relay,
    'client',
    client.privateKey,
    { tenantId: `${uuid}1`, agentId: `${uuid}2`, clientId: `${uuid}3` },
  );
  await closedWithin(connection);
  await runtime.close();
  expect(coreUsed).toBe(0);
  expect(reasons).toHaveLength(1);
  expect(reasons[0]).not.toBe('core pool used');
  await expect(
    startPayloadRelay(
      { AGENTDB_PAYLOAD_RELAY_PORT: '0', AGENTDB_PAYLOAD_RELAY_POOL_MAX: '0' },
      corePool,
    ),
  ).rejects.toThrow('AGENTDB_PAYLOAD_RELAY_POOL_MAX');
});

it('keeps the core pool password in the relay pool settings', async () => {
  // pg.Pool hides the password as a non-enumerable option: a plain spread loses it, and the
  // relay's key lookups then fail with "client password must be a string".
  const core = new Pool({
    host: '127.0.0.1',
    port: 9,
    user: 'agentdb_api',
    password: 'pw',
    min: 2,
  });
  try {
    expect({ ...core.options }.password).toBeUndefined();
    expect(relayPoolConfig(core.options, 4)).toMatchObject({
      host: '127.0.0.1',
      port: 9,
      user: 'agentdb_api',
      password: 'pw',
      max: 4,
      min: 0,
    });
  } finally {
    await core.end();
  }
});

// A bad AGENTDB_PAYLOAD_RELAY_PORT must fail start() before the API, its probes or the
// database pools open anything, not after the API is already serving.
const productPort = 18_180;
const probePort = 18_181;

function runtimeEnv(overrides: Record<string, string>): NodeJS.ProcessEnv {
  return {
    AGENTDB_DEPLOYMENT_MODE: 'test',
    AGENTDB_PG_HOST: '127.0.0.1',
    // Nothing listens here: reaching the pools would fail with another message.
    POSTGRES_HOST_PORT: '9',
    POSTGRES_DB: 'agentdb',
    AGENTDB_API_HOST: '127.0.0.1',
    AGENTDB_API_PRODUCT_PORT: String(productPort),
    AGENTDB_API_PROBE_PORT: String(probePort),
    AGENTDB_COORDINATOR_PRODUCT_PORT: '18182',
    AGENTDB_COORDINATOR_PROBE_PORT: '18183',
    AGENTDB_OIDC_ISSUER: 'agentdb.local',
    AGENTDB_OIDC_AUDIENCE: 'agentdb-api',
    AGENTDB_OIDC_ALGORITHMS: 'ML-DSA-65',
    AGENTDB_OIDC_JWKS_URI: 'https://idp.example/.well-known/jwks.json',
    AGENTDB_WORKER_CREDENTIAL: 'worker-secret',
    AGENTDB_PROVIDER_CALLBACK_SECRET: 'callback-secret',
    AGENTDB_OBJECT_STORE_ENDPOINT: 'http://127.0.0.1:9000',
    AGENTDB_OBJECT_STORE_BUCKET: 'agentdb-artifacts',
    AGENTDB_OBJECT_STORE_ACCESS_KEY: 'access-key',
    AGENTDB_OBJECT_STORE_SECRET_KEY: 'secret-key',
    AGENTDB_PASSWORD_agentdb_api: 'api-core',
    AGENTDB_PASSWORD_agentdb_queue_api: 'api-queue',
    AGENTDB_PASSWORD_agentdb_coordinator: 'coord-core',
    AGENTDB_PASSWORD_agentdb_queue_coordinator: 'coord-queue',
    AGENTDB_PASSWORD_agentdb_migrator: 'migrator',
    AGENTDB_PASSWORD_agentdb_queue_migrator: 'queue-migrator',
    AGENTDB_TELEMETRY_EXPORTER: 'none',
    AGENTDB_RECOVERY_MODE: 'active',
    ...overrides,
  };
}

async function portListening(port: number): Promise<boolean> {
  const socket = connectTcp({ host: '127.0.0.1', port });
  try {
    await once(socket, 'connect');
    return true;
  } catch {
    return false;
  } finally {
    socket.destroy();
  }
}

it('parses the relay port and refuses values that are not TCP ports', () => {
  expect(parsePayloadRelayPort({})).toBeUndefined();
  expect(parsePayloadRelayPort({ AGENTDB_PAYLOAD_RELAY_PORT: '' })).toBeUndefined();
  expect(parsePayloadRelayPort({ AGENTDB_PAYLOAD_RELAY_PORT: '0' })).toBe(0);
  expect(parsePayloadRelayPort({ AGENTDB_PAYLOAD_RELAY_PORT: '8443' })).toBe(8443);
  for (const bad of ['65536', '-1', '1e3', ' 80', '80x', '0x50'])
    expect(() => parsePayloadRelayPort({ AGENTDB_PAYLOAD_RELAY_PORT: bad })).toThrow(
      'AGENTDB_PAYLOAD_RELAY_PORT must be a TCP port',
    );
});

it('fails start on a bad relay port before anything listens', async () => {
  for (const port of [productPort, probePort]) expect(await portListening(port)).toBe(false);
  const values = runtimeEnv({ AGENTDB_PAYLOAD_RELAY_PORT: '70000' });
  // The runtime reads its secrets from process.env.
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
  const config = assertValidDeploymentConfig(loadDeploymentConfig({ env: values }));
  const runtime = buildApiRuntime(config);
  try {
    await expect(runtime.start()).rejects.toThrow('AGENTDB_PAYLOAD_RELAY_PORT must be a TCP port');
    for (const port of [productPort, probePort]) expect(await portListening(port)).toBe(false);
  } finally {
    await runtime.stop();
  }
});
