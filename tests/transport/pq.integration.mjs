import { installQueueSchema } from '../../packages/queue-boundary/dist/install.js';
// Run after pnpm build, under Node 24.23.0; requires local Docker.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import https from 'node:https';
import { createAdminHttpServer } from '../../services/api/dist/http.js';
import tls from 'node:tls';
import { setTimeout } from 'node:timers/promises';
import pg from 'pg';
import { pqPostgresTls, pqServerTls } from '../../packages/platform-runtime/dist/pq-tls.js';

const image = process.env.AGENTDB_PQ_TEST_IMAGE ?? 'agentdb-postgres:pq-t1019';
const dir = mkdtempSync(resolve('.pq-transport-'));
const name = `t1019-pq-${process.pid}`;
const docker = (...args) =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const env = {
  AGENTDB_TLS_CERT_FILE: join(dir, 'server.crt'),
  AGENTDB_TLS_KEY_FILE: join(dir, 'server.key'),
  AGENTDB_PG_TLS_CA_FILE: join(dir, 'server.crt'),
};
chmodSync(dir, 0o755);
let server;
try {
  docker(
    'run',
    '--rm',
    '-v',
    `${dir}:/certs`,
    image,
    'sh',
    '-ec',
    'openssl req -x509 -newkey ML-DSA-65 -nodes -days 1 -keyout /certs/server.key -out /certs/server.crt -subj /CN=localhost -addext subjectAltName=DNS:localhost,IP:127.0.0.1; chown root:postgres /certs/server.key; chmod 640 /certs/server.key',
  );
  writeFileSync(
    join(dir, 'pg_hba.conf'),
    'local all all trust\nhostnossl all all all reject\nhostssl all all all trust\n',
  );
  chmodSync(join(dir, 'pg_hba.conf'), 0o644);
  docker(
    'run',
    '-d',
    '--name',
    name,
    '-e',
    'POSTGRES_HOST_AUTH_METHOD=trust',
    '-p',
    '127.0.0.1::5432',
    '-v',
    `${dir}:/certs:ro`,
    image,
    'postgres',
    '-c',
    'ssl=on',
    '-c',
    'ssl_min_protocol_version=TLSv1.3',
    '-c',
    'ssl_max_protocol_version=TLSv1.3',
    '-c',
    'ssl_ecdh_curve=X25519MLKEM768',
    '-c',
    'ssl_cert_file=/certs/server.crt',
    '-c',
    'ssl_key_file=/certs/server.key',
    '-c',
    'hba_file=/certs/pg_hba.conf',
  );
  const port = Number(docker('port', name, '5432/tcp').split(':').at(-1));
  const config = {
    host: '127.0.0.1',
    port,
    user: 'postgres',
    database: 'postgres',
    connectionTimeoutMillis: 1000,
    ssl: pqPostgresTls(env),
  };
  const other = docker(
    'run',
    '--rm',
    image,
    'openssl',
    'req',
    '-x509',
    '-newkey',
    'ML-DSA-87',
    '-nodes',
    '-keyout',
    '/dev/null',
    '-subj',
    '/CN=localhost',
  );
  const mixed = join(dir, 'mixed.pem');
  writeFileSync(mixed, config.ssl.ca.toString() + '\n' + other + '\n');
  assert.throws(() => pqPostgresTls({ AGENTDB_PG_TLS_CA_FILE: mixed }), /ML-DSA-65/);
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    const client = new pg.Client(config);
    try {
      await client.connect();
    } catch (error) {
      await client.end().catch(() => {});
      if (attempt === 99) throw error;
      await setTimeout(100);
      continue;
    }
    try {
      const stream = client.connection.stream;
      assert.equal(stream.authorized, true);
      assert.equal(stream.getPeerX509Certificate()?.publicKey.asymmetricKeyType, 'ml-dsa-65');
      const peer = stream.getPeerCertificate(true);
      assert.equal(config.ssl.checkServerIdentity('localhost', peer), undefined);
      assert.equal(
        config.ssl.checkServerIdentity('wrong.example.com', peer)?.code,
        'ERR_TLS_CERT_ALTNAME_INVALID',
      );
      assert.match(
        config.ssl.checkServerIdentity('localhost', { ...peer, raw: Buffer.from(other) })?.message,
        /ML-DSA-65/,
      );
      const { rows } = await client.query(
        'SELECT version FROM pg_stat_ssl WHERE pid = pg_backend_pid()',
      );
      assert.equal(rows[0].version, 'TLSv1.3');
      assert.match((await client.query('SHOW server_version')).rows[0].server_version, /^17\./);
      const features = (
        await client.query(
          "SELECT xmlserialize(document '<pq/>'::xml AS text) AS xml, pg_jit_available() AS jit",
        )
      ).rows[0];
      assert.equal(features.xml, '<pq/>');
      assert.equal(features.jit, true);
      assert.equal(stream.getEphemeralKeyInfo().name, 'X25519MLKEM768');
      const availableVector = (
        await client.query(
          "SELECT name, default_version, installed_version FROM pg_available_extensions WHERE name = 'vector'",
        )
      ).rows[0];
      assert.deepEqual(availableVector, {
        name: 'vector',
        default_version: '0.8.0',
        installed_version: null,
      });
      await client.query("CREATE EXTENSION vector SCHEMA public VERSION '0.8.0'");
      await client.query(
        'CREATE TEMP TABLE pq_vector_probe (id int PRIMARY KEY, embedding public.vector(3) NOT NULL)',
      );
      await client.query(
        'CREATE INDEX pq_vector_probe_hnsw ON pq_vector_probe USING hnsw (embedding public.vector_cosine_ops)',
      );
      await client.query(
        "INSERT INTO pq_vector_probe (id, embedding) VALUES (1, '[1,0,0]'), (2, '[0,1,0]')",
      );
      const nearest = (
        await client.query(
          "SELECT id FROM pq_vector_probe ORDER BY embedding OPERATOR(public.<=>) '[0.9,0.1,0]'::public.vector LIMIT 1",
        )
      ).rows[0];
      assert.equal(nearest.id, 1);
      await client.query('DROP TABLE pq_vector_probe');
      await client.query('DROP EXTENSION vector');
      ready = true;
      break;
    } finally {
      await client.end().catch(() => {});
    }
  }
  assert.ok(ready);
  for (const ssl of [
    false,
    { ...config.ssl, minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' },
    { ...config.ssl, ecdhCurve: 'X25519' },
  ]) {
    const client = new pg.Client({ ...config, ssl });
    try {
      await assert.rejects(client.connect());
    } finally {
      await client.end().catch(() => {});
    }
  }
  const queue = await installQueueSchema({
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: 'unused-local-pq-fixture',
    ssl: config.ssl,
  });
  assert.ok(queue.schemaVersion > 0);
  console.log('PASS pg-boss installation over mandatory PostgreSQL PQ TLS');
  console.log(
    'PASS PostgreSQL 17: verified ML-DSA TLS1.3/X25519MLKEM768; plaintext, TLS1.2 and classical exchange refused',
  );
  // The PG key is owned by the container's root:postgres. Give the host-side
  // Node fixture its own mode-0600 copy without changing the server key's modes.
  const nodeKey = join(dir, 'node-server.key');
  writeFileSync(
    nodeKey,
    docker('run', '--rm', '-v', `${dir}:/certs:ro`, image, 'cat', '/certs/server.key'),
    { mode: 0o600 },
  );
  env.AGENTDB_TLS_KEY_FILE = nodeKey;
  server = createAdminHttpServer({
    unitOfWork: {},
    auth: {},
    port: 0,
    host: '127.0.0.1',
    tls: pqServerTls(env),
  });
  await server.listen();
  const address = new URL(server.address());
  assert.equal(address.protocol, 'https:');
  const options = { ...pqPostgresTls(env), host: '127.0.0.1', port: Number(address.port) };
  const status = await new Promise((resolve, reject) => {
    https
      .get({ ...options, path: '/health' }, (response) => {
        response.resume();
        response.on('end', () => resolve(response.statusCode));
      })
      .on('error', reject);
  });
  assert.equal(status, 200);
  const connect = (overrides = {}) =>
    new Promise((resolve, reject) => {
      const socket = tls.connect({ ...options, ...overrides }, () => {
        const name = socket.getEphemeralKeyInfo().name;
        socket.end();
        resolve(name);
      });
      socket.on('error', reject);
    });
  assert.equal(await connect(), 'X25519MLKEM768');
  await assert.rejects(connect({ ecdhCurve: 'X25519' }));
  await assert.rejects(connect({ minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' }));
  console.log(
    'PASS Node API HTTPS server: verified ML-DSA TLS1.3/X25519MLKEM768; classical exchange and TLS1.2 refused',
  );
} catch (error) {
  try {
    execFileSync('docker', ['logs', name], { stdio: 'inherit' });
  } catch (diagnosticError) {
    console.error('Could not read container logs:', diagnosticError.message);
  }
  throw error;
} finally {
  if (server) await server.close();
  try {
    docker('rm', '-f', '-v', name);
  } catch (cleanupError) {
    console.error('Container cleanup:', cleanupError.message);
  }
  rmSync(dir, { recursive: true, force: true });
}
