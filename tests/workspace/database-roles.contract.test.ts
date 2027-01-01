import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EXACT_ROLE_NAMES,
  assertExactRoleSet,
  findForbiddenAliases,
  loadAndAssertMatrix,
  parseRoleMatrix,
  scanTree,
} from '../../scripts/check-role-contract.mjs';
import {
  ROLE_CANARY_ENV,
  assertLoginRolesAuthenticate,
  checkLoginRolePasswords,
  loginPasswordEnv,
  loginRoleNames,
  provisionRoleStatements,
  rolePlan,
} from '../../packages/db-core/src/roles/index.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const fixtures = new Set<string>();

afterEach(async () => {
  vi.restoreAllMocks();
  for (const dir of fixtures) {
    await rm(dir, { recursive: true, force: true });
  }
  fixtures.clear();
});

async function tempTree() {
  const dir = await mkdtemp(join(tmpdir(), 'role-contract-'));
  fixtures.add(dir);
  return dir;
}

describe('role matrix parser', () => {
  it('accepts the committed exact eleven-role set', async () => {
    const names = await loadAndAssertMatrix(join(repoRoot, 'docs', 'db', 'role-matrix.json'));
    expect([...names].sort()).toEqual([...EXACT_ROLE_NAMES].sort());
  });

  it('rejects a matrix that drops or aliases a role', () => {
    const raw = JSON.stringify({
      roles: EXACT_ROLE_NAMES.filter((name) => name !== 'agentdb_health').map((name) => ({ name })),
    });
    const { names } = parseRoleMatrix(raw);
    expect(() => assertExactRoleSet(names)).toThrow(/role set mismatch/);
  });

  it('does not invent grants for agentdb_health', async () => {
    const matrix = JSON.parse(
      await readFile(join(repoRoot, 'docs', 'db', 'role-matrix.json'), 'utf8'),
    );
    const health = matrix.roles.find((role: { name: string }) => role.name === 'agentdb_health');
    expect(health.statedPrivileges).toEqual([]);
  });
});

describe('alias scanner fixtures', () => {
  it('flags agentdb_deploy and merged agentdb_queue in product SQL', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'packages', 'db-core'), { recursive: true });
    await writeFile(
      join(root, 'packages', 'db-core', 'roles.sql'),
      'CREATE ROLE agentdb_deploy;\nGRANT ALL TO agentdb_queue;\n',
    );
    const findings = await scanTree(root);
    expect(findings.map((f) => f.alias).sort()).toEqual(['agentdb_deploy', 'agentdb_queue']);
  });

  it('allows the four exact queue role names', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'services', 'api'), { recursive: true });
    await writeFile(
      join(root, 'services', 'api', 'pools.ts'),
      'const roles = ["agentdb_queue_owner","agentdb_queue_migrator","agentdb_queue_api","agentdb_queue_coordinator"];\n',
    );
    expect(await scanTree(root)).toEqual([]);
  });

  it('does not scan historical planning prose outside product roots', async () => {
    const root = await tempTree();
    await mkdir(join(root, 'docs'), { recursive: true });
    await mkdir(join(root, 'packages'), { recursive: true });
    await writeFile(
      join(root, 'docs', 'planning-corrections.md'),
      'The planner invented agentdb_deploy and a merged agentdb_queue. Those aliases are forbidden.\n',
    );
    expect(await scanTree(root)).toEqual([]);
    expect(findForbiddenAliases('planner used agentdb_deploy')).toHaveLength(1);
  });
});

describe('role provisioning never resets an existing password', () => {
  const SECRET = 'CANARY_p026_0c_never_print';
  const env = { [ROLE_CANARY_ENV]: SECRET };

  it('sets PASSWORD only inside the IF NOT EXISTS CREATE ROLE branch', () => {
    const statements = provisionRoleStatements(env);
    const withPassword = statements.filter((sql) => /\bPASSWORD\b/i.test(sql));
    expect(withPassword).toHaveLength(loginRoleNames().length);
    for (const sql of statements) {
      // No standalone password change for a role that already exists.
      expect(sql).not.toMatch(/ALTER\s+ROLE[^;]*\bPASSWORD\b/i);
    }
    for (const role of rolePlan()) {
      const block = statements.find((sql) => sql.includes(`rolname = '${role.name}'`));
      expect(block, role.name).toBeDefined();
      const branch =
        /IF NOT EXISTS \(SELECT FROM pg_roles WHERE rolname = '[a-z_]+'\) THEN\s+(CREATE ROLE [^;]+;)\s+END IF;/.exec(
          block ?? '',
        );
      expect(branch, role.name).not.toBeNull();
      expect(branch?.[1]).toBe(
        role.login
          ? `CREATE ROLE "${role.name}" LOGIN PASSWORD '${SECRET}';`
          : `CREATE ROLE "${role.name}";`,
      );
    }
  });

  it('still asserts hardening attributes and memberships on every run', () => {
    const statements = provisionRoleStatements(env);
    for (const role of rolePlan()) {
      expect(statements).toContain(
        `ALTER ROLE "${role.name}" ${role.login ? 'LOGIN' : 'NOLOGIN'} NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT;`,
      );
      for (const parent of role.memberships)
        expect(statements).toContain(`GRANT "${parent}" TO "${role.name}";`);
    }
  });

  it('escapes quotes in a supplied password', () => {
    const statements = provisionRoleStatements({ [ROLE_CANARY_ENV]: "it's" });
    expect(statements.join('\n')).toContain(`PASSWORD 'it''s';`);
  });

  function stubConnect(refuse: Record<string, string | undefined>) {
    vi.spyOn(pg.Client.prototype, 'end').mockResolvedValue(undefined);
    return vi.spyOn(pg.Client.prototype, 'connect').mockImplementation(async function (
      this: pg.Client,
    ) {
      const code = refuse[this.user ?? ''];
      if (code) {
        // A real driver error can carry the attempted password in its text.
        throw Object.assign(new Error(`refused password=${SECRET} ${SECRET}`), { code });
      }
    });
  }

  it('reports roles refused at authentication and accepts CONNECT refusals', async () => {
    const connect = stubConnect({
      agentdb_api: '28P01',
      agentdb_health: '42501',
      agentdb_coordinator: '3D000',
    });
    const failures = await checkLoginRolePasswords({ host: '127.0.0.1', port: 5432 }, env);
    expect(failures).toEqual([{ role: 'agentdb_api', code: '28P01' }]);
    expect(connect).toHaveBeenCalledTimes(loginRoleNames().length);
  });

  it('fails closed with a redacted error that never prints a password', async () => {
    stubConnect({ agentdb_migrator: '28P01', agentdb_queue_api: '28000' });
    const error = await assertLoginRolesAuthenticate({ host: '127.0.0.1' }, env).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toMatch(/agentdb_migrator \(28P01\)/);
    expect(message).toMatch(/agentdb_queue_api \(28000\)/);
    expect(message).toContain(loginPasswordEnv('agentdb_migrator'));
    expect(message).not.toContain(SECRET);
  });

  it('redacts unexpected connection failures instead of passing them', async () => {
    stubConnect({ agentdb_api: 'XX000' });
    const error = await checkLoginRolePasswords({ host: '127.0.0.1' }, env).catch(
      (caught: unknown) => caught as Error,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/agentdb_api \(XX000\)/);
    expect((error as Error).message).not.toContain(SECRET);
  });

  it('checks only the roles it is given', async () => {
    const connect = stubConnect({});
    await assertLoginRolesAuthenticate({ host: '127.0.0.1' }, env, []);
    expect(connect).not.toHaveBeenCalled();
  });
});
