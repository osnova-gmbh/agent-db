import { createHash, randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { createProofContext } from '../../scripts/pgboss-proof/fixture.mjs';
import { composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const deploymentPrincipal = '11111111-1111-1111-1111-111111111111';

export interface FreshApplicationDeployment {
  config: pg.ClientConfig;
  observer: pg.Client;
  request: {
    applicationKey: string;
    mode: 'create';
    operatorPrincipalId: string;
    slug: string;
    displayName: string;
  };
  otherOperatorPrincipalId: string;
  stop: () => Promise<void>;
}

/** A fully migrated, owned cold deployment with real operators and no seeded tenants. */
export async function startFreshApplicationDeployment(): Promise<FreshApplicationDeployment> {
  const context = await createProofContext();
  const config: pg.ClientConfig = context.connection('agentdb_migrator');
  const observer = new pg.Client({
    ...config,
    user: context.env.POSTGRES_USER,
    password: context.env.POSTGRES_PASSWORD,
  });
  const stop = async (): Promise<void> => {
    await observer.end();
    try {
      await composeReset({ paths: context.paths, env: context.env });
    } finally {
      await rm(context.paths.envFile, { force: true });
      await rm(context.paths.composeFile, { force: true });
    }
  };
  try {
    await composeUp({ paths: context.paths, env: context.env });
    for (const sql of provisionRoleStatements(context.env))
      await composeQuery(sql, { paths: context.paths, env: context.env });
    for (const sql of databaseHardenStatements())
      await composeQuery(sql, { paths: context.paths, env: context.env });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner', {
      paths: context.paths,
      env: context.env,
    });
    await runCoreMigrations(root, config, { mode: 'up' });
    await observer.connect();
    await observer.query(
      "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'platform_admin','Deployment fixture administrator')",
      [deploymentPrincipal],
    );
    const resolveOperator = async (subject: string): Promise<string> => {
      const principalId = randomUUID();
      await observer.query('BEGIN');
      try {
        await observer.query('SET LOCAL ROLE agentdb_owner');
        await observer.query('SELECT core.begin_request($1,NULL,$2,$3,$4,NULL)', [
          'platform',
          deploymentPrincipal,
          randomUUID(),
          randomUUID(),
        ]);
        const result = await observer.query(
          'SELECT core.cmd_resolve_principal($1,$2,$3,$4,$5,$6,$7,$8) AS result',
          [
            principalId,
            randomUUID(),
            'https://setup.example.test',
            subject,
            'user',
            'Application setup operator',
            `fresh-operator:${subject}`,
            createHash('sha256').update(subject).digest(),
          ],
        );
        await observer.query('COMMIT');
        return String(result.rows[0].result.principalId);
      } catch (error) {
        await observer.query('ROLLBACK');
        throw error;
      }
    };
    const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
    const operatorPrincipalId = await resolveOperator(`operator-${suffix}`);
    const otherOperatorPrincipalId = await resolveOperator(`other-operator-${suffix}`);
    const request: FreshApplicationDeployment['request'] = {
      applicationKey: `test.fresh-${suffix}`,
      mode: 'create',
      operatorPrincipalId,
      slug: `fresh-${suffix}`,
      displayName: 'Fresh application setup',
    };
    return { config, observer, request, otherOperatorPrincipalId, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
