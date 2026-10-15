import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const cli = fileURLToPath(new URL('../../scripts/module-deploy.mjs', import.meta.url));
const historicalBundle = fileURLToPath(new URL('./fixtures/invoice-package/bundle', import.meta.url));
const approval = {
  moduleKey: 'cogit.invoice',
  artifactSha256: 'a'.repeat(64),
};

function invoke(approvals: unknown): string {
  const result = spawnSync(process.execPath, [cli, '--operation', 'plan'], {
    input: JSON.stringify({
      tenantId: '11111111-1111-4111-8111-111111111111',
      bundlePath: historicalBundle,
      approvedArtifactSha256: '3d1e2e428dd9048110d47a11d13df81bd433d9ae588656831aae2c12cbb6c648',
    }),
    encoding: 'utf8',
    env: {
      ...process.env,
      AGENTDB_DEPLOYMENT_DATABASE_URL: 'postgres://agentdb_migrator:unused@127.0.0.1:1/agentdb',
      AGENTDB_DEPLOYMENT_APPROVED_ARTIFACTS: JSON.stringify(approvals),
    },
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toBe('');
  return (JSON.parse(result.stdout) as { error: { code: string } }).error.code;
}

describe('module deployment approval CLI', () => {
  it('accepts an explicitly true retained-work approval for installer validation', () => {
    // The approval digest deliberately differs from the valid historical bundle.
    // permission_denied proves the CLI handed this approval to the installer.
    expect(invoke([{ ...approval, retainPinnedWork: true }])).toBe('permission_denied');
    expect(invoke([approval])).toBe('permission_denied');
  });

  it.each([false, 'true', null])('rejects non-true retained-work scope %j', (value) => {
    expect(invoke([{ ...approval, retainPinnedWork: value }])).toBe('validation_failed');
  });

  it('continues to reject unknown approval fields', () => {
    expect(invoke([{ ...approval, retainPinnedWork: true, unsafe: true }])).toBe('validation_failed');
  });
});
