import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const bin = fileURLToPath(new URL('../../services/agentdb/dist/bin.js', import.meta.url));
const source = fileURLToPath(new URL('../../services/agentdb/src/bin.ts', import.meta.url));
const usage = 'usage: agentdb <api|coordinator|migrate|verify>\n';

function run(args: string[]) {
  const env: NodeJS.ProcessEnv = {};
  if (process.env['PATH'] !== undefined) env['PATH'] = process.env['PATH'];
  return spawnSync(process.execPath, [bin, ...args], {
    cwd: tmpdir(),
    env,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 20_000,
  });
}

describe('agentdb service CLI argument parsing', () => {
  // With an empty environment, any call to loadDeploymentConfig would produce a
  // configuration error instead of the exact usage line, so exact stderr equality
  // also proves that configuration loading and composition never ran.
  it.each([
    ['no argument', []],
    ['two arguments', ['api', 'extra']],
    ['three arguments', ['api', 'coordinator', 'migrate']],
    ['an empty argument', ['']],
    ['an unknown mode', ['bogus']],
    ['a wrong-case mode', ['API']],
    ['toString', ['toString']],
    ['constructor', ['constructor']],
    ['__proto__', ['__proto__']],
    ['hasOwnProperty', ['hasOwnProperty']],
  ])('prints the usage line and exits nonzero for %s', (_name, args) => {
    const result = run(args);
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe(usage);
  });

  it.each(['api', 'coordinator', 'migrate', 'verify'])(
    'dispatches %s past argument parsing',
    (mode) => {
      const result = run([mode]);
      expect(result.status).not.toBe(0);
      expect(result.stderr).not.toContain('usage:');
      expect(result.stderr.length).toBeGreaterThan(0);
    },
  );

  it('uses a frozen null-prototype own-property allowlist', async () => {
    const text = await readFile(source, 'utf8');
    expect(text).toContain('Object.hasOwn(COMMANDS');
    expect(text).toContain('Object.create(null)');
    expect(text).toContain('Object.freeze(');
    expect(text).not.toMatch(/\]\.includes\(/);
    expect(text).not.toContain('process.argv[2]');
  });
});
