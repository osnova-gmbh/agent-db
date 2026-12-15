import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readdir, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCoordinatorRetention } from '../../packages/artifact-store/src/index.ts';
import { createCoordinatorCommandPort } from '../../packages/database/src/commands/coordinator.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import {
  purgeDeletingTenants,
  type TenantPurgeDependencies,
  type TenantPurgeReceiptSigner,
} from '../../services/coordinator/src/tenant-purge.ts';
import { composePaths, readComposeEnv } from '../../scripts/compose.mjs';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { platformHeaders, RESULT_SHA } from './publication-stack.helpers.ts';
import {
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';

/**
 * End-to-end tenant purge (migration 310, coordinator runner, admin routes) on a real
 * PostgreSQL + pg-boss + local artifact store stack: two tenants are seeded through the
 * API (plus a domain schema tenant_t_<tenant> with module tables per tenant), tenant A is
 * purged by a coordinator process that is killed midway and restarted, and tenant B is
 * proven intact.
 */

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

// Real ML-DSA-65 receipt signing needs Node 24 and is covered by the Node 24 unit test
// of the runner/signer; this end-to-end test uses a structural test signer.
const testSigner: TenantPurgeReceiptSigner = {
  kid: 'test-kid',
  sign: (fields) => ({ ...fields, kid: 'test-kid', alg: 'ML-DSA-65', signature: 'test' }),
};

type TableSnapshot = Record<string, { count: number; md5: string }>;

/**
 * B's durable state. core.request_contexts is excluded: it holds per-backend request
 * session rows that core.begin_request removes by backend key (migration 291) when the
 * next request of any tenant reuses that pooled connection, so B's leftover rows there
 * legitimately disappear while A's purge requests run. Every other table is compared.
 */
function durable(snapshot: TableSnapshot): TableSnapshot {
  return Object.fromEntries(
    Object.entries(snapshot).filter(([table]) => table !== 'core.request_contexts'),
  );
}

describe('tenant purge end to end', () => {
  let stack: ActionArtifactStack;
  // Snapshots and zero-row proofs read through the bootstrap superuser of the disposable
  // compose database. Several core tables use FORCE ROW LEVEL SECURITY and admit
  // agentdb_owner only through a (message) request context, so an owner read outside a
  // request would silently see fewer rows; a superuser bypasses row security and sees
  // every row, which is what "unchanged" and "zero rows left" must be measured against.
  let su: pg.Client;
  let coordinatorPool: pg.Pool;
  let adapters: ReturnType<typeof createPgBossAdapters>;
  let deps: TenantPurgeDependencies;
  const ids: Record<string, string> = {};
  let tables: string[] = [];
  let snapshotB: TableSnapshot = {};
  let liveJobCount = 0;
  let otherRows: Record<string, string[]> = {};
  let filesB: Record<string, string> = {};
  let jobsB: Array<Record<string, unknown>> = [];
  let jobIdsA: string[] = [];
  let snapshotABeforePurge: TableSnapshot = {};
  let filesABeforePurge: Record<string, string> = {};
  let receipt: Record<string, unknown> = {};

  const A = (): string => stack.ids.tenantA!;
  const B = (): string => stack.ids.tenantB!;

  async function sq(text: string, values: unknown[] = []): Promise<pg.QueryResult> {
    return su.query(text, values);
  }

  async function tenantTables(): Promise<string[]> {
    const result = await sq(
      `SELECT n.nspname || '.' || c.relname AS name
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'core' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
          AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid
                       AND a.attname = 'tenant_id' AND a.attnum > 0 AND NOT a.attisdropped)
        ORDER BY 1`,
    );
    return result.rows.map((row) => String(row['name']));
  }

  async function snapshot(tenantId: string): Promise<TableSnapshot> {
    const out: TableSnapshot = {};
    for (const table of tables) {
      const result = await sq(
        `SELECT count(*)::int AS n,
                md5(COALESCE(string_agg(row_to_json(t)::text, E'\\n'
                                        ORDER BY row_to_json(t)::text), '')) AS h
           FROM ${table} t WHERE t.tenant_id = $1::uuid`,
        [tenantId],
      );
      out[table] = { count: Number(result.rows[0]!['n']), md5: String(result.rows[0]!['h']) };
    }
    return out;
  }

  /** pg-boss job ids referenced by uuid job_id / pgboss_job_id columns of the tenant's rows. */
  async function referencedJobIds(tenantId: string): Promise<string[]> {
    const columns = await sq(
      `SELECT n.nspname || '.' || c.relname AS name, a.attname AS col
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         JOIN pg_attribute a ON a.attrelid = c.oid
        WHERE n.nspname = 'core' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
          AND a.attname IN ('job_id', 'pgboss_job_id') AND a.atttypid = 'uuid'::regtype
          AND a.attnum > 0 AND NOT a.attisdropped
          AND EXISTS (SELECT 1 FROM pg_attribute t WHERE t.attrelid = c.oid
                       AND t.attname = 'tenant_id' AND t.attnum > 0 AND NOT t.attisdropped)`,
    );
    const found = new Set<string>();
    for (const row of columns.rows) {
      const result = await sq(
        `SELECT DISTINCT ${String(row['col'])}::text AS id FROM ${String(row['name'])}
          WHERE tenant_id = $1::uuid AND ${String(row['col'])} IS NOT NULL`,
        [tenantId],
      );
      for (const job of result.rows) found.add(String(job['id']));
    }
    return [...found].sort();
  }

  async function liveJobs(jobIds: string[]): Promise<Array<Record<string, unknown>>> {
    if (jobIds.length === 0) return [];
    const result = await sq(
      `SELECT id::text AS id, name, data FROM pgboss.job WHERE id = ANY($1::uuid[]) ORDER BY id`,
      [jobIds],
    );
    return result.rows;
  }

  async function tenantFiles(tenantId: string): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    const walk = async (dir: string, rel: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch (error) {
        if ((error as { code?: string }).code === 'ENOENT') return;
        throw error;
      }
      for (const entry of entries) {
        const path = join(dir, entry.name);
        const key = `${rel}/${entry.name}`;
        if (entry.isDirectory()) await walk(path, key);
        else
          out[key] = createHash('sha256')
            .update(await readFile(path))
            .digest('hex');
      }
    };
    await walk(join(stack.store.root, 't', tenantId), `t/${tenantId}`);
    return out;
  }

  /** Recomputes record hashes and the stream hash chain of one event stream. */
  async function verifyStream(streamId: string): Promise<number> {
    const stream = await sq(
      `SELECT encode(current_hash, 'hex') AS cur, current_position::int AS pos
         FROM core.event_streams WHERE stream_id = $1::uuid`,
      [streamId],
    );
    const entries = await sq(
      `SELECT e.position::text AS position, encode(e.stream_hash, 'hex') AS stream_hash,
              encode(ev.record_hash, 'hex') AS record_hash,
              encode(core.event_record_hash(core.event_record_json(
                ev.event_id, ev.type_key, ev.type_version, ev.tenant_id,
                ev.actor_principal_id, ev.effective_principal_id, ev.occurred_at,
                ev.accepted_at, ev.correlation_id, ev.causation_id, ev.payload,
                ev.idempotency_key, ev.source_identity)), 'hex') AS recomputed
         FROM core.event_stream_entries e
         JOIN core.events ev ON ev.event_id = e.event_id
        WHERE e.stream_id = $1::uuid
        ORDER BY e.position`,
      [streamId],
    );
    let previous = '00'.repeat(32);
    let expectedPosition = 1;
    for (const entry of entries.rows) {
      expect(Number(entry['position'])).toBe(expectedPosition);
      expect(entry['recomputed']).toBe(entry['record_hash']);
      const chained = await sq(
        `SELECT encode(core.event_stream_hash(decode($1, 'hex'), decode($2, 'hex'),
                                              $3::uuid, $4::bigint), 'hex') AS h`,
        [previous, entry['record_hash'], streamId, entry['position']],
      );
      expect(chained.rows[0]!['h']).toBe(entry['stream_hash']);
      previous = String(entry['stream_hash']);
      expectedPosition += 1;
    }
    expect(stream.rows[0]!['cur']).toBe(previous);
    expect(Number(stream.rows[0]!['pos'])).toBe(entries.rows.length);
    return entries.rows.length;
  }

  async function seedMessages(tenantId: string, principalId: string, runId: string): Promise<void> {
    // Messages need the governance/invoice package stack (messaging.postgres.test.ts);
    // the API stack here has no message host, so one binding and one pending outbound
    // obligation per tenant are seeded directly (superuser: the message tables admit
    // writes only through a message request context). The outbound row references a real
    // pg-boss job, parked a day in the future so no worker claims it.
    const queue = await sq(
      `SELECT queue_name FROM core.queue_dispatches WHERE tenant_id = $1::uuid LIMIT 1`,
      [tenantId],
    );
    const job = await sq(
      `INSERT INTO pgboss.job (name, data, start_after)
       VALUES ($1, $2::jsonb, clock_timestamp() + interval '1 day') RETURNING id::text AS id`,
      [queue.rows[0]!['queue_name'], JSON.stringify({ g6: 'message', tenantId })],
    );
    const installation = await sq(
      `SELECT installation_id FROM core.agent_installations WHERE tenant_id = $1::uuid LIMIT 1`,
      [tenantId],
    );
    const intent = { recipientId: 'fixture', messageId: `m-${tenantId}`, operation: 'inspect.v1' };
    await sq(
      `INSERT INTO core.message_bindings (
         tenant_id, principal_id, recipient_id, message_id, intent_sha256, task_id, context_id,
         run_id, installation_id, admission_principal_id, expires_at, retain_until)
       VALUES ($1::uuid, $2::uuid, 'fixture', $3, sha256(convert_to($4::text, 'UTF8')), $5::uuid,
               'ctx', $5::uuid, $6::uuid, $2::uuid, clock_timestamp() + interval '1 hour',
               clock_timestamp() + interval '2 hours')`,
      [
        tenantId,
        principalId,
        intent.messageId,
        JSON.stringify(intent),
        runId,
        installation.rows[0]!['installation_id'],
      ],
    );
    await sq(
      `INSERT INTO core.message_outbound (
         tenant_id, principal_id, delivery_id, recipient_id, message_id, intent, intent_sha256,
         queue_name, job_id, expires_at, retain_until)
       VALUES ($1::uuid, $2::uuid, gen_random_uuid(), 'fixture', $3, $4::jsonb,
               sha256(convert_to($4::text, 'UTF8')), $5, $6::uuid,
               clock_timestamp() + interval '1 hour', clock_timestamp() + interval '2 hours')`,
      [
        tenantId,
        principalId,
        intent.messageId,
        JSON.stringify(intent),
        queue.rows[0]!['queue_name'],
        job.rows[0]!['id'],
      ],
    );
  }

  async function seedTenant(
    tenant: 'A' | 'B',
    tenantId: string,
    principalId: string,
    headers: (key: string) => Record<string, string>,
    installationId: string,
  ): Promise<void> {
    const k = (s: string): string => `g6-${tenant}-${s}`;
    const workspace = await stack.ownerQuery(
      `SELECT workspace_id FROM core.workspaces WHERE tenant_id = $1::uuid ORDER BY created_at LIMIT 1`,
      [tenantId],
    );
    const object = (await stack.tenantCommand(principalId, tenantId, 'objects.create', {
      typeKey: 'case',
      workspaceId: String(workspace.rows[0]?.['workspace_id'] ?? ''),
    })) as { objectId?: string };
    expect(object.objectId).toBeTruthy();
    ids[`object${tenant}`] = String(object.objectId);
    const createdCase = await stack.post(
      '/v1/cases',
      { title: `purge ${tenant}` },
      headers(k('case')),
    );
    expect(createdCase.status).toBe(201);
    ids[`case${tenant}`] = String(createdCase.body['caseId']);
    // A finalized artifact (its body lands under t/<tenant>/ in the local store) used as
    // the query input; a second free-standing artifact adds one more stored body.
    const uploader = { post: stack.post, putContent: stack.putContent, ada: headers };
    const input = await finalizeArtifactViaApi(uploader, `g6 purge query ${tenant}`, k('qin'));
    await finalizeArtifactViaApi(uploader, `g6 purge artifact body ${tenant}`, k('art'));
    const query = await stack.post(
      '/v1/queries',
      { installationId, input: { text: `g6 purge query ${tenant}`, sha256: input.sha256 } },
      headers(k('query')),
    );
    expect(query.status).toBe(202);
    ids[`run${tenant}`] = String(query.body['runId']);
    const action = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: `g6-${tenant}`,
        operation: 'succeed',
        idempotencyKey: k('act-idem'),
        inputSha256: RESULT_SHA,
      },
      headers(k('act')),
    );
    expect([201, 202]).toContain(action.status);
    ids[`action${tenant}`] = String(action.body['actionId']);
    await seedMessages(tenantId, principalId, ids[`run${tenant}`]!);
  }

  const domainSchema = (tenantId: string): string => `tenant_t_${tenantId.replaceAll('-', '')}`;

  async function otherTenantRows(): Promise<Record<string, string[]>> {
    const rows: Record<string, string[]> = {};
    const domains = await sq(
      `SELECT c.oid::regclass::text AS name
      FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid
      WHERE n.nspname ~ '^tenant_t_[0-9a-f]{32}$' AND n.nspname <> $1
        AND c.relkind IN ('r','p') AND NOT c.relispartition`,
      [domainSchema(A())],
    );
    const shared = tables.filter((table) => table !== 'core.request_contexts');
    for (const table of [...shared, ...domains.rows.map((r) => String(r['name']))]) {
      const filter = shared.includes(table);
      const result = await sq(
        `SELECT encode(record_send(t),'hex') AS bytes FROM ${table} t
        ${filter ? 'WHERE tenant_id <> $1::uuid' : ''} ORDER BY 1`,
        filter ? [A()] : [],
      );
      rows[table] = result.rows.map((r) => String(r['bytes']));
    }
    return rows;
  }

  /**
   * A tenant domain schema as packages/deployment creates it (registered, owned by
   * agentdb_owner), with the invoice module tables (core.install_invoice_v1_domain)
   * and a module-managed table whose row references the tenant's core object, the
   * foreign key shape that would stop a purge limited to schema core.
   */
  async function seedDomainSchema(tenantId: string, objectId: string): Promise<void> {
    const schema = domainSchema(tenantId);
    await sq(
      `INSERT INTO core.tenant_domain_schemas (tenant_id, schema_name) VALUES ($1::uuid, $2)`,
      [tenantId, schema],
    );
    await sq(`CREATE SCHEMA "${schema}" AUTHORIZATION agentdb_owner`);
    await sq(`SELECT core.install_invoice_v1_domain($1::uuid, $2::name)`, [tenantId, schema]);
    await sq(
      `CREATE TABLE "${schema}".g6_module_rows (
         row_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
         tenant_id uuid NOT NULL,
         object_id uuid NOT NULL,
         note text NOT NULL,
         FOREIGN KEY (tenant_id, object_id) REFERENCES core.objects (tenant_id, object_id))`,
    );
    await sq(`ALTER TABLE "${schema}".g6_module_rows OWNER TO agentdb_owner`);
    await sq(`ALTER TABLE "${schema}".g6_module_rows ENABLE ROW LEVEL SECURITY`);
    await sq(`ALTER TABLE "${schema}".g6_module_rows FORCE ROW LEVEL SECURITY`);
    await sq(
      `CREATE POLICY domain_isolation ON "${schema}".g6_module_rows
         USING (current_user = 'agentdb_owner') WITH CHECK (current_user = 'agentdb_owner')`,
    );
    await sq(
      `INSERT INTO "${schema}".g6_module_rows (tenant_id, object_id, note)
       VALUES ($1::uuid, $2::uuid, 'module data')`,
      [tenantId, objectId],
    );
  }

  async function domainSchemaState(
    tenantId: string,
  ): Promise<{ exists: boolean; tables: string[]; rows: number }> {
    const schema = domainSchema(tenantId);
    const tables = await sq(
      `SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = $1 AND c.relkind = 'r' ORDER BY 1`,
      [schema],
    );
    const exists = (await sq(`SELECT 1 FROM pg_namespace WHERE nspname = $1`, [schema])).rows
      .length;
    const rows = exists
      ? Number(
          (await sq(`SELECT count(*)::int AS n FROM "${schema}".g6_module_rows`)).rows[0]!['n'],
        )
      : 0;
    return { exists: exists === 1, tables: tables.rows.map((r) => String(r['name'])), rows };
  }

  beforeAll(async () => {
    stack = await startActionArtifactStack({
      project: `g6-tenant-purge-${randomUUID().slice(0, 8)}`,
      port: 55831,
      adminPort: 18831,
    });
    const composeEnv = readComposeEnv(composePaths(repoRoot)) as Record<string, string>;
    su = new pg.Client({
      host: '127.0.0.1',
      port: Number(stack.apiConnection.port),
      database: String(stack.apiConnection.database),
      user: composeEnv['POSTGRES_USER'] || 'agentdb_local',
      password: composeEnv['POSTGRES_PASSWORD'],
    });
    await su.connect();
    expect(
      (await sq('SELECT rolsuper FROM pg_roles WHERE rolname = current_user')).rows[0]!['rolsuper'],
    ).toBe(true);
    coordinatorPool = new pg.Pool({ ...stack.apiConnection, user: 'agentdb_coordinator', max: 4 });
    coordinatorPool.on('error', () => undefined);
    adapters = createPgBossAdapters({
      host: '127.0.0.1',
      port: Number(stack.apiConnection.port),
      user: 'agentdb_queue_coordinator',
      password: String(stack.apiConnection.password),
      database: String(stack.apiConnection.database),
    });
    deps = {
      commands: createCoordinatorCommandPort(coordinatorPool, {
        instanceId: 'g6-tenant-purge-e2e',
      }),
      artifacts: createCoordinatorRetention(stack.store),
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
      jobs: adapters.createCoordinatorMaintenanceQueue(),
      signer: testSigner,
      instanceId: 'g6-tenant-purge-e2e',
    };

    // Tenant B gets the same publication as A: an installation and a deployment on the
    // shared pool, and the action capability Bev needs.
    const installA = await stack.ownerQuery(
      `SELECT definition_id, version_id FROM core.agent_installations WHERE tenant_id = $1::uuid`,
      [A()],
    );
    const instB = await stack.post(
      '/v1/admin/installations',
      {
        tenantId: B(),
        definitionId: installA.rows[0]!['definition_id'],
        versionId: installA.rows[0]!['version_id'],
        agentPrincipalId: stack.ids.agent,
      },
      platformHeaders('g6-inst-b'),
    );
    expect(instB.status).toBe(201);
    ids.installationB = String(instB.body['installationId']);
    const depB = await stack.post(
      '/v1/admin/deployments',
      { tenantId: B(), installationId: ids.installationB, poolId: stack.ids.pool },
      platformHeaders('g6-dep-b'),
    );
    expect(depB.status).toBe(201);
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
       VALUES ($1::uuid, gen_random_uuid(), $2::uuid, 'action.execute', '{}'::jsonb)`,
      [B(), stack.ids.bev],
    );
  }, 300_000);

  afterAll(async () => {
    await adapters?.stop().catch(() => undefined);
    await coordinatorPool?.end().catch(() => undefined);
    await su?.end().catch(() => undefined);
    await stack?.stop();
  }, 180_000);

  it('1. seeds both tenants in every major feature, with a pg-boss job referencing A', async () => {
    await seedTenant('A', A(), stack.ids.ada!, stack.ada, stack.ids.installationA!);
    // A worker claims A's query dispatch: work attempt + platform claim receipt rows.
    const dispatchA = await sq(
      `SELECT d.dispatch_id FROM core.queue_dispatches d
         JOIN core.work_items w ON w.tenant_id = d.tenant_id AND w.work_item_id = d.work_item_id
        WHERE w.run_id = $1::uuid`,
      [ids.runA],
    );
    const claim = await stack.withOnlyFixtureDispatch(
      String(dispatchA.rows[0]!['dispatch_id']),
      () => stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'g6-claim-a')),
    );
    expect(claim.status).toBe(201);
    await seedTenant('B', B(), stack.ids.bev!, stack.bev, ids.installationB!);
    await stack.dispatchPending();
    await seedDomainSchema(A(), ids.objectA!);
    await seedDomainSchema(B(), ids.objectB!);
    for (const tenantId of [A(), B()]) {
      expect(await domainSchemaState(tenantId)).toEqual({
        exists: true,
        tables: ['g6_module_rows', 'invoice_documents', 'invoice_matches', 'invoice_observations'],
        rows: 1,
      });
    }

    tables = await tenantTables();
    expect(tables.length).toBeGreaterThan(50);
    for (const tenantId of [A(), B()]) {
      const counts = await snapshot(tenantId);
      for (const table of [
        'core.cases',
        'core.objects',
        'core.runs',
        'core.work_items',
        'core.queue_dispatches',
        'core.artifacts',
        'core.artifact_uploads',
        'core.actions',
        'core.events',
        'core.event_streams',
        'core.message_bindings',
        'core.message_outbound',
      ]) {
        expect(counts[table]?.count, `${table} for ${tenantId}`).toBeGreaterThan(0);
      }
      expect(Object.keys(await tenantFiles(tenantId)).length).toBeGreaterThanOrEqual(2);
    }
    const boundA = await sq(
      `SELECT count(*)::int AS n FROM core.queue_dispatches d JOIN pgboss.job j ON j.id = d.pgboss_job_id
        WHERE d.tenant_id = $1::uuid`,
      [A()],
    );
    expect(boundA.rows[0]!['n']).toBeGreaterThan(0);
    const attemptsA = await sq(
      `SELECT count(*)::int AS n FROM core.work_attempts WHERE tenant_id = $1::uuid`,
      [A()],
    );
    expect(attemptsA.rows[0]!['n']).toBeGreaterThan(0);
  });

  it('2. snapshots tenant B rows, artifact files and pg-boss jobs', async () => {
    snapshotB = await snapshot(B());
    filesB = await tenantFiles(B());
    jobsB = await liveJobs(await referencedJobIds(B()));
    expect(Object.values(snapshotB).reduce((n, t) => n + t.count, 0)).toBeGreaterThan(20);
    expect(Object.keys(filesB).length).toBeGreaterThanOrEqual(2);
    expect(jobsB.length).toBeGreaterThan(0);
  });

  it('3. refuses to purge an active tenant and refuses a non-admin', async () => {
    const tenant = await sq(
      'SELECT version::int AS v FROM core.tenants WHERE tenant_id = $1::uuid',
      [A()],
    );
    const version = Number(tenant.rows[0]!['v']);
    const active = await stack.post(
      `/v1/admin/tenants/${A()}/purge`,
      { expectedVersion: version },
      platformHeaders('g6-purge-active'),
    );
    expect(active.status).toBe(409);
    expect(active.body['code']).toBe('invalid_transition');
    const nonAdmin = await stack.post(
      `/v1/admin/tenants/${A()}/purge`,
      { expectedVersion: version },
      stack.ada('g6-purge-ada'),
    );
    expect([403, 404]).toContain(nonAdmin.status);
    expect(['permission_denied', 'tenant_scope_violation', 'not_found']).toContain(
      nonAdmin.body['code'],
    );
    const after = await sq('SELECT lifecycle FROM core.tenants WHERE tenant_id = $1::uuid', [A()]);
    expect(after.rows[0]!['lifecycle']).toBe('active');
  });

  it('4. suspends A, accepts the purge with 202 and closes A to requests', async () => {
    const before = await sq(
      'SELECT version::int AS v FROM core.tenants WHERE tenant_id = $1::uuid',
      [A()],
    );
    const suspended = await stack.post(
      `/v1/admin/tenants/${A()}/suspend`,
      { expectedVersion: Number(before.rows[0]!['v']) },
      platformHeaders('g6-suspend-a'),
    );
    expect(suspended.status).toBe(200);
    const version = Number(suspended.body['version']);
    expect(version).toBe(Number(before.rows[0]!['v']) + 1);
    const purge = await stack.post(
      `/v1/admin/tenants/${A()}/purge`,
      { expectedVersion: version },
      platformHeaders('g6-purge-a'),
    );
    expect(purge.status).toBe(202);
    expect(purge.body['lifecycle']).toBe('deleting');
    expect(purge.body['version']).toBe(version + 1);
    expect((purge.body['purge'] as Record<string, unknown>)['phase']).toBe('queue');
    const denied = await stack.get(`/v1/cases/${ids.caseA}`, stack.ada('g6-ada-after'));
    expect(denied.status).toBeGreaterThanOrEqual(400);
    const status = await stack.get(
      `/v1/admin/tenants/${A()}/purge`,
      platformHeaders('g6-status-0'),
    );
    expect(status.status).toBe(200);
    expect(status.body['lifecycle']).toBe('deleting');
  });

  it('5. agentdb.tenant_purge grants nothing to runtime roles or to the wrong tenant', async () => {
    const aBefore = await snapshot(A());
    // Definer path: a SECURITY DEFINER function owned by agentdb_owner runs with
    // current_user agentdb_owner whoever calls it. Purge authority is bound to the
    // coordinator's login (migration 350), so a runtime role that sets the purge
    // setting and reaches owner code still gets no purge target.
    await sq(
      `CREATE FUNCTION core.g6_probe_purge_target() RETURNS uuid LANGUAGE sql
         SECURITY DEFINER SET search_path = pg_catalog AS 'SELECT core.tenant_purge_target()'`,
    );
    await sq('ALTER FUNCTION core.g6_probe_purge_target() OWNER TO agentdb_owner');
    await sq('REVOKE ALL ON FUNCTION core.g6_probe_purge_target() FROM PUBLIC');
    await sq(
      'GRANT EXECUTE ON FUNCTION core.g6_probe_purge_target() TO agentdb_api, agentdb_coordinator',
    );
    try {
      for (const [role, expected] of [
        ['agentdb_api', null],
        ['agentdb_coordinator', A()],
      ] as const) {
        const client = new pg.Client({ ...stack.apiConnection, user: role });
        await client.connect();
        try {
          await client.query('BEGIN');
          await client.query(`SELECT set_config('agentdb.tenant_purge', $1, true)`, [A()]);
          const probe = await client.query('SELECT core.g6_probe_purge_target() AS target');
          expect(probe.rows[0]!['target'], role).toBe(expected);
          await client.query('ROLLBACK');
        } finally {
          await client.end();
        }
      }
    } finally {
      await sq('DROP FUNCTION core.g6_probe_purge_target()');
    }

    const immutableDeletable = async (role: string): Promise<string[]> => {
      const result = await sq(
        `SELECT DISTINCT n.nspname || '.' || c.relname AS name
           FROM pg_trigger tg JOIN pg_class c ON c.oid = tg.tgrelid
           JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_proc p ON p.oid = tg.tgfoid
          WHERE n.nspname = 'core' AND NOT tg.tgisinternal
            AND p.proname IN ('reject_immutable_mutation', 'reject_processing_receipt_mutation',
                              'guard_message_binding_retention')
            AND has_table_privilege($1, c.oid, 'DELETE')
            AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id')
          ORDER BY 1`,
        [role],
      );
      return result.rows.map((row) => String(row['name']));
    };
    const attempt = async (
      client: pg.Client,
      setting: string,
      sql: string,
      values: unknown[],
    ): Promise<{ rejected: string | null; rowCount: number }> => {
      await client.query('BEGIN');
      try {
        await client.query(`SELECT set_config('agentdb.tenant_purge', $1, true)`, [setting]);
        const result = await client.query(sql, values);
        return { rejected: null, rowCount: result.rowCount ?? 0 };
      } catch (error) {
        return { rejected: (error as Error).message, rowCount: 0 };
      } finally {
        await client.query('ROLLBACK');
      }
    };
    for (const role of ['agentdb_api', 'agentdb_coordinator']) {
      const client = new pg.Client({ ...stack.apiConnection, user: role });
      await client.connect();
      try {
        // Immutable tables this role may DELETE from (if any), plus core.events.
        const targets = [...new Set([...(await immutableDeletable(role)), 'core.events'])];
        for (const table of targets) {
          const outcome = await attempt(
            client,
            A(),
            `DELETE FROM ${table} WHERE tenant_id = $1::uuid`,
            [A()],
          );
          expect(outcome.rowCount, `${role} ${table}`).toBe(0);
        }
        // Mutable tenant tables too: the setting opens no owner-only purge policy.
        for (const table of [
          'core.cases',
          'core.objects',
          'core.artifacts',
          'core.message_outbound',
        ]) {
          const outcome = await attempt(
            client,
            A(),
            `DELETE FROM ${table} WHERE tenant_id = $1::uuid`,
            [A()],
          );
          expect(outcome.rowCount, `${role} ${table}`).toBe(0);
        }
        // Via functions: purge functions are coordinator-only and only act on 'deleting'.
        const apiRows = await attempt(client, A(), 'SELECT core.tenant_purge_rows($1::uuid, 500)', [
          role === 'agentdb_api' ? A() : B(),
        ]);
        expect(apiRows.rejected).toMatch(
          role === 'agentdb_api' ? /permission denied/ : /invalid_transition/,
        );
        const advance = await attempt(
          client,
          B(),
          `SELECT core.tenant_purge_advance($1::uuid, 'objects')`,
          [B()],
        );
        expect(advance.rejected).toMatch(
          role === 'agentdb_api' ? /permission denied/ : /invalid_transition/,
        );
      } finally {
        await client.end();
      }
    }
    expect(await snapshot(A())).toEqual(aBefore);

    // agentdb_owner (the migrator role assumes it) with the setting naming A cannot delete
    // B's immutable rows, and the setting naming active tenant B opens nothing for B.
    const owner = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
    await owner.connect();
    try {
      await owner.query('SET ROLE agentdb_owner');
      const bEvents = Number(snapshotB['core.events']!.count);
      expect(bEvents).toBeGreaterThan(0);
      for (const setting of [A(), B()]) {
        for (const table of ['core.events', 'core.event_stream_entries']) {
          const outcome = await attempt(
            owner,
            setting,
            `DELETE FROM ${table} WHERE tenant_id = $1::uuid`,
            [B()],
          );
          expect(outcome.rejected, `${table} with setting ${setting === A() ? 'A' : 'B'}`).toMatch(
            /invalid_transition/,
          );
        }
      }
    } finally {
      await owner.end();
    }
    expect(durable(await snapshot(B()))).toEqual(durable(snapshotB));
  });

  /** Runs one purge pass in a separate coordinator process (built runner, see fixture). */
  async function runCoordinatorProcess(
    instanceId: string,
    killAfterRows = 0,
  ): Promise<{ code: number | null; signal: NodeJS.Signals | null; stdout: string }> {
    const child = spawn(
      process.execPath,
      [join(repoRoot, 'tests/workspace/fixtures/tenant-purge-coordinator.child.mjs')],
      {
        cwd: repoRoot,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'inherit'],
        env: {
          ...process.env,
          TENANT_PURGE_DB_PORT: String(stack.apiConnection.port),
          TENANT_PURGE_DB_NAME: String(stack.apiConnection.database),
          TENANT_PURGE_DB_PASSWORD: String(stack.apiConnection.password),
          TENANT_PURGE_STORE_ROOT: stack.store.root,
          TENANT_PURGE_INSTANCE_ID: instanceId,
          TENANT_PURGE_KILL_TENANT: A(),
          TENANT_PURGE_KILL_AFTER_ROWS: String(killAfterRows),
        },
      },
    );
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => (stdout += chunk));
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('tenant purge coordinator process timed out'));
      }, 120_000);
      child.once('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      child.once('close', (code, signal) => {
        clearTimeout(timeout);
        resolve({ code, signal, stdout });
      });
    });
  }

  async function purgePhaseA(key: string): Promise<Record<string, unknown>> {
    const status = await stack.get(`/v1/admin/tenants/${A()}/purge`, platformHeaders(key));
    expect(status.status).toBe(200);
    return status.body['purge'] as Record<string, unknown>;
  }

  it('resumes a pre-351 queue batch and counts the old deletion exactly once', async () => {
    otherRows = await otherTenantRows();
    jobIdsA = await referencedJobIds(A());
    const jobs = await liveJobs(jobIdsA);
    liveJobCount = jobs.length;
    expect(liveJobCount).toBeGreaterThan(1);
    snapshotABeforePurge = await snapshot(A());
    filesABeforePurge = await tenantFiles(A());
    const first = jobs[0]!;
    expect(await deps.jobs!.deleteJobs(String(first['name']), [String(first['id'])])).toBe(1);
    await coordinatorPool.query('SELECT core.tenant_purge_record_jobs($1::uuid, 1)', [A()]);
    expect((await purgePhaseA('g6-old-jobs'))['jobCount']).toBe(1);
    await expect(
      purgeDeletingTenants({
        ...deps,
        jobs: {
          async deleteJobs(queue, ids) {
            await deps.jobs!.deleteJobs(queue, ids);
            throw new Error('lost queue response');
          },
        },
      }),
    ).rejects.toThrow('lost queue response');
    const inventory = await sq(
      'SELECT job_inventory::int AS total FROM core.tenant_purges WHERE purged_tenant_id = $1',
      [A()],
    );
    expect(inventory.rows).toEqual([{ total: liveJobCount }]);
  });

  it('blocks an indirect dependency through the table row type without changing either schema', async () => {
    const dependency = `"${domainSchema(B())}".foreign_row`;
    await sq(`CREATE TABLE ${dependency} (payload "${domainSchema(A())}".g6_module_rows[])`);
    await sq(`INSERT INTO ${dependency} VALUES(NULL)`);
    try {
      await expect(purgeDeletingTenants(deps)).rejects.toThrow(/conflict/);
      expect((await sq(`SELECT * FROM ${dependency}`)).rows).toEqual([{ payload: null }]);
      expect((await domainSchemaState(A())).rows).toBe(1);
    } finally {
      await sq(`DROP TABLE ${dependency}`);
    }
    expect(await otherTenantRows()).toEqual(otherRows);
  });

  it('6. resumes after the coordinator process is killed midway through the rows phase', async () => {
    // A real coordinator process is SIGKILLed right after its second committed rows
    // batch: no error handling, no finally block and no claim release run.
    const killed = await runCoordinatorProcess('g6-purge-killed', 2);
    // POSIX reports the signal; on Windows process.kill terminates the process and
    // Node reports a non-zero exit code instead.
    if (process.platform === 'win32') expect(killed.code).not.toBe(0);
    else expect(killed.signal).toBe('SIGKILL');
    expect(killed.stdout).toBe('');

    const partial = await stack.get(
      `/v1/admin/tenants/${A()}/purge`,
      platformHeaders('g6-status-1'),
    );
    expect(partial.status).toBe(200);
    const partialPurge = partial.body['purge'] as Record<string, unknown>;
    expect(partialPurge['phase']).toBe('rows');
    expect(Object.keys(partialPurge['rowCounts'] as object).length).toBeGreaterThan(0);
    expect(Number(partialPurge['jobCount'])).toBeGreaterThan(0);
    expect(partialPurge['receipt']).toBeNull();
    const remaining = Object.values(await snapshot(A())).reduce((n, t) => n + t.count, 0);
    expect(remaining).toBeGreaterThan(1); // more than the tombstone

    // The killed process still holds the tenant's maintenance claim until its lease
    // (15 minutes) runs out, so a coordinator restarted at once skips the tenant: two
    // coordinators never purge one tenant at the same time.
    const claim = await sq(
      `SELECT claimed_by, claim_expires_at > clock_timestamp() AS live
         FROM core.maintenance_claims
        WHERE job_kind = 'tenant.purge' AND resource_id = $1::uuid AND status = 'claimed'`,
      [A()],
    );
    expect(claim.rows).toEqual([{ claimed_by: 'g6-purge-killed', live: true }]);
    const early = await runCoordinatorProcess('g6-purge-restarted');
    expect(early).toMatchObject({ code: 0, signal: null });
    expect(JSON.parse(early.stdout)).toEqual({ finished: 0 });
    expect((await purgePhaseA('g6-status-early'))['phase']).toBe('rows');

    // Let the dead process's lease run out (instead of waiting 15 minutes), then a
    // restarted coordinator process takes the tenant over and finishes the purge.
    await sq(
      `UPDATE core.maintenance_claims
          SET claim_expires_at = clock_timestamp() - interval '1 second'
        WHERE job_kind = 'tenant.purge' AND resource_id = $1::uuid AND status = 'claimed'`,
      [A()],
    );
    // Stop before inventory so a legacy object batch can commit first.
    await expect(
      purgeDeletingTenants(deps, {
        onStep({ phase, step }) {
          if (phase === 'rows' && step === 'advance') throw new Error('handoff to objects');
        },
      }),
    ).rejects.toThrow('handoff to objects');
    expect((await purgePhaseA('g6-before-old-objects'))['phase']).toBe('objects');
  });

  it('includes pre-351 object deletions in the receipt after a second interruption', async () => {
    const files = Object.keys(filesABeforePurge);
    expect(files.length).toBeGreaterThan(1);
    await unlink(join(stack.store.root, files[0]!));
    await coordinatorPool.query('SELECT core.tenant_purge_record_objects($1::uuid, 1)', [A()]);
    expect((await purgePhaseA('g6-old-objects'))['objectCount']).toBe(1);
    await expect(
      purgeDeletingTenants({
        ...deps,
        artifacts: {
          ...deps.artifacts,
          async deleteTenantPrefix(id) {
            await deps.artifacts.deleteTenantPrefix(id);
            throw new Error('lost storage response');
          },
        },
      }),
    ).rejects.toThrow('lost storage response');
    expect(await tenantFiles(A())).toEqual({});
    const restarted = await runCoordinatorProcess('g6-purge-restarted');
    expect(restarted).toMatchObject({ code: 0, signal: null });
    expect(JSON.parse(restarted.stdout)).toEqual({ finished: 1 });

    const done = await stack.get(`/v1/admin/tenants/${A()}/purge`, platformHeaders('g6-status-2'));
    expect(done.status).toBe(200);
    expect(done.body['lifecycle']).toBe('deleted');
    const purge = done.body['purge'] as Record<string, unknown>;
    expect(purge['phase']).toBe('done');
    expect(purge['finishedAt']).toEqual(expect.any(String));
    receipt = purge['receipt'] as Record<string, unknown>;
    expect(receipt).toMatchObject({
      type: 'agentdb.tenant-deletion-receipt',
      version: 1,
      tenantId: A(),
      kid: 'test-kid',
      alg: 'ML-DSA-65',
      signature: 'test',
      rowCounts: purge['rowCounts'],
      jobCount: purge['jobCount'],
      objectCount: purge['objectCount'],
    });
    // Every tenant row counted before the purge is accounted for in the receipt.
    const rowCounts = receipt['rowCounts'] as Record<string, number>;
    for (const [table, before] of Object.entries(snapshotABeforePurge)) {
      if (table === 'core.tenants' || before.count === 0) continue;
      expect(Number(rowCounts[table]), table).toBe(before.count);
    }
    // A's domain schema went first, in the rows phase, and is counted in the receipt.
    expect(rowCounts[`${domainSchema(A())}.g6_module_rows`]).toBe(1);
    expect(Number(receipt['jobCount'])).toBe(liveJobCount);
    expect(Number(receipt['objectCount'])).toBe(Object.keys(filesABeforePurge).length);
    const tombstone = await sq('SELECT lifecycle FROM core.tenants WHERE tenant_id = $1::uuid', [
      A(),
    ]);
    expect(tombstone.rows).toEqual([{ lifecycle: 'deleted' }]);
    // A rerun has nothing left to do.
    expect(await purgeDeletingTenants(deps)).toBe(0);
  }, 180_000);

  it('7. leaves no row, file or pg-boss job of A and audits tenant.deleted', async () => {
    const after = await snapshot(A());
    for (const [table, state] of Object.entries(after)) {
      expect(state.count, table).toBe(table === 'core.tenants' ? 1 : 0);
    }
    expect(await tenantFiles(A())).toEqual({});
    expect(await domainSchemaState(A())).toEqual({ exists: false, tables: [], rows: 0 });
    // Revision and timestamps remain after the slug and display name are scrubbed.
    const tombstone = await sq(
      'SELECT slug, display_name, lifecycle FROM core.tenants WHERE tenant_id = $1::uuid',
      [A()],
    );
    expect(tombstone.rows).toEqual([
      {
        slug: `deleted-${A().replaceAll('-', '')}`,
        display_name: 'deleted tenant',
        lifecycle: 'deleted',
      },
    ]);
    expect(jobIdsA.length).toBeGreaterThan(0);
    expect(await liveJobs(jobIdsA)).toEqual([]);
    const audit = await sq(
      `SELECT ev.tenant_id, ev.payload, s.stream_id
         FROM core.events ev
         JOIN core.event_stream_entries e ON e.event_id = ev.event_id
         JOIN core.event_streams s ON s.stream_id = e.stream_id
        WHERE s.tenant_id IS NULL AND s.stream_key = 'platform-audit'
          AND ev.type_key = 'tenant.deleted' AND ev.payload ->> 'tenantId' = $1`,
      [A()],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]!['tenant_id']).toBeNull();
    expect(audit.rows[0]!['payload']).toEqual({ tenantId: A(), receipt });
    expect(await verifyStream(String(audit.rows[0]!['stream_id']))).toBeGreaterThanOrEqual(2);
  });

  it('8. leaves tenant B unchanged: rows, files, jobs and event hash chains', async () => {
    expect(await otherTenantRows()).toEqual(otherRows);
    expect(durable(await snapshot(B()))).toEqual(durable(snapshotB));
    expect(await tenantFiles(B())).toEqual(filesB);
    expect(await domainSchemaState(B())).toEqual({
      exists: true,
      tables: ['g6_module_rows', 'invoice_documents', 'invoice_matches', 'invoice_observations'],
      rows: 1,
    });
    expect(await liveJobs(await referencedJobIds(B()))).toEqual(jobsB);
    const lifecycle = await sq('SELECT lifecycle FROM core.tenants WHERE tenant_id = $1::uuid', [
      B(),
    ]);
    expect(lifecycle.rows[0]!['lifecycle']).toBe('active');
    const streams = await sq(
      'SELECT stream_id::text AS id FROM core.event_streams WHERE tenant_id = $1::uuid ORDER BY 1',
      [B()],
    );
    expect(streams.rows.length).toBeGreaterThan(0);
    let verified = 0;
    for (const stream of streams.rows) verified += await verifyStream(String(stream['id']));
    expect(verified).toBeGreaterThan(0);
    // B still works through the API.
    const read = await stack.get(
      `/v1/cases/${ids.caseB}`,
      stack.bev(`g6-bev-after-${randomUUID()}`),
    );
    expect(read.status).toBe(200);
  });
});
