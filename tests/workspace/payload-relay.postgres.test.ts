import { execFile, execFileSync } from 'node:child_process';
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  type KeyObject,
} from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:tls';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { provisionRoleStatements, runCoreMigrations } from '../../packages/db-core/src/index.ts';
import { bootstrapLocalTestAdmin } from '../../packages/database/src/commands/local-test-admin.ts';
import { registerPayloadKey } from '../../packages/database/src/commands/payload-key-registration.ts';
import { createPayloadKeyResolver } from '../../packages/database/src/payload-keys.ts';
import {
  connectPayloadRelay,
  createPayloadRelay,
  type PayloadRelayConnection,
  type RelayMessage,
  type RelayRole,
} from '../../packages/platform-runtime/src/payload-relay.ts';
import {
  joinPayloadSession,
  offerPayloadSession,
  type PayloadKeys,
} from '../../packages/sdk/src/payload-session.ts';

/**
 * The relay on a migrated PostgreSQL 17 database: payload keys registered with
 * registerPayloadKey, resolved by the API runtime role in a tenant-scoped transaction, and a
 * payload session forwarded end to end over hybrid TLS. Rotation, revocation and another
 * tenant's route are refused from the real key records.
 */
const exec = promisify(execFile);
const root = fileURLToPath(new URL('../..', import.meta.url));
const image = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'postgres:17';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const password = 'payload-relay-only';
const containerName = `agentdb-payload-relay-${randomUUID().slice(0, 8)}`;
const cipher = 'chacha20-poly1305' as const;

function identity() {
  const privateKey = createPrivateKey(
    execFileSync('openssl', ['genpkey', '-algorithm', 'ML-DSA-65']),
  );
  return { privateKey, publicKey: createPublicKey(privateKey) };
}
const spki = (key: KeyObject) => key.export({ type: 'spki', format: 'der' });

const tenantId = randomUUID();
const otherTenantId = randomUUID();
const clientId = randomUUID();
const agentId = randomUUID();
const route = { tenantId, agentId, clientId };
const client = identity();
const agent = identity();
const rotated = identity();

let admin: pg.Pool;
let config: pg.ClientConfig;
let apiPool: pg.Pool;
let relay: Server;
let port: number;
let dir: string;
let ca: Buffer;
const refused: { reason: string; role: RelayRole | undefined }[] = [];
let waiting = Promise.withResolvers<void>();

async function enter(role: RelayRole, signingKey: KeyObject, target = route) {
  const connection = await connectPayloadRelay({
    host: '127.0.0.1',
    port,
    ca,
    servername: 'example.com',
    role,
    route: target,
    signingKey,
  });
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

/** One request and one response through the relay with the registered keys. */
async function roundTrip(agentKey: KeyObject, keys: PayloadKeys) {
  const agentSide = await enter('agent', agentKey);
  await waiting.promise;
  waiting = Promise.withResolvers<void>();
  const clientSide = await enter('client', client.privateKey);
  try {
    await expectMessage(agentSide, 'open');
    const offerer = offerPayloadSession(route, keys, agentKey, cipher);
    agentSide.post({ type: 'offer', offer: offerer.offer });
    const joined = joinPayloadSession(
      route,
      keys,
      client.privateKey,
      cipher,
      (await expectMessage(clientSide, 'offer')).offer,
    );
    clientSide.post({ type: 'reply', reply: joined.reply });
    clientSide.post({ type: 'frame', frame: joined.channel.seal(Buffer.from('query')) });
    const channel = offerer.accept((await expectMessage(agentSide, 'reply')).reply);
    expect(channel.open((await expectMessage(agentSide, 'frame')).frame).toString()).toBe('query');
    agentSide.post({ type: 'frame', frame: channel.seal(Buffer.from('answer')) });
    expect(joined.channel.open((await expectMessage(clientSide, 'frame')).frame).toString()).toBe(
      'answer',
    );
  } finally {
    agentSide.close();
    clientSide.close();
  }
}

describe('payload relay with registered ML-DSA-65 keys on PostgreSQL', () => {
  beforeAll(async () => {
    await exec(dockerBin, [
      'run',
      '-d',
      '--rm',
      '--name',
      containerName,
      '-p',
      '127.0.0.1::5432',
      '-e',
      `POSTGRES_PASSWORD=${password}`,
      '-e',
      'POSTGRES_DB=agentdb',
      image,
    ]);
    const { stdout } = await exec(dockerBin, ['port', containerName, '5432/tcp']);
    config = {
      host: '127.0.0.1',
      port: Number(stdout.trim().split(':').at(-1)),
      user: 'postgres',
      password,
      database: 'agentdb',
    };
    admin = new pg.Pool(config);
    for (let attempt = 0; ; attempt++) {
      try {
        await admin.query('SELECT 1');
        break;
      } catch (error) {
        if (attempt === 200) throw error;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    for (const sql of provisionRoleStatements({ AGENTDB_ROLE_CANARY: password }))
      await admin.query(sql);
    await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
    await runCoreMigrations(root, { ...config, user: 'agentdb_migrator' }, { mode: 'up' });
    await bootstrapLocalTestAdmin(admin);

    // Tenants, a member client and an installed agent, written by the provisioning role.
    for (const [id, slug] of [
      [tenantId, 'relay-tenant'],
      [otherTenantId, 'relay-other'],
    ] as const)
      await admin.query(
        `INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1, $2, $2)`,
        [id, slug],
      );
    await admin.query(
      `INSERT INTO core.principals (principal_id, kind, display_name)
       VALUES ($1, 'user', 'Relay client'), ($2, 'agent', 'Relay agent')`,
      [clientId, agentId],
    );
    await admin.query(
      `INSERT INTO core.memberships (tenant_id, principal_id, role_name) VALUES ($1, $2, 'member')`,
      [tenantId, clientId],
    );
    const publisher = randomUUID();
    const definition = randomUUID();
    const version = randomUUID();
    await admin.query(
      `INSERT INTO core.publishers (tenant_id, publisher_id, slug, display_name)
       VALUES ($1, $2, 'relay-publisher', 'Relay publisher')`,
      [tenantId, publisher],
    );
    await admin.query(
      `INSERT INTO core.agent_definitions (tenant_id, definition_id, publisher_id, slug, display_name)
       VALUES ($1, $2, $3, 'relay-agent', 'Relay agent')`,
      [tenantId, definition, publisher],
    );
    await admin.query(
      `INSERT INTO core.agent_versions (tenant_id, version_id, definition_id, semantic_version)
       VALUES ($1, $2, $3, '1.0.0')`,
      [tenantId, version, definition],
    );
    await admin.query(
      `INSERT INTO core.agent_installations (tenant_id, definition_id, version_id, principal_id)
       VALUES ($1, $2, $3, $4)`,
      [tenantId, definition, version, agentId],
    );
    await registerPayloadKey(admin, {
      principalId: clientId,
      keyId: 'client-1',
      publicKeySpki: spki(client.publicKey),
    });
    await registerPayloadKey(admin, {
      principalId: agentId,
      keyId: 'agent-1',
      publicKeySpki: spki(agent.publicKey),
    });

    apiPool = new pg.Pool({ ...config, user: 'agentdb_api', max: 2 });
    dir = mkdtempSync(join(tmpdir(), 'payload-relay-pg-'));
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
      join(dir, 'key.pem'),
      '-out',
      join(dir, 'cert.pem'),
    ]);
    ca = readFileSync(join(dir, 'cert.pem'));
    relay = createPayloadRelay({
      env: {
        AGENTDB_TLS_CERT_FILE: join(dir, 'cert.pem'),
        AGENTDB_TLS_KEY_FILE: join(dir, 'key.pem'),
      },
      resolveKeys: createPayloadKeyResolver(apiPool),
      onAgentWaiting: () => waiting.resolve(),
      onRefused: (error, role) => refused.push({ reason: error.message, role }),
    });
    relay.listen(0, '127.0.0.1');
    await once(relay, 'listening');
    const address = relay.address();
    if (!address || typeof address === 'string') throw new Error('no relay address');
    port = address.port;
  }, 180_000);

  afterAll(async () => {
    relay?.close();
    await apiPool?.end();
    await admin?.end();
    if (dir) rmSync(dir, { recursive: true, force: true });
    await exec(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  });

  it('resolves the registered keys as the API role and forwards a session end to end', async () => {
    const keys = await createPayloadKeyResolver(apiPool)(route);
    expect(keys.client.equals(client.publicKey)).toBe(true);
    expect(keys.agent.equals(agent.publicKey)).toBe(true);
    await roundTrip(agent.privateKey, { client: client.publicKey, agent: agent.publicKey });
    expect(refused).toEqual([]);
  });

  it('lets only a provisioning connection register canonical ML-DSA-65 keys', async () => {
    await expect(
      registerPayloadKey(apiPool, {
        principalId: clientId,
        keyId: 'client-api',
        publicKeySpki: spki(client.publicKey),
      }),
    ).rejects.toMatchObject({ code: '42501' });
    const mlDsa87 = createPublicKey(
      createPrivateKey(execFileSync('openssl', ['genpkey', '-algorithm', 'ML-DSA-87'])),
    );
    for (const publicKeySpki of [
      spki(mlDsa87),
      spki(generateKeyPairSync('ed25519').publicKey),
      Buffer.concat([spki(client.publicKey), Buffer.from([0])]),
    ])
      await expect(
        registerPayloadKey(admin, { principalId: clientId, keyId: 'client-bad', publicKeySpki }),
      ).rejects.toThrow('Invalid payload key');
    await expect(
      registerPayloadKey(admin, {
        principalId: randomUUID(),
        keyId: 'nobody',
        publicKeySpki: spki(client.publicKey),
      }),
    ).rejects.toThrow('Active principal required');
  });

  it('refuses another tenant and a key rotated out, and serves the rotated key', async () => {
    const other = await enter('client', client.privateKey, { ...route, tenantId: otherTenantId });
    await expect(other.next()).rejects.toThrow('Relay connection closed');

    await registerPayloadKey(admin, {
      principalId: agentId,
      keyId: 'agent-2',
      publicKeySpki: spki(rotated.publicKey),
    });
    const active = await admin.query(
      `SELECT key_id FROM core.principal_identities
        WHERE principal_id = $1 AND revoked_at IS NULL`,
      [agentId],
    );
    expect(active.rows).toEqual([{ key_id: `payload:${agentId}:agent-2` }]);
    const stale = await enter('agent', agent.privateKey);
    await expect(stale.next()).rejects.toThrow('Relay connection closed');
    await roundTrip(rotated.privateKey, { client: client.publicKey, agent: rotated.publicKey });
    expect(refused).toEqual([
      { reason: 'Missing or ambiguous payload identity', role: 'client' },
      { reason: 'Invalid envelope signature', role: 'agent' },
    ]);
  });

  it('leaves exactly one active key when registrations of one principal race', async () => {
    const racers = Array.from({ length: 6 }, () =>
      createPublicKey(
        createPrivateKey(execFileSync('openssl', ['genpkey', '-algorithm', 'ML-DSA-65'])),
      ),
    );
    // Separate pool connections, started together: without per-principal serialisation each
    // statement revokes only what its snapshot sees and several keys stay active.
    const racePool = new pg.Pool({ ...config, max: racers.length });
    // Hold the current key's row lock until every registration is blocked behind it, so all
    // of them have started before any commits.
    const gate = await admin.connect();
    try {
      await gate.query('BEGIN');
      await gate.query(
        `SELECT 1 FROM core.principal_identities
          WHERE principal_id = $1 AND issuer = 'urn:agentdb:payload-key' AND revoked_at IS NULL
            FOR UPDATE`,
        [clientId],
      );
      const registrations = Promise.allSettled(
        racers.map((key, i) =>
          registerPayloadKey(racePool, {
            principalId: clientId,
            keyId: `client-race-${i}`,
            publicKeySpki: spki(key),
          }),
        ),
      );
      for (let i = 0; ; i++) {
        // Outside the gate's transaction: pg_stat_activity is read once per transaction.
        const { rows } = await admin.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE wait_event_type = 'Lock' AND pid <> pg_backend_pid()`,
        );
        if (rows[0]!.n >= racers.length) break;
        if (i > 500) throw new Error('registrations never blocked');
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      await gate.query('COMMIT');
      const outcomes = await registrations;
      expect(outcomes.map((outcome) => outcome.status)).toEqual(racers.map(() => 'fulfilled'));
    } finally {
      gate.release();
      await racePool.end();
    }
    const active = await admin.query<{ key_id: string }>(
      `SELECT key_id FROM core.principal_identities
        WHERE principal_id = $1 AND issuer = 'urn:agentdb:payload-key' AND revoked_at IS NULL`,
      [clientId],
    );
    expect(active.rows).toHaveLength(1);
    const winner = Number(active.rows[0]!.key_id.split('client-race-')[1]);
    const keys = await createPayloadKeyResolver(apiPool)(route);
    expect(keys.client.equals(racers[winner]!)).toBe(true);
    // Later tests pair with the original client key: register it again.
    await registerPayloadKey(admin, {
      principalId: clientId,
      keyId: 'client-1b',
      publicKeySpki: spki(client.publicKey),
    });
  });

  it('refuses a second active payload key in the database, whoever writes it', async () => {
    await expect(
      admin.query(
        `INSERT INTO core.principal_identities
           (principal_id, issuer, subject, key_id, key_algorithm, public_key_spki)
         VALUES ($1, 'urn:agentdb:payload-key', 'direct', 'direct', 'ML-DSA-65', $2)`,
        [clientId, spki(client.publicKey)],
      ),
    ).rejects.toMatchObject({
      code: '23505',
      constraint: 'principal_identities_one_active_payload_key',
    });
  });

  it('refuses the client once its membership is revoked', async () => {
    await admin.query(
      'UPDATE core.memberships SET revoked_at = clock_timestamp() WHERE principal_id = $1',
      [clientId],
    );
    refused.length = 0;
    const revoked = await enter('client', client.privateKey);
    await expect(revoked.next()).rejects.toThrow('Relay connection closed');
    expect(refused).toEqual([{ reason: 'Missing or ambiguous payload identity', role: 'client' }]);
  });
});
