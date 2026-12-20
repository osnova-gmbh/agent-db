import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  EXACT_ROLE_NAMES,
  FORBIDDEN_ROLE_ALIASES,
  ROLE_CANARY_ENV,
  VERIFY_MEMBERSHIP_SQL,
  VERIFY_ROLE_SQL,
  provisionRoleStatements,
  redactSecrets,
  rolePlan,
} from '../../packages/db-core/src/roles/index.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const CANARY = 'CANARY_s2t3_do_not_print';

function isolatedEnv() {
  return {
    ...process.env,
    [ROLE_CANARY_ENV]: CANARY,
    AGENTDB_COMPOSE_PROJECT: 'agentdb-s2-roles',
    POSTGRES_HOST_PORT: '55434',
    AGENTDB_PG_VOLUME: 'agentdb_s2_roles_pg',
    AGENTDB_PG_NETWORK: 'agentdb_s2_roles_net',
  };
}

describe('role plan', () => {
  it('is exactly the eleven normative names with no aliases', () => {
    expect(rolePlan().map((role) => role.name)).toEqual([...EXACT_ROLE_NAMES]);
    expect(EXACT_ROLE_NAMES).toHaveLength(11);
    expect(FORBIDDEN_ROLE_ALIASES).toEqual(['agentdb_deploy', 'agentdb_queue']);
    expect(rolePlan().every((role) => role.superuser === false && role.bypassrls === false)).toBe(
      true,
    );
    expect(rolePlan().find((role) => role.name === 'agentdb_migrator')?.memberships).toEqual([
      'agentdb_owner',
    ]);
    expect(rolePlan().find((role) => role.name === 'agentdb_queue_migrator')?.memberships).toEqual([
      'agentdb_queue_owner',
    ]);
    expect(rolePlan().find((role) => role.name === 'agentdb_health')?.memberships).toEqual([]);
    // Tenant module SQL runs as the executor: the owner may act as it, never the reverse.
    expect(rolePlan().find((role) => role.name === 'agentdb_owner')?.memberships).toEqual([
      'agentdb_migration_executor',
    ]);
    expect(rolePlan().find((role) => role.name === 'agentdb_migration_executor')).toMatchObject({
      login: false,
      memberships: [],
    });
  });

  it('redacts the canary secret', () => {
    const env = { [ROLE_CANARY_ENV]: CANARY };
    expect(redactSecrets(`login ${CANARY} password=${CANARY}`, env)).not.toMatch(/CANARY/);
  });
});

describe('real PostgreSQL role provision', () => {
  it('provisions twice and proves memberships and denials', async () => {
    const env = isolatedEnv();
    await composeReset({ paths, env }).catch(() => undefined);
    try {
      await composeUp({ paths, env });
      const statements = provisionRoleStatements(env);
      for (const sql of statements) {
        const result = await composeQuery(sql, { paths, env });
        expect(`${result.stdout}${result.stderr}`).not.toMatch(/CANARY/);
      }
      for (const sql of provisionRoleStatements(env)) {
        await composeQuery(sql, { paths, env });
      }

      const catalog = await composeQuery(VERIFY_ROLE_SQL, { paths, env });
      expect(catalog.stdout).not.toMatch(/CANARY/);
      for (const name of EXACT_ROLE_NAMES) {
        expect(catalog.stdout).toMatch(new RegExp(`\\b${name}\\b`));
      }
      expect(catalog.stdout).not.toMatch(/agentdb_deploy|agentdb_queue\b/);

      // Exactly the eleven roles exist in the catalog — no more, no fewer.
      // agentdb_local is the Compose bootstrap superuser from .env, not one
      // of the eleven normative roles, so it is excluded from the exact-set check.
      const roleNames = catalog.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.startsWith('agentdb_') && !line.startsWith('agentdb_local'))
        .map((line) => line.split('|')[0].trim());
      expect(roleNames.sort()).toEqual([...EXACT_ROLE_NAMES].sort());

      // Attributes: login roles can log in, ownership roles cannot; nobody is
      // superuser, createdb, createrole, replication, or bypassrls.
      for (const role of rolePlan()) {
        const line = catalog.stdout.split(/\r?\n/).find((row) => row.trim().startsWith(role.name));
        expect(line, `catalog row for ${role.name}`).toBeTruthy();
        if (!line) continue;
        const cols = line.split('|').map((col) => col.trim());
        expect(cols[1], `${role.name} rolcanlogin`).toBe(role.login ? 't' : 'f');
        expect(cols[2], `${role.name} rolsuper`).toBe('f');
        expect(cols[3], `${role.name} rolcreatedb`).toBe('f');
        expect(cols[4], `${role.name} rolcreaterole`).toBe('f');
        expect(cols[5], `${role.name} rolreplication`).toBe('f');
        expect(cols[6], `${role.name} rolbypassrls`).toBe('f');
      }

      const members = await composeQuery(VERIFY_MEMBERSHIP_SQL, { paths, env });
      expect(members.stdout).toMatch(/agentdb_migrator\s+\|\s+agentdb_owner/);
      expect(members.stdout).toMatch(/agentdb_queue_migrator\s+\|\s+agentdb_queue_owner/);
      expect(members.stdout).toMatch(/agentdb_owner\s+\|\s+agentdb_migration_executor/);
      expect(members.stdout).not.toMatch(/agentdb_migration_executor\s+\|\s+agentdb_owner/);
      expect(members.stdout).not.toMatch(/agentdb_api/);

      await composeQuery('SET SESSION AUTHORIZATION agentdb_migrator; SET ROLE agentdb_owner;', {
        paths,
        env,
      });
      await expect(
        composeQuery('SET SESSION AUTHORIZATION agentdb_queue_migrator; SET ROLE agentdb_owner;', {
          paths,
          env,
        }),
      ).rejects.toThrow();
      await expect(
        composeQuery(
          'SET SESSION AUTHORIZATION agentdb_migration_executor; SET ROLE agentdb_owner;',
          { paths, env },
        ),
      ).rejects.toThrow();
      await expect(
        composeQuery('SET SESSION AUTHORIZATION agentdb_api; SET ROLE agentdb_owner;', {
          paths,
          env,
        }),
      ).rejects.toThrow();
    } finally {
      await composeReset({ paths, env }).catch(() => undefined);
    }
  }, 180_000);
});
