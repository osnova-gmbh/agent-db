import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// @ts-expect-error plain ESM script without types
import * as compose from '../../scripts/compose.mjs';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'compose-args-'));
  const composeDir = join(dir, 'infra', 'compose');
  mkdirSync(composeDir, { recursive: true });
  writeFileSync(join(composeDir, '.env'), 'POSTGRES_USER=u\nPOSTGRES_DB=d\n');
  const log = join(dir, 'calls.jsonl');
  const bin = join(dir, 'fake-docker.mjs');
  writeFileSync(
    bin,
    `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + '\\n');
if (process.argv[2] === 'volume') process.exit(1);
`,
  );
  chmodSync(bin, 0o755);
  const env = { ...process.env, AGENTDB_DOCKER_BIN: bin, AGENTDB_COMPOSE_PROJECT: '' };
  const paths = compose.composePaths(dir);
  const calls = () =>
    readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as string[])
      .filter((a) => a[0] === 'compose' || a[0] === 'volume');
  return { env, paths, calls };
}

const base = (paths: { envFile: string; composeFile: string }) => [
  'compose',
  '--env-file',
  paths.envFile,
  '-f',
  paths.composeFile,
];

describe('compose driver arguments', () => {
  it('up builds on every invocation, without no-cache or pull', async () => {
    const { env, paths, calls } = setup();
    await compose.composeUp({ paths, env });
    const [call] = calls();
    expect(call).toEqual([...base(paths), 'up', '-d', '--wait', '--build']);
    expect(call).not.toContain('--no-cache');
    expect(call).not.toContain('--pull');
    expect(compose.COMPOSE_UP_ARGS).toEqual(['up', '-d', '--wait', '--build']);
  });

  it('config, stop, query and reset arguments are unchanged', async () => {
    const { env, paths, calls } = setup();
    await compose.composeConfig({ paths, env });
    await compose.composeStopService('postgres', { paths, env });
    await compose.composeQuery('SELECT 1', { paths, env });
    await compose.composeReset({ paths, env });
    expect(calls()).toEqual([
      [...base(paths), 'config'],
      [...base(paths), 'stop', '-t', '0', 'postgres'],
      [
        ...base(paths),
        'exec',
        '-T',
        'postgres',
        'psql',
        '-U',
        'u',
        '-d',
        'd',
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        'SELECT 1',
      ],
      [...base(paths), 'down', '-v', '--remove-orphans'],
      ['volume', 'inspect', 'agentdb_pg_data'],
    ]);
  });
});
