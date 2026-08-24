import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const password = 'slice-a-gate-canary-do-not-print';
const port = 55440;

function runGate(env: NodeJS.ProcessEnv) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/gate-slice-a.mjs'], {
      cwd: repoRoot,
      env,
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

describe('Slice A live gate on PostgreSQL 17', () => {
  it('passes all gates without health memberships and diagnoses a PUBLIC violation', async () => {
    const env = {
      ...process.env,
      AGENTDB_COMPOSE_PROJECT: 'agentdb-slice-a-gate',
      AGENTDB_PG_VOLUME: 'agentdb_slice_a_gate_pg',
      AGENTDB_PG_NETWORK: 'agentdb_slice_a_gate_net',
      AGENTDB_PG_HOST: '127.0.0.1',
      POSTGRES_HOST_PORT: String(port),
      POSTGRES_DB: 'agentdb',
      [ROLE_CANARY_ENV]: password,
      ...Object.fromEntries(
        [
          'agentdb_migrator',
          'agentdb_api',
          'agentdb_queue_api',
          'agentdb_coordinator',
          'agentdb_queue_coordinator',
          'agentdb_health',
        ].map((role) => [`AGENTDB_PASSWORD_${role}`, password]),
      ),
    };
    await composeReset({ paths, env }).catch(() => undefined);
    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
      for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
      await runCoreMigrations(repoRoot, {
        host: '127.0.0.1',
        port,
        database: 'agentdb',
        user: 'agentdb_migrator',
        password,
      });
      for (const sql of queueInstallPreludeStatements()) await composeQuery(sql, { paths, env });
      await installQueueSchema({
        host: '127.0.0.1',
        port,
        database: 'agentdb',
        user: 'agentdb_queue_migrator',
        password,
      });
      for (const sql of queueOwnershipAndGrantStatements()) await composeQuery(sql, { paths, env });

      const memberships = await composeQuery(
        "SELECT count(*) FROM pg_auth_members am JOIN pg_roles r ON r.oid = am.member WHERE r.rolname = 'agentdb_health';",
        { paths, env },
      );
      expect(memberships.stdout).toMatch(/\b0\b/);
      const passing = await runGate(env);
      expect(passing.code).toBe(0);
      const records = passing.stdout
        .trim()
        .split(/\r?\n/)
        .map((line) => JSON.parse(line));
      expect(records.filter((row) => row.status === 'PASS' && row.gate !== 'slice-a')).toHaveLength(
        8,
      );
      expect(records.at(-1)).toMatchObject({ passed: 8, total: 8, summary: '8/8 passed' });

      await composeQuery('GRANT CREATE ON SCHEMA public TO PUBLIC;', { paths, env });
      const failing = await runGate(env);
      expect(failing.code).not.toBe(0);
      expect(failing.stdout).toContain('public-not-writable');
      expect(failing.stdout).toContain('PUBLIC can CREATE in schema public');
      expect(`${failing.stdout}${failing.stderr}`).not.toContain(password);
    } finally {
      await composeReset({ paths, env }).catch(() => undefined);
    }
  }, 240_000);
});
