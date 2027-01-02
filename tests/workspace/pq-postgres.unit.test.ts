import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rootCertificates } from 'node:tls';
import { it } from 'vitest';
import { pqPostgresTls, pqServerTls } from '../../packages/platform-runtime/src/pq-tls.ts';

it('requires PostgreSQL trust and a complete server identity outside the test fixture', () => {
  assert.throws(() => pqPostgresTls({}), /AGENTDB_PG_TLS_CA_FILE/);
  assert.throws(() => pqServerTls({}), /AGENTDB_TLS_CERT_FILE/);
  const test = { AGENTDB_DEPLOYMENT_MODE: 'test' };
  assert.equal(pqPostgresTls(test), undefined);
  assert.throws(() => pqServerTls({ ...test, AGENTDB_TLS_CERT_FILE: 'cert' }), /KEY_FILE/);
});

it('fails closed on empty, incomplete and classical PEM inputs even in test mode', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pq-postgres-'));
  try {
    const file = join(dir, 'bundle.pem');
    const env = {
      AGENTDB_DEPLOYMENT_MODE: 'test',
      AGENTDB_TLS_CERT_FILE: file,
      AGENTDB_TLS_KEY_FILE: file,
      AGENTDB_PG_TLS_CA_FILE: file,
    };
    const classical = rootCertificates[0];
    assert.ok(classical);
    for (const data of ['', 'not PEM', classical + '\n-----BEGIN CERTIFICATE-----']) {
      writeFileSync(file, data);
      assert.throws(() => pqPostgresTls(env), /complete PEM/);
      assert.throws(() => pqServerTls(env), /complete PEM/);
    }
    writeFileSync(file, classical);
    assert.throws(() => pqPostgresTls(env), /ML-DSA-65 TLS certificate/);
    assert.throws(() => pqServerTls(env), /ML-DSA-65 TLS certificate/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
