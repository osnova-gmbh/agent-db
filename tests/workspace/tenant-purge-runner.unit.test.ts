import { generateKeyPairSync, type KeyObject } from 'node:crypto';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createReceiptSigner,
  verifyReceipt,
} from '../../packages/database/src/messaging/receipts.ts';
import {
  purgeDeletingTenants,
  TENANT_PURGE_TELEMETRY,
  type TenantPurgeDependencies,
  type TenantPurgePhase,
  type TenantPurgeReceiptSigner,
  type TenantPurgeStep,
} from '../../services/coordinator/src/tenant-purge.ts';
import { loadTenantPurgeSigner } from '../../services/agentdb/src/wiring/coordinator-runtime.ts';

// ML-DSA needs Node.js 24.6 or later (the repository engine); CI runs these on Node 24.
type Pair = { privateKey: KeyObject; publicKey: KeyObject };
const mlDsaPair = (): Pair => generateKeyPairSync('ml-dsa-65' as 'ed25519') as Pair;

const ORDER: readonly TenantPurgePhase[] = ['queue', 'rows', 'objects', 'finishing', 'done'];

interface Command {
  readonly name: string;
  readonly input: Record<string, unknown>;
  readonly fence: string;
}

interface TenantState {
  phase: TenantPurgePhase;
  rows: number;
  objects: number;
  jobInventory?: number;
  objectInventory?: number;
  jobsDeleted: number;
  rowsDeleted: number;
  objectsRecorded: number;
  finishes: number;
  receipt?: Record<string, unknown>;
}

interface FakeOptions {
  readonly tenants?: Record<string, { jobs?: number; rows?: number; objects?: number }>;
  readonly queues?: readonly string[];
  readonly mode?: string;
  readonly claimError?: (tenantId: string) => Error | undefined;
  readonly stuckQueue?: boolean;
}

/** In-memory model of the coordinator purge commands, the job queue and the object store. */
function fakeWorld(options: FakeOptions = {}) {
  const queues = options.queues ?? ['agentdb.actions', 'agentdb.delivery'];
  const tenants = new Map<string, TenantState>();
  const jobs: Array<{ tenantId: string; queueName: string; jobId: string }> = [];
  for (const [tenantId, spec] of Object.entries(
    options.tenants ?? { 't-1': { jobs: 3, rows: 1200, objects: 4 } },
  )) {
    tenants.set(tenantId, {
      phase: 'queue',
      rows: spec.rows ?? 0,
      objects: spec.objects ?? 0,
      jobsDeleted: 0,
      rowsDeleted: 0,
      objectsRecorded: 0,
      finishes: 0,
    });
    for (let i = 0; i < (spec.jobs ?? 0); i++)
      jobs.push({ tenantId, queueName: queues[i % queues.length]!, jobId: `${tenantId}-j${i}` });
  }
  const commands: Command[] = [];
  const deleteJobsCalls: Array<{ queue: string; jobIds: string[] }> = [];
  const telemetry: Array<{ name: string; attributes: Record<string, unknown> }> = [];
  const objectDeletes: Array<{ tenantId: string; deleted: number }> = [];
  const claims: Array<{ tenantId: string; outcome: 'finish' | 'fail' }> = [];
  const claimOf = new Map<string, string>();
  let claimSeq = 0;

  const tenant = (input: Record<string, unknown>): TenantState => {
    const state = tenants.get(String(input['tenantId']));
    if (!state) throw new Error('unknown tenant');
    return state;
  };
  const execute = async (command: Command): Promise<unknown> => {
    commands.push(command);
    const { input } = command;
    switch (command.name) {
      case 'coordinator.recovery.mode':
        return options.mode ?? 'normal';
      case 'coordinator.tenants.purge_pending':
        return [...tenants]
          .filter(([, s]) => s.phase !== 'done')
          .map(([id]) => id)
          .slice(0, Number(input['limit']));
      case 'coordinator.maintenance.claim': {
        const tenantId = String(input['resourceId']);
        const error = options.claimError?.(tenantId);
        if (error) throw error;
        const claimId = `c-${++claimSeq}`;
        claimOf.set(claimId, tenantId);
        return { claimId, generation: 1, token: { claimId } };
      }
      case 'coordinator.maintenance.finish':
      case 'coordinator.maintenance.fail':
        claims.push({
          tenantId: claimOf.get(String(input['claimId']))!,
          outcome: command.name.endsWith('finish') ? 'finish' : 'fail',
        });
        return null;
      case 'coordinator.tenants.purge_status':
        return { lifecycle: 'deleting', purge: { phase: tenant(input).phase } };
      case 'coordinator.tenants.purge_job_batch': {
        const id = String(input['tenantId']);
        return jobs
          .filter((job) => job.tenantId === id)
          .slice(0, Number(input['limit']))
          .map(({ queueName, jobId }) => ({ queueName, jobId }));
      }
      case 'coordinator.tenants.purge_inventory': {
        const state = tenant(input);
        if (input['objects'] === undefined)
          state.jobInventory ??= jobs.filter((job) => job.tenantId === input['tenantId']).length;
        else state.objectInventory ??= Number(input['objects']);
        return null;
      }
      case 'coordinator.tenants.purge_advance': {
        const state = tenant(input);
        const to = input['phase'] as TenantPurgePhase;
        if (ORDER.indexOf(to) !== ORDER.indexOf(state.phase) + 1)
          throw new Error(`illegal advance ${state.phase} -> ${to}`);
        state.phase = to;
        if (to === 'rows') state.jobsDeleted = state.jobInventory!;
        if (to === 'finishing') state.objectsRecorded = state.objectInventory!;
        return {
          count:
            to === 'rows'
              ? state.jobsDeleted
              : to === 'objects'
                ? state.rowsDeleted
                : state.objectsRecorded,
        };
      }
      case 'coordinator.tenants.purge_rows': {
        const state = tenant(input);
        if (state.phase !== 'rows') throw new Error('rows outside rows phase');
        const n = Math.min(Number(input['limit']), state.rows);
        state.rows -= n;
        state.rowsDeleted += n;
        const memories = Math.ceil(n / 2);
        return { deleted: { memories, events: n - memories }, remaining: state.rows > 0 };
      }
      case 'coordinator.tenants.purge_receipt_fields': {
        const state = tenant(input);
        return {
          version: 1,
          purpose: 'tenant.purge',
          tenant_id: input['tenantId'],
          jobs_deleted: state.jobsDeleted,
          rows_deleted: state.rowsDeleted,
          objects_deleted: state.objectsRecorded,
        };
      }
      case 'coordinator.tenants.purge_finish': {
        const state = tenant(input);
        if (state.phase !== 'finishing') throw new Error('finish outside finishing');
        state.phase = 'done';
        state.finishes += 1;
        state.receipt = input['receipt'] as Record<string, unknown>;
        return null;
      }
      default:
        throw new Error(`unexpected command ${command.name}`);
    }
  };

  const deps = (extra: Partial<TenantPurgeDependencies> = {}): TenantPurgeDependencies => ({
    instanceId: 'coord-1',
    commands: { capability: 'coordinator-command', execute },
    artifacts: {
      countTenantPrefix: async (tenantId) => tenants.get(tenantId)!.objects,
      async deleteTenantPrefix(tenantId) {
        const state = tenants.get(tenantId)!;
        const deleted = state.objects;
        state.objects = 0;
        objectDeletes.push({ tenantId, deleted });
        return { deleted };
      },
    },
    telemetry: {
      capability: 'redacted-telemetry',
      record(name, attributes) {
        telemetry.push({ name, attributes: { ...attributes } });
      },
    },
    jobs: {
      async deleteJobs(queue, jobIds) {
        deleteJobsCalls.push({ queue, jobIds: [...jobIds] });
        if (options.stuckQueue) return 0;
        let removed = 0;
        for (const jobId of jobIds) {
          const index = jobs.findIndex((j) => j.queueName === queue && j.jobId === jobId);
          if (index >= 0) {
            jobs.splice(index, 1);
            removed += 1;
          }
        }
        return removed;
      },
    },
    signer: fakeSigner,
    ...extra,
  });

  return {
    deps,
    tenants,
    jobs,
    commands,
    deleteJobsCalls,
    telemetry,
    objectDeletes,
    claims,
    names: () => commands.map((c) => c.name),
  };
}

const fakeSigner: TenantPurgeReceiptSigner = {
  kid: 'fake',
  sign: (fields) => ({ ...fields, kid: 'fake', alg: 'ML-DSA-65', signature: 'sig' }),
};

describe('tenant purge runner phases', () => {
  it('drives queue → rows → objects → finishing → done with grouped job deletes', async () => {
    const world = fakeWorld({ tenants: { 't-1': { jobs: 150, rows: 1200, objects: 4 } } });
    const steps: TenantPurgeStep[] = [];
    await expect(
      purgeDeletingTenants(world.deps(), { onStep: (step) => void steps.push(step) }),
    ).resolves.toBe(1);

    const state = world.tenants.get('t-1')!;
    expect(state).toMatchObject({
      phase: 'done',
      jobsDeleted: 150,
      rowsDeleted: 1200,
      objectsRecorded: 4,
      finishes: 1,
    });
    expect(world.jobs).toHaveLength(0);
    expect(world.commands.every((c) => c.fence === 'tenant-purge')).toBe(true);

    // Two job batches (100 + 50), each split into one deleteJobs call per queue.
    expect(world.deleteJobsCalls.map((c) => [c.queue, c.jobIds.length])).toEqual([
      ['agentdb.actions', 50],
      ['agentdb.delivery', 50],
      ['agentdb.actions', 25],
      ['agentdb.delivery', 25],
    ]);
    for (const call of world.deleteJobsCalls)
      expect(
        call.jobIds.every(
          (id) => Number(id.split('-j')[1]) % 2 === (call.queue === 'agentdb.actions' ? 0 : 1),
        ),
      ).toBe(true);

    const advances = world.commands
      .filter((c) => c.name === 'coordinator.tenants.purge_advance')
      .map((c) => c.input['phase']);
    expect(advances).toEqual(['rows', 'objects', 'finishing']);
    expect(world.commands.filter((c) => c.name === 'coordinator.tenants.purge_rows')).toHaveLength(
      3,
    );
    expect(world.names().filter((n) => n === 'coordinator.tenants.purge_inventory')).toHaveLength(
      2,
    );

    // Phase order of committed steps is monotone.
    const order = steps.map((s) => ORDER.indexOf(s.phase));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(steps.map((s) => `${s.phase}:${s.step}`)).toEqual([
      'queue:jobs',
      'queue:jobs',
      'queue:advance',
      'rows:rows',
      'rows:rows',
      'rows:rows',
      'rows:advance',
      'objects:objects',
      'objects:advance',
      'finishing:finish',
    ]);

    expect(
      world.telemetry
        .filter((t) => t.name === TENANT_PURGE_TELEMETRY.phaseCompleted)
        .map((t) => t.attributes),
    ).toEqual([
      { phase: 'queue', count: 150 },
      { phase: 'rows', count: 1200 },
      { phase: 'objects', count: 4 },
      { phase: 'finishing', count: 1 },
    ]);
    expect(state.receipt).toMatchObject({
      tenant_id: 't-1',
      jobs_deleted: 150,
      rows_deleted: 1200,
      objects_deleted: 4,
      signature: 'sig',
    });
    expect(world.claims).toEqual([{ tenantId: 't-1', outcome: 'finish' }]);
  });

  it.each([
    ['queue', 'jobs'],
    ['queue', 'advance'],
    ['rows', 'rows'],
    ['rows', 'advance'],
    ['objects', 'objects'],
    ['objects', 'advance'],
    ['finishing', 'finish'],
  ] as const)('resumes after a crash at %s:%s with exactly-once effects', async (phase, step) => {
    const world = fakeWorld({ tenants: { 't-1': { jobs: 3, rows: 1200, objects: 4 } } });
    let thrown = false;
    const onStep = (s: TenantPurgeStep) => {
      if (!thrown && s.phase === phase && s.step === step) {
        thrown = true;
        throw new Error('simulated crash');
      }
    };
    await expect(purgeDeletingTenants(world.deps(), { onStep })).rejects.toThrow('simulated crash');
    expect(world.claims).toEqual([{ tenantId: 't-1', outcome: 'fail' }]);
    expect(world.telemetry.at(-1)).toEqual({
      name: TENANT_PURGE_TELEMETRY.failed,
      attributes: {
        phase: step === 'advance' || step === 'finish' ? ORDER[ORDER.indexOf(phase) + 1] : phase,
      },
    });

    const second = await purgeDeletingTenants(world.deps());
    // A crash after the finish commit leaves nothing pending for the second run.
    expect(second).toBe(phase === 'finishing' ? 0 : 1);
    const state = world.tenants.get('t-1')!;
    expect(state).toMatchObject({
      phase: 'done',
      jobsDeleted: 3,
      rowsDeleted: 1200,
      objectsRecorded: 4,
      finishes: 1,
    });
    expect(world.jobs).toHaveLength(0);
    expect(
      world.telemetry
        .filter((t) => t.name === TENANT_PURGE_TELEMETRY.phaseCompleted)
        .map((t) => t.attributes),
    ).toEqual([
      { phase: 'queue', count: 3 },
      { phase: 'rows', count: 1200 },
      { phase: 'objects', count: 4 },
      { phase: 'finishing', count: 1 },
    ]);
    // An objects rerun deletes nothing more.
    expect(world.objectDeletes.reduce((n, d) => n + d.deleted, 0)).toBe(4);
    if (phase === 'objects' && step === 'objects')
      expect(world.objectDeletes.map((d) => d.deleted)).toEqual([4, 0]);
    expect(world.names().filter((n) => n === 'coordinator.tenants.purge_finish')).toHaveLength(1);
  });

  it('stops in finishing without a signer and never calls finish', async () => {
    const world = fakeWorld();
    await expect(purgeDeletingTenants(world.deps({ signer: undefined }))).resolves.toBe(0);
    const state = world.tenants.get('t-1')!;
    expect(state.phase).toBe('finishing');
    expect(state.objectsRecorded).toBe(4);
    expect(world.names()).not.toContain('coordinator.tenants.purge_finish');
    expect(world.names()).not.toContain('coordinator.tenants.purge_receipt_fields');
    expect(world.telemetry.at(-1)).toEqual({
      name: TENANT_PURGE_TELEMETRY.receiptSignerMissing,
      attributes: { phase: 'finishing' },
    });
    expect(world.claims).toEqual([{ tenantId: 't-1', outcome: 'finish' }]);

    // A later run with a signer completes from finishing alone.
    world.commands.length = 0;
    await expect(purgeDeletingTenants(world.deps())).resolves.toBe(1);
    expect(world.names()).not.toContain('coordinator.tenants.purge_job_batch');
    expect(world.names()).not.toContain('coordinator.tenants.purge_rows');
    expect(world.objectDeletes).toHaveLength(1);
    expect(state.finishes).toBe(1);
  });

  it('refuses deletion when the backend cannot count tenant objects', async () => {
    const world = fakeWorld();
    const { deleteTenantPrefix } = world.deps().artifacts;
    await expect(
      purgeDeletingTenants(world.deps({ artifacts: { deleteTenantPrefix } })),
    ).rejects.toThrow('tenant_purge_inventory_missing');
    expect(world.objectDeletes).toHaveLength(0);
    expect(world.tenants.get('t-1')).toMatchObject({ phase: 'objects', objects: 4 });
    expect(world.names()).not.toContain('coordinator.tenants.purge_receipt_fields');
  });

  it('withholds the receipt until a partially deleted prefix is empty', async () => {
    const world = fakeWorld();
    const state = world.tenants.get('t-1')!;
    const deps = world.deps();
    await expect(
      purgeDeletingTenants({
        ...deps,
        artifacts: {
          ...deps.artifacts,
          async deleteTenantPrefix() {
            state.objects -= 1;
            return { deleted: 1 };
          },
        },
      }),
    ).rejects.toThrow('tenant_purge_objects_remaining');
    expect(state).toMatchObject({ phase: 'objects', objects: 3, finishes: 0 });
    expect(world.names()).not.toContain('coordinator.tenants.purge_receipt_fields');
    await expect(purgeDeletingTenants(deps)).resolves.toBe(1);
    expect(state.receipt).toMatchObject({ objects_deleted: 4 });
  });

  it('does nothing under recovery freeze', async () => {
    const world = fakeWorld({ mode: 'freeze' });
    await expect(purgeDeletingTenants(world.deps())).resolves.toBe(0);
    expect(world.names()).toEqual(['coordinator.recovery.mode']);
    expect(world.deleteJobsCalls).toHaveLength(0);
    expect(world.objectDeletes).toHaveLength(0);
    expect(world.telemetry).toHaveLength(0);
  });

  it('skips a tenant on claim conflict and rethrows other claim errors after the rest', async () => {
    const tenants = { 't-a': { rows: 1 }, 't-b': { rows: 1 }, 't-c': { rows: 1 } };
    const conflict = Object.assign(new Error('claim held'), { code: 'maintenance_claim_conflict' });
    const world = fakeWorld({
      tenants,
      claimError: (id) => (id === 't-a' ? conflict : undefined),
    });
    await expect(purgeDeletingTenants(world.deps())).resolves.toBe(2);
    expect(world.tenants.get('t-a')!.phase).toBe('queue');
    expect(world.names()).toContain('coordinator.maintenance.claim');

    const boom = new Error('db down');
    const other = fakeWorld({
      tenants,
      claimError: (id) => (id === 't-a' ? boom : undefined),
    });
    await expect(purgeDeletingTenants(other.deps())).rejects.toBe(boom);
    expect(other.tenants.get('t-a')!.phase).toBe('queue');
    expect(other.tenants.get('t-b')!.phase).toBe('done');
    expect(other.tenants.get('t-c')!.phase).toBe('done');
    // A failed claim was never granted, so nothing is finished or failed for t-a.
    expect(other.claims.map((c) => c.tenantId)).toEqual(['t-b', 't-c']);
  });

  it('fails a tenant whose queue never drains', async () => {
    const world = fakeWorld({ tenants: { 't-1': { jobs: 2 } }, stuckQueue: true });
    await expect(purgeDeletingTenants(world.deps())).rejects.toThrow('tenant_purge_queue_stalled');
    expect(world.names().filter((n) => n === 'coordinator.tenants.purge_job_batch')).toHaveLength(
      2,
    );
    expect(world.tenants.get('t-1')!.phase).toBe('queue');
    expect(world.claims).toEqual([{ tenantId: 't-1', outcome: 'fail' }]);
    expect(world.telemetry.at(-1)).toEqual({
      name: TENANT_PURGE_TELEMETRY.failed,
      attributes: { phase: 'queue' },
    });
  });

  it('records telemetry with counts and phases only, never tenant ids', async () => {
    const tenantIds = ['tenant-secret-a', 'tenant-secret-b'];
    const world = fakeWorld({
      tenants: Object.fromEntries(tenantIds.map((id) => [id, { jobs: 2, rows: 3, objects: 1 }])),
    });
    await purgeDeletingTenants(world.deps());
    await purgeDeletingTenants(world.deps({ signer: undefined }));
    const failing = fakeWorld({ tenants: { 'tenant-secret-c': { jobs: 1 } }, stuckQueue: true });
    await purgeDeletingTenants(failing.deps()).catch(() => undefined);
    const events = [...world.telemetry, ...failing.telemetry];
    expect(events.length).toBeGreaterThan(0);
    for (const { attributes } of events) {
      expect(Object.keys(attributes).every((k) => k === 'phase' || k === 'count')).toBe(true);
      expect(JSON.stringify(attributes)).not.toMatch(/tenant-secret/);
    }
  });
});

describe('tenant purge receipts (ML-DSA-65)', () => {
  it('signs the original inventory after crashes inside job and object deletion', async () => {
    const world = fakeWorld({ tenants: { 't-1': { jobs: 3, rows: 1200, objects: 4 } } });
    const { privateKey, publicKey } = mlDsaPair();
    const deps = world.deps({ signer: createReceiptSigner({ kid: 'resume', privateKey }) });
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
    await expect(purgeDeletingTenants(deps)).resolves.toBe(1);
    expect(
      verifyReceipt(world.tenants.get('t-1')!.receipt!, new Map([['resume', publicKey]])),
    ).toMatchObject({ jobs_deleted: 3, rows_deleted: 1200, objects_deleted: 4 });
  });
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });
  const fields = {
    version: 1,
    purpose: 'tenant.purge',
    tenant_id: 't-1',
    jobs_deleted: 3,
    rows_deleted: 1200,
    objects_deleted: 4,
  };

  it('signs receipt fields that verify and fail when a count is tampered', () => {
    const { privateKey, publicKey } = mlDsaPair();
    const receipt = createReceiptSigner({ kid: 'purge-1', privateKey }).sign(fields);
    const keys = new Map([['purge-1', publicKey]]);
    expect(verifyReceipt(receipt, keys)).toBe(receipt);
    expect(() => verifyReceipt({ ...receipt, rows_deleted: 1199 }, keys)).toThrow(
      'receipt_signature_invalid',
    );
  });

  it('runner stores a receipt signed over the recorded counts', async () => {
    const { privateKey, publicKey } = mlDsaPair();
    const world = fakeWorld();
    const signer = createReceiptSigner({ kid: 'purge-1', privateKey });
    await expect(purgeDeletingTenants(world.deps({ signer }))).resolves.toBe(1);
    const receipt = world.tenants.get('t-1')!.receipt!;
    const keys = new Map([['purge-1', publicKey]]);
    expect(verifyReceipt(receipt, keys)).toMatchObject({ ...fields, kid: 'purge-1' });
    expect(() => verifyReceipt({ ...receipt, objects_deleted: 5 }, keys)).toThrow(
      'receipt_signature_invalid',
    );
  });

  it('loads the signer from a kid and a 0600 PEM key file', async () => {
    const { privateKey, publicKey } = mlDsaPair();
    const dir = await mkdtemp(join(tmpdir(), 'tenant-purge-key-'));
    dirs.push(dir);
    const keyFile = join(dir, 'receipt.pem');
    await writeFile(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    const signer = await loadTenantPurgeSigner({
      AGENTDB_TENANT_PURGE_RECEIPT_KID: 'purge-2',
      AGENTDB_TENANT_PURGE_RECEIPT_KEY_FILE: keyFile,
    });
    expect(signer?.kid).toBe('purge-2');
    const receipt = signer!.sign(fields);
    expect(verifyReceipt(receipt, new Map([['purge-2', publicKey]]))).toBe(receipt);
  });

  it('refuses a key file that group or others can read (POSIX modes)', async () => {
    const { privateKey } = mlDsaPair();
    const dir = await mkdtemp(join(tmpdir(), 'tenant-purge-key-'));
    dirs.push(dir);
    const keyFile = join(dir, 'receipt.pem');
    await writeFile(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }));
    await chmod(keyFile, 0o644);
    const load = loadTenantPurgeSigner({
      AGENTDB_TENANT_PURGE_RECEIPT_KID: 'purge-3',
      AGENTDB_TENANT_PURGE_RECEIPT_KEY_FILE: keyFile,
    });
    // Windows has no group/other mode bits; the file's ACL governs access there.
    if (process.platform === 'win32') await expect(load).resolves.toBeDefined();
    else await expect(load).rejects.toThrow(/must not be readable by group or others/);
  });

  it('loads no signer when neither variable is set', async () => {
    await expect(loadTenantPurgeSigner({})).resolves.toBeUndefined();
    await expect(
      loadTenantPurgeSigner({
        AGENTDB_TENANT_PURGE_RECEIPT_KID: '',
        AGENTDB_TENANT_PURGE_RECEIPT_KEY_FILE: '',
      }),
    ).resolves.toBeUndefined();
  });

  it('rejects only one of the two variables', async () => {
    const message = /must be set together/;
    await expect(
      loadTenantPurgeSigner({ AGENTDB_TENANT_PURGE_RECEIPT_KID: 'purge-2' }),
    ).rejects.toThrow(message);
    await expect(
      loadTenantPurgeSigner({ AGENTDB_TENANT_PURGE_RECEIPT_KEY_FILE: '/nonexistent/key.pem' }),
    ).rejects.toThrow(message);
  });
});
