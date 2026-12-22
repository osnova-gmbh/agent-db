import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';

/**
 * Cases, tasks, waits, attention, timelines, admission, resume, run cancellation and the
 * dead-letter path of the single core.queue table (20261218000400), driven through the SQL
 * commands as agentdb_api on a fresh PostgreSQL 17 that boots the migration chain. Set
 * AGENTDB_EXTERNAL_PG=1 to use an already running server on AGENTDB_EXTERNAL_PG_PORT.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_case_queue_pg17_do_not_print';
const testPort = process.env['AGENTDB_CASE_QUEUE_TEST_PORT'] ?? '55452';
const external = process.env['AGENTDB_EXTERNAL_PG'] === '1';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';
const SPEC_FILE = 'migrations/core/20261218000400__cases_tasks_runs_and_waits.sql';

function roleConfig(user: string, password = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(external ? (process.env['AGENTDB_EXTERNAL_PG_PORT'] ?? '55447') : testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password,
    database: 'agentdb',
  };
}

async function superuser<T extends pg.QueryResultRow = pg.QueryResultRow>(
  sql: string,
  values: unknown[] = [],
): Promise<pg.QueryResult<T>> {
  const client = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
  await client.connect();
  try {
    return await client.query<T>(sql, values);
  } finally {
    await client.end();
  }
}

async function startEphemeralPostgres(name: string): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
  const args = [
    'run',
    '-d',
    '--rm',
    '--name',
    name,
    '--cpus',
    '1',
    '--memory',
    '1g',
    '-p',
    `127.0.0.1:${testPort}:5432`,
    '-e',
    'POSTGRES_USER=agentdb_local',
    '-e',
    'POSTGRES_PASSWORD=replace-me-local-only',
    '-e',
    'POSTGRES_DB=agentdb',
    '-e',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    '-e',
    'LANG=C.UTF-8',
    '-e',
    'LC_ALL=C.UTF-8',
  ];
  const extraLabel = process.env['AGENTDB_DOCKER_LABEL'];
  if (extraLabel) args.push('--label', extraLabel);
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=50');
  await execFileAsync(dockerBin, args);
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const ok = await superuser('SELECT 1')
      .then(() => true)
      .catch(() => false);
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL container ${name} did not become ready in time`);
}

type Actor = { scope: 'tenant' | 'platform'; tenantId?: string; principalId: string };
const key = () => randomUUID();
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest();

describe('PG cases, tasks, waits, runs and the core.queue table', () => {
  it('drives the 000400 commands and the dead-letter path on core.queue', async () => {
    const name = `agentdb-case-queue-${randomUUID().slice(0, 8)}`;
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    let pool: pg.Pool | undefined;
    try {
      if (!external) await startEphemeralPostgres(name);
      for (const sql of provisionRoleStatements(env)) await superuser(sql);
      await superuser('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });
      pool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
      pool.on('error', () => undefined);
      const api = pool;

      // Runs one command as agentdb_api inside a transaction carrying the GUC context.
      const as = async <T = Record<string, unknown>>(
        actor: Actor,
        sql: string,
        values: unknown[] = [],
      ): Promise<T> => {
        const client = await api.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            `SELECT set_config('agentdb.scope', $1, true), set_config('agentdb.tenant_id', $2, true),
                    set_config('agentdb.principal_id', $3, true), set_config('agentdb.request_id', $4, true)`,
            [actor.scope, actor.tenantId ?? '', actor.principalId, randomUUID()],
          );
          const result = await client.query(sql, values);
          await client.query('COMMIT');
          const row = result.rows[0] as Record<string, unknown> | undefined;
          return (row && Object.keys(row).length === 1 ? Object.values(row)[0] : result.rows) as T;
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
      };
      const fails = async (promise: Promise<unknown>, code: string) => {
        await expect(promise).rejects.toMatchObject({ message: code });
      };

      // --- Schema: one queue, the frozen state set, dependants reference core.queue. ---
      const specText = readFileSync(`${repoRoot}/${SPEC_FILE}`, 'utf8');
      expect(specText.startsWith('-- ')).toBe(true);
      expect(specText).toMatch(/^SET LOCAL check_function_bodies = off;$/m);
      for (const forbidden of [
        'FOR SHARE',
        'request_contexts',
        'rl_signals',
        'component_versions',
        'pgboss.',
        'queue_name',
        'work_items',
        'processing_items',
      ]) {
        expect(specText.includes(forbidden), forbidden).toBe(false);
      }
      const schema = await superuser<{ name: string }>(
        `SELECT to_regclass('core.work_items')::text AS work_items,
                to_regclass('core.queue')::text AS queue,
                (SELECT pg_get_constraintdef(oid) FROM pg_constraint
                  WHERE conname = 'queue_state_check') AS states,
                (SELECT array_agg(conrelid::regclass::text ORDER BY conrelid::regclass::text)
                   FROM pg_constraint WHERE contype = 'f' AND confrelid = 'core.queue'::regclass
                    AND conrelid <> 'core.queue'::regclass
                    AND conrelid::regclass::text IN ('core.work_attempts', 'core.executions',
                      'core.checkpoints')) AS dependants,
                (SELECT pg_get_indexdef('core.queue_claim_idx'::regclass)) AS claim_index,
                (SELECT count(*)::int FROM information_schema.columns
                  WHERE table_schema = 'core' AND column_name = 'queue_name'
                    AND table_name IN ('queue', 'work_attempts', 'executions', 'checkpoints',
                      'waits', 'attention_items', 'runs', 'cases', 'tasks')) AS queue_name_columns`,
      );
      expect(schema.rows[0]).toEqual({
        work_items: null,
        queue: 'core.queue',
        states:
          "CHECK ((state = ANY (ARRAY['ready'::text, 'claimed'::text, 'held'::text, 'parked'::text, 'done'::text, 'dead'::text])))",
        dependants: ['core.checkpoints', 'core.executions', 'core.work_attempts'],
        claim_index:
          "CREATE INDEX queue_claim_idx ON core.queue USING btree (definition_id, tenant_id, priority DESC, available_at) WHERE (state = 'ready'::text)",
        queue_name_columns: 0,
      });

      // --- Fixture: two tenants, their principals and one deployed agent in tenant A. ---
      const tenantA = randomUUID();
      const tenantB = randomUUID();
      const [ada, cam, admin, bev, agent] = [1, 2, 3, 4, 5].map(() => randomUUID()) as [
        string,
        string,
        string,
        string,
        string,
      ];
      await superuser(
        `INSERT INTO core.tenants (tenant_id, slug, display_name)
           VALUES ($1, 'case-a', 'Case A'), ($2, 'case-b', 'Case B');
         INSERT INTO core.workspaces (tenant_id, slug, display_name, is_default)
           VALUES ($1, 'default', 'Default', true), ($2, 'default', 'Default', true);
         INSERT INTO core.principals (principal_id, kind, display_name) VALUES
           ($3, 'user', 'Ada'), ($4, 'user', 'Cam'), ($5, 'user', 'Admin'),
           ($6, 'user', 'Bev'), ($7, 'agent', 'Agent');
         INSERT INTO core.memberships (tenant_id, principal_id, role_name) VALUES
           ($1, $3, 'member'), ($1, $4, 'member'), ($1, $5, 'tenant_admin'),
           ($2, $6, 'member'), ($2, $6, 'tenant_admin')`.replace(
          /\$(\d)/g,
          (_, n) =>
            [
              '',
              `'${tenantA}'`,
              `'${tenantB}'`,
              `'${ada}'`,
              `'${cam}'`,
              `'${admin}'`,
              `'${bev}'`,
              `'${agent}'`,
            ][Number(n)]!,
        ),
      );
      const definitionId = randomUUID();
      const versionId = randomUUID();
      const installationId = randomUUID();
      const poolId = randomUUID();
      const publisherId = randomUUID();
      const columns = async (table: string) =>
        (
          await superuser<{ column_name: string }>(
            `SELECT column_name FROM information_schema.columns
              WHERE table_schema = 'core' AND table_name = $1`,
            [table],
          )
        ).rows.map((row) => row.column_name);
      // Seeds work whether or not the 000300 slice still carries routing names.
      const withQueueName = (cols: string[], base: Record<string, unknown>) =>
        cols.includes('queue_name') ? { ...base, queue_name: 'case-queue-agent' } : base;
      const insert = async (table: string, row: Record<string, unknown>) => {
        const keys = Object.keys(row);
        await superuser(
          `INSERT INTO core.${table} (${keys.join(', ')})
           VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')})`,
          Object.values(row),
        );
      };
      await insert('publishers', {
        tenant_id: tenantA,
        publisher_id: publisherId,
        slug: 'pub',
        display_name: 'Pub',
      });
      await insert(
        'agent_definitions',
        withQueueName(await columns('agent_definitions'), {
          tenant_id: tenantA,
          definition_id: definitionId,
          publisher_id: publisherId,
          slug: 'case-agent',
          display_name: 'Case agent',
        }),
      );
      await insert('agent_versions', {
        tenant_id: tenantA,
        version_id: versionId,
        definition_id: definitionId,
        semantic_version: '1.0.0',
        status: 'published',
      });
      await insert('agent_installations', {
        tenant_id: tenantA,
        installation_id: installationId,
        definition_id: definitionId,
        version_id: versionId,
        principal_id: agent,
      });
      await insert('deployment_pools', {
        tenant_id: tenantA,
        pool_id: poolId,
        slug: 'pool',
        display_name: 'Pool',
      });
      await insert(
        'agent_deployments',
        withQueueName(await columns('agent_deployments'), {
          tenant_id: tenantA,
          definition_id: definitionId,
          installation_id: installationId,
          pool_id: poolId,
        }),
      );

      const A = (principalId: string): Actor => ({
        scope: 'tenant',
        tenantId: tenantA,
        principalId,
      });
      const B: Actor = { scope: 'tenant', tenantId: tenantB, principalId: bev };
      const asAda = A(ada);
      const asCam = A(cam);
      const asAdmin = A(admin);

      // --- Cases: the owner reads and transitions; another tenant and a non-owner get 404. ---
      const caseId = randomUUID();
      const createKey = key();
      const opened = await as<Record<string, unknown>>(
        asAda,
        'SELECT core.cmd_create_case($1, $2, $3, $4)',
        [caseId, 'Restore', createKey, hash(['case', 'Restore'])],
      );
      expect(opened).toMatchObject({ caseId, lifecycle: 'open', version: 1 });
      expect(
        await as(asAda, 'SELECT core.cmd_create_case($1, $2, $3, $4)', [
          caseId,
          'Restore',
          createKey,
          hash(['case', 'Restore']),
        ]),
      ).toEqual(opened);
      await fails(
        as(asAda, 'SELECT core.cmd_create_case($1, $2, $3, $4)', [
          randomUUID(),
          'Other',
          createKey,
          hash(['case', 'Other']),
        ]),
        'idempotency_conflict',
      );
      expect(await as(asAda, 'SELECT core.cmd_get_case($1)', [caseId])).toMatchObject({
        caseId,
        lifecycle: 'open',
        version: 1,
      });
      await fails(as(B, 'SELECT core.cmd_get_case($1)', [caseId]), 'not_found');
      await fails(as(asCam, 'SELECT core.cmd_get_case($1)', [caseId]), 'not_found');
      const transition = (actor: Actor, version: number, lifecycle: string, k = key()) =>
        as<Record<string, unknown>>(actor, 'SELECT core.cmd_transition_case($1, $2, $3, $4, $5)', [
          caseId,
          version,
          lifecycle,
          k,
          hash([version, lifecycle]),
        ]);
      const transitionKey = key();
      const waiting = await transition(asAda, 1, 'waiting', transitionKey);
      expect(waiting).toMatchObject({ lifecycle: 'waiting', version: 2 });
      expect(await transition(asAda, 1, 'waiting', transitionKey)).toEqual(waiting);
      await fails(transition(asAda, 1, 'open'), 'version_conflict');
      await fails(transition(B, 2, 'open'), 'not_found');
      await fails(transition(asCam, 2, 'open'), 'not_found');
      expect(await transition(asAda, 2, 'open')).toMatchObject({ lifecycle: 'open', version: 3 });
      // Only members of the default workspace write cases; another tenant's member cannot
      // add tasks to this case.
      await fails(
        as(
          { scope: 'tenant', tenantId: tenantA, principalId: agent },
          'SELECT core.cmd_create_case($1, $2, $3, $4)',
          [randomUUID(), 'x', key(), hash('x')],
        ),
        'permission_denied',
      );

      // --- Tasks: a dependency blocks the successor until its predecessor completes. ---
      const task = async (title: string, actor = asAda) => {
        const id = randomUUID();
        const created = await as<Record<string, unknown>>(
          actor,
          'SELECT core.cmd_create_task($1, $2, $3, $4, $5, $6)',
          [id, caseId, title, null, key(), hash(title)],
        );
        expect(created).toMatchObject({ caseId, taskId: id, lifecycle: 'ready', required: true });
        return id;
      };
      const first = await task('first');
      const second = await task('second');
      await fails(task('foreign', B), 'not_found');
      await fails(task('not owner', asCam), 'not_found');
      const depend = (actor: Actor, succ: string, pred: string, condition: string | null = null) =>
        as<Record<string, unknown>>(
          actor,
          'SELECT core.cmd_add_task_dependency($1, $2, $3, $4, $5, $6)',
          [randomUUID(), succ, pred, condition, key(), hash([succ, pred])],
        );
      expect(await depend(asAda, second, first, 'completed')).toMatchObject({
        predecessorId: first,
        successorId: second,
        condition: 'completed',
      });
      await fails(depend(asAda, first, second), 'validation_failed');
      await fails(depend(B, second, first), 'not_found');
      const assigned = await as<Record<string, unknown>>(
        asAda,
        'SELECT core.cmd_assign_task($1, $2, $3, $4, $5)',
        [randomUUID(), first, cam, key(), hash(['assign', cam])],
      );
      expect(assigned).toMatchObject({ taskId: first, principalId: cam });
      await fails(
        as(asAda, 'SELECT core.cmd_assign_task($1, $2, $3, $4, $5)', [
          randomUUID(),
          first,
          bev,
          key(),
          hash(['assign', bev]),
        ]),
        'validation_failed',
      );
      await fails(
        as(B, 'SELECT core.cmd_assign_task($1, $2, $3, $4, $5)', [
          randomUUID(),
          first,
          cam,
          key(),
          hash(['assign', cam]),
        ]),
        'not_found',
      );
      const move = (taskId: string, version: number, lifecycle: string, actor = asAda) =>
        as<Record<string, unknown>>(actor, 'SELECT core.cmd_transition_task($1, $2, $3, $4, $5)', [
          taskId,
          version,
          lifecycle,
          key(),
          hash([taskId, version, lifecycle]),
        ]);
      await fails(move(second, 2, 'ready'), 'invalid_transition');
      await fails(move(first, 1, 'in_progress', B), 'not_found');
      expect(await move(first, 1, 'in_progress')).toMatchObject({
        lifecycle: 'in_progress',
        version: 2,
      });
      expect(await move(first, 2, 'completed')).toMatchObject({
        lifecycle: 'completed',
        version: 3,
      });
      const graph = await as<Record<string, unknown>>(asAda, 'SELECT core.cmd_get_case_graph($1)', [
        caseId,
      ]);
      expect(graph['nodes']).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ nodeId: `task:${second}`, lifecycle: 'ready' }),
          expect.objectContaining({ nodeId: `participant:${ada}`, summary: 'owner' }),
        ]),
      );
      await fails(as(B, 'SELECT core.cmd_get_case_graph($1)', [caseId]), 'not_found');

      // --- Waits and attention gate completion; settling them clears the gate. ---
      const wait = (
        actor: Actor,
        kind: string,
        extra: { task?: string; due?: string; mandatory?: boolean } = {},
      ) =>
        as<Record<string, unknown>>(
          actor,
          'SELECT core.cmd_create_wait($1, $2, $3, $4, $5, $6, $7, $8)',
          [
            randomUUID(),
            caseId,
            extra.task ?? null,
            kind,
            extra.due ?? null,
            extra.mandatory ?? null,
            key(),
            hash(kind),
          ],
        );
      const human = await wait(asAda, 'human');
      expect(human).toMatchObject({ caseId, kind: 'human', mandatory: true, lifecycle: 'pending' });
      await fails(wait(asAda, 'time'), 'validation_failed');
      await fails(wait(B, 'human'), 'not_found');
      const timer = await wait(asAda, 'time', {
        due: '2099-01-01T00:00:00.000Z',
        mandatory: false,
      });
      expect(timer).toMatchObject({
        kind: 'time',
        dueAt: '2099-01-01T00:00:00.000Z',
        mandatory: false,
      });
      const attentionId = randomUUID();
      expect(
        await as(asAda, 'SELECT core.cmd_request_attention($1, $2, $3, $4, $5)', [
          attentionId,
          caseId,
          'check',
          key(),
          hash('check'),
        ]),
      ).toMatchObject({ attentionId, lifecycle: 'open' });
      await fails(
        as(B, 'SELECT core.cmd_request_attention($1, $2, $3, $4, $5)', [
          randomUUID(),
          caseId,
          'x',
          key(),
          hash('x'),
        ]),
        'not_found',
      );
      const current = async () =>
        Number(
          (await as<Record<string, unknown>>(asAda, 'SELECT core.cmd_get_case($1)', [caseId]))[
            'version'
          ],
        );
      expect(await move(second, 3, 'in_progress')).toMatchObject({ version: 4 });
      expect(await move(second, 4, 'completed')).toMatchObject({ version: 5 });
      const complete = async (actor: Actor) =>
        as<Record<string, unknown>>(actor, 'SELECT core.cmd_complete_case($1, $2, $3, $4)', [
          caseId,
          await current(),
          key(),
          hash('complete'),
        ]);
      await fails(complete(asAda), 'completion_requirements_unmet');
      const finish = (actor: Actor, waitId: unknown, lifecycle: string) =>
        as<Record<string, unknown>>(actor, 'SELECT core.cmd_finish_wait($1, $2, $3, $4)', [
          waitId,
          lifecycle,
          key(),
          hash(lifecycle),
        ]);
      await fails(finish(B, human['waitId'], 'satisfied'), 'not_found');
      expect(await finish(asAda, human['waitId'], 'satisfied')).toMatchObject({
        lifecycle: 'satisfied',
      });
      await fails(finish(asAda, human['waitId'], 'cancelled'), 'invalid_transition');
      expect(await finish(asAda, timer['waitId'], 'cancelled')).toMatchObject({
        lifecycle: 'cancelled',
      });
      await fails(
        as(B, 'SELECT core.cmd_resolve_attention($1, $2, $3)', [attentionId, key(), hash('r')]),
        'not_found',
      );
      expect(
        await as(asAda, 'SELECT core.cmd_resolve_attention($1, $2, $3)', [
          attentionId,
          key(),
          hash('r'),
        ]),
      ).toMatchObject({ lifecycle: 'resolved' });
      const completed = await complete(asAda);
      expect(completed).toMatchObject({ lifecycle: 'completed', outcome: 'completed' });
      const reopen = (actor: Actor, version: unknown) =>
        as<Record<string, unknown>>(actor, 'SELECT core.cmd_reopen_case($1, $2, $3, $4)', [
          caseId,
          version,
          key(),
          hash('reopen'),
        ]);
      const reopened = await reopen(asAda, completed['version']);
      expect(reopened).toMatchObject({
        lifecycle: 'open',
        priorOutcome: 'completed',
        outcome: null,
      });
      await fails(reopen(B, reopened['version']), 'not_found');

      // --- Timelines: the owner reads the case; only a tenant admin reads the tenant. ---
      const timeline = await as<{ items: Array<{ typeKey: string }> }>(
        asAda,
        "SELECT core.cmd_get_authorized_timeline('case', $1)",
        [caseId],
      );
      expect(timeline.items.map((item) => item.typeKey)).toEqual(
        expect.arrayContaining([
          'case.created',
          'case.transitioned',
          'task.created',
          'task.unblocked',
          'wait.satisfied',
          'attention.resolved',
          'case.completed',
          'case.reopened',
        ]),
      );
      await fails(
        as(B, "SELECT core.cmd_get_authorized_timeline('case', $1)", [caseId]),
        'not_found',
      );
      const taskTimeline = await as<{ items: unknown[] }>(
        asAda,
        "SELECT core.cmd_get_authorized_timeline('task', $1)",
        [first],
      );
      expect(taskTimeline.items.length).toBeGreaterThan(0);
      const tenantTimeline = await as<Record<string, unknown>>(
        asAdmin,
        "SELECT core.cmd_get_authorized_timeline('tenant', NULL, 2)",
      );
      expect(tenantTimeline).toMatchObject({ scopeKind: 'tenant', scopeId: tenantA });
      expect(tenantTimeline['items']).toHaveLength(2);
      expect(tenantTimeline['after']).toEqual(expect.any(String));
      await fails(
        as(asAda, "SELECT core.cmd_get_authorized_timeline('tenant', NULL)"),
        'not_found',
      );

      // --- Admission: a query on a ready case task inserts one kind='work' root row. ---
      const resumeTask = await task('resume');
      const accept = (
        actor: Actor,
        run: string,
        item: string,
        text: string,
        caseTask?: [string, string],
      ) =>
        as<Record<string, unknown>>(
          actor,
          'SELECT core.cmd_accept_query($1, $2, $3, $4, NULL, $5, $6, $7, $8, $9, $10, NULL, NULL)',
          [
            run,
            item,
            randomUUID(),
            randomUUID(),
            text,
            installationId,
            key(),
            hash(text),
            caseTask?.[0] ?? null,
            caseTask?.[1] ?? null,
          ],
        );
      const resumeRun = randomUUID();
      const resumeItem = randomUUID();
      const admitted = await accept(asAda, resumeRun, resumeItem, 'resume', [caseId, resumeTask]);
      expect(admitted).toMatchObject({
        runId: resumeRun,
        status: 'queued',
        itemId: resumeItem,
        rootItemId: resumeItem,
        parentShape: 'run_plus_task',
      });
      await fails(
        accept(B, randomUUID(), randomUUID(), 'foreign', [caseId, resumeTask]),
        'not_found',
      );
      await fails(
        accept(asAda, randomUUID(), randomUUID(), 'half', [caseId, null as never]),
        'validation_failed',
      );
      const row = async (item: string) =>
        (
          await superuser(
            `SELECT kind, state, generation, attempt_count, definition_id, installation_id, root_item_id,
                    parent_item_id, case_id, task_id, run_id, dead_reason, dead_at IS NOT NULL AS dead,
                    discarded_at IS NOT NULL AS discarded, payload ? 'input' AS has_input
               FROM core.queue WHERE item_id = $1`,
            [item],
          )
        ).rows[0];
      expect(await row(resumeItem)).toMatchObject({
        kind: 'work',
        state: 'ready',
        generation: 1,
        attempt_count: 0,
        definition_id: definitionId,
        installation_id: installationId,
        root_item_id: resumeItem,
        parent_item_id: null,
        case_id: caseId,
        task_id: resumeTask,
        run_id: resumeRun,
        has_input: true,
      });

      // Expired timer waits: a due timer expires when a resume reads the wait set.
      const dueTimer = await wait(asAda, 'time', { due: '2000-01-01T00:00:00.000Z' });

      // --- Resume: parked work continues only after its mandatory wait is settled. ---
      // The worker path (claim, execution, checkpoint, park) belongs to 20261218000450;
      // its end state is written here directly.
      const attemptId = randomUUID();
      const executionId = randomUUID();
      const checkpointId = randomUUID();
      await superuser(
        `INSERT INTO core.work_attempts (tenant_id, attempt_id, work_item_id, run_id, generation,
             attempt_token_sha256, lifecycle, lease_expires_at, finished_at)
           VALUES ($1, $2, $3, $4, 1, sha256('token'::bytea), 'parked', now(), now());
         INSERT INTO core.executions (tenant_id, execution_id, run_id, work_item_id, attempt_id, generation, status)
           VALUES ($1, $5, $4, $3, $2, 1, 'parked');
         INSERT INTO core.checkpoints (tenant_id, checkpoint_id, run_id, work_item_id, attempt_id, execution_id,
             generation, state, state_sha256)
           VALUES ($1, $6, $4, $3, $2, $5, 1, '{"format":"agentdb.checkpoint.v2"}', sha256('cp'::bytea));
         UPDATE core.queue SET state = 'parked', attempt_count = 1,
             payload = payload || jsonb_build_object('resume', jsonb_build_object(
               'checkpointId', $6::text, 'priorExecutionId', $5::text))
           WHERE tenant_id = $1 AND item_id = $3;
         UPDATE core.runs SET lifecycle = 'waiting' WHERE tenant_id = $1 AND run_id = $4;
         UPDATE core.tasks SET lifecycle = 'running' WHERE tenant_id = $1 AND task_id = $7;`.replace(
          /\$(\d)/g,
          (_, n) =>
            [
              '',
              `'${tenantA}'`,
              `'${attemptId}'`,
              `'${resumeItem}'`,
              `'${resumeRun}'`,
              `'${executionId}'`,
              `'${checkpointId}'`,
              `'${resumeTask}'`,
            ][Number(n)]!,
        ),
      );
      // Attempts are generation-fenced: one attempt per queue row and generation.
      await expect(
        superuser(
          `INSERT INTO core.work_attempts (tenant_id, attempt_id, work_item_id, run_id, generation,
               attempt_token_sha256, lease_expires_at)
             VALUES ($1, $2, $3, $4, 1, sha256('other'::bytea), now())`,
          [tenantA, randomUUID(), resumeItem, resumeRun],
        ),
      ).rejects.toThrow(/work_attempts_tenant_id_work_item_id_generation_key/);
      const gate = await wait(asAda, 'api', { task: resumeTask });
      const resume = (actor: Actor, item = randomUUID()) =>
        as<Record<string, unknown>>(actor, 'SELECT core.cmd_resume_task($1, NULL, $2, $3, $4)', [
          item,
          resumeTask,
          key(),
          hash('resume'),
        ]);
      await fails(resume(asAda), 'completion_requirements_unmet');
      await finish(asAda, gate['waitId'], 'satisfied');
      await fails(resume(B), 'not_found');
      const continuation = randomUUID();
      const resumed = await resume(asAda, continuation);
      expect(resumed).toMatchObject({
        itemId: continuation,
        generation: 2,
        supersedesItemId: resumeItem,
        rootItemId: resumeItem,
        checkpointId,
        priorExecutionId: executionId,
      });
      expect(await row(resumeItem)).toMatchObject({ state: 'done' });
      expect(await row(continuation)).toMatchObject({
        kind: 'work',
        state: 'ready',
        generation: 2,
        parent_item_id: resumeItem,
        root_item_id: resumeItem,
        run_id: resumeRun,
      });
      // The due timer expired during the resume, and nothing is left to resume.
      const expired = await superuser('SELECT status FROM core.waits WHERE wait_id = $1', [
        dueTimer['waitId'],
      ]);
      expect(expired.rows).toEqual([{ status: 'expired' }]);
      await fails(resume(asAda), 'validation_failed');

      // --- Run cancellation: the submitter cancels; unfinished queue rows close as done. ---
      const runId = randomUUID();
      const runItem = randomUUID();
      await accept(asAda, runId, runItem, 'run');
      const cancelRun = (actor: Actor, version: number) =>
        as<Record<string, unknown>>(actor, 'SELECT core.cmd_cancel_run($1, $2, $3, $4)', [
          runId,
          version,
          key(),
          hash('cancel'),
        ]);
      await fails(cancelRun(asCam, 1), 'not_found');
      await fails(cancelRun(B, 1), 'not_found');
      await fails(cancelRun(asAda, 7), 'version_conflict');
      expect(await cancelRun(asAda, 1)).toMatchObject({
        runId,
        lifecycle: 'cancelled',
        version: 2,
      });
      expect(await row(runItem)).toMatchObject({ state: 'done' });
      const runTimeline = await as<{ items: Array<{ typeKey: string }> }>(
        asAda,
        "SELECT core.cmd_get_authorized_timeline('run', $1)",
        [runId],
      );
      expect(runTimeline.items.map((item) => item.typeKey)).toEqual(
        expect.arrayContaining(['run.accepted', 'run.cancelled']),
      );
      await fails(
        as(asCam, "SELECT core.cmd_get_authorized_timeline('run', $1)", [runId]),
        'not_found',
      );

      // --- Dead letter: list, redrive (new generation, attempts reset, audited), discard. ---
      const deadItem = randomUUID();
      await accept(asAda, randomUUID(), deadItem, 'dead');
      const nextItem = randomUUID();
      await accept(asAda, randomUUID(), nextItem, 'next');
      // Exhaustion is the worker path's (000450); its end state is written directly.
      await superuser(
        `UPDATE core.queue SET state = 'dead', attempt_count = max_attempts,
            dead_reason = 'attempts_exhausted', dead_at = now() WHERE item_id = $1`,
        [deadItem],
      );
      // A dead row without a reason, or a held row without a reason, is refused.
      await expect(
        superuser(`UPDATE core.queue SET dead_reason = NULL WHERE item_id = $1`, [deadItem]),
      ).rejects.toThrow(/queue_dead_check/);
      await expect(
        superuser(`UPDATE core.queue SET state = 'held' WHERE item_id = $1`, [nextItem]),
      ).rejects.toThrow(/queue_hold_check/);
      const listDead = (actor: Actor, definition: string | null = null) =>
        as<{ items: Array<Record<string, unknown>> }>(
          actor,
          'SELECT core.cmd_list_dead_queue_items($1)',
          [definition],
        );
      const listed = await listDead(asAdmin);
      expect(listed.items).toEqual([
        expect.objectContaining({
          itemId: deadItem,
          state: 'dead',
          deadReason: 'attempts_exhausted',
          attemptCount: 5,
          generation: 1,
          definitionId,
        }),
      ]);
      expect((await listDead(asAdmin, definitionId)).items).toHaveLength(1);
      expect((await listDead(asAdmin, randomUUID())).items).toEqual([]);
      expect(
        (await listDead({ scope: 'tenant', tenantId: tenantB, principalId: bev })).items,
      ).toEqual([]);
      await fails(listDead(asAda), 'not_found');
      // The dead row does not block the row behind it: it is still ready to claim.
      expect(await row(nextItem)).toMatchObject({ state: 'ready' });

      const redrive = (actor: Actor, item: string, reason: string | null, k = key()) =>
        as<Record<string, unknown>>(actor, 'SELECT core.cmd_redrive_queue_item($1, $2, $3, $4)', [
          item,
          reason,
          k,
          hash(['redrive', item, reason]),
        ]);
      await fails(redrive(asAda, deadItem, 'retry'), 'not_found');
      await fails(redrive(B, deadItem, 'retry'), 'not_found');
      await fails(redrive(asAdmin, deadItem, null), 'validation_failed');
      await fails(redrive(asAdmin, deadItem, '  '), 'validation_failed');
      const redriveKey = key();
      const redriven = await redrive(asAdmin, deadItem, 'upstream fixed', redriveKey);
      expect(redriven).toMatchObject({
        itemId: deadItem,
        state: 'ready',
        generation: 2,
        attemptCount: 0,
      });
      expect(redriven).not.toHaveProperty('deadReason');
      expect(await redrive(asAdmin, deadItem, 'upstream fixed', redriveKey)).toEqual(redriven);
      expect(await row(deadItem)).toMatchObject({
        state: 'ready',
        generation: 2,
        attempt_count: 0,
        dead_reason: null,
        dead: false,
      });
      expect((await listDead(asAdmin)).items).toEqual([]);
      await fails(redrive(asAdmin, deadItem, 'again'), 'not_found');
      const audit = await superuser(
        `SELECT event_type, actor_principal_id, payload->>'reason' AS reason, (payload->>'generation')::int AS generation
           FROM core.events WHERE work_item_id = $1 AND event_type IN ('queue.redriven', 'queue.discarded')
          ORDER BY seq`,
        [deadItem],
      );
      expect(audit.rows).toEqual([
        {
          event_type: 'queue.redriven',
          actor_principal_id: admin,
          reason: 'upstream fixed',
          generation: 2,
        },
      ]);

      // A platform operator redrives too, acting in the row's tenant.
      await superuser(
        `UPDATE core.queue SET state = 'dead', attempt_count = max_attempts,
            dead_reason = 'poison_payload', dead_at = now() WHERE item_id = $1`,
        [deadItem],
      );
      const operator = randomUUID();
      await superuser(
        `INSERT INTO core.principals (principal_id, kind, display_name) VALUES ($1, 'platform_admin', 'Op')`,
        [operator],
      );
      expect(
        await redrive({ scope: 'platform', principalId: operator }, deadItem, 'operator retry'),
      ).toMatchObject({ itemId: deadItem, state: 'ready', generation: 3, attemptCount: 0 });

      // Discard closes a dead row for good; it can then be neither listed nor redriven.
      await superuser(
        `UPDATE core.queue SET state = 'dead', attempt_count = max_attempts,
            dead_reason = 'poison_payload', dead_at = now() WHERE item_id = $1`,
        [deadItem],
      );
      const discard = (actor: Actor, reason: string | null) =>
        as<Record<string, unknown>>(actor, 'SELECT core.cmd_discard_queue_item($1, $2, $3, $4)', [
          deadItem,
          reason,
          key(),
          hash(['discard', reason]),
        ]);
      await fails(discard(asAda, 'drop'), 'not_found');
      await fails(discard(asAdmin, null), 'validation_failed');
      const discarded = await discard(asAdmin, 'bad input');
      expect(discarded).toMatchObject({
        itemId: deadItem,
        state: 'dead',
        deadReason: 'poison_payload',
      });
      expect(discarded['discardedAt']).toEqual(expect.any(String));
      expect(await row(deadItem)).toMatchObject({ state: 'dead', discarded: true });
      expect((await listDead(asAdmin)).items).toEqual([]);
      await fails(redrive(asAdmin, deadItem, 'retry'), 'not_found');
      await fails(discard(asAdmin, 'twice'), 'not_found');
      const discardAudit = await superuser(
        `SELECT payload->>'reason' AS reason, payload->>'deadReason' AS dead_reason
           FROM core.events WHERE work_item_id = $1 AND event_type = 'queue.discarded'`,
        [deadItem],
      );
      expect(discardAudit.rows).toEqual([{ reason: 'bad input', dead_reason: 'poison_payload' }]);

      // --- queue_stats: count and oldest-ready age per (tenant, definition, state). ---
      await superuser(
        `UPDATE core.queue SET available_at = now() - interval '90 seconds' WHERE item_id = $1`,
        [nextItem],
      );
      const stats = await as<Array<Record<string, unknown>>>(
        asAda,
        `SELECT tenant_id, definition_id, state, item_count::int AS item_count,
                oldest_ready_age_seconds >= 90 AS old_enough, oldest_ready_age_seconds IS NULL AS no_age
           FROM core.queue_stats ORDER BY state`,
      );
      expect(stats).toEqual([
        {
          tenant_id: tenantA,
          definition_id: definitionId,
          state: 'done',
          item_count: 2,
          old_enough: null,
          no_age: true,
        },
        {
          tenant_id: tenantA,
          definition_id: definitionId,
          state: 'ready',
          item_count: 2,
          old_enough: true,
          no_age: false,
        },
      ]);
      expect(await as(B, 'SELECT count(*)::int AS n FROM core.queue_stats')).toBe(0);

      // --- Case cancellation propagates to its open waits, tasks, queue rows and runs. ---
      const later = await wait(asAda, 'human');
      const cancel = async (actor: Actor) =>
        as<Record<string, unknown>>(actor, 'SELECT core.cmd_cancel_case($1, $2, $3, $4)', [
          caseId,
          await current(),
          key(),
          hash('cancel'),
        ]);
      await fails(cancel(B), 'not_found');
      expect(await cancel(asAda)).toMatchObject({ lifecycle: 'cancelled', outcome: 'cancelled' });
      const after = await superuser(
        `SELECT (SELECT status FROM core.waits WHERE wait_id = $1) AS wait,
                (SELECT lifecycle FROM core.tasks WHERE task_id = $2) AS task,
                (SELECT state FROM core.queue WHERE item_id = $3) AS item,
                (SELECT lifecycle FROM core.runs WHERE run_id = $4) AS run`,
        [later['waitId'], resumeTask, continuation, resumeRun],
      );
      expect(after.rows).toEqual([
        { wait: 'cancelled', task: 'cancelled', item: 'done', run: 'cancelled' },
      ]);
      const propagated = await superuser(
        `SELECT payload->'dispositions' AS d FROM core.events
          WHERE case_id = $1 AND event_type = 'case.cancellation.propagated'`,
        [caseId],
      );
      expect(propagated.rows[0]?.d).toMatchObject({
        waitsCancelled: 1,
        workCancelled: 1,
        runsCancelled: 1,
      });

      // The runtime role cannot call the private helpers.
      await expect(as(asAda, 'SELECT core.require_queue_admin()')).rejects.toThrow(
        /permission denied/,
      );
    } finally {
      await pool?.end().catch(() => undefined);
      if (!external) await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
    }
  }, 240_000);
});
