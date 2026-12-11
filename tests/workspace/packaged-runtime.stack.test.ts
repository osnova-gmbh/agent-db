import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { disposableComposeProjectName } from '@agentdb/deployment';
import { runCommand } from '../../scripts/compose.mjs';
import { GATES } from '../../scripts/validate-packaged-runtime.mjs';
import {
  cleanupByLabels,
  composeDir,
  ensureEnv,
  readEnvFile,
  runCompose,
} from '../../scripts/hndb.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const uniqueId = randomBytes(4).toString('hex');
const project = disposableComposeProjectName('packaged-runtime', uniqueId);
const owner = `packaged-runtime-${uniqueId}`;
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
    AGENTDB_ARTIFACT_VOLUME: `${project}_artifacts`,
    AGENTDB_PG_NETWORK: `${project}_net`,
    AGENTDB_API_HOST_PORT: '18148',
    AGENTDB_API_PROBE_HOST_PORT: '18149',
    AGENTDB_COORDINATOR_PROBE_HOST_PORT: '18150',
    POSTGRES_HOST_PORT: '55467',
  };
}

describe('packaged runtime acceptance', () => {
  it('verifies the standalone stack and passes packaged runtime gates', async () => {
    ensureEnv(false);
    const baseEnv = readEnvFile(envFile);
    const env = gateEnv(baseEnv);
    try {
      try {
        await runCompose(['up', '-d', '--build', '--wait'], false, env);
      } catch (error) {
        const logs = await runCompose(['logs', '--no-color'], false, env).catch((logError) => ({
          stdout: '',
          stderr: logError instanceof Error ? logError.message : String(logError),
        }));
        throw new Error(`packaged runtime startup failed:\n${logs.stdout}\n${logs.stderr}`, {
          cause: error,
        });
      }
      const verify = await runCommand(process.execPath, ['scripts/hndb.mjs', 'verify'], {
        cwd: repoRoot,
        env,
      });
      expect(verify.stdout.trim()).toBe('verify ok');
      const child = spawn(process.execPath, ['scripts/validate-packaged-runtime.mjs'], {
        cwd: repoRoot,
        env,
        shell: false,
        windowsHide: true,
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk) => (stdout += chunk));
      child.stderr.on('data', (chunk) => (stderr += chunk));
      const code = await new Promise<number | null>((resolve, reject) => {
        child.on('error', reject);
        child.on('close', resolve);
      });
      const lines = stdout
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { gate?: string; status?: string });
      for (const gate of GATES) {
        const status = lines.find((line) => line.gate === gate)?.status;
        if (status !== 'PASS') {
          throw new Error(`Gate ${gate} did not pass:\n${stdout}\n${stderr}`);
        }
      }
      expect(code, `${stdout}\n${stderr}`).toBe(0);
    } finally {
      const cleanupErrors: unknown[] = [];
      try {
        await runCompose(['down', '-v', '--remove-orphans'], false, env);
      } catch (error) {
        cleanupErrors.push(error);
      }
      try {
        await cleanupByLabels(env, owner);
      } catch (error) {
        cleanupErrors.push(error);
      }
      try {
        await rm(envFile, { force: true });
      } catch (error) {
        cleanupErrors.push(error);
      }
      if (cleanupErrors.length > 0) {
        throw new AggregateError(cleanupErrors, 'packaged runtime cleanup failed');
      }
    }
  }, 900_000);
});
