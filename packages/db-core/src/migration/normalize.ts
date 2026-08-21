import { createHash } from 'node:crypto';

const BOM = '\uFEFF';

export function normalizeMigrationSql(raw: string | Buffer): string {
  const text = typeof raw === 'string' ? raw : raw.toString('utf8');
  const withoutBom = text.startsWith(BOM) ? text.slice(1) : text;
  return withoutBom.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function checksumMigrationSql(raw: string | Buffer): string {
  const normalized = normalizeMigrationSql(raw);
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}
