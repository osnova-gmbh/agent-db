import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import { fixtureQuery as composeQuery } from './postgres-baseline.env.ts';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  ACTOR,
  migratorConfig,
  paths,
  repoRoot,
  TENANT_A,
  TENANT_B,
  WORKSPACE_A,
  WORKSPACE_B,
  type CompiledContextExactEnv,
  env,
} from './compiled-context-exact.helpers.ts';

const coldStarted = new WeakSet<CompiledContextExactEnv>();

export async function seedContextFixtures(stackEnv: CompiledContextExactEnv = env): Promise<void> {
  await composeQuery(
    `INSERT INTO core.principals (principal_id, kind, status, display_name)
     VALUES ('${ACTOR}', 'user', 'active', 'Context exact tester')
     ON CONFLICT (principal_id) DO NOTHING;
     INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle, version)
     VALUES
       ('${TENANT_A}', 'ctx-a', 'Context A', 'active', 1),
       ('${TENANT_B}', 'ctx-b', 'Context B', 'active', 1)
     ON CONFLICT (tenant_id) DO NOTHING;
     INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, is_default, lifecycle)
     VALUES
       ('${TENANT_A}', '${WORKSPACE_A}', 'default', 'Default', true, 'active'),
       ('${TENANT_B}', '${WORKSPACE_B}', 'default', 'Default', true, 'active')
     ON CONFLICT (tenant_id, workspace_id) DO NOTHING;
     INSERT INTO core.memberships (
       tenant_id, membership_id, principal_id, workspace_id, role_name, valid_from
     ) VALUES
       ('${TENANT_A}', '77777777-7777-4777-8777-777777777771', '${ACTOR}', '${WORKSPACE_A}',
        'tenant_admin', clock_timestamp()),
       ('${TENANT_B}', '77777777-7777-4777-8777-777777777772', '${ACTOR}', '${WORKSPACE_B}',
        'tenant_admin', clock_timestamp())
     ON CONFLICT (tenant_id, membership_id) DO NOTHING;
     INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
     VALUES
       ('${TENANT_A}', '88888888-8888-4888-8888-888888888881', 'tenant-audit', 0, decode(repeat('00', 32), 'hex')),
       ('${TENANT_B}', '88888888-8888-4888-8888-888888888882', 'tenant-audit', 0, decode(repeat('00', 32), 'hex'))
     ON CONFLICT (stream_id) DO NOTHING;`,
    { paths, env: stackEnv },
  );
}

export async function startCompiledContextExactStack(
  stackEnv: CompiledContextExactEnv = env,
  pilot?: PilotDatabase,
): Promise<void> {
  if (!pilot) {
    coldStarted.add(stackEnv);
    await composeReset({ paths, env: stackEnv }).catch(() => undefined);
    await composeUp({ paths, env: stackEnv });
    for (const sql of provisionRoleStatements(stackEnv))
      await composeQuery(sql, { paths, env: stackEnv });
    for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env: stackEnv });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', {
      paths,
      env: stackEnv,
    });
    await runCoreMigrations(repoRoot, migratorConfig(stackEnv), { mode: 'up' });
  }
  await seedContextFixtures(stackEnv);
}

export async function stopCompiledContextExactStack(
  stackEnv: CompiledContextExactEnv = env,
  pilot?: PilotDatabase,
): Promise<void> {
  if (pilot) await pilot.close();
  else if (coldStarted.delete(stackEnv))
    await composeReset({ paths, env: stackEnv }).catch(() => undefined);
}
