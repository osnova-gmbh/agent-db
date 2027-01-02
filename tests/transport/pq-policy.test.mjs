import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pqPostgresTls, pqServerTls } from '../../packages/platform-runtime/src/pq-tls.ts';

test('server and PostgreSQL trust roots require ML-DSA-65', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pq-policy-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cert = join(dir, 'cert.pem');
  const key = join(dir, 'key.pem');
  const env = {
    AGENTDB_TLS_CERT_FILE: cert,
    AGENTDB_TLS_KEY_FILE: key,
    AGENTDB_PG_TLS_CA_FILE: cert,
  };
  function issue(algorithm) {
    execFileSync('openssl', [
      'req',
      '-x509',
      '-newkey',
      algorithm,
      '-nodes',
      '-days',
      '1',
      '-keyout',
      key,
      '-out',
      cert,
      '-subj',
      '/CN=example.com',
    ]);
  }
  issue('ML-DSA-65');
  assert.equal(pqServerTls(env).ecdhCurve, 'X25519MLKEM768');
  assert.equal(pqPostgresTls(env).ecdhCurve, 'X25519MLKEM768');
  issue('ML-DSA-87');
  assert.throws(() => pqServerTls(env), /ML-DSA-65 TLS certificate required/);
  assert.throws(() => pqPostgresTls(env), /ML-DSA-65 TLS certificate required/);
});
