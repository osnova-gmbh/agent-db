import type pg from 'pg';
import { inject } from 'vitest';
import { composePaths, composeQuery } from '../../scripts/compose.mjs';
import {
  createPilotDatabase,
  type PilotDatabase,
  type PostgresBaseline,
} from './postgres-baseline.helpers.ts';

interface Binding {
  baseline: PostgresBaseline;
  copy: PilotDatabase;
}

const bindings = new Map<string, Binding>();
const databaseKey = 'AGENTDB_TEST_FIXTURE_DATABASE';

export async function bindBaselineEnv(env: NodeJS.ProcessEnv): Promise<PilotDatabase | undefined> {
  const baseline = inject('agentdbFixtureBaseline');
  if (baseline === undefined) return undefined;
  const copy = await createPilotDatabase(baseline);
  bindings.set(copy.database, { baseline, copy });
  env[databaseKey] = copy.database;
  return copy;
}

function bindingFor(env: NodeJS.ProcessEnv): Binding | undefined {
  const database = env[databaseKey];
  if (database === undefined) return undefined;
  const binding = bindings.get(database);
  if (!binding) throw new Error('Fixture database is not owned by this test worker');
  return binding;
}

export function fixtureConnection<T extends pg.ClientConfig>(
  env: NodeJS.ProcessEnv,
  connection: T,
): T {
  const binding = bindingFor(env);
  if (!binding) return connection;
  return {
    ...connection,
    host: '127.0.0.1',
    port: binding.copy.port,
    database: binding.copy.database,
    password: binding.copy.rolePassword,
  };
}

export function fixtureQuery(
  sql: string,
  options: { paths?: ReturnType<typeof composePaths>; env: NodeJS.ProcessEnv },
): ReturnType<typeof composeQuery> {
  const binding = bindingFor(options.env);
  if (!binding) return composeQuery(sql, options);
  return composeQuery(sql, {
    ...options,
    env: { ...options.env, AGENTDB_COMPOSE_PROJECT: binding.baseline.project },
    user: 'agentdb_fixture',
    database: binding.copy.database,
  });
}
