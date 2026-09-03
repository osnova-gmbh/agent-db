import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { disposableComposeProjectName } from '@agentdb/deployment';
import { GATES } from '../../scripts/gate-slice-014-abe.mjs';
import {
  cleanupByLabels,
  composeDir,
  ensureEnv,
  readEnvFile,
  runCompose,
} from '../../scripts/hndb.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const uniqueId = randomBytes(4).toString('hex');
const project = disposableComposeProjectName('gate-014-abe', uniqueId);
const owner = `gate-014-abe-${uniqueId}`;
const envFile = join(composeDir, '.env.standalone');

function gateEnv(base: Record<string, string>) {
  return {
    ...process.env,
    ...base,
    COMPOSE_PROJECT_NAME: project,
    AGENTDB_COMPOSE_OWNER: owner,
    AGENTDB_CLEANUP_PERMITTED: 'true',
    AGENTDB_PG_HOST: '127.0.0.1',
    AGENTDB_PG_VOLUME: `${project}_pg`,
    AGENTDB_OBJECT_VOLUME: `${project}_object`,
    AGENTDB_PG_NETWORK: `${project}_net`,
    AGENTDB_API_HOST_PORT: '18148',
    AGENTDB_API_PROBE_HOST_PORT: '18149',
    AGENTDB_COORDINATOR_PROBE_HOST_PORT: '18150',
    POSTGRES_HOST_PORT: '55467',
  };
}

describe('Sprint 014 gates A/B/E packaged smoke', () => {
  it('passes trusted edge, runtime denial, and artifact upload gates', async () => {
    ensureEnv(false);
    const baseEnv = readEnvFile(envFile);
    const env = gateEnv(baseEnv);
    try {
      await runCompose(['up', '-d', '--build', '--wait'], false, env);
      const child = spawn(process.execPath, ['scripts/gate-slice-014-abe.mjs'], {
        cwd: repoRoot,
        env,
        shell: false,
        windowsHide: true,
      });
      let stdout = '';
      child.stdout.on('data', (chunk) => (stdout += chunk));
      child.stderr.on('data', (chunk) => (stdout += chunk));
      const code = await new Promise<number | null>((resolve, reject) => {
        child.on('error', reject);
        child.on('close', resolve);
      });
      const lines = stdout
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { gate?: string; status?: string });
      for (const gate of GATES) {
        expect(lines.find((line) => line.gate === gate)?.status).toBe('PASS');
      }
      expect(code).toBe(0);
    } finally {
      await runCompose(['down', '-v', '--remove-orphans'], false, env).catch(() => undefined);
      await cleanupByLabels(env, owner).catch(() => undefined);
      await rm(envFile, { force: true }).catch(() => undefined);
    }
  }, 900_000);
});
