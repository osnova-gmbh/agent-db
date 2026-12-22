import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  generateModuleContractBundle,
  manifestDigest,
  type AssertionSchema,
  type ModuleExport,
  type ModuleManifest,
} from '../../packages/module-kit/src/index.js';

export const resourceObject = (
  properties: Record<string, AssertionSchema>,
  required: string[] = Object.keys(properties),
): AssertionSchema => ({ type: 'object', properties, required, additionalProperties: false });

// Dynamic fixture ports come from 55700-55779: inside the 55432-55799 block that CI
// removes from ephemeral allocation (ci.yml database-integration) and clear of every
// statically assigned fixture port. An ephemeral port from listen(0) is released
// before Docker or the fixture API binds it, so a parallel file's client socket
// could take it in between (EADDRINUSE). Cross-process lock files keep parallel
// fixture workers from handing out the same reserved port.
export const DYNAMIC_FIXTURE_PORTS = { first: 55700, last: 55779 } as const;
const portLockDir = join(tmpdir(), 'agentdb-fixture-ports');
const heldPortLocks = new Set<string>();
let releaseOnExit = false;

function lockHolderAlive(lock: string): boolean {
  let pid: number;
  try {
    pid = Number(readFileSync(lock, 'utf8'));
  } catch {
    return true; // Being written or just released: treat as held and move on.
  }
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function claimPortLock(port: number): boolean {
  const lock = join(portLockDir, `${port}.lock`);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(lock, String(process.pid), { flag: 'wx' });
      heldPortLocks.add(lock);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (lockHolderAlive(lock)) return false;
      rmSync(lock, { force: true }); // Left behind by a process that no longer exists.
    }
  }
  return false;
}

async function bindable(port: number): Promise<boolean> {
  const server = createServer();
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
    return true;
  } catch {
    return false;
  } finally {
    if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

export async function freeResourcePort(): Promise<number> {
  mkdirSync(portLockDir, { recursive: true });
  if (!releaseOnExit) {
    releaseOnExit = true;
    process.once('exit', () => {
      for (const lock of heldPortLocks) rmSync(lock, { force: true });
    });
  }
  const { first, last } = DYNAMIC_FIXTURE_PORTS;
  const size = last - first + 1;
  const start = process.pid % size;
  for (let offset = 0; offset < size; offset++) {
    const port = first + ((start + offset) % size);
    if (!claimPortLock(port)) continue;
    if (await bindable(port)) return port;
  }
  throw new Error(`No free fixture port in ${first}-${last}`);
}

export function projectedResourceListSchema(manifest: ModuleManifest): AssertionSchema {
  const spec = generateModuleContractBundle(manifest, manifestDigest(manifest)).openapi as {
    paths: Record<
      string,
      {
        get: {
          responses: { '200': { content: { 'application/json': { schema: AssertionSchema } } } };
        };
      }
    >;
  };
  return spec.paths[`/v1/data/${manifest.resources[0]!.key}`]!.get.responses['200'].content[
    'application/json'
  ].schema;
}

export function resourceManifest(suffix = 'fixture', optionalState = false): ModuleManifest {
  const objectId: AssertionSchema = { type: 'string', minLength: 36, maxLength: 36 };
  const label: AssertionSchema = { type: 'string', minLength: 1, maxLength: 64 };
  const state: AssertionSchema = { type: 'string', maxLength: 5, enum: ['draft', 'done'] };
  const fields = { objectId, label, state };
  const item = resourceObject(fields);
  const listItem = optionalState ? resourceObject(fields, ['objectId', 'label']) : item;
  const entry = (
    operation: string,
    kind: 'command' | 'query',
    inputSchema: AssertionSchema,
    outputSchema: AssertionSchema,
  ): ModuleExport => ({
    key: `records.${operation}`,
    kind,
    version: '1.0.0',
    contractId: `records.${operation}.v1`,
    inputSchema,
    outputSchema,
    functionName: `abi_${operation}_${suffix}`,
    callerKinds: ['tenant_client'],
    capability: `abi.access-${suffix}`,
    policyScope: 'tenant_module',
    requiredPolicies: [],
  });
  return {
    formatVersion: 1,
    moduleKey: `test.abi-${suffix}`,
    version: '1.0.0',
    platform: { minSchema: 179, maxSchema: 999999 },
    upgradeFrom: [],
    retention: 'preserve',
    migrations: [],
    files: [],
    exports: [
      entry('create', 'command', resourceObject({ label }), item),
      entry('get', 'query', resourceObject({ objectId }), item),
      entry('finish', 'command', resourceObject({ objectId, state }), item),
      entry(
        'list',
        'query',
        resourceObject(
          {
            limit: { type: 'integer', minimum: 1, maximum: 3 },
            after: { type: 'string', maxLength: 64 },
            filters: resourceObject({ state: resourceObject({ eq: state }) }, []),
            sort: resourceObject({
              field: { type: 'string', maxLength: 5, enum: ['label'] },
              direction: { type: 'string', maxLength: 4, enum: ['asc', 'desc'] },
            }),
          },
          [],
        ),
        resourceObject({
          items: { type: 'array', items: listItem, maxItems: 3 },
          hasMore: { type: 'boolean' },
          nextAfter: { type: ['string', 'null'], maxLength: 64 },
        }),
      ),
    ],
    resources: [
      {
        key: `abi-records-${suffix}`,
        objectType: `abi_record_${suffix}`,
        objectTypeVersion: 1,
        create: 'records.create',
        get: 'records.get',
        list: 'records.list',
        actions: { finish: 'records.finish' },
        fields,
        filters: ['state'],
        sorts: ['label'],
        maxPageSize: 3,
      },
    ],
    policies: [],
    evidence: [],
  };
}

export function resourceSql(manifest: ModuleManifest): string {
  const suffix = manifest.moduleKey.slice('test.abi-'.length);
  const table = `abi_records_${suffix}`;
  const optionalState = !manifest.exports
    .find((entry) => entry.key === 'records.list')!
    .outputSchema.properties!['items']!.items!.required?.includes('state');
  const context = `PERFORM core.require_module_context(ctx,'${manifest.moduleKey}','abi.access-${suffix}',ARRAY['tenant_client']);`;
  const read = `SELECT jsonb_build_object('objectId',object_id,'label',label,'state',state) INTO result FROM {{tenantSchema}}.${table} WHERE tenant_id=(ctx->>'tenantId')::uuid AND object_id=(p->>'objectId')::uuid;`;
  const body = (operation: string, content: string): string => `
CREATE FUNCTION {{tenantSchema}}.abi_${operation}_${suffix}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; id uuid; page jsonb; more boolean; cursor text;
BEGIN ${context} ${content} RETURN result; END $$;
ALTER FUNCTION {{tenantSchema}}.abi_${operation}_${suffix}(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION {{tenantSchema}}.abi_${operation}_${suffix}(jsonb,jsonb) FROM PUBLIC;`;
  return `
CREATE TABLE {{tenantSchema}}.${table}(tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),object_id uuid NOT NULL,label text NOT NULL,state text NOT NULL,PRIMARY KEY(tenant_id,object_id));
ALTER TABLE {{tenantSchema}}.${table} OWNER TO agentdb_owner;
ALTER TABLE {{tenantSchema}}.${table} ENABLE ROW LEVEL SECURITY;
ALTER TABLE {{tenantSchema}}.${table} FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON {{tenantSchema}}.${table} USING(tenant_id=core.current_tenant_id()) WITH CHECK(tenant_id=core.current_tenant_id());
REVOKE ALL ON {{tenantSchema}}.${table} FROM PUBLIC,agentdb_api,agentdb_coordinator;
${body('create', `id:=core.module_object_create(ctx,'${manifest.resources[0]!.objectType}',1,p->>'label'); INSERT INTO {{tenantSchema}}.${table} VALUES((ctx->>'tenantId')::uuid,id,p->>'label','draft'); result:=jsonb_build_object('objectId',id,'label',p->>'label','state','draft');`)}
${body('get', read)}
${body('finish', `UPDATE {{tenantSchema}}.${table} SET state=p->>'state' WHERE tenant_id=(ctx->>'tenantId')::uuid AND object_id=(p->>'objectId')::uuid; ${read}`)}
${body(
  'list',
  `
 SELECT COALESCE(jsonb_agg(item ORDER BY position),'[]'::jsonb),count(*)>(p->>'limit')::integer INTO page,more FROM (
 SELECT jsonb_build_object('objectId',object_id,'label',label)||CASE WHEN ${optionalState} AND label='omitted' THEN '{}'::jsonb ELSE jsonb_build_object('state',state) END AS item,row_number() OVER(ORDER BY CASE WHEN COALESCE(p#>>'{sort,direction}','asc')='asc' THEN label END ASC,CASE WHEN p#>>'{sort,direction}'='desc' THEN label END DESC) AS position
 FROM {{tenantSchema}}.${table} WHERE tenant_id=(ctx->>'tenantId')::uuid AND (NOT p ? 'filters' OR NOT(p->'filters') ? 'state' OR state=p#>>'{filters,state,eq}') AND (COALESCE(p->>'after','')='' OR CASE WHEN p#>>'{sort,direction}'='desc' THEN label<p->>'after' ELSE label>p->>'after' END)
 ORDER BY position LIMIT (p->>'limit')::integer+1) records;
 SELECT COALESCE(jsonb_agg(value ORDER BY ordinal),'[]'::jsonb) INTO page FROM jsonb_array_elements(page) WITH ORDINALITY AS entries(value,ordinal) WHERE ordinal<=(p->>'limit')::integer;
 cursor:=CASE WHEN more THEN page->(jsonb_array_length(page)-1)->>'label' ELSE NULL END;
 result:=jsonb_build_object('items',page,'hasMore',more,'nextAfter',cursor);`,
)}
`;
}
