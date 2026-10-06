import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyModule, initializeApplication } from '../../packages/deployment/src/index.ts';
import {
  generateModuleContractBundle,
  manifestDigest,
  parseModuleManifest,
  assertValue,
} from '../../packages/module-kit/src/index.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';
import {
  freeResourcePort,
  projectedResourceListSchema,
  resourceManifest,
  resourceSql,
} from './resource-abi-fixture.helpers.ts';

const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
const manifest = resourceManifest(suffix, true);
const route = `/v1/data/${manifest.resources[0]!.key}`;
let stack: QueryWaitStack;
let directory: string;
let objectId: string;
type GeneratedTransport = {
  invoke: (request: Record<string, unknown>) => Promise<Record<string, unknown>>;
};
let generated: {
  invoke: (
    transport: GeneratedTransport,
    key: string,
    input: Record<string, unknown>,
  ) => Promise<Record<string, unknown>>;
};

function clientTransport(key: string): GeneratedTransport {
  return {
    invoke: async (request) => {
      const input = { ...(request['input'] as Record<string, unknown>) };
      const operation = String(request['exportKey']).slice('records.'.length);
      let response: { status: number; body: Record<string, unknown> };
      if (operation === 'get') {
        response = await stack.get(`${route}/${String(input['objectId'])}`, stack.ada(key));
      } else if (operation === 'list') {
        const parameters = new URLSearchParams(
          Object.entries(input).map(([name, value]): [string, string] => [
            name,
            typeof value === 'object' ? JSON.stringify(value) : String(value),
          ]),
        );
        response = await stack.get(`${route}?${parameters}`, stack.ada(key));
      } else {
        const path =
          operation === 'create'
            ? route
            : `${route}/${String(input['objectId'])}/actions/${operation}`;
        delete input['objectId'];
        response = await stack.post(path, input, stack.ada(key));
      }
      if (response.status >= 400) throw new Error(JSON.stringify(response.body));
      return response.body;
    },
  };
}

describe('independent package resource ABI over real HTTP and PostgreSQL', () => {
  beforeAll(async () => {
    const port = await freeResourcePort();
    let adminPort = await freeResourcePort();
    while (adminPort === port) adminPort = await freeResourcePort();
    stack = await startQueryWaitStack({ project: `resource-abi-${suffix}`, port, adminPort });
    directory = await mkdtemp(join(tmpdir(), 'agentdb-resource-abi-'));
    await mkdir(join(directory, 'migrations'));
    const sql = resourceSql(manifest);
    await writeFile(join(directory, 'migrations/000001__records.sql'), sql);
    manifest.migrations = [
      {
        id: '000001__records',
        path: 'migrations/000001__records.sql',
        sha256: createHash('sha256').update(sql).digest('hex'),
      },
    ];
    parseModuleManifest(manifest);
    await writeFile(join(directory, 'manifest.json'), JSON.stringify(manifest));
    const digest = manifestDigest(manifest);
    const bundle = generateModuleContractBundle(manifest, digest);
    const generatedPath = join(directory, 'client.mjs');
    await writeFile(
      generatedPath,
      ts.transpileModule(bundle.typescript, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
      }).outputText,
    );
    generated = (await import(pathToFileURL(generatedPath).href)) as typeof generated;
    const config = { ...stack.apiConnection, user: 'agentdb_migrator' };
    for (const [tenantId, operatorPrincipalId] of [
      [stack.ids['tenantA']!, stack.ids['ada']!],
      [stack.ids['tenantB']!, stack.ids['bev']!],
    ]) {
      await initializeApplication(config, {
        applicationKey: `test.abi-${tenantId}`,
        mode: 'attach',
        tenantId,
        operatorPrincipalId,
      });
      await applyModule(
        config,
        { tenantId, bundlePath: directory, approvedArtifactSha256: digest },
        [{ moduleKey: manifest.moduleKey, artifactSha256: digest }],
      );
    }
  }, 180000);
  afterAll(async () => {
    await stack?.stop();
    if (directory) await rm(directory, { recursive: true, force: true });
  }, 120000);

  it('creates stable objects, replays their receipt, gets them and performs an action', async () => {
    const headers = stack.ada(`abi-create-${suffix}`);
    const created = await stack.post(route, { label: 'alpha' }, headers);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(
      await generated.invoke(clientTransport(`abi-create-${suffix}`), 'records.create', {
        label: 'alpha',
      }),
    ).toEqual(created.body);
    objectId = String(created.body['objectId']);
    expect(objectId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await stack.post(route, { label: 'alpha' }, headers)).toEqual(created);
    const got = await stack.get(`${route}/${objectId}`, stack.ada(`abi-get-${suffix}`));
    expect(got).toEqual({ status: 200, body: { objectId, label: 'alpha', state: 'draft' } });
    expect(
      await generated.invoke(clientTransport(`abi-generated-get-${suffix}`), 'records.get', {
        objectId,
      }),
    ).toEqual(got.body);
    const finished = await generated.invoke(
      clientTransport(`abi-finish-${suffix}`),
      'records.finish',
      { objectId, state: 'done' },
    );
    expect(finished).toEqual({ objectId, label: 'alpha', state: 'done' });
    const receipts = await stack.ownerQuery(
      'SELECT count(*)::int AS total FROM core.module_command_invocations WHERE tenant_id=$1 AND module_key=$2',
      [stack.ids['tenantA'], manifest.moduleKey],
    );
    expect(receipts.rows).toEqual([{ total: 2 }]);
  });

  it('honors page bounds, cursor, registered filters, sort and field projection', async () => {
    for (const label of ['beta', 'gamma', 'delta']) {
      const created = await stack.post(
        route,
        { label },
        stack.ada(`abi-create-${label}-${suffix}`),
      );
      expect(created.status).toBe(201);
    }
    const first = await stack.get(`${route}?limit=2`, stack.ada(`abi-first-${suffix}`));
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect((first.body['items'] as { label: string }[]).map((item) => item.label)).toEqual([
      'alpha',
      'beta',
    ]);
    expect(first.body['hasMore']).toBe(true);
    expect(first.body['nextAfter']).toBe('beta');
    const next = await stack.get(`${route}?limit=2&after=beta`, stack.ada(`abi-next-${suffix}`));
    expect((next.body['items'] as { label: string }[]).map((item) => item.label)).toEqual([
      'delta',
      'gamma',
    ]);
    expect(next.body['hasMore']).toBe(false);
    expect(
      await generated.invoke(clientTransport(`abi-generated-list-${suffix}`), 'records.list', {
        limit: 2,
        after: 'beta',
      }),
    ).toEqual(next.body);
    const parameters = new URLSearchParams({
      filters: JSON.stringify({ state: { eq: 'draft' } }),
      sort: JSON.stringify({ field: 'label', direction: 'desc' }),
      select: JSON.stringify(['label']),
      limit: '3',
    });
    const projected = await stack.get(
      `${route}?${parameters}`,
      stack.ada(`abi-projection-${suffix}`),
    );
    expect(projected).toEqual({
      status: 200,
      body: {
        items: [{ label: 'gamma' }, { label: 'delta' }, { label: 'beta' }],
        hasMore: false,
        nextAfter: null,
      },
    });
    const descending = new URLSearchParams({
      sort: JSON.stringify({ field: 'label', direction: 'desc' }),
      limit: '2',
      after: '',
    });
    const descendingFirst = await stack.get(
      `${route}?${descending}`,
      stack.ada(`abi-desc-first-${suffix}`),
    );
    expect(descendingFirst.status).toBe(200);
    expect(
      (descendingFirst.body['items'] as { label: string }[]).map((item) => item.label),
    ).toEqual(['gamma', 'delta']);
    expect(descendingFirst.body['hasMore']).toBe(true);
    expect(descendingFirst.body['nextAfter']).toBe('delta');
    descending.set('after', String(descendingFirst.body['nextAfter']));
    const descendingNext = await stack.get(
      `${route}?${descending}`,
      stack.ada(`abi-desc-next-${suffix}`),
    );
    expect(descendingNext.status).toBe(200);
    expect((descendingNext.body['items'] as { label: string }[]).map((item) => item.label)).toEqual(
      ['beta', 'alpha'],
    );
    expect(descendingNext.body['hasMore']).toBe(false);
    expect(descendingNext.body['nextAfter']).toBeNull();
  });

  it('projects an omitted optional field as an empty object matching the generated contract', async () => {
    const created = await stack.post(
      route,
      { label: 'omitted' },
      stack.ada(`abi-optional-${suffix}`),
    );
    expect(created.status).toBe(201);
    const full = await stack.get(
      `${route}?limit=1&after=gamma`,
      stack.ada(`abi-full-optional-${suffix}`),
    );
    expect(full).toEqual({
      status: 200,
      body: {
        items: [{ objectId: created.body['objectId'], label: 'omitted' }],
        hasMore: false,
        nextAfter: null,
      },
    });
    const list = manifest.exports.find((entry) => entry.key === 'records.list')!;
    assertValue(list.outputSchema, full.body);
    const parameters = new URLSearchParams({
      limit: '1',
      after: 'gamma',
      select: JSON.stringify(['state']),
    });
    const projected = await stack.get(
      `${route}?${parameters}`,
      stack.ada(`abi-missing-select-${suffix}`),
    );
    expect(projected).toEqual({
      status: 200,
      body: { items: [{}], hasMore: false, nextAfter: null },
    });
    assertValue(projectedResourceListSchema(manifest), projected.body);
  });

  it('rejects invalid bounds, unregistered fields, identity spoofing and foreign objects', async () => {
    const invalid = [
      new URLSearchParams({ limit: '4' }),
      new URLSearchParams({ limit: '0' }),
      new URLSearchParams({ select: JSON.stringify(['unknown']) }),
      new URLSearchParams({ filters: JSON.stringify({ label: { eq: 'alpha' } }) }),
      new URLSearchParams({ sort: JSON.stringify({ field: 'state', direction: 'asc' }) }),
    ];
    for (const parameters of invalid) {
      const response = await stack.get(
        `${route}?${parameters}`,
        stack.ada(`abi-invalid-${randomUUID()}`),
      );
      expect(response.status).toBe(400);
      expect(response.body['code']).toBe('validation_failed');
    }
    const spoofed = await stack.post(
      `${route}/${objectId}/actions/finish`,
      { objectId: randomUUID(), state: 'done' },
      stack.ada(`abi-spoof-${suffix}`),
    );
    expect(spoofed.status).toBe(400);
    const denied = await stack.get(`${route}/${objectId}`, stack.bev(`abi-foreign-${suffix}`));
    expect(denied.status).toBe(404);
    const tenantB = await stack.get(route, stack.bev(`abi-tenant-b-${suffix}`));
    expect(tenantB.body['items']).toEqual([]);
  });
});
