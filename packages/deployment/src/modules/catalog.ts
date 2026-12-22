import type pg from 'pg';
import { ModuleContractError, type ModuleManifest } from '@agentdb/module-kit';
export async function retainedFunctionDefinitions(
  client: pg.Client,
  schema: string,
): Promise<Map<string, string>> {
  const rows = await client.query(
    'SELECT p.oid::text AS oid,pg_get_functiondef(p.oid) AS definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=$1 AND p.prokind IN($2,$3)',
    [schema, 'f', 'p'],
  );
  return new Map(rows.rows.map((r) => [String(r.oid), String(r.definition)]));
}
export async function verifyRetainedFunctions(
  client: pg.Client,
  schema: string,
  prior: Map<string, string>,
  approvedReplacementOids: ReadonlySet<string> = new Set(),
): Promise<void> {
  const current = await retainedFunctionDefinitions(client, schema);
  for (const [oid, definition] of prior)
    if (!current.has(oid) || (current.get(oid) !== definition && !approvedReplacementOids.has(oid)))
      throw new ModuleContractError('retained module function changed');
}
export async function verifyModuleCatalog(
  client: pg.Client,
  schema: string,
  m: ModuleManifest,
): Promise<void> {
  const semantic = m.semanticContract
    ? await client.query(
        "SELECT contract_bundle #>> '{catalog,semanticContract,validationQuery,exportKey}' AS validation_query FROM core.module_versions WHERE module_key=$1 AND version=$2",
        [m.moduleKey, m.version],
      )
    : undefined;
  if (m.semanticContract && semantic?.rowCount !== 1)
    throw new ModuleContractError('semantic contract publication missing');
  const validationQueryKey = semantic?.rows[0]?.validation_query as string | null | undefined;
  const tables = await client.query(
    `SELECT c.oid,c.relname,c.relrowsecurity,c.relforcerowsecurity,r.rolname AS owner,
 NOT EXISTS(SELECT 1 FROM aclexplode(c.relacl) a WHERE a.grantee=0 OR a.grantee IN(SELECT oid FROM pg_roles WHERE rolname IN('agentdb_api','agentdb_coordinator','agentdb_queue_api','agentdb_queue_coordinator')) AND a.privilege_type IN('INSERT','UPDATE','DELETE','TRUNCATE','TRIGGER','REFERENCES')) AS grants_ok,
 EXISTS(SELECT 1 FROM pg_constraint p JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=p.conkey[1] WHERE p.conrelid=c.oid AND p.contype='p' AND a.attname='tenant_id') AS tenant_pk,
 EXISTS(SELECT 1 FROM pg_constraint f JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=f.conkey[1] JOIN pg_attribute b ON b.attrelid=f.confrelid AND b.attnum=f.confkey[1] WHERE f.conrelid=c.oid AND f.contype='f' AND f.confrelid='core.tenants'::regclass AND cardinality(f.conkey)=1 AND a.attname='tenant_id' AND b.attname='tenant_id') AS tenant_fk
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname=$1 AND c.relkind IN('r','p')`,
    [schema],
  );
  if (
    (m.resources.length > 0 && !tables.rowCount) ||
    tables.rows.some(
      (r) =>
        !r.relrowsecurity ||
        !r.relforcerowsecurity ||
        r.owner !== 'agentdb_owner' ||
        !r.grants_ok ||
        !r.tenant_pk ||
        !r.tenant_fk,
    )
  )
    throw new ModuleContractError('module catalog table integrity');
  for (const e of m.exports) {
    const functions = await client.query(
      `SELECT p.oid,p.prosecdef,p.prorettype='jsonb'::regtype AS returns_json,r.rolname AS owner,p.proconfig,p.provolatile,l.lanname,
   NOT EXISTS(SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee=0) AS no_public
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_roles r ON r.oid=p.proowner JOIN pg_language l ON l.oid=p.prolang
   WHERE n.nspname=$1 AND p.proname=$2 AND p.proargtypes='3802 3802'::oidvector`,
      [schema, e.functionName],
    );
    const f = functions.rows[0];
    if (
      functions.rowCount !== 1 ||
      !f?.prosecdef ||
      !f.returns_json ||
      f.owner !== 'agentdb_owner' ||
      !f.no_public ||
      !Array.isArray(f.proconfig) ||
      !f.proconfig.includes('search_path=pg_catalog') ||
      (e.key === validationQueryKey &&
        (f.provolatile !== 's' || !['sql', 'plpgsql'].includes(String(f.lanname))))
    )
      throw new ModuleContractError('module export catalog integrity');
    await client.query(
      `REVOKE ALL ON FUNCTION "${schema}"."${e.functionName}"(jsonb,jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator`,
    );
    if (e.kind === 'command' || e.kind === 'query')
      await client.query(
        `GRANT EXECUTE ON FUNCTION "${schema}"."${e.functionName}"(jsonb,jsonb) TO agentdb_api`,
      );
  }
  await client.query(`GRANT USAGE ON SCHEMA "${schema}" TO agentdb_api`);
}
