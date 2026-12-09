import type pg from 'pg';
import {
  MODULE_SHA256,
  type PlatformContractFunction,
  type PlatformContractRelation,
  type PublishedPlatformContract,
} from '@agentdb/module-kit';

/** The latest module platform contract version a core migration published, if any. */
export async function readPublishedPlatformContract(
  client: pg.ClientBase,
): Promise<PublishedPlatformContract | undefined> {
  const exists = await client.query(
    "SELECT to_regclass('core.module_platform_contracts') IS NOT NULL AS present",
  );
  if (!exists.rows[0]?.present) return undefined;
  const row = (
    await client.query(
      'SELECT major,minor,sha256 FROM core.module_platform_contracts ORDER BY major DESC,minor DESC LIMIT 1',
    )
  ).rows[0] as { major: number; minor: number; sha256: string } | undefined;
  if (
    !row ||
    !Number.isInteger(row.major) ||
    !Number.isInteger(row.minor) ||
    !MODULE_SHA256.test(row.sha256)
  )
    return undefined;
  return { major: row.major, minor: row.minor, sha256: row.sha256 };
}

/** Reads the live `core` catalog for the given object names in the contract's shape. */
export async function readPlatformCatalog(
  client: pg.ClientBase,
  names: readonly string[],
): Promise<{ functions: PlatformContractFunction[]; relations: PlatformContractRelation[] }> {
  const functions = (
    await client.query(
      `SELECT p.proname AS name, pg_get_function_identity_arguments(p.oid) AS arguments,
              pg_get_function_result(p.oid) AS result
         FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='core' AND p.proname=ANY($1::text[])
        ORDER BY 1,2`,
      [names],
    )
  ).rows as PlatformContractFunction[];
  const columns = (
    await client.query(
      `SELECT c.relname AS name, CASE WHEN c.relkind IN ('v','m') THEN 'view' ELSE 'table' END AS kind,
              a.attname AS column, format_type(a.atttypid,a.atttypmod) AS type
         FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
         JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
        WHERE n.nspname='core' AND c.relname=ANY($1::text[]) AND c.relkind IN ('r','p','v','m')
        ORDER BY 1,3`,
      [names],
    )
  ).rows as { name: string; kind: 'table' | 'view'; column: string; type: string }[];
  const relations = new Map<string, PlatformContractRelation>();
  for (const row of columns) {
    const relation = relations.get(row.name) ?? { name: row.name, kind: row.kind, columns: [] };
    relation.columns.push({ name: row.column, type: row.type });
    relations.set(row.name, relation);
  }
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  for (const relation of relations.values()) relation.columns.sort((a, b) => order(a.name, b.name));
  return {
    functions: functions
      .map((f) => ({ name: f.name, arguments: f.arguments, result: f.result }))
      .sort((a, b) => order(a.name, b.name) || order(a.arguments, b.arguments)),
    relations: [...relations.values()].sort((a, b) => order(a.name, b.name)),
  };
}
