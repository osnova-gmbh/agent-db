import { createHash } from 'node:crypto';
import { lstat, open, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { ModuleContractError, MODULE_SHA256, type ModuleBundle } from './contracts.js';
import { manifestDigest, parseModuleManifest } from './manifest.js';
import { parseSemanticContract } from './semantic.js';
async function readBounded(path: string, limit: number): Promise<Buffer> {
  const file = await open(path, 'r');
  try {
    const stats = await file.stat();
    if (!stats.isFile() || stats.size > limit) throw new ModuleContractError('resource byte limit');
    const chunks: Buffer[] = [];
    let total = 0;
    while (total <= limit) {
      const next = Buffer.alloc(Math.min(65536, limit + 1 - total));
      const { bytesRead } = await file.read(next, 0, next.length, null);
      if (!bytesRead) break;
      total += bytesRead;
      chunks.push(next.subarray(0, bytesRead));
    }
    if (total > limit) throw new ModuleContractError('resource byte limit');
    return Buffer.concat(chunks, total);
  } finally {
    await file.close();
  }
}
export async function loadModuleBundle(directory: string, approval: string): Promise<ModuleBundle> {
  if (!MODULE_SHA256.test(approval))
    throw new ModuleContractError('exact artifact approval required');
  try {
    const root = await realpath(directory);
    const manifestPath = resolve(root, 'manifest.json');
    if ((await lstat(manifestPath)).isSymbolicLink())
      throw new ModuleContractError('manifest symlink');
    const bytes = await readBounded(manifestPath, 262144);
    if (bytes.length > 262144) throw new ModuleContractError('manifest byte limit');
    const manifest = parseModuleManifest(
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
    );
    const artifactSha256 = manifestDigest(manifest);
    if (artifactSha256 !== approval) throw new ModuleContractError('artifact approval mismatch');
    const files = new Map<string, Uint8Array>();
    let total = 0;
    for (const file of [...manifest.migrations, ...manifest.files]) {
      const target = resolve(root, ...file.path.split('/'));
      const actual = await realpath(target);
      const rel = relative(root, actual);
      if (
        !rel ||
        rel === '..' ||
        rel.startsWith(`..${sep}`) ||
        isAbsolute(rel) ||
        actual !== target ||
        !(await lstat(target)).isFile()
      )
        throw new ModuleContractError('resource escapes package');
      const content = await readBounded(actual, 1048576);
      total += content.length;
      if (
        content.length > 1048576 ||
        total > 8388608 ||
        createHash('sha256').update(content).digest('hex') !== file.sha256
      )
        throw new ModuleContractError('resource hash or byte limit');
      files.set(file.path, content);
    }
    const semanticBytes = manifest.semanticContract && files.get(manifest.semanticContract.path);
    if (manifest.semanticContract && (!semanticBytes || semanticBytes.length > 65536))
      throw new ModuleContractError('semantic contract byte limit');
    const semanticContract = semanticBytes
      ? parseSemanticContract(
          JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(semanticBytes)),
          manifest,
        )
      : undefined;
    return { manifest, artifactSha256, files, ...(semanticContract && { semanticContract }) };
  } catch (error) {
    if (error instanceof ModuleContractError) throw error;
    throw new ModuleContractError('package resources unavailable or malformed');
  }
}
export function assertTransactionalModuleSql(sql: string, approvedMaintenance = false): void {
  // This is a restriction on approved first-party artifacts, not a third-party SQL sandbox.
  const stripped = sql
    .replace(/(\$[a-z_0-9]*\$)[\s\S]*?\1/gi, ' ')
    .replace(/'(?:''|[^'])*'/g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ');
  if (
    /\b(?:BEGIN|START\s+TRANSACTION|COMMIT|ROLLBACK|SAVEPOINT|VACUUM|REINDEX|CREATE\s+(?:UNIQUE\s+)?INDEX\s+CONCURRENTLY|ALTER\s+(?:SYSTEM|EXTENSION)|COPY\s+.*?PROGRAM|CREATE\s+(?:DATABASE|EXTENSION|ROLE|USER)|DROP\s+(?:DATABASE|EXTENSION|SCHEMA|ROLE|USER)|GRANT\s+.*?\b(?:PUBLIC|agentdb_owner|agentdb_migrator)\b)\b/i.test(
      stripped.replace(/\bBEGIN(?=\s*(?:\r?\n|PERFORM|IF|RETURN|DECLARE))/gi, ''),
    )
  )
    throw new ModuleContractError('nontransactional or privileged module SQL');
  if (
    /\b(?:CREATE|ALTER|DROP|TRUNCATE|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:(?:OR\s+REPLACE|TABLE|FUNCTION|VIEW|INDEX|TRIGGER|SEQUENCE|SCHEMA)\s+)*core\./i.test(
      stripped,
    )
  )
    throw new ModuleContractError('protected core mutation requires a platform migration');
  if (sql.includes('{{') && /{{(?!tenantSchema}})/.test(sql))
    throw new ModuleContractError('unknown SQL placeholder');
  // Opt in using only the platform's immutable trigger, on the selected tenant
  // schema. Match a whole statement so this cannot hide a destructive command,
  // a different trigger function, arguments, or a target in another schema.
  const additive = sql
    .replace(/(\$[a-z_0-9]*\$)[\s\S]*?\1/gi, ' body ')
    .replace(/'(?:''|[^'])*'/g, ' literal ')
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split(';')
    .map((statement) =>
      /^\s*CREATE\s+TRIGGER\s+[a-z_][a-z_0-9]*\s+BEFORE\s+TRUNCATE\s+ON\s+\{\{tenantSchema\}\}\.[a-z_][a-z_0-9]*\s+FOR\s+EACH\s+STATEMENT\s+EXECUTE\s+FUNCTION\s+core\.reject_immutable_mutation\s*\(\s*\)\s*$/i.test(
        statement,
      )
        ? ''
        : statement.replace(/\b(?:body|literal)\b/g, ' '),
    )
    .join(';');
  if (
    !approvedMaintenance &&
    /\b(?:DROP|TRUNCATE)\b|\bALTER\s+TABLE[^;]*\b(?:DROP|RENAME)\b/i.test(additive)
  )
    throw new ModuleContractError('only additive module migrations are supported');
}
