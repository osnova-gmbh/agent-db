import { EXACT_ROLE_NAMES, quoteIdent, rolePlan, type ExactRoleName } from './plan.js';

export const ROLE_CANARY_ENV = 'AGENTDB_ROLE_CANARY';

export function loginPasswordEnv(name: ExactRoleName): string {
  return `AGENTDB_PASSWORD_${name}`;
}

export function resolveRolePassword(name: ExactRoleName, env = process.env): string {
  const specific = env[loginPasswordEnv(name)];
  const canary = env[ROLE_CANARY_ENV];
  const value = specific || canary;
  if (!value) {
    throw new Error(
      `missing password for ${name} (set ${loginPasswordEnv(name)} or ${ROLE_CANARY_ENV})`,
    );
  }
  return value;
}

/**
 * Idempotent role provisioning. A login role receives its password only in the
 * `CREATE ROLE` branch, when the role does not exist yet. An existing role keeps
 * its password: running these statements again (for example on every `migrate`)
 * never resets it. Attributes and memberships are re-asserted every time.
 * Use {@link assertLoginRolesAuthenticate} to prove that the supplied passwords
 * match the existing roles before relying on them.
 */
export function provisionRoleStatements(env = process.env): string[] {
  const statements: string[] = [];
  for (const role of rolePlan()) {
    assertNoForbiddenAlias(role.name);
    const ident = quoteIdent(role.name);
    const create = role.login
      ? `CREATE ROLE ${ident} LOGIN PASSWORD ${literal(resolveRolePassword(role.name, env))};`
      : `CREATE ROLE ${ident};`;
    statements.push(`
DO $role$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = ${literal(role.name)}) THEN
    ${create}
  END IF;
END
$role$;
`);
    statements.push(
      `ALTER ROLE ${ident} ${role.login ? 'LOGIN' : 'NOLOGIN'} NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT;`,
    );
  }
  // Memberships run after every role exists, so plan order does not matter.
  for (const role of rolePlan()) {
    for (const parent of role.memberships) {
      statements.push(`GRANT ${quoteIdent(parent)} TO ${quoteIdent(role.name)};`);
    }
  }
  return statements;
}

function literal(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function assertNoForbiddenAlias(name: string): void {
  if (name === 'agentdb_deploy' || name === 'agentdb_queue') {
    throw new Error(`forbidden role alias: ${name}`);
  }
  if (!(EXACT_ROLE_NAMES as readonly string[]).includes(name)) {
    throw new Error(`unknown role: ${name}`);
  }
}

export function redactSecrets(text: string, env = process.env): string {
  let out = text;
  const secrets = [
    env[ROLE_CANARY_ENV],
    ...EXACT_ROLE_NAMES.map((name) => env[loginPasswordEnv(name)]),
  ].filter((item): item is string => Boolean(item));
  for (const secret of secrets) {
    out = out.split(secret).join('REDACTED');
  }
  return out.replace(/password\s*=\s*\S+/gi, 'password=REDACTED');
}

export const VERIFY_ROLE_SQL = `
SELECT r.rolname, r.rolcanlogin, r.rolsuper, r.rolcreatedb, r.rolcreaterole,
       r.rolreplication, r.rolbypassrls
FROM pg_roles r
WHERE r.rolname LIKE 'agentdb\\_%' ESCAPE '\\'
ORDER BY 1;
`;

export const VERIFY_MEMBERSHIP_SQL = `
SELECT r.rolname AS member, g.rolname AS granted
FROM pg_auth_members m
JOIN pg_roles r ON r.oid = m.member
JOIN pg_roles g ON g.oid = m.roleid
WHERE r.rolname LIKE 'agentdb\\_%' ESCAPE '\\'
ORDER BY 1, 2;
`;
