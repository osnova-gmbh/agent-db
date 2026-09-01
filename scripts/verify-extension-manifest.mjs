import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { EXACT_ROLE_NAMES } from './check-role-contract.mjs';

export const EXTENSION_AUTHORITY_ROLE = 'agentdb_extension_owner';
export const RUNTIME_ROLES = [
  'agentdb_health',
  'agentdb_api',
  'agentdb_queue_api',
  'agentdb_coordinator',
  'agentdb_queue_coordinator',
];

export const PINNED_EXTENSION_VERSIONS = Object.freeze({
  pgcrypto: '1.3',
  citext: '1.6',
  pg_trgm: '1.6',
  btree_gist: '1.7',
  pg_stat_statements: '1.11',
  pgaudit: '1.7.0',
  vector: '0.8.0',
});

const REQUIRED_BASELINE = ['pgcrypto', 'citext', 'pg_trgm', 'btree_gist', 'pg_stat_statements'];
const REQUIRED_OPTIONAL = { compliance: 'pgaudit', 'context-search': 'vector' };
const REQUIRED_PROHIBITIONS = [
  'untrusted-procedural-language',
  'arbitrary-foreign-data-wrapper',
  'routine-runtime-superuser',
];

export const EXTENSION_CATALOG_SQL = Object.freeze({
  available: 'SELECT name, default_version AS version FROM pg_available_extensions',
  installed:
    "SELECT extname AS name, extversion AS version FROM pg_extension WHERE extname <> 'plpgsql'",
  roles: `SELECT r.rolname AS name, r.rolsuper,
    EXISTS (
      SELECT 1 FROM pg_auth_members m
      JOIN pg_roles g ON g.oid = m.roleid
      WHERE m.member = r.oid AND g.rolname = '${EXTENSION_AUTHORITY_ROLE}'
    ) AS member_of_extension_owner
    FROM pg_roles r
    WHERE r.rolname = ANY($1::text[])`,
});

function assertString(value, label) {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${label} must be a string`);
}

function parseEntries(entries, label, seen) {
  if (!Array.isArray(entries)) throw new Error(`${label} must be an array`);
  return entries.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`${label}[${index}] must be an object`);
    }
    assertString(entry.name, `${label}[${index}].name`);
    assertString(entry.version, `${label}[${index}].version`);
    if (Object.keys(entry).some((key) => !['name', 'version'].includes(key))) {
      throw new Error(`${label}[${index}] contains an unknown field`);
    }
    if (seen.has(entry.name)) throw new Error(`duplicate extension: ${entry.name}`);
    seen.add(entry.name);
    return { name: entry.name, version: entry.version };
  });
}

export function validateExtensionManifest(releaseManifest) {
  const extensions = releaseManifest?.postgres?.extensions;
  if (!extensions || typeof extensions !== 'object' || Array.isArray(extensions)) {
    throw new Error('postgres.extensions must be an object');
  }
  const seen = new Set();
  const baseline = parseEntries(extensions.baseline, 'baseline', seen);
  const profiles = extensions.optionalProfiles;
  if (!profiles || typeof profiles !== 'object' || Array.isArray(profiles)) {
    throw new Error('optionalProfiles must be an object');
  }
  const optionalProfiles = Object.fromEntries(
    Object.entries(profiles).map(([profile, entries]) => {
      assertString(profile, 'profile name');
      return [profile, parseEntries(entries, `optionalProfiles.${profile}`, seen)];
    }),
  );
  const prohibited = extensions.prohibitedByDefault;
  if (!prohibited || !Array.isArray(prohibited.names) || !Array.isArray(prohibited.categories)) {
    throw new Error('prohibitedByDefault must contain names and categories arrays');
  }
  for (const value of [...prohibited.names, ...prohibited.categories])
    assertString(value, 'prohibition');
  if (new Set(prohibited.names).size !== prohibited.names.length) {
    throw new Error('duplicate prohibited extension name');
  }
  if (
    baseline
      .map(({ name }) => name)
      .sort()
      .join() !== [...REQUIRED_BASELINE].sort().join()
  ) {
    throw new Error(`baseline approvals must be exactly: ${REQUIRED_BASELINE.join(', ')}`);
  }
  for (const [profile, name] of Object.entries(REQUIRED_OPTIONAL)) {
    if (optionalProfiles[profile]?.length !== 1 || optionalProfiles[profile][0].name !== name) {
      throw new Error(`optional profile ${profile} must approve ${name}`);
    }
  }
  if (!prohibited.names.includes('pg_cron')) throw new Error('pg_cron must be prohibited');
  for (const category of REQUIRED_PROHIBITIONS) {
    if (!prohibited.categories.includes(category))
      throw new Error(`${category} must be prohibited`);
  }
  for (const name of prohibited.names) {
    if (seen.has(name)) throw new Error(`extension is both approved and prohibited: ${name}`);
  }
  for (const [name, version] of Object.entries(PINNED_EXTENSION_VERSIONS)) {
    const pin = [...baseline, ...Object.values(optionalProfiles).flat()].find(
      (entry) => entry.name === name,
    );
    if (pin && pin.version !== version) {
      throw new Error(`version pin for ${name} must remain ${version}, got ${pin.version}`);
    }
  }
  return { baseline, optionalProfiles, prohibited };
}

export function roleHasExtensionAuthority(role) {
  return (
    role.name === EXTENSION_AUTHORITY_ROLE ||
    Boolean(role.rolsuper) ||
    Boolean(role.memberOfExtensionOwner)
  );
}

export function verifyExtensionCatalog({
  manifest,
  enabledProfiles = [],
  available,
  installed,
  roles,
}) {
  const contract = validateExtensionManifest(manifest);
  if (!Array.isArray(enabledProfiles) || new Set(enabledProfiles).size !== enabledProfiles.length) {
    throw new Error('enabledProfiles must contain unique profile names');
  }
  const approved = new Map(contract.baseline.map((entry) => [entry.name, entry.version]));
  for (const profile of enabledProfiles) {
    const entries = contract.optionalProfiles[profile];
    if (!entries) throw new Error(`unknown optional profile: ${profile}`);
    for (const entry of entries) approved.set(entry.name, entry.version);
  }
  if (!Array.isArray(available) || !Array.isArray(installed) || !Array.isArray(roles)) {
    throw new Error('catalog available, installed, and roles rows are required');
  }
  const availableByName = new Map(available.map((row) => [row.name, row.version]));
  for (const [name, version] of approved) {
    if (availableByName.get(name) !== version) {
      throw new Error(
        `available extension ${name} version mismatch: expected ${version}, got ${availableByName.get(name) ?? 'missing'}`,
      );
    }
  }
  const installedNames = new Set();
  for (const row of installed) {
    assertString(row.name, 'installed extension name');
    if (installedNames.has(row.name)) throw new Error(`duplicate installed extension: ${row.name}`);
    installedNames.add(row.name);
    if (
      contract.prohibited.names.includes(row.name) ||
      contract.prohibited.categories.includes(row.category)
    ) {
      throw new Error(`prohibited installed extension: ${row.name}`);
    }
    if (!approved.has(row.name)) throw new Error(`unapproved installed extension: ${row.name}`);
    if (approved.get(row.name) !== row.version) {
      throw new Error(
        `installed extension ${row.name} version mismatch: expected ${approved.get(row.name)}, got ${row.version}`,
      );
    }
  }
  for (const name of approved.keys()) {
    if (!installedNames.has(name)) throw new Error(`approved extension is not installed: ${name}`);
  }
  const roleNames = roles.map((role) => role.name);
  if (
    roleNames.length !== EXACT_ROLE_NAMES.length ||
    EXACT_ROLE_NAMES.some((name) => !roleNames.includes(name))
  ) {
    throw new Error('extension authority rows must cover the exact role contract');
  }
  const authority = roles.find((role) => role.name === EXTENSION_AUTHORITY_ROLE);
  if (!authority) throw new Error(`missing extension authority role: ${EXTENSION_AUTHORITY_ROLE}`);
  for (const role of roles) {
    if (typeof role.rolsuper !== 'boolean' || typeof role.memberOfExtensionOwner !== 'boolean') {
      throw new Error(`catalog role ${role.name} must include rolsuper and memberOfExtensionOwner`);
    }
    if (RUNTIME_ROLES.includes(role.name) && roleHasExtensionAuthority(role)) {
      throw new Error(`runtime role can create extensions: ${role.name}`);
    }
  }
  return true;
}

export async function loadExtensionCatalogFromPostgres(config) {
  const client = new pg.Client(config);
  await client.connect();
  try {
    const available = await client.query(EXTENSION_CATALOG_SQL.available);
    const installed = await client.query(EXTENSION_CATALOG_SQL.installed);
    const roles = await client.query(EXTENSION_CATALOG_SQL.roles, [EXACT_ROLE_NAMES]);
    return {
      available: available.rows,
      installed: installed.rows,
      roles: roles.rows.map((row) => ({
        name: row.name,
        rolsuper: Boolean(row.rolsuper),
        memberOfExtensionOwner: Boolean(row.member_of_extension_owner),
      })),
    };
  } finally {
    await client.end();
  }
}

function postgresConfigFromEnv(env = process.env) {
  if (!env.AGENTDB_PASSWORD_agentdb_migrator && !env.AGENTDB_PG_PASSWORD) return undefined;
  return {
    host: env.AGENTDB_PG_HOST ?? '127.0.0.1',
    port: Number(env.POSTGRES_HOST_PORT ?? env.AGENTDB_PG_PORT ?? 55432),
    user: env.AGENTDB_PG_USER ?? 'agentdb_migrator',
    password: env.AGENTDB_PASSWORD_agentdb_migrator ?? env.AGENTDB_PG_PASSWORD,
    database: env.POSTGRES_DB ?? 'agentdb',
  };
}

export async function resolveExtensionCatalog(argv, env = process.env, readCatalog = readFile) {
  const flag = argv.indexOf('--catalog');
  if (flag >= 0) {
    const path = argv[flag + 1];
    if (!path) throw new Error('PostgreSQL catalog required: --catalog needs a JSON path');
    return JSON.parse(await readCatalog(path, 'utf8'));
  }
  const config = postgresConfigFromEnv(env);
  if (!config) {
    throw new Error(
      'PostgreSQL catalog required: pass --catalog <pg_catalog.json> or database environment',
    );
  }
  return loadExtensionCatalogFromPostgres(config);
}

export async function verifyExtensionManifestCli(
  argv = process.argv.slice(2),
  env = process.env,
  repoRoot = fileURLToPath(new URL('..', import.meta.url)),
) {
  const manifest = JSON.parse(await readFile(join(repoRoot, 'docs/release-manifest.json'), 'utf8'));
  const catalog = await resolveExtensionCatalog(argv, env);
  verifyExtensionCatalog({
    manifest,
    enabledProfiles: catalog.enabledProfiles ?? [],
    available: catalog.available,
    installed: catalog.installed,
    roles: catalog.roles,
  });
  return 'extension catalog ok';
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  console.log(await verifyExtensionManifestCli());
}
