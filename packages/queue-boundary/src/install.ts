import type { ConnectionOptions } from 'node:tls';
import { PgBoss } from 'pg-boss';

export const QUEUE_RUNTIME_ROLES = ['agentdb_queue_api', 'agentdb_queue_coordinator'] as const;

export function queueInstallPreludeStatements(): string[] {
  return [
    `DO $queue$
    BEGIN
      EXECUTE format(
        'GRANT CREATE ON DATABASE %I TO agentdb_queue_migrator, agentdb_queue_owner',
        current_database()
      );
    END;
    $queue$;`,
  ];
}

export function queueOwnershipAndGrantStatements(): string[] {
  return [
    'ALTER SCHEMA pgboss OWNER TO agentdb_queue_owner;',
    'REASSIGN OWNED BY agentdb_queue_migrator TO agentdb_queue_owner;',
    'REVOKE ALL ON SCHEMA pgboss FROM PUBLIC;',
    'GRANT USAGE ON SCHEMA pgboss TO agentdb_queue_api;',
    'GRANT USAGE ON SCHEMA pgboss TO agentdb_queue_coordinator;',
    'GRANT USAGE ON SCHEMA pgboss TO agentdb_owner;',
    'GRANT SELECT, UPDATE ON pgboss.job TO agentdb_owner;',
    // Core role may temporarily SET ROLE to its queue peer within one transaction.
    // INHERIT FALSE keeps ordinary core statements unable to access pg-boss.
    'GRANT agentdb_queue_api TO agentdb_api WITH INHERIT FALSE, SET TRUE;',
    'GRANT agentdb_queue_coordinator TO agentdb_coordinator WITH INHERIT FALSE, SET TRUE;',
    'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pgboss TO agentdb_queue_api;',
    'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pgboss TO agentdb_queue_coordinator;',
    'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA pgboss TO agentdb_queue_api;',
    'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA pgboss TO agentdb_queue_coordinator;',
    'ALTER DEFAULT PRIVILEGES FOR ROLE agentdb_queue_owner IN SCHEMA pgboss REVOKE ALL ON TABLES FROM PUBLIC;',
    'ALTER DEFAULT PRIVILEGES FOR ROLE agentdb_queue_owner IN SCHEMA pgboss REVOKE ALL ON SEQUENCES FROM PUBLIC;',
    'REVOKE CREATE ON SCHEMA pgboss FROM PUBLIC;',
    `DO $queue$
    BEGIN
      EXECUTE format('REVOKE CREATE ON DATABASE %I FROM agentdb_queue_migrator', current_database());
    END;
    $queue$;`,
  ];
}

export async function installQueueSchema(config: {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ssl?: ConnectionOptions;
}): Promise<{ schemaVersion: number }> {
  const boss = new PgBoss({
    ...config,
    schema: 'pgboss',
    migrate: true,
    createSchema: true,
    supervise: false,
    schedule: false,
  });
  await boss.start();
  const schemaVersion = await boss.schemaVersion();
  await boss.stop({ graceful: false, timeout: 1000 }).catch(() => undefined);
  if (schemaVersion === null) {
    throw new Error('pg-boss did not report a schema version after migration');
  }
  return { schemaVersion };
}
