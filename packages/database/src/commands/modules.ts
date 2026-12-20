import { createHash } from 'node:crypto';
import { platformContractDigest, platformContractSnapshot } from '@agentdb/module-kit';
import { CommandError, queryOne, type SqlClient } from '../sql.js';
export function dispatchModuleCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  key: string,
): Promise<unknown> | undefined {
  if (name !== 'module.command' && name !== 'module.resource' && name !== 'module.settings')
    return undefined;
  const fn =
    name === 'module.command'
      ? 'module_dispatch'
      : name === 'module.settings'
        ? 'put_module_settings'
        : 'module_resource_dispatch';
  const payload = { ...input };
  delete payload['idempotencyKey'];
  return queryOne<{ result: unknown }>(client, `SELECT core.${fn}($1::jsonb,$2,$3) AS result`, [
    payload,
    key,
    createHash('sha256').update(JSON.stringify(payload)).digest(),
  ]).then((row) => row?.result);
}
export function dispatchModuleQuery(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  if (name === 'module.catalog')
    return queryOne<{ result: unknown }>(client, 'SELECT core.module_catalog() AS result').then(
      (row) => row?.result,
    );
  if (name === 'module.readiness')
    return queryOne<{ result: unknown }>(
      client,
      'SELECT core.get_module_readiness($1::uuid) AS result',
      [input['installationId']],
    ).then((row) => row?.result);
  if (name === 'module.dependencies')
    return queryOne<{ result: unknown }>(
      client,
      'SELECT core.get_module_dependencies($1::uuid,$2) AS result',
      [input['attemptId'], input['attemptToken']],
    ).then((row) => row?.result);
  if (
    !['module.query', 'module.resource', 'module.material', 'module.resource_material'].includes(
      name,
    )
  )
    return undefined;
  const fn = name.startsWith('module.resource') ? 'module_resource_dispatch' : 'module_dispatch';
  if (name.endsWith('material')) return moduleMaterials(client, fn, input);
  return queryOne<{ result: unknown }>(client, `SELECT core.${fn}($1::jsonb,NULL,NULL) AS result`, [
    input,
  ]).then((row) => row?.result);
}

async function moduleMaterials(
  client: SqlClient,
  fn: 'module_dispatch' | 'module_resource_dispatch',
  input: Record<string, unknown>,
): Promise<unknown> {
  const abi = await queryOne<{ material: boolean; dispatch: boolean }>(
    client,
    `SELECT to_regprocedure('core.${fn}(jsonb,text,bytea,boolean)') IS NOT NULL AS material,
            to_regprocedure('core.${fn}(jsonb,text,bytea)') IS NOT NULL AS dispatch`,
  );
  if (abi?.material === true) {
    // Older ledgers support evidence and must perform their own metadata lookup.
    const { idempotencyKey, ...payload } = input;
    const row = await queryOne<{ result: unknown }>(
      client,
      `SELECT core.${fn}($1::jsonb,$2,NULL,true) AS result`,
      [payload, idempotencyKey],
    );
    return row?.result;
  }
  if (abi?.dispatch === true) {
    // Approved ABI 2.0 rejects evidence and hooks at install time. Its three-argument
    // entry point executes commands; never call it to look up metadata. The real
    // command still authenticates, fences and checks the immutable module binding.
    const published = await queryOne<{ major: number; minor: number; sha256: string }>(
      client,
      'SELECT major,minor,sha256 FROM core.module_platform_contracts ORDER BY major DESC,minor DESC LIMIT 1',
    );
    const supported = platformContractSnapshot({ major: 2, minor: 0 });
    if (
      supported &&
      published?.major === 2 &&
      published.minor === 0 &&
      published.sha256 === platformContractDigest(supported)
    )
      return { materials: [], maxBytes: 1048576 };
  }
  throw new CommandError('internal_error', 'unsupported module evidence contract');
}
