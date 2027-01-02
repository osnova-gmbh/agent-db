import { once } from 'node:events';
import { createPrivateKey, type KeyObject } from 'node:crypto';
import { connect, createServer, type Server, type TLSSocket } from 'node:tls';
import {
  PAYLOAD_ALGORITHMS,
  verifyPayloadOffer,
  verifyPayloadReply,
  type PayloadAlgorithm,
  type PayloadFrame,
  type PayloadKeys,
  type PayloadRoute,
  type SignedShare,
} from '@agentdb/sdk';
import {
  createClientEnvelopeSession,
  createServerEnvelopeSession,
  type EnvelopeSession,
  type SignedEnvelope,
} from './pq-envelope.js';
import { PQ_TLS_POLICY, pqServerTls } from './pq-tls.js';

/**
 * Application relay for end-to-end payload sessions.
 *
 * Each hop (client to relay, agent to relay) is a hybrid TLS connection (X25519MLKEM768,
 * ML-DSA-65, AES-256-GCM) carrying an envelope session: records sealed with keys exported from
 * that TLS connection and signed with the sender's registered ML-DSA-65 key. Inside those
 * records travel the payload-session messages, which the relay cannot decrypt. The relay checks
 * each handshake message against the registered keys of the route before it forwards it:
 * the agent's signed offer (suite, cipher, route and key pins) and the client's signed reply.
 * Anything else (a forged signature, another suite or cipher, a replayed or reordered record,
 * a message out of turn) closes both connections, and nothing of it reaches the other side.
 */
export const PAYLOAD_RELAY_PROTOCOL = 'agentdb-relay-v1';
const AAD = Buffer.from(PAYLOAD_RELAY_PROTOCOL);
const DEFAULT_MAX_FRAME_BYTES = 1 << 20;
const DEFAULT_HELLO_TIMEOUT_MS = 10_000;
const DEFAULT_PAIR_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_PENDING_BYTES = 4 << 20;
const DEFAULT_STALL_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_PENDING_HANDSHAKES = 64;
/** A hello is a small JSON object (protocol, role and three ids of at most 128 characters). */
export const MAX_RELAY_HELLO_BYTES = 4 * 1024;
/**
 * Largest record read before the peer's join is authenticated. A join record (JSON with the
 * base64url ciphertext and an ML-DSA-65 signature) is about 5 KiB; later frames may be 1 MiB.
 */
export const MAX_RELAY_PRE_JOIN_BYTES = 16 * 1024;
const DEFAULT_MAX_CONCURRENT_LOOKUPS = 8;
const DEFAULT_MAX_CONNECTIONS = 1024;
const base64url = /^[A-Za-z0-9_-]+$/;

export type RelayRole = 'client' | 'agent';
export type RelayMessage =
  | { type: 'join' }
  | { type: 'open' }
  | { type: 'offer'; offer: SignedShare }
  | { type: 'reply'; reply: SignedShare }
  | { type: 'frame'; frame: PayloadFrame };
/** Looks up the registered ML-DSA-65 keys of the client and the agent of a route. */
export type PayloadKeyResolver = (route: PayloadRoute) => Promise<PayloadKeys>;

export interface PayloadRelayOptions {
  /** Supplies AGENTDB_TLS_CERT_FILE and AGENTDB_TLS_KEY_FILE (see pqServerTls). */
  env: NodeJS.ProcessEnv;
  resolveKeys: PayloadKeyResolver;
  /** Payload ciphers an offer may bind. Defaults to both supported ciphers. */
  allowedAlgorithms?: readonly PayloadAlgorithm[];
  maxFrameBytes?: number;
  helloTimeoutMs?: number;
  pairTimeoutMs?: number;
  /**
   * Most bytes the relay holds unsent for one receiver. When a receiver does not read, the relay
   * stops reading its sender (backpressure); a receiver past this budget closes the pair.
   */
  maxPendingBytes?: number;
  /** How long a sender may stay paused behind a receiver that does not read. */
  stallTimeoutMs?: number;
  /**
   * Most connections that may be between TLS accept and their authenticated join at once.
   * Each one can start a key lookup, so this bounds the lookups unauthenticated peers cause.
   */
  maxPendingHandshakes?: number;
  /**
   * Most key lookups that may run at once. A hello arriving while this many lookups are in
   * flight is refused ('Relay key lookup limit reached') instead of queueing on the database.
   */
  maxConcurrentLookups?: number;
  /** Most open TCP connections (server.maxConnections); the kernel drops the rest. */
  maxConnections?: number;
  /** Called once an authenticated agent waits for its client on a route. */
  onAgentWaiting?: (route: PayloadRoute) => void;
  /** Receives the reason each refused connection was closed. Never receives key material. */
  onRefused?: (error: Error, role: RelayRole | undefined) => void;
}

/** Returns false when the socket's buffer is full: the caller should wait for 'drain'. */
function writeFrame(socket: TLSSocket, body: Buffer): boolean {
  const header = Buffer.alloc(4);
  header.writeUInt32BE(body.length);
  return socket.write(Buffer.concat([header, body]));
}

function readFrames(
  socket: TLSSocket,
  maxBytes: number | (() => number),
  onFrame: (body: Buffer) => void,
  onError: (error: Error) => void,
): void {
  let buffered = Buffer.alloc(0);
  socket.on('data', (chunk: Buffer) => {
    buffered = Buffer.concat([buffered, chunk]);
    try {
      while (buffered.length >= 4 && !socket.destroyed) {
        const size = buffered.readUInt32BE(0);
        const limit = typeof maxBytes === 'number' ? maxBytes : maxBytes();
        if (size === 0 || size > limit) throw new Error('Relay frame size refused');
        if (buffered.length < 4 + size) break;
        const body = Buffer.from(buffered.subarray(4, 4 + size));
        buffered = buffered.subarray(4 + size);
        onFrame(body);
      }
    } catch (error) {
      onError(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

function exactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const actual = Object.keys(value).sort();
  return actual.length === keys.length && [...keys].sort().every((key, i) => actual[i] === key);
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && base64url.test(value);
}

function sequenceNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function encodeRelayRecord(record: SignedEnvelope): Buffer {
  return Buffer.from(
    JSON.stringify({
      sequence: record.sequence,
      ciphertext: record.ciphertext.toString('base64url'),
      tag: record.tag.toString('base64url'),
      signature: record.signature.toString('base64url'),
    }),
  );
}

export function decodeRelayRecord(body: Buffer): SignedEnvelope {
  const value: unknown = JSON.parse(body.toString('utf8'));
  if (
    !exactKeys(value, ['sequence', 'ciphertext', 'tag', 'signature']) ||
    !sequenceNumber(value['sequence']) ||
    !text(value['ciphertext']) ||
    !text(value['tag']) ||
    !text(value['signature'])
  )
    throw new Error('Malformed relay record');
  return {
    sequence: value['sequence'],
    ciphertext: Buffer.from(value['ciphertext'], 'base64url'),
    tag: Buffer.from(value['tag'], 'base64url'),
    signature: Buffer.from(value['signature'], 'base64url'),
  };
}

function share(value: unknown): value is SignedShare {
  return (
    exactKeys(value, ['context', 'session', 'share', 'signature']) &&
    text(value['context']) &&
    text(value['session']) &&
    text(value['share']) &&
    text(value['signature'])
  );
}

export function parseRelayMessage(payload: Buffer): RelayMessage {
  const value: unknown = JSON.parse(payload.toString('utf8'));
  if (exactKeys(value, ['type']) && (value['type'] === 'join' || value['type'] === 'open'))
    return { type: value['type'] };
  if (exactKeys(value, ['type', 'offer']) && value['type'] === 'offer' && share(value['offer']))
    return { type: 'offer', offer: value['offer'] };
  if (exactKeys(value, ['type', 'reply']) && value['type'] === 'reply' && share(value['reply']))
    return { type: 'reply', reply: value['reply'] };
  if (exactKeys(value, ['type', 'frame']) && value['type'] === 'frame') {
    const frame = value['frame'];
    if (
      exactKeys(frame, ['sequence', 'ciphertext', 'tag']) &&
      sequenceNumber(frame['sequence']) &&
      (frame['ciphertext'] === '' || text(frame['ciphertext'])) &&
      text(frame['tag']) &&
      Buffer.from(frame['tag'], 'base64url').length === 16
    )
      return {
        type: 'frame',
        frame: {
          sequence: frame['sequence'],
          ciphertext: frame['ciphertext'] as string,
          tag: frame['tag'],
        },
      };
  }
  throw new Error('Malformed relay message');
}

interface RelayHello {
  protocol: typeof PAYLOAD_RELAY_PROTOCOL;
  role: RelayRole;
  route: PayloadRoute;
}

function parseHello(body: Buffer): RelayHello {
  const value: unknown = JSON.parse(body.toString('utf8'));
  const id = (field: unknown): field is string =>
    typeof field === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(field);
  if (
    !exactKeys(value, ['protocol', 'role', 'tenantId', 'agentId', 'clientId']) ||
    value['protocol'] !== PAYLOAD_RELAY_PROTOCOL ||
    (value['role'] !== 'client' && value['role'] !== 'agent') ||
    !id(value['tenantId']) ||
    !id(value['agentId']) ||
    !id(value['clientId'])
  )
    throw new Error('Malformed relay hello');
  return {
    protocol: PAYLOAD_RELAY_PROTOCOL,
    role: value['role'],
    route: { tenantId: value['tenantId'], agentId: value['agentId'], clientId: value['clientId'] },
  };
}

function samePins(a: PayloadKeys, b: PayloadKeys): boolean {
  const pin = (key: KeyObject) => key.export({ type: 'spki', format: 'der' });
  return pin(a.client).equals(pin(b.client)) && pin(a.agent).equals(pin(b.agent));
}

interface Endpoint {
  readonly socket: TLSSocket;
  readonly route: PayloadRoute;
  readonly keys: PayloadKeys;
  readonly session: EnvelopeSession;
  onMessage: (message: RelayMessage) => void;
  /** Returns false when the receiver's buffer is full. */
  post(message: RelayMessage): boolean;
  fail(error: Error): void;
  paired?: () => void;
}

const unexpected = () => {
  throw new Error('Unexpected relay message');
};

export function createPayloadRelay(options: PayloadRelayOptions): Server {
  const tls = pqServerTls(options.env);
  if (!tls) throw new Error('Payload relay requires TLS credentials');
  const signingKey = createPrivateKey(tls.key as Buffer);
  const allowed = options.allowedAlgorithms ?? PAYLOAD_ALGORITHMS;
  if (!allowed.length || allowed.some((algorithm) => !PAYLOAD_ALGORITHMS.includes(algorithm)))
    throw new Error('Unsupported payload cipher');
  const maxBytes = options.maxFrameBytes ?? DEFAULT_MAX_FRAME_BYTES;
  const maxPending = options.maxPendingBytes ?? DEFAULT_MAX_PENDING_BYTES;
  const stallTimeoutMs = options.stallTimeoutMs ?? DEFAULT_STALL_TIMEOUT_MS;
  if (!(maxPending > 0) || !(stallTimeoutMs > 0)) throw new Error('Invalid relay buffer limits');
  const maxHandshakes = options.maxPendingHandshakes ?? DEFAULT_MAX_PENDING_HANDSHAKES;
  if (!Number.isInteger(maxHandshakes) || maxHandshakes < 1)
    throw new Error('Invalid relay handshake limit');
  const maxLookups = options.maxConcurrentLookups ?? DEFAULT_MAX_CONCURRENT_LOOKUPS;
  if (!Number.isInteger(maxLookups) || maxLookups < 1)
    throw new Error('Invalid relay lookup limit');
  const maxConnections = options.maxConnections ?? DEFAULT_MAX_CONNECTIONS;
  if (!Number.isInteger(maxConnections) || maxConnections < 1)
    throw new Error('Invalid relay connection limit');
  let handshaking = 0;
  let lookups = 0;
  const waiting = new Map<string, Endpoint>();
  const routeKey = (route: PayloadRoute) =>
    JSON.stringify([route.tenantId, route.agentId, route.clientId]);

  function bridge(client: Endpoint, agent: Endpoint): void {
    const { route, keys } = client;
    let offer: SignedShare | undefined;
    let replied = false;
    const next = { client: 0, agent: 0 };
    const frame = (from: RelayRole, message: RelayMessage & { type: 'frame' }) => {
      if (!replied || message.frame.sequence !== next[from]) throw new Error('Relay frame refused');
      next[from]++;
    };
    client.socket.once('close', () => agent.socket.destroy());
    agent.socket.once('close', () => client.socket.destroy());
    // Forward with backpressure: stop reading the sender while the receiver's buffer is full,
    // close the pair when the receiver stays stalled or its buffer passes the budget.
    const forward = (from: Endpoint, to: Endpoint, message: RelayMessage) => {
      const flushed = to.post(message);
      if (to.socket.writableLength > maxPending) throw new Error('Relay receiver stalled');
      if (flushed || from.socket.isPaused()) return;
      from.socket.pause();
      // One timer and one pair of listeners per pause, all removed when the pause ends, so
      // repeated pause/drain cycles leave no listeners behind.
      const timer = setTimeout(
        () => from.fail(new Error('Relay receiver stalled')),
        stallTimeoutMs,
      );
      const settle = () => {
        clearTimeout(timer);
        from.socket.off('close', settle);
        to.socket.off('drain', drained);
      };
      const drained = () => {
        settle();
        if (!from.socket.destroyed) from.socket.resume();
      };
      from.socket.once('close', settle);
      to.socket.once('drain', drained);
    };
    agent.onMessage = (message) => {
      if (message.type === 'offer' && !offer) {
        verifyPayloadOffer(route, keys, message.offer, allowed);
        offer = message.offer;
      } else if (message.type === 'frame') frame('agent', message);
      else unexpected();
      forward(agent, client, message);
    };
    client.onMessage = (message) => {
      if (message.type === 'reply' && offer && !replied) {
        verifyPayloadReply(keys, offer, message.reply);
        replied = true;
      } else if (message.type === 'frame') frame('client', message);
      else unexpected();
      forward(client, agent, message);
    };
    agent.post({ type: 'open' });
  }

  function authenticated(endpoint: Endpoint, role: RelayRole): void {
    const key = routeKey(endpoint.route);
    if (role === 'agent') {
      if (waiting.has(key)) throw new Error('Agent already waiting on this route');
      waiting.set(key, endpoint);
      options.onAgentWaiting?.(endpoint.route);
      const timer = setTimeout(
        () => endpoint.socket.destroy(),
        options.pairTimeoutMs ?? DEFAULT_PAIR_TIMEOUT_MS,
      );
      endpoint.socket.once('close', () => {
        clearTimeout(timer);
        if (waiting.get(key) === endpoint) waiting.delete(key);
      });
      endpoint.onMessage = unexpected;
      endpoint.paired = () => clearTimeout(timer);
      return;
    }
    const agent = waiting.get(key);
    if (!agent) throw new Error('No agent waiting on this route');
    if (!samePins(endpoint.keys, agent.keys)) throw new Error('Route keys changed');
    waiting.delete(key);
    agent.paired?.();
    bridge(endpoint, agent);
  }

  const server = createServer(tls, (socket) => {
    if (handshaking >= maxHandshakes) {
      socket.destroy();
      options.onRefused?.(new Error('Relay handshake limit reached'), undefined);
      return;
    }
    handshaking++;
    let counted = true;
    const handshakeDone = () => {
      if (!counted) return;
      counted = false;
      handshaking--;
    };
    socket.once('close', handshakeDone);
    let role: RelayRole | undefined;
    let endpoint: Endpoint | undefined;
    let stage: 'hello' | 'pending' | 'ready' = 'hello';
    const early: Buffer[] = [];
    const fail = (error: Error) => {
      if (socket.destroyed) return;
      socket.destroy();
      options.onRefused?.(error, role);
    };
    socket.on('error', () => socket.destroy());
    const helloTimer = setTimeout(
      () => fail(new Error('Relay join timeout')),
      options.helloTimeoutMs ?? DEFAULT_HELLO_TIMEOUT_MS,
    );
    socket.once('close', () => clearTimeout(helloTimer));
    const record = (body: Buffer) => {
      if (!endpoint) throw new Error('Relay session missing');
      endpoint.onMessage(parseRelayMessage(endpoint.session.open(decodeRelayRecord(body), AAD)));
    };
    const start = async (body: Buffer) => {
      const hello = parseHello(body);
      role = hello.role;
      if (lookups >= maxLookups) throw new Error('Relay key lookup limit reached');
      lookups++;
      let keys: PayloadKeys;
      try {
        keys = await options.resolveKeys(hello.route);
      } finally {
        lookups--;
      }
      if (socket.destroyed) return;
      const session = createServerEnvelopeSession(socket, {
        tenantId: hello.route.tenantId,
        agentId: hello.route.agentId,
        signingKey,
        peerVerificationKey: hello.role === 'client' ? keys.client : keys.agent,
      });
      const self: Endpoint = {
        socket,
        route: hello.route,
        keys,
        session,
        onMessage(message) {
          if (message.type !== 'join') unexpected();
          clearTimeout(helloTimer);
          handshakeDone();
          self.onMessage = unexpected;
          authenticated(self, hello.role);
        },
        post(message) {
          return writeFrame(
            socket,
            encodeRelayRecord(session.seal(Buffer.from(JSON.stringify(message)), AAD)),
          );
        },
        fail,
      };
      endpoint = self;
      stage = 'ready';
      for (const body of early.splice(0)) record(body);
    };
    readFrames(
      socket,
      // Until its join is authenticated a peer may not make the relay buffer more than a
      // hello's worth of bytes, then a join record's worth, per frame.
      () =>
        stage === 'hello'
          ? MAX_RELAY_HELLO_BYTES
          : counted
            ? Math.min(maxBytes, MAX_RELAY_PRE_JOIN_BYTES)
            : maxBytes,
      (body) => {
        if (stage === 'hello') {
          stage = 'pending';
          start(body).catch((error: unknown) =>
            fail(error instanceof Error ? error : new Error(String(error))),
          );
        } else if (stage === 'pending') {
          if (early.length >= 4) throw new Error('Relay records before the session');
          early.push(body);
        } else record(body);
      },
      fail,
    );
  });
  server.maxConnections = maxConnections;
  server.on('drop', () =>
    options.onRefused?.(new Error('Relay connection limit reached'), undefined),
  );
  return server;
}

export interface PayloadRelayConnectOptions {
  host: string;
  port: number;
  /** ML-DSA-65 trust roots for the relay's certificate. */
  ca: Buffer | string;
  servername?: string;
  role: RelayRole;
  route: PayloadRoute;
  /** This endpoint's registered ML-DSA-65 private key. */
  signingKey: KeyObject;
  maxFrameBytes?: number;
}

export interface PayloadRelayConnection {
  readonly socket: TLSSocket;
  post(message: RelayMessage): void;
  /** The next message from the relay; rejects once the relay closed the connection. */
  next(): Promise<RelayMessage>;
  close(): void;
}

/**
 * Connects a client or an agent to the relay. Refuses a relay that does not negotiate
 * TLS 1.3 with X25519MLKEM768 and an ML-DSA-65 certificate chained to `ca`, and verifies every
 * relay record with that certificate's key.
 */
export async function connectPayloadRelay(
  options: PayloadRelayConnectOptions,
): Promise<PayloadRelayConnection> {
  const socket = connect({
    ...PQ_TLS_POLICY,
    host: options.host,
    port: options.port,
    ca: options.ca,
    servername: options.servername ?? options.host,
    rejectUnauthorized: true,
  });
  await once(socket, 'secureConnect');
  const relayKey = socket.getPeerX509Certificate()?.publicKey;
  if (!relayKey) {
    socket.destroy();
    throw new Error('Authenticated hybrid TLS required');
  }
  let session: EnvelopeSession;
  try {
    session = createClientEnvelopeSession(socket, {
      tenantId: options.route.tenantId,
      agentId: options.route.agentId,
      signingKey: options.signingKey,
      peerVerificationKey: relayKey,
    });
  } catch (error) {
    socket.destroy();
    throw error;
  }
  const inbox: RelayMessage[] = [];
  const waiters: { resolve: (m: RelayMessage) => void; reject: (e: Error) => void }[] = [];
  let closed: Error | undefined;
  const stop = (error: Error) => {
    if (closed) return;
    closed = error;
    socket.destroy();
    for (const waiter of waiters.splice(0)) waiter.reject(error);
  };
  socket.on('error', (error) => stop(error));
  socket.once('close', () => stop(new Error('Relay connection closed')));
  readFrames(
    socket,
    options.maxFrameBytes ?? DEFAULT_MAX_FRAME_BYTES,
    (body) => {
      const message = parseRelayMessage(session.open(decodeRelayRecord(body), AAD));
      const waiter = waiters.shift();
      if (waiter) waiter.resolve(message);
      else inbox.push(message);
    },
    stop,
  );
  const connection: PayloadRelayConnection = {
    socket,
    post(message) {
      writeFrame(
        socket,
        encodeRelayRecord(session.seal(Buffer.from(JSON.stringify(message)), AAD)),
      );
    },
    next() {
      const message = inbox.shift();
      if (message) return Promise.resolve(message);
      if (closed) return Promise.reject(closed);
      return new Promise((resolve, reject) => waiters.push({ resolve, reject }));
    },
    close: () => stop(new Error('Relay connection closed')),
  };
  writeFrame(
    socket,
    Buffer.from(
      JSON.stringify({
        protocol: PAYLOAD_RELAY_PROTOCOL,
        role: options.role,
        tenantId: options.route.tenantId,
        agentId: options.route.agentId,
        clientId: options.route.clientId,
      }),
    ),
  );
  connection.post({ type: 'join' });
  return connection;
}
