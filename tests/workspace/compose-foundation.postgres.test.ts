import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { adaptMigratorClient, applyTenantModule } from '@agentdb/database';
import {
  assertValidDeploymentConfig,
  composeMigrator,
  composeVerifier,
  loadDeploymentConfig,
  withMigratorClient,
} from '@agentdb/deployment';
import pg from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import {
  composeConfig,
  composePaths,
  composeQuery,
  composeReset,
  composeUp,
  dockerBin,
  fixtureEnvironment,
  PREFLIGHT_ERROR,
  preflightDocker,
  runCommand,
  testFixtureNames,
} from '../../scripts/compose.mjs';
import { composeArgs, composeEnvironment, envExample } from '../../scripts/agentdb.mjs';
import { checkToolchainVersions } from '../../scripts/check-toolchain-versions.mjs';
import { createProofContext } from '../../scripts/pgboss-proof/fixture.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const imageDir = join(repoRoot, 'infra', 'postgres');
const externalSqlFixture = join(
  repoRoot,
  'tests',
  'workspace',
  'fixtures',
  'compose-postgres-external.sql',
);
const scratch = new Set<string>();

afterEach(async () => {
  for (const dir of scratch) {
    await rm(dir, { recursive: true, force: true });
  }
  scratch.clear();
});

describe('compose profile contract', () => {
  it('builds the repository image with only foundation services', async () => {
    const yaml = await readFile(paths.composeFile, 'utf8');
    expect(yaml).toMatch(/image:\s+agentdb-postgres:17/);
    expect(yaml).toMatch(/context:\s+\.\.\/postgres/);
    expect(yaml).toMatch(/agentdb_pg_data:\/var\/lib\/postgresql\/data/);
    expect(yaml).toMatch(/statement_timeout=30s/);
    expect(yaml).toMatch(/idle_in_transaction_session_timeout=60s/);
    expect(yaml).toMatch(/max_connections=100/);
    expect(yaml).toMatch(/UTF8/);
    expect(yaml).not.toMatch(/^\s+(api|coordinator|migrate|migrator):/m);
    expect(yaml).not.toMatch(/agentdb_deploy|CREATE ROLE|CREATE TABLE/i);
  });

  it('pins a deny-by-default post-quantum PostgreSQL 17 build context', async () => {
    const dockerfile = await readFile(join(imageDir, 'Dockerfile'), 'utf8');
    const dockerignore = await readFile(join(imageDir, '.dockerignore'), 'utf8');
    const pinnedBase =
      'postgres:17-trixie@sha256:2c8b5bd9fc09bfde001dd6a6f7cd19294a20be098d555b64c945a1de8a233a49';
    expect(dockerfile).toMatch(new RegExp(`^FROM ${pinnedBase} AS build$`, 'm'));
    expect(dockerfile).toMatch(new RegExp(`^FROM ${pinnedBase}$`, 'm'));
    expect(dockerfile).toMatch(/^COPY pq-groups\.patch \/src\/pq-groups\.patch$/m);
    expect(dockerfile).toContain(
      'https://codeload.github.com/pgvector/pgvector/tar.gz/refs/tags/v0.8.0',
    );
    expect(dockerfile).toContain(
      '867a2c328d4928a5a9d6f052cd3bc78c7d60228a9b914ad32aa3db88e9de27b0',
    );
    expect(dockerfile).toContain('OPTFLAGS=""');
    expect(dockerfile).toMatch(
      /^COPY --from=build \/pgvector-stage\/usr\/lib\/postgresql\/17\/lib\/ \/usr\/lib\/postgresql\/17\/lib\/$/m,
    );
    expect(dockerfile).toMatch(
      /^COPY --from=build \/pgvector-stage\/usr\/share\/postgresql\/17\/extension\/ \/usr\/share\/postgresql\/17\/extension\/$/m,
    );
    expect(dockerfile).toMatch(
      /^COPY --chmod=0644 postgresql-pq\.conf pg_hba-pq\.conf \/etc\/postgresql\/$/m,
    );
    expect(dockerfile).not.toMatch(/AgentDb|CREATE\s+(?:ROLE|TABLE)|BEGIN .*PRIVATE KEY/i);
    expect(dockerignore).toMatch(/^\*\*$/m);
    expect(dockerignore).toMatch(/^!Dockerfile$/m);
    expect(dockerignore).toMatch(/^!pq-groups\.patch$/m);
    expect(dockerignore).toMatch(/^!postgresql-pq\.conf$/m);
    expect(dockerignore).toMatch(/^!pg_hba-pq\.conf$/m);

    const entries = await readdir(imageDir);
    expect(entries.sort()).toEqual([
      '.dockerignore',
      'Dockerfile',
      'pg_hba-pq.conf',
      'postgresql-pq.conf',
      'pq-groups.patch',
    ]);
  });

  it('keeps only placeholders in .env.example', async () => {
    const example = await readFile(paths.envExample, 'utf8');
    expect(example).toMatch(/POSTGRES_PASSWORD=replace-me-local-only/);
    expect(example).not.toMatch(/sk-|BEGIN (RSA |OPENSSH )?PRIVATE KEY/);
    expect(example).not.toMatch(/password=[^r].+/i);
  });
});

describe('local Compose listener boundaries', () => {
  // Each profile renders with the names its launcher derives from the naming module.
  const spike = { ...paths, envFile: join(repoRoot, 'infra/compose/.env.spike') };
  const profiles = [
    ['foundation', '.env.example', ['compose.yaml'], () => fixtureEnvironment(process.env, paths)],
    ['spike', '.env.spike', ['compose.spike.yaml'], () => fixtureEnvironment(process.env, spike)],
    [
      'standalone',
      'agentdb.env.example',
      ['standalone.yaml'],
      () => composeEnvironment({}, envExample),
    ],
  ] as const;

  for (const [name, environment, files, launcherEnv] of profiles) {
    it(`publishes every ${name} listener only on loopback`, async () => {
      const rendered = await runCommand(
        'docker',
        [
          'compose',
          '--env-file',
          `infra/compose/${environment}`,
          ...files.flatMap((file) => ['-f', `infra/compose/${file}`]),
          'config',
          '--format',
          'json',
        ],
        { cwd: repoRoot, env: { ...process.env, ...launcherEnv() } },
      );
      const config = JSON.parse(rendered.stdout) as {
        services: Record<string, { ports?: Array<{ host_ip?: string }> }>;
      };
      const published = Object.values(config.services).flatMap((service) => service.ports ?? []);
      expect(published.length).toBeGreaterThan(0);
      for (const port of published) expect(port.host_ip).toBe('127.0.0.1');
    });

    it(`stops the ${name} profile with an error when started without its launcher`, async () => {
      const bare = Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !/^(AGENTDB_|POSTGRES_|COMPOSE_)/.test(key)),
      );
      await expect(
        runCommand(
          'docker',
          [
            'compose',
            '--env-file',
            `infra/compose/${environment}`,
            ...files.flatMap((file) => ['-f', `infra/compose/${file}`]),
            'config',
          ],
          { cwd: repoRoot, env: bare },
        ),
      ).rejects.toThrow(/required variable AGENTDB_[A-Z_]+ is missing a value: start/);
    });
  }

  it('keeps the generated queue fixture port numeric and its binding on loopback', async () => {
    const ctx = await createProofContext();
    try {
      const expectedPort = String(ctx.connection('agentdb_local').port);
      expect(ctx.env.POSTGRES_HOST_PORT).toBe(expectedPort);
      expect(await readFile(ctx.paths.envFile, 'utf8')).toMatch(
        new RegExp(`^POSTGRES_HOST_PORT=${expectedPort}$`, 'm'),
      );
      const rendered = await runCommand(
        'docker',
        [
          'compose',
          '--env-file',
          ctx.paths.envFile,
          '-f',
          ctx.paths.composeFile,
          'config',
          '--format',
          'json',
        ],
        { cwd: repoRoot, env: ctx.env },
      );
      const config = JSON.parse(rendered.stdout);
      expect(config.services.postgres.ports).toEqual([
        expect.objectContaining({ host_ip: '127.0.0.1', published: expectedPort, target: 5432 }),
      ]);
    } finally {
      await rm(ctx.paths.envFile);
      await rm(ctx.paths.composeFile);
    }
  });
});

describe('docker preflight', () => {
  it('fails explicitly when Docker is missing instead of skipping', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentdb-nodocker-'));
    scratch.add(dir);
    const missing = join(dir, process.platform === 'win32' ? 'no-docker.exe' : 'no-docker');
    await writeFile(missing, '');
    await expect(
      preflightDocker({
        ...process.env,
        AGENTDB_DOCKER_BIN: join(dir, 'definitely-missing-docker'),
      }),
    ).rejects.toThrow(PREFLIGHT_ERROR);
  });
});

describe('compose lifecycle', () => {
  it('inspects the image and proves external SQL stays isolated to its fresh volume', async () => {
    const suffix = `${process.pid}-${Date.now()}`;
    const firstEnv = {
      ...process.env,
      ...testFixtureNames('pg17-first', suffix),
      POSTGRES_HOST_PORT: '55522',
    };
    const secondEnv = {
      ...firstEnv,
      ...testFixtureNames('pg17-second', suffix),
      POSTGRES_HOST_PORT: '55523',
    };
    await composeReset({ paths, env: firstEnv }).catch(() => undefined);
    await composeReset({ paths, env: secondEnv }).catch(() => undefined);
    try {
      const rendered = await composeConfig({ paths, env: firstEnv });
      expect(rendered.stdout).toMatch(/image:\s+agentdb-postgres:17/);
      expect(rendered.stdout).toMatch(/dockerfile:\s+Dockerfile/);
      expect(rendered.stdout).toMatch(/host_ip:\s+127\.0\.0\.1/);
      await composeUp({ paths, env: firstEnv });

      const image = await runCommand(
        firstEnv.AGENTDB_DOCKER_BIN || 'docker',
        [
          'compose',
          '-p',
          firstEnv.AGENTDB_COMPOSE_PROJECT,
          '--env-file',
          paths.envFile,
          '-f',
          paths.composeFile,
          'images',
          '-q',
          'postgres',
        ],
        { cwd: paths.composeDir, env: firstEnv },
      );
      const imageId = image.stdout.trim();
      expect(imageId).not.toBe('');
      const imageContents = await runCommand(
        firstEnv.AGENTDB_DOCKER_BIN || 'docker',
        [
          'run',
          '--rm',
          '--entrypoint',
          'sh',
          imageId,
          '-c',
          'test ! -e /var/lib/postgresql/data/PG_VERSION && test -z "$(find /docker-entrypoint-initdb.d -mindepth 1 -print -quit 2>/dev/null)"',
        ],
        { env: firstEnv },
      );
      expect(imageContents.code).toBe(0);

      await expect(
        checkToolchainVersions({
          nodeVersion: '24.6.0',
          paths,
          env: { ...firstEnv, AGENTDB_CHECK_LIVE_POSTGRES: '1' },
        }),
      ).resolves.toEqual({
        nodeMajor: 24,
        postgresMajor: 17,
      });
      const version = await composeQuery('SHOW server_version;', { paths, env: firstEnv });
      expect(version.stdout).toMatch(/\b17\./);
      const encoding = await composeQuery('SHOW server_encoding;', { paths, env: firstEnv });
      expect(encoding.stdout).toMatch(/UTF8/);
      const timeout = await composeQuery('SHOW statement_timeout;', { paths, env: firstEnv });
      expect(timeout.stdout).toMatch(/30s/);
      const idle = await composeQuery('SHOW idle_in_transaction_session_timeout;', {
        paths,
        env: firstEnv,
      });
      expect(idle.stdout).toMatch(/1min/);
      const max = await composeQuery('SHOW max_connections;', { paths, env: firstEnv });
      expect(max.stdout).toMatch(/100/);
      const empty = await composeQuery(
        "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname !~ '^pg_toast' AND c.relkind IN ('r', 'p');",
        { paths, env: firstEnv },
      );
      expect(empty.stdout).toMatch(/\n\s*0\s*\n/);
      const schemas = await composeQuery(
        "SELECT count(*) FROM pg_namespace WHERE nspname NOT IN ('public', 'information_schema') AND nspname !~ '^pg_';",
        { paths, env: firstEnv },
      );
      expect(schemas.stdout).toMatch(/\n\s*0\s*\n/);
      const forbiddenRoles = await composeQuery(
        "SELECT count(*) FROM pg_roles WHERE rolname LIKE 'agentdb\\_%' ESCAPE '\\' AND rolname <> current_user;",
        { paths, env: firstEnv },
      );
      expect(forbiddenRoles.stdout).toMatch(/\n\s*0\s*\n/);

      const sql = await readFile(externalSqlFixture, 'utf8');
      await composeQuery(sql, { paths, env: firstEnv });
      const applied = await composeQuery(
        'SELECT value FROM externally_applied_probe WHERE id = 1;',
        {
          paths,
          env: firstEnv,
        },
      );
      expect(applied.stdout).toMatch(/external-sql-ok/);

      const vectorAvailable = await composeQuery(
        "SELECT name, default_version, COALESCE(installed_version, 'none') FROM pg_available_extensions WHERE name = 'vector';",
        { paths, env: firstEnv },
      );
      expect(vectorAvailable.stdout).toMatch(/vector\s*\|\s*0\.8\.0\s*\|\s*none/);
      const nearest = `SELECT id FROM public.vector_probe
        ORDER BY embedding OPERATOR(public.<=>) '[0.9,0.1,0]'::public.vector LIMIT 3`;
      const queryVector = (sql: string) => composeQuery(sql, { paths, env: firstEnv });
      await queryVector(
        `CREATE EXTENSION vector SCHEMA public VERSION '0.8.0';
         CREATE TABLE public.vector_probe (id int PRIMARY KEY, embedding public.vector(3) NOT NULL);
         INSERT INTO public.vector_probe VALUES
           (1, '[1,0,0]'), (2, '[0,1,0]'), (3, '[-1,0,0]'), (4, '[0,0,0]');`,
      );
      const exactPlan = await queryVector(`EXPLAIN ANALYZE ${nearest}`);
      expect(exactPlan.stdout).toContain('Seq Scan on vector_probe');
      const ids = `SELECT ARRAY(${nearest}) AS hits`;
      const exact = await queryVector(ids);
      expect(exact.stdout).toContain('{1,2,3}');

      // Force index use on the tiny fixture. Cosine indexes omit the zero vector.
      await queryVector(
        'CREATE INDEX vector_probe_hnsw ON public.vector_probe USING hnsw (embedding public.vector_cosine_ops)',
      );
      const indexedPlan = await queryVector(`SET enable_seqscan = off; EXPLAIN ANALYZE ${nearest}`);
      expect(indexedPlan.stdout).toContain('Index Scan using vector_probe_hnsw');
      const indexed = await queryVector(`SET enable_seqscan = off; ${ids}`);
      expect(indexed.stdout).toContain('{1,2,3}');

      await composeReset({ paths, env: firstEnv });
      await composeUp({ paths, env: secondEnv });
      const isolated = await composeQuery(
        "SELECT to_regclass('public.externally_applied_probe');",
        {
          paths,
          env: secondEnv,
        },
      );
      expect(isolated.stdout).not.toMatch(/externally_applied_probe/);
    } finally {
      await composeReset({ paths, env: firstEnv }).catch(() => undefined);
      await composeReset({ paths, env: secondEnv }).catch(() => undefined);
    }
  }, 180_000);
});

describe('pgvector 0.8.0 derived/context-search profile governance', () => {
  const image = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';

  async function startFreshPostgres(name: string, password: string): Promise<number> {
    await preflightDocker();
    const docker = dockerBin();
    try {
      await runCommand(docker, ['image', 'inspect', image]);
    } catch {
      await runCommand(docker, ['build', '-t', image, imageDir]);
    }
    await runCommand(
      docker,
      [
        'run',
        '--detach',
        '--name',
        name,
        '--network',
        'bridge',
        '--publish',
        '127.0.0.1::5432',
        '--env',
        'POSTGRES_PASSWORD',
        '--env',
        'POSTGRES_USER=postgres',
        '--env',
        'POSTGRES_DB=agentdb',
        image,
      ],
      { env: { ...process.env, POSTGRES_PASSWORD: password } },
    );
    const { stdout } = await runCommand(docker, ['port', name, '5432/tcp']);
    const port = Number(/^127\.0\.0\.1:(\d+)$/m.exec(stdout.trim())?.[1]);
    if (!Number.isSafeInteger(port) || port <= 0) throw new Error('PostgreSQL port unavailable');
    return port;
  }

  async function waitForPostgres(config: pg.ClientConfig): Promise<void> {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const client = new pg.Client({ ...config, connectionTimeoutMillis: 1_000 });
      try {
        await client.connect();
        await client.query('SELECT 1');
        return;
      } catch (error) {
        if (attempt === 39) throw error;
      } finally {
        await client.end().catch(() => undefined);
      }
      await delay(500);
    }
  }

  function deploymentEnv(
    port: number,
    password: string,
    artifactRoot: string,
    extensionProfiles?: string,
  ): NodeJS.ProcessEnv {
    return {
      AGENTDB_DEPLOYMENT_MODE: 'test',
      AGENTDB_PG_HOST: '127.0.0.1',
      POSTGRES_HOST_PORT: String(port),
      POSTGRES_DB: 'agentdb',
      POSTGRES_USER: 'postgres',
      POSTGRES_PASSWORD: password,
      AGENTDB_API_PRODUCT_PORT: '18080',
      AGENTDB_API_PROBE_PORT: '18081',
      AGENTDB_COORDINATOR_PRODUCT_PORT: '18082',
      AGENTDB_COORDINATOR_PROBE_PORT: '18083',
      AGENTDB_OIDC_ISSUER: 'agentdb.local',
      AGENTDB_OIDC_AUDIENCE: 'agentdb-api',
      AGENTDB_OIDC_ALGORITHMS: 'ML-DSA-65',
      AGENTDB_OIDC_JWKS_URI: 'http://127.0.0.1:0/unused-jwks',
      AGENTDB_WORKER_CREDENTIAL: 'worker-secret',
      AGENTDB_PROVIDER_CALLBACK_SECRET: 'callback-secret',
      AGENTDB_ARTIFACT_STORE: 'filesystem',
      AGENTDB_ARTIFACT_ROOT: artifactRoot,
      AGENTDB_PASSWORD_agentdb_api: password,
      AGENTDB_PASSWORD_agentdb_queue_api: password,
      AGENTDB_PASSWORD_agentdb_coordinator: password,
      AGENTDB_PASSWORD_agentdb_queue_coordinator: password,
      AGENTDB_PASSWORD_agentdb_migrator: password,
      AGENTDB_PASSWORD_agentdb_queue_migrator: password,
      AGENTDB_PASSWORD_agentdb_health: password,
      AGENTDB_TELEMETRY_EXPORTER: 'none',
      ...(extensionProfiles ? { AGENTDB_EXTENSION_PROFILES: extensionProfiles } : {}),
    };
  }

  async function runWithEnv<T>(env: NodeJS.ProcessEnv, fn: () => Promise<T>): Promise<T> {
    const previous = new Map<string, string | undefined>();
    for (const [key, value] of Object.entries(env)) {
      previous.set(key, process.env[key]);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    try {
      return await fn();
    } finally {
      for (const [key, value] of previous.entries()) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }

  it('activates vector 0.8.0 only via deployment profile, verifies HNSW search, and blocks tenant extension bypasses', async () => {
    const container = `agentdb-pgvector-${process.pid}-${Date.now()}`;
    const password = `pgvec-${randomUUID()}`;
    const artifactRoot = await mkdtemp(join(tmpdir(), 'agentdb-pgvector-artifacts-'));
    scratch.add(artifactRoot);
    const docker = dockerBin();
    try {
      const port = await startFreshPostgres(container, password);
      const adminConfig: pg.ClientConfig = {
        host: '127.0.0.1',
        port,
        database: 'agentdb',
        user: 'postgres',
        password,
      };
      await waitForPostgres(adminConfig);

      // 1. Fresh image exposes pgvector 0.8.0 without pre-installing it.
      const admin = new pg.Client(adminConfig);
      await admin.connect();
      try {
        const available = await admin.query(
          "SELECT name, default_version, installed_version FROM pg_available_extensions WHERE name = 'vector'",
        );
        expect(available.rows).toEqual([
          { name: 'vector', default_version: '0.8.0', installed_version: null },
        ]);
      } finally {
        await admin.end();
      }

      // 2. Default migrate + verify (without derived/context-search) leaves vector uninstalled.
      const baseEnv = deploymentEnv(port, password, artifactRoot);
      const baseMigrateConfig = assertValidDeploymentConfig(
        loadDeploymentConfig({ env: baseEnv, scope: 'migrate' }),
      );
      const baseVerifyConfig = assertValidDeploymentConfig(
        loadDeploymentConfig({ env: baseEnv, scope: 'verify' }),
      );
      await runWithEnv(baseEnv, async () => {
        const migrator = composeMigrator({ config: baseMigrateConfig });
        if (migrator.state !== 'configured') throw new Error('migrator unconfigured');
        await migrator.run();
        const verifier = composeVerifier({ config: baseVerifyConfig });
        if (verifier.state !== 'configured') throw new Error('verifier unconfigured');
        await verifier.run();
      });

      // 3. Non-superuser runtime and migrator roles cannot install vector themselves.
      for (const role of ['agentdb_api', 'agentdb_migrator']) {
        const roleClient = new pg.Client({
          host: '127.0.0.1',
          port,
          database: 'agentdb',
          user: role,
          password,
        });
        await roleClient.connect();
        try {
          await expect(
            roleClient.query("CREATE EXTENSION vector SCHEMA public VERSION '0.8.0'"),
          ).rejects.toMatchObject({ code: '42501' });
        } finally {
          await roleClient.end();
        }
      }

      const installedExtensions = async () => {
        const client = new pg.Client(adminConfig);
        await client.connect();
        try {
          const { rows } = await client.query<{
            name: string;
            version: string;
            schema: string;
          }>(
            `SELECT e.extname AS name, e.extversion AS version, n.nspname AS schema
               FROM pg_catalog.pg_extension e
               JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
              ORDER BY e.extname`,
          );
          return rows;
        } finally {
          await client.end();
        }
      };

      const tenantId = randomUUID();
      const actorPrincipalId = randomUUID();
      const migratorPgConfig: pg.ClientConfig = {
        host: '127.0.0.1',
        port,
        database: 'agentdb',
        user: 'agentdb_migrator',
        password,
      };
      await withMigratorClient(migratorPgConfig, async (client) => {
        await client.query("SELECT set_config('agentdb.scope', 'platform', false)");
        await client.query(
          "INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1, $2, 'Vector Tenant')",
          [tenantId, `vec-${tenantId.slice(0, 8)}`],
        );
        await client.query(
          "INSERT INTO core.principals (principal_id, kind, display_name) VALUES ($1, 'agent', 'Provisioner')",
          [actorPrincipalId],
        );
        await client.query(
          "INSERT INTO core.tenant_provisioner_grants (tenant_id, principal_id, module_key_pattern, allow_replace_function) VALUES ($1, $2, '*', false)",
          [tenantId, actorPrincipalId],
        );
      });
      const withMigrator = adaptMigratorClient(withMigratorClient);

      // 4. Dynamic extension DDL via tenant module against the available vector extension
      //    fails with PostgreSQL permission denial (SQLSTATE 42501) and leaves pg_extension unchanged.
      const beforeDynamicCreate = await installedExtensions();
      expect(beforeDynamicCreate.map((row) => row.name)).toEqual(['plpgsql']);
      await expect(
        applyTenantModule(withMigrator, migratorPgConfig, {
          tenantId,
          actorPrincipalId,
          moduleKey: 'acme.badvec',
          version: '1.0.0',
          sql: "DO $$ BEGIN EXECUTE 'CREATE ' || 'EXTENSION vector SCHEMA public VERSION ''0.8.0'''; END $$;",
        }),
      ).rejects.toMatchObject({
        code: 'module_contract_violation',
        detail: expect.stringMatching(/MODULE_SQL_REJECTED.*\(42501\):.*permission denied/i),
      });
      expect(await installedExtensions()).toEqual(beforeDynamicCreate);

      // 5. Enabling derived/context-search fails verification before migration activates vector.
      const profileEnv = deploymentEnv(port, password, artifactRoot, 'derived/context-search');
      const profileVerifyConfig = assertValidDeploymentConfig(
        loadDeploymentConfig({ env: profileEnv, scope: 'verify' }),
      );
      await runWithEnv(profileEnv, async () => {
        const verifier = composeVerifier({ config: profileVerifyConfig });
        if (verifier.state !== 'configured') throw new Error('verifier unconfigured');
        await expect(verifier.run()).rejects.toThrow(/missing-enabled-profile\(vector\)/);
      });

      // 6. Installing vector 0.8.0 outside public is rejected by verify (schema-mismatch).
      const wrongSchemaAdmin = new pg.Client(adminConfig);
      await wrongSchemaAdmin.connect();
      try {
        await wrongSchemaAdmin.query('CREATE SCHEMA custom_ext');
        await wrongSchemaAdmin.query("CREATE EXTENSION vector SCHEMA custom_ext VERSION '0.8.0'");
      } finally {
        await wrongSchemaAdmin.end();
      }
      await runWithEnv(profileEnv, async () => {
        const verifier = composeVerifier({ config: profileVerifyConfig });
        if (verifier.state !== 'configured') throw new Error('verifier unconfigured');
        await expect(verifier.run()).rejects.toThrow(
          /schema-mismatch\(vector\): extension vector is installed in schema custom_ext; expected public/,
        );
      });
      const cleanupWrongSchema = new pg.Client(adminConfig);
      await cleanupWrongSchema.connect();
      try {
        await cleanupWrongSchema.query('DROP EXTENSION vector');
        await cleanupWrongSchema.query('DROP SCHEMA custom_ext');
      } finally {
        await cleanupWrongSchema.end();
      }

      // 7. Running migrate with derived/context-search activates vector 0.8.0 cleanly in public and verify passes.
      const profileMigrateConfig = assertValidDeploymentConfig(
        loadDeploymentConfig({ env: profileEnv, scope: 'migrate' }),
      );
      await runWithEnv(profileEnv, async () => {
        const migrator = composeMigrator({ config: profileMigrateConfig });
        if (migrator.state !== 'configured') throw new Error('migrator unconfigured');
        await migrator.run();
        const verifier = composeVerifier({ config: profileVerifyConfig });
        if (verifier.state !== 'configured') throw new Error('verifier unconfigured');
        await verifier.run();
      });
      const afterProfileActivate = await installedExtensions();
      expect(afterProfileActivate).toEqual(
        expect.arrayContaining([{ name: 'vector', version: '0.8.0', schema: 'public' }]),
      );

      // 8. Disabling derived/context-search while vector is installed fails verify (disabled-profile).
      await runWithEnv(baseEnv, async () => {
        const verifier = composeVerifier({ config: baseVerifyConfig });
        if (verifier.state !== 'configured') throw new Error('verifier unconfigured');
        await expect(verifier.run()).rejects.toThrow(/disabled-profile\(vector\)/);
      });

      // 9. Even after derived/context-search is active, dynamic extension DDL against another
      //    available extension (pg_stat_statements) or dropping vector fails with SQLSTATE 42501
      //    and leaves pg_extension unchanged; a governed tenant module can use public.vector + HNSW <=>.
      for (const [moduleKey, sql, detailPattern] of [
        [
          'acme.badpgss',
          "DO $$ BEGIN EXECUTE 'CREATE ' || 'EXTENSION pg_stat_statements SCHEMA public'; END $$;",
          /MODULE_SQL_REJECTED.*\(42501\):.*permission denied/i,
        ],
        [
          'acme.baddrop',
          "DO $$ BEGIN EXECUTE 'DROP ' || 'EXTENSION vector'; END $$;",
          /MODULE_SQL_REJECTED.*\(42501\):.*must be owner of extension vector/i,
        ],
      ] as const) {
        await expect(
          applyTenantModule(withMigrator, migratorPgConfig, {
            tenantId,
            actorPrincipalId,
            moduleKey,
            version: '1.0.0',
            sql,
          }),
        ).rejects.toMatchObject({
          code: 'module_contract_violation',
          detail: expect.stringMatching(detailPattern),
        });
      }
      expect(await installedExtensions()).toEqual(afterProfileActivate);

      const applied = await applyTenantModule(withMigrator, migratorPgConfig, {
        tenantId,
        actorPrincipalId,
        moduleKey: 'acme.context_search',
        version: '1.0.0',
        sql: `
          CREATE TABLE context_chunks (
            tenant_id uuid NOT NULL,
            chunk_id uuid NOT NULL,
            label text NOT NULL,
            embedding public.vector(3) NOT NULL,
            PRIMARY KEY (tenant_id, chunk_id)
          );
          ALTER TABLE context_chunks ENABLE ROW LEVEL SECURITY;
          ALTER TABLE context_chunks FORCE ROW LEVEL SECURITY;
          CREATE POLICY context_chunks_iso ON context_chunks
            USING (core.tenant_visible(tenant_id))
            WITH CHECK (core.tenant_visible(tenant_id));
          CREATE INDEX context_chunks_embedding_hnsw
            ON context_chunks USING hnsw (embedding public.vector_cosine_ops);
        `,
      });
      expect(applied.status).toBe('applied');

      await withMigratorClient(migratorPgConfig, async (client) => {
        await client.query("SELECT set_config('agentdb.scope', 'tenant', false)");
        await client.query("SELECT set_config('agentdb.tenant_id', $1, false)", [tenantId]);
        await client.query(
          `INSERT INTO "${applied.schemaName}".context_chunks (tenant_id, chunk_id, label, embedding)
           VALUES ($1, $2, 'alpha', '[1,0,0]'), ($1, $3, 'beta', '[0,1,0]')`,
          [tenantId, randomUUID(), randomUUID()],
        );
        const search = `SELECT label, (embedding OPERATOR(public.<=>) '[0.95,0.05,0]'::public.vector)::float8 AS distance
             FROM "${applied.schemaName}".context_chunks
            ORDER BY embedding OPERATOR(public.<=>) '[0.95,0.05,0]'::public.vector
            LIMIT 2`;
        type Hit = { label: string; distance: number };
        await client.query('BEGIN');
        try {
          await client.query('SET LOCAL enable_indexscan = off');
          const exactPlan = await client.query(`EXPLAIN ANALYZE ${search}`);
          expect(JSON.stringify(exactPlan.rows)).toContain('Seq Scan on context_chunks');
          const exact = await client.query<Hit>(search);
          expect(exact.rows.map((row) => row.label)).toEqual(['alpha', 'beta']);
          expect(exact.rows[0]?.distance).toBeLessThan(0.01);

          await client.query('SET LOCAL enable_indexscan = on');
          await client.query('SET LOCAL enable_seqscan = off');
          const plan = await client.query(`EXPLAIN ANALYZE ${search}`);
          expect(JSON.stringify(plan.rows)).toContain(
            'Index Scan using context_chunks_embedding_hnsw',
          );
          const indexed = await client.query<Hit>(search);
          expect(indexed.rows).toEqual(exact.rows);
        } finally {
          await client.query('ROLLBACK');
        }
      });
    } finally {
      await runCommand(docker, ['rm', '-f', '-v', container]).catch(() => undefined);
    }
  }, 180_000);
});

it('renders production PostgreSQL TLS with only the CA mounted into clients', async () => {
  const pgDir = join(repoRoot, 'fixture-pg');
  const env = composeEnvironment(
    {
      AGENTDB_DEPLOYMENT_MODE: 'production',
      AGENTDB_PG_TLS_DIR: pgDir,
      AGENTDB_API_TLS_DIR: join(repoRoot, 'fixture-api'),
    },
    envExample,
  );
  const result = await runCommand(
    'docker',
    composeArgs(['--profile', '*', 'config', '--format', 'json'], env, envExample),
    {
      cwd: repoRoot,
      env: { ...process.env, ...env },
    },
  );
  const { services } = JSON.parse(result.stdout) as {
    services: Record<
      string,
      {
        command: string[];
        environment: Record<string, string>;
        volumes: Array<{ source: string; target: string; read_only?: boolean }>;
      }
    >;
  };
  expect(services['db']!.command).toContain('config_file=/etc/postgresql/postgresql-pq.conf');
  expect(services['db']!.volumes).toContainEqual(
    expect.objectContaining({ source: pgDir, target: '/run/agentdb-tls', read_only: true }),
  );
  for (const name of ['api', 'migrator', 'module-control', 'coordinator']) {
    const client = services[name]!;
    const target = '/run/agentdb-pg-tls/ca.crt';
    expect(client.environment['AGENTDB_PG_TLS_CA_FILE']).toBe(target);
    expect(client.volumes.filter((v) => v.source?.startsWith(pgDir))).toEqual([
      expect.objectContaining({ source: join(pgDir, 'ca.crt'), target, read_only: true }),
    ]);
  }
});
