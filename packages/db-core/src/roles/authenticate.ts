import pg from 'pg';
import { EXACT_ROLE_NAMES, rolePlan, type ExactRoleName } from './plan.js';
import { loginPasswordEnv, redactSecrets, resolveRolePassword } from './provision.js';

/** Where a login role connects: everything except the role name and password. */
export type RoleConnectionTarget = Omit<pg.ClientConfig, 'user' | 'password' | 'connectionString'>;

export interface RoleAuthenticationFailure {
  readonly role: ExactRoleName;
  /** SQLSTATE of the refusal, for example `28P01` (invalid_password). */
  readonly code: string;
}

/** The login roles of the plan, in plan order. */
export function loginRoleNames(): ExactRoleName[] {
  return rolePlan()
    .filter((role) => role.login)
    .map((role) => role.name);
}

/** Login roles of the plan that already exist and may log in on this cluster. */
export async function existingLoginRoles(client: pg.ClientBase): Promise<ExactRoleName[]> {
  const { rows } = await client.query<{ rolname: string }>(
    'SELECT rolname::text AS rolname FROM pg_catalog.pg_roles WHERE rolcanlogin AND rolname = ANY($1::name[])',
    [loginRoleNames()],
  );
  const present = new Set(rows.map((row) => row.rolname));
  return loginRoleNames().filter((name) => present.has(name));
}

// Authentication runs before PostgreSQL resolves the database or checks CONNECT,
// so these refusals still prove the password was accepted.
const AUTHENTICATED_REFUSALS = new Set(['3D000', '42501']);

function sqlState(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? code : undefined;
}

/**
 * Connects as each role with the password the environment supplies for it and
 * returns the roles PostgreSQL refused at authentication (SQLSTATE class 28).
 * Any other connection failure is thrown, redacted, because nothing was proved.
 */
export async function checkLoginRolePasswords(
  target: RoleConnectionTarget,
  env: NodeJS.ProcessEnv = process.env,
  roles: readonly ExactRoleName[] = loginRoleNames(),
): Promise<RoleAuthenticationFailure[]> {
  const failures: RoleAuthenticationFailure[] = [];
  for (const role of roles) {
    if (!(EXACT_ROLE_NAMES as readonly string[]).includes(role)) {
      throw new Error(`unknown role: ${role}`);
    }
    const client = new pg.Client({
      connectionTimeoutMillis: 5_000,
      ...target,
      user: role,
      password: resolveRolePassword(role, env),
    });
    client.on('error', () => undefined);
    try {
      await client.connect();
    } catch (error) {
      const code = sqlState(error);
      if (code?.startsWith('28')) failures.push({ role, code });
      else if (!code || !AUTHENTICATED_REFUSALS.has(code)) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(
          redactSecrets(
            `could not verify the password of PostgreSQL role ${role}${code ? ` (${code})` : ''}: ${detail}`,
            env,
          ),
        );
      }
    } finally {
      await client.end().catch(() => undefined);
    }
  }
  return failures;
}

/**
 * Fails closed when any of the roles does not authenticate with the password
 * the environment supplies. The error names roles, SQLSTATEs and environment
 * variable names only, never a password.
 */
export async function assertLoginRolesAuthenticate(
  target: RoleConnectionTarget,
  env: NodeJS.ProcessEnv = process.env,
  roles: readonly ExactRoleName[] = loginRoleNames(),
): Promise<void> {
  const failures = await checkLoginRolePasswords(target, env, roles);
  if (failures.length === 0) return;
  const listed = failures.map(({ role, code }) => `${role} (${code})`).join(', ');
  const variables = failures.map(({ role }) => loginPasswordEnv(role)).join(', ');
  throw new Error(
    redactSecrets(
      `existing PostgreSQL login roles do not accept the supplied passwords: ${listed}. ` +
        'Existing role passwords are never changed by provisioning. ' +
        `Set ${variables} to the current passwords, or rotate them deliberately with ALTER ROLE as a database administrator first.`,
      env,
    ),
  );
}
