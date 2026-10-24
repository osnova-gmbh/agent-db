import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const script = fileURLToPath(
  new URL('../../scripts/runtime-policy-fixture-operator.mjs', import.meta.url),
);

it.each([undefined, '1', '20', '50', '100'])(
  'accepts canonical bounded fixture cap %s before the owned-directory check',
  (value) => {
    const env = { ...process.env };
    if (value === undefined) delete env['COGIT_POLICY_FIXTURE_MODEL_CAP'];
    else env['COGIT_POLICY_FIXTURE_MODEL_CAP'] = value;
    const result = spawnSync(process.execPath, [script], {
      cwd: tmpdir(),
      env,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 10_000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Owned acceptance directory required');
    expect(result.stderr).not.toContain('Fixture model cap must');
  },
);

it.each(['', '0', '-1', '101', '1.5', '01', ' 20', '20 ', '20\n', '100\n', '1e2'])(
  'rejects noncanonical fixture cap %j before any fixture or database access',
  (value) => {
    const result = spawnSync(process.execPath, [script], {
      cwd: tmpdir(),
      env: { ...process.env, COGIT_POLICY_FIXTURE_MODEL_CAP: value },
      encoding: 'utf8',
      windowsHide: true,
      timeout: 10_000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Fixture model cap must be an integer from 1 through 100');
    expect(result.stderr).not.toContain('Owned acceptance directory required');
  },
);
