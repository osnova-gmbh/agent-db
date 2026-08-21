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
  it('is exactly the ten normative names with no aliases', () => {
    expect(rolePlan().map((role) => role.name)).toEqual([...EXACT_ROLE_NAMES]);
    expect(EXACT_ROLE_NAMES).toHaveLength(10);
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

      const members = await composeQuery(VERIFY_MEMBERSHIP_SQL, { paths, env });
      expect(members.stdout).toMatch(/agentdb_migrator\s+\|\s+agentdb_owner/);
      expect(members.stdout).toMatch(/agentdb_queue_migrator\s+\|\s+agentdb_queue_owner/);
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
