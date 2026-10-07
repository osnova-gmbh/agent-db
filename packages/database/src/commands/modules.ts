import { createHash } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';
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
  const materialOnly = name.endsWith('material');
  const payload = { ...input };
  const key = payload['idempotencyKey'];
  delete payload['idempotencyKey'];
  return queryOne<{ result: unknown }>(
    client,
    materialOnly
      ? `SELECT core.${fn}($1::jsonb,$2,NULL,true) AS result`
      : `SELECT core.${fn}($1::jsonb,NULL,NULL) AS result`,
    materialOnly ? [payload, key] : [input],
  ).then((row) => row?.result);
}
