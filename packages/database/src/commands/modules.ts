import { createHash } from 'node:crypto';
import { platformContractDigest, platformContractSnapshot } from '@agentdb/module-kit';
import { CommandError, queryOne, type SqlClient } from '../sql.js';
import { bindPolicyFacts } from './protected-policy.js';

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
  if (
    name === 'module.command' &&
    (Object.hasOwn(payload, 'workerRequestId') ||
      (payload['moduleKey'] === 'cogit.universal-policy' &&
        payload['exportKey'] === 'action.evaluate' &&
        payload['attemptId']))
  )
    return dispatchWorkerCommand(client, payload, key);
  return rawModuleCommand(client, fn, payload, key);
}

function rawModuleCommand(
  client: SqlClient,
  fn: 'module_dispatch' | 'put_module_settings' | 'module_resource_dispatch',
  payload: Record<string, unknown>,
  key: string,
): Promise<unknown> {
  return queryOne<{ result: unknown }>(client, `SELECT core.${fn}($1::jsonb,$2,$3) AS result`, [
    payload,
    key,
    createHash('sha256').update(JSON.stringify(payload)).digest(),
  ]).then((row) => row?.result);
}

// A replacement has a new attempt, execution and HTTP key. Its logical command
// still belongs to the original run. Never accept the run ID from the envelope.
async function dispatchWorkerCommand(
  client: SqlClient,
  payload: Record<string, unknown>,
  key: string,
): Promise<unknown> {
  const request = payload['workerRequestId'];
  if (typeof request !== 'string' || request.length > 256 || !request.trim())
    throw new CommandError('validation_failed', 'worker request identity');
  if (!key || key.length > 256)
    throw new CommandError('validation_failed', 'Idempotency-Key required');

  // Older ledgers own both receipt scopes inside the evidence-aware dispatcher.
  const abi = await queryOne<{ legacy: boolean }>(
    client,
    "SELECT to_regprocedure('core.module_dispatch(jsonb,text,bytea,boolean)') IS NOT NULL AS legacy",
  );
  if (abi?.legacy) return rawModuleCommand(client, 'module_dispatch', payload, key);

  if (
    payload['moduleKey'] === 'cogit.universal-policy' &&
    payload['exportKey'] === 'action.evaluate'
  )
    await bindPolicyFacts(client, payload);
  // The attempt check in the request transaction has already bound the tenant.
  // Reserve its transport key and dispatch in one statement. A conflict or a
  // rejected command rolls back the binding. Only module_dispatch may return a
  // business result, after rechecking the live lease, execution, pins and grants.
  const row = await queryOne<{ result: unknown }>(
    client,
    `
    WITH transport AS (
      INSERT INTO core.idempotency_records AS receipt
        (tenant_id, principal_id, operation, idempotency_key, request_sha256, status,
         resource_kind, resource_id, expires_at)
      SELECT a.tenant_id, core.current_principal_id(), 'module.http:' || a.attempt_id::text, $2,
             sha256(convert_to(($1::jsonb - 'attemptToken')::text, 'UTF8')),
             'completed', 'run', a.run_id, clock_timestamp() + interval '24 hours'
        FROM core.work_attempts a
       WHERE a.tenant_id=core.current_tenant_id() AND a.attempt_id=($1::jsonb->>'attemptId')::uuid
         AND core.current_scope()='worker'
      ON CONFLICT (tenant_id, principal_id, operation, idempotency_key)
        DO UPDATE SET updated_at=clock_timestamp()
        WHERE receipt.request_sha256=excluded.request_sha256 AND receipt.resource_id=excluded.resource_id
      RETURNING resource_id
    )
    SELECT core.module_dispatch($1::jsonb,
      'worker:' || resource_id::text || ':' || encode(sha256(convert_to($1::jsonb->>'workerRequestId','UTF8')), 'hex'),
      sha256(convert_to(($1::jsonb - ARRAY['attemptId','attemptToken','executionId','generation'])::text,'UTF8'))
    ) AS result FROM transport`,
    [payload, key],
  );
  if (!row) throw new CommandError('idempotency_conflict', 'worker HTTP key reused');
  return row.result;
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
