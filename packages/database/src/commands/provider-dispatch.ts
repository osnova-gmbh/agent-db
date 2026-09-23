import { queryOne, type SqlClient } from '../sql.js';
export async function dispatchProviderQuery(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  let sql: string;
  let values: unknown[];
  if (name === 'provider.dispatch.get') {
    sql = 'SELECT core.cmd_get_provider_dispatch($1::uuid,$2) AS result';
    values = [input['attemptId'], input['providerToken']];
  } else if (name === 'provider.evidence.upload.get') {
    sql = 'SELECT core.cmd_get_provider_evidence_upload($1::uuid,$2::uuid,$3) AS result';
    values = [input['attemptId'], input['uploadId'], input['providerToken']];
  } else if (name === 'provider.artifacts.get') {
    sql = 'SELECT core.cmd_get_provider_artifact($1::uuid,$2::uuid,$3) AS result';
    values = [input['attemptId'], input['artifactId'], input['providerToken']];
  } else if (name === 'provider.dispatch.validate' || name === 'provider.dispatch.consume') {
    sql = 'SELECT core.cmd_validate_provider_dispatch($1::uuid,$2,$3,$4,$5) AS result';
    values = [
      input['attemptId'],
      input['generation'],
      input['inputSha256'],
      input['providerToken'],
      name.endsWith('.consume'),
    ];
  } else return undefined;
  return (await queryOne<{ result: unknown }>(client, sql, values))?.result;
}
export function dispatchProviderCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  key: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  if (name === 'provider.evidence.allocate')
    return queryOne<{ result: unknown }>(
      client,
      'SELECT core.cmd_allocate_provider_evidence($1::uuid,$2,$3,$4,$5,$6,$7) AS result',
      [
        input['attemptId'],
        input['generation'],
        input['sha256'],
        input['byteLength'],
        key,
        hash,
        input['providerToken'],
      ],
    ).then((r) => r?.result);
  if (name === 'provider.evidence.finalize')
    return queryOne<{ result: unknown }>(
      client,
      'SELECT core.cmd_finalize_provider_evidence($1::uuid,$2,$3::uuid,$4,$5,$6,$7,$8) AS result',
      [
        input['attemptId'],
        input['generation'],
        input['uploadId'],
        input['sha256'],
        input['byteLength'],
        key,
        hash,
        input['providerToken'],
      ],
    ).then((r) => r?.result);
  return undefined;
}
