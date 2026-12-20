import pg, { type ClientConfig, type Notification, type Pool, type PoolClient } from 'pg';
import type { TelemetryPort } from '@agentdb/application';
import { checkoutTimed } from './request-timing.js';
import { queryRows, throwIfPostgres, type SqlClient } from './sql.js';
import { hasUnknownQueryOutcome, rollbackForReuse } from './connection-recovery.js';

// Only called for the explicit local test mapping. Never rebind or revive an existing identity.
export async function bootstrapLocalTestAdmin(pool: Pool): Promise<void> {
  await pool.query(`
    WITH created AS (
      INSERT INTO core.principals (principal_id, kind, display_name)
      SELECT '11111111-1111-4111-8111-111111111111', 'platform_admin', 'Local test administrator'
      WHERE NOT EXISTS (SELECT 1 FROM core.principals)
      ON CONFLICT (principal_id) DO NOTHING
      RETURNING principal_id
    )
    INSERT INTO core.principal_identities (principal_id, issuer, subject, key_id, key_algorithm)
    SELECT principal_id, 'agentdb.local', 'platform-admin', 'local-test-admin', 'ML-DSA-65'
    FROM created`);
}

export const DEFAULT_AUTH_CACHE_TTL_MS = 3_000;
export const DEFAULT_AUTH_CACHE_MAX_ENTRIES = 10_000;
export const AUTH_REVOCATION_CHANNEL = 'agentdb_revocation';
const UNDEFINED_FUNCTION = '42883';

export interface DirectoryPrincipal extends Record<string, unknown> {
  readonly principalId: string;
  readonly kind: string;
  readonly status: string;
}

export interface DirectoryMembership extends Record<string, unknown> {
  readonly tenantId: string;
}

export interface DirectoryGrant extends Record<string, unknown> {
  readonly grantId: string;
  readonly tenantId: string;
  readonly capability: string;
  readonly scope: Readonly<Record<string, unknown>>;
}

export interface ResolvedPrincipalContext {
  readonly identity?: DirectoryPrincipal;
  readonly memberships: readonly DirectoryMembership[];
  readonly grants: readonly DirectoryGrant[];
  readonly groupIds: readonly string[];
}

export interface AuthRevocationNotification {
  readonly table?: string;
  readonly op?: string;
  readonly principalId?: string;
  readonly tenantId?: string;
}

export interface RevocationListenerClient {
  query(text: string): Promise<unknown>;
  on(event: 'notification', listener: (message: Notification) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  on(event: 'end', listener: () => void): unknown;
  end?(): Promise<unknown>;
  release?(err?: Error | boolean): void;
}

export interface PrincipalDirectoryOptions {
  readonly telemetry?: TelemetryPort;
  readonly cacheTtlMs?: number;
  readonly maxCacheEntries?: number;
  readonly now?: () => number;
  readonly listenRevocations?: boolean;
  readonly reconnectBaseDelayMs?: number;
  readonly reconnectMaxDelayMs?: number;
  readonly createListenerClient?: () => Promise<RevocationListenerClient>;
  readonly onRevocation?: (event: AuthRevocationNotification) => void;
}

export interface PrincipalMembershipDirectoryAdapter {
  lookupIdentity(issuer: string, subject: string): Promise<DirectoryPrincipal | undefined>;
  listActiveMemberships(principalId: string): Promise<readonly DirectoryMembership[]>;
  listActiveGrants(principalId: string, tenantId?: string): Promise<readonly DirectoryGrant[]>;
  /** The identity's principal and active memberships, backed by the 3s TTL in-process cache. */
  resolvePrincipal(
    issuer: string,
    subject: string,
  ): Promise<{ identity?: DirectoryPrincipal; memberships: readonly DirectoryMembership[] }>;
  /** Resolves principal, active memberships, capability grants, and active group IDs. */
  resolvePrincipalWithGrants(issuer: string, subject: string): Promise<ResolvedPrincipalContext>;
  /** Starts native PostgreSQL LISTEN agentdb_revocation with automatic reconnect cache flush. */
  startInvalidationListener(): Promise<void>;
  /** Evicts cached entries for a principal, tenant, or the entire cache when omitted. */
  invalidate(target?: { principalId?: string; tenantId?: string }): void;
  /** Current number of cached identity/principal/membership/grant entries. */
  getCacheSize(): number;
  /** Whether the native PostgreSQL revocation listener is currently active. */
  isListening(): boolean;
  /** Closes the revocation listener and flushes the in-process cache. */
  close(): Promise<void>;
}

interface CacheEntry<T> {
  readonly value: T;
  readonly expiresAt: number;
}

interface V2ResolvedRow extends Record<string, unknown> {
  readonly principalId: string;
  readonly kind: string;
  readonly status: string;
  readonly memberships: DirectoryMembership[];
  readonly grants: DirectoryGrant[];
  readonly groupIds: string[];
}

function identityCacheKey(issuer: string, subject: string): string {
  return `${issuer.trim().toLowerCase()}\0${subject.trim()}`;
}

function grantsCacheKey(principalId: string, tenantId?: string): string {
  return `${principalId}\0${tenantId ?? '*'}`;
}

function isUndefinedFunction(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === UNDEFINED_FUNCTION
  );
}

function isTelemetryPort(value: unknown): value is TelemetryPort {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { capability?: unknown }).capability === 'redacted-telemetry'
  );
}

function parseRevocationPayload(
  payload: string | undefined,
): AuthRevocationNotification | undefined {
  if (!payload || !payload.trim()) return undefined;
  try {
    const parsed: unknown = JSON.parse(payload);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined;
    const record = parsed as Record<string, unknown>;
    const principalId =
      typeof record['principalId'] === 'string' && record['principalId'].length > 0
        ? record['principalId']
        : undefined;
    const tenantId =
      typeof record['tenantId'] === 'string' && record['tenantId'].length > 0
        ? record['tenantId']
        : undefined;
    const table = typeof record['table'] === 'string' ? record['table'] : undefined;
    const op = typeof record['op'] === 'string' ? record['op'] : undefined;
    if (!principalId && !tenantId) return undefined;
    return {
      ...(table ? { table } : {}),
      ...(op ? { op } : {}),
      ...(principalId ? { principalId } : {}),
      ...(tenantId ? { tenantId } : {}),
    };
  } catch {
    return undefined;
  }
}

async function runReadOnlyPlatformQuery<T extends Record<string, unknown>>(
  client: PoolClient,
  sql: string,
  values: unknown[],
  scope: 'platform' | 'tenant' = 'platform',
  tenantId = '',
): Promise<T[]> {
  try {
    const results = await Promise.allSettled([
      client.query('BEGIN TRANSACTION READ ONLY'),
      client.query(
        `SELECT set_config('agentdb.scope', $1, true), set_config('agentdb.tenant_id', $2, true)`,
        [scope, tenantId],
      ),
      client.query<T>(sql, values),
    ]);
    for (const res of results) {
      if (res.status === 'rejected') {
        throw res.reason;
      }
    }
    const rows =
      results[2] && results[2].status === 'fulfilled'
        ? (results[2].value as { rows: T[] }).rows
        : [];
    await client.query('COMMIT');
    return rows;
  } catch (error) {
    await rollbackForReuse(client, error);
    throwIfPostgres(error);
  }
}

async function lookupIdentityV2(
  client: SqlClient,
  issuer: string,
  subject: string,
): Promise<DirectoryPrincipal | undefined> {
  return (
    await queryRows<DirectoryPrincipal>(
      client,
      `SELECT p.principal_id AS "principalId", p.kind, p.status
         FROM core.principal_identities pi
         JOIN core.principals p ON p.principal_id = pi.principal_id
        WHERE pi.issuer = lower(btrim($1))
          AND pi.subject = btrim($2)
          AND pi.revoked_at IS NULL
          AND p.status = 'active'
        LIMIT 1`,
      [issuer, subject],
    )
  )[0];
}

async function listActiveMembershipsV2(
  client: PoolClient,
  principalId: string,
): Promise<readonly DirectoryMembership[]> {
  return runReadOnlyPlatformQuery<DirectoryMembership>(
    client,
    `SELECT DISTINCT mb.tenant_id AS "tenantId"
       FROM core.memberships mb
      WHERE mb.principal_id = $1::uuid
        AND mb.revoked_at IS NULL
        AND mb.valid_from <= clock_timestamp()
        AND (mb.valid_until IS NULL OR mb.valid_until > clock_timestamp())
      ORDER BY mb.tenant_id`,
    [principalId],
  );
}

async function listActiveGrantsV2(
  client: PoolClient,
  principalId: string,
  tenantId?: string,
): Promise<readonly DirectoryGrant[]> {
  return runReadOnlyPlatformQuery<DirectoryGrant>(
    client,
    `SELECT cg.grant_id AS "grantId",
            cg.tenant_id AS "tenantId",
            cg.capability,
            cg.scope
       FROM core.capability_grants cg
      WHERE cg.principal_id = $1::uuid
        AND cg.revoked_at IS NULL
        AND ($2::uuid IS NULL OR cg.tenant_id = $2::uuid)
      ORDER BY cg.tenant_id, cg.capability, cg.grant_id`,
    [principalId, tenantId ?? null],
    tenantId ? 'tenant' : 'platform',
    tenantId ?? '',
  );
}

async function resolvePrincipalWithGrantsV2(
  client: PoolClient,
  issuer: string,
  subject: string,
): Promise<ResolvedPrincipalContext> {
  const rows = await runReadOnlyPlatformQuery<V2ResolvedRow>(
    client,
    `WITH matched AS (
       SELECT p.principal_id, p.kind, p.status
         FROM core.principal_identities pi
         JOIN core.principals p ON p.principal_id = pi.principal_id
        WHERE pi.issuer = lower(btrim($1))
          AND pi.subject = btrim($2)
          AND pi.revoked_at IS NULL
          AND p.status = 'active'
        LIMIT 1
     )
     SELECT m.principal_id AS "principalId",
            m.kind,
            m.status,
            COALESCE(
              (SELECT jsonb_agg(DISTINCT jsonb_build_object('tenantId', mb.tenant_id))
                 FROM core.memberships mb
                WHERE mb.principal_id = m.principal_id
                  AND mb.revoked_at IS NULL
                  AND mb.valid_from <= clock_timestamp()
                  AND (mb.valid_until IS NULL OR mb.valid_until > clock_timestamp())),
              '[]'::jsonb
            ) AS memberships,
            COALESCE(
              (SELECT jsonb_agg(
                        jsonb_build_object(
                          'grantId', cg.grant_id,
                          'tenantId', cg.tenant_id,
                          'capability', cg.capability,
                          'scope', cg.scope
                        )
                        ORDER BY cg.tenant_id, cg.capability, cg.grant_id
                      )
                 FROM core.capability_grants cg
                WHERE cg.principal_id = m.principal_id
                  AND cg.revoked_at IS NULL),
              '[]'::jsonb
            ) AS grants,
            COALESCE(
              (SELECT jsonb_agg(DISTINCT agm.group_id)
                 FROM core.agent_group_members agm
                WHERE agm.principal_id = m.principal_id
                  AND agm.revoked_at IS NULL),
              '[]'::jsonb
            ) AS "groupIds"
       FROM matched m`,
    [issuer, subject],
  );
  const first = rows[0];
  if (!first) {
    return { memberships: [], grants: [], groupIds: [] };
  }
  return {
    identity: {
      principalId: first.principalId,
      kind: first.kind,
      status: first.status,
    },
    memberships: Array.isArray(first.memberships) ? first.memberships : [],
    grants: Array.isArray(first.grants) ? first.grants : [],
    groupIds: Array.isArray(first.groupIds) ? first.groupIds : [],
  };
}

async function lookupIdentityLegacyOrV2(
  client: SqlClient,
  issuer: string,
  subject: string,
  state: { useV2Tables: boolean },
): Promise<DirectoryPrincipal | undefined> {
  if (state.useV2Tables) {
    return lookupIdentityV2(client, issuer, subject);
  }
  try {
    return (
      await client.query<DirectoryPrincipal>(
        `SELECT principal_id AS "principalId", kind, status
           FROM core.lookup_identity($1, $2)`,
        [issuer, subject],
      )
    ).rows[0];
  } catch (error) {
    if (!isUndefinedFunction(error)) throwIfPostgres(error);
    state.useV2Tables = true;
    return lookupIdentityV2(client, issuer, subject);
  }
}

async function listActiveMembershipsLegacyOrV2(
  client: PoolClient,
  principalId: string,
  state: { useV2Tables: boolean },
): Promise<readonly DirectoryMembership[]> {
  if (state.useV2Tables) {
    return listActiveMembershipsV2(client, principalId);
  }
  try {
    return (
      await client.query<DirectoryMembership>(
        `SELECT tenant_id AS "tenantId"
           FROM core.list_active_memberships($1::uuid)`,
        [principalId],
      )
    ).rows;
  } catch (error) {
    if (!isUndefinedFunction(error)) throwIfPostgres(error);
    state.useV2Tables = true;
    return listActiveMembershipsV2(client, principalId);
  }
}

async function resolvePrincipalLegacyOrV2(
  client: PoolClient,
  issuer: string,
  subject: string,
  state: { useV2Tables: boolean },
): Promise<{
  identity?: DirectoryPrincipal;
  memberships: readonly DirectoryMembership[];
  grants?: readonly DirectoryGrant[];
  groupIds?: readonly string[];
}> {
  if (state.useV2Tables) {
    return resolvePrincipalWithGrantsV2(client, issuer, subject);
  }
  let rows: (DirectoryPrincipal & { tenantId: string | null })[];
  try {
    rows = (
      await client.query<DirectoryPrincipal & { tenantId: string | null }>(
        `SELECT principal_id AS "principalId", kind, status, tenant_id AS "tenantId"
           FROM core.resolve_request_principal($1, $2)`,
        [issuer, subject],
      )
    ).rows;
  } catch (error) {
    if (!isUndefinedFunction(error)) throwIfPostgres(error);
    try {
      const identity = (
        await client.query<DirectoryPrincipal>(
          `SELECT principal_id AS "principalId", kind, status
             FROM core.lookup_identity($1, $2)`,
          [issuer, subject],
        )
      ).rows[0];
      if (!identity) return { memberships: [] };
      const memberships = await queryRows<DirectoryMembership>(
        client,
        `SELECT tenant_id AS "tenantId"
           FROM core.list_active_memberships($1::uuid)`,
        [identity.principalId],
      );
      return { identity, memberships };
    } catch (fallbackError) {
      if (!isUndefinedFunction(fallbackError)) throwIfPostgres(fallbackError);
      state.useV2Tables = true;
      return resolvePrincipalWithGrantsV2(client, issuer, subject);
    }
  }
  const first = rows[0];
  if (!first) return { memberships: [] };
  return {
    identity: { principalId: first.principalId, kind: first.kind, status: first.status },
    memberships: rows.flatMap((row) => (row.tenantId ? [{ tenantId: row.tenantId }] : [])),
  };
}

class AuthGrantCache {
  private readonly identityByKey = new Map<string, CacheEntry<DirectoryPrincipal>>();
  private readonly membershipsByPrincipal = new Map<
    string,
    CacheEntry<readonly DirectoryMembership[]>
  >();
  private readonly grantsByKey = new Map<string, CacheEntry<readonly DirectoryGrant[]>>();
  private readonly resolvedByKey = new Map<string, CacheEntry<ResolvedPrincipalContext>>();
  private readonly identityKeysByPrincipal = new Map<string, Set<string>>();
  private readonly grantKeysByPrincipal = new Map<string, Set<string>>();
  private readonly principalsByTenant = new Map<string, Set<string>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(ttlMs: number, maxEntries: number, now: () => number) {
    this.ttlMs = Math.max(0, ttlMs);
    this.maxEntries = Math.max(1, maxEntries);
    this.now = now;
  }

  get enabled(): boolean {
    return this.ttlMs > 0;
  }

  size(): number {
    return (
      this.identityByKey.size +
      this.membershipsByPrincipal.size +
      this.grantsByKey.size +
      this.resolvedByKey.size
    );
  }

  private enforceBound(): void {
    if (this.size() >= this.maxEntries) {
      this.clear();
    }
  }

  private indexIdentityKey(principalId: string, key: string): void {
    let keys = this.identityKeysByPrincipal.get(principalId);
    if (!keys) {
      keys = new Set();
      this.identityKeysByPrincipal.set(principalId, keys);
    }
    keys.add(key);
  }

  private indexGrantKey(principalId: string, key: string): void {
    let keys = this.grantKeysByPrincipal.get(principalId);
    if (!keys) {
      keys = new Set();
      this.grantKeysByPrincipal.set(principalId, keys);
    }
    keys.add(key);
  }

  private indexTenant(tenantId: string, principalId: string): void {
    let principals = this.principalsByTenant.get(tenantId);
    if (!principals) {
      principals = new Set();
      this.principalsByTenant.set(tenantId, principals);
    }
    principals.add(principalId);
  }

  getIdentity(issuer: string, subject: string): DirectoryPrincipal | undefined {
    if (!this.enabled) return undefined;
    const key = identityCacheKey(issuer, subject);
    const entry = this.identityByKey.get(key);
    if (!entry) return undefined;
    if (this.now() >= entry.expiresAt) {
      this.identityByKey.delete(key);
      return undefined;
    }
    return entry.value;
  }

  setIdentity(issuer: string, subject: string, value: DirectoryPrincipal): void {
    if (!this.enabled) return;
    this.enforceBound();
    const key = identityCacheKey(issuer, subject);
    this.identityByKey.set(key, { value, expiresAt: this.now() + this.ttlMs });
    this.indexIdentityKey(value.principalId, key);
  }

  getMemberships(principalId: string): readonly DirectoryMembership[] | undefined {
    if (!this.enabled) return undefined;
    const entry = this.membershipsByPrincipal.get(principalId);
    if (!entry) return undefined;
    if (this.now() >= entry.expiresAt) {
      this.membershipsByPrincipal.delete(principalId);
      return undefined;
    }
    return entry.value;
  }

  setMemberships(principalId: string, memberships: readonly DirectoryMembership[]): void {
    if (!this.enabled) return;
    this.enforceBound();
    this.membershipsByPrincipal.set(principalId, {
      value: memberships,
      expiresAt: this.now() + this.ttlMs,
    });
    for (const membership of memberships) {
      this.indexTenant(membership.tenantId, principalId);
    }
  }

  getGrants(principalId: string, tenantId?: string): readonly DirectoryGrant[] | undefined {
    if (!this.enabled) return undefined;
    const key = grantsCacheKey(principalId, tenantId);
    const entry = this.grantsByKey.get(key);
    if (!entry) return undefined;
    if (this.now() >= entry.expiresAt) {
      this.grantsByKey.delete(key);
      return undefined;
    }
    return entry.value;
  }

  setGrants(principalId: string, grants: readonly DirectoryGrant[], tenantId?: string): void {
    if (!this.enabled) return;
    this.enforceBound();
    const key = grantsCacheKey(principalId, tenantId);
    this.grantsByKey.set(key, { value: grants, expiresAt: this.now() + this.ttlMs });
    this.indexGrantKey(principalId, key);
    if (tenantId) {
      this.indexTenant(tenantId, principalId);
    }
    for (const grant of grants) {
      this.indexTenant(grant.tenantId, principalId);
    }
  }

  getResolved(issuer: string, subject: string): ResolvedPrincipalContext | undefined {
    if (!this.enabled) return undefined;
    const key = identityCacheKey(issuer, subject);
    const entry = this.resolvedByKey.get(key);
    if (!entry) return undefined;
    if (this.now() >= entry.expiresAt) {
      this.resolvedByKey.delete(key);
      return undefined;
    }
    return entry.value;
  }

  setResolved(issuer: string, subject: string, value: ResolvedPrincipalContext): void {
    if (!this.enabled || !value.identity) return;
    this.enforceBound();
    const key = identityCacheKey(issuer, subject);
    const expiresAt = this.now() + this.ttlMs;
    this.resolvedByKey.set(key, { value, expiresAt });
    this.identityByKey.set(key, { value: value.identity, expiresAt });
    this.membershipsByPrincipal.set(value.identity.principalId, {
      value: value.memberships,
      expiresAt,
    });
    const allGrantsKey = grantsCacheKey(value.identity.principalId);
    this.grantsByKey.set(allGrantsKey, { value: value.grants, expiresAt });
    this.indexIdentityKey(value.identity.principalId, key);
    this.indexGrantKey(value.identity.principalId, allGrantsKey);
    for (const membership of value.memberships) {
      this.indexTenant(membership.tenantId, value.identity.principalId);
    }
    for (const grant of value.grants) {
      this.indexTenant(grant.tenantId, value.identity.principalId);
    }
  }

  invalidatePrincipal(principalId: string): void {
    this.membershipsByPrincipal.delete(principalId);
    const identityKeys = this.identityKeysByPrincipal.get(principalId);
    if (identityKeys) {
      for (const key of identityKeys) {
        this.identityByKey.delete(key);
        this.resolvedByKey.delete(key);
      }
      this.identityKeysByPrincipal.delete(principalId);
    }
    const grantKeys = this.grantKeysByPrincipal.get(principalId);
    if (grantKeys) {
      for (const key of grantKeys) {
        this.grantsByKey.delete(key);
      }
      this.grantKeysByPrincipal.delete(principalId);
    }
  }

  invalidateTenant(tenantId: string): void {
    const principals = this.principalsByTenant.get(tenantId);
    if (principals) {
      for (const principalId of principals) {
        this.invalidatePrincipal(principalId);
      }
      this.principalsByTenant.delete(tenantId);
    }
    const suffix = `\0${tenantId}`;
    for (const key of [...this.grantsByKey.keys()]) {
      if (key.endsWith(suffix)) {
        this.grantsByKey.delete(key);
      }
    }
  }

  clear(): void {
    this.identityByKey.clear();
    this.membershipsByPrincipal.clear();
    this.grantsByKey.clear();
    this.resolvedByKey.clear();
    this.identityKeysByPrincipal.clear();
    this.grantKeysByPrincipal.clear();
    this.principalsByTenant.clear();
  }
}

async function openDefaultListenerClient(pool: Pool): Promise<RevocationListenerClient> {
  const poolOptions = (pool as unknown as { options?: ClientConfig }).options;
  if (poolOptions && typeof poolOptions === 'object') {
    const config: ClientConfig = {
      ...(poolOptions.host !== undefined ? { host: poolOptions.host } : {}),
      ...(poolOptions.port !== undefined ? { port: poolOptions.port } : {}),
      ...(poolOptions.database !== undefined ? { database: poolOptions.database } : {}),
      ...(poolOptions.user !== undefined ? { user: poolOptions.user } : {}),
      ...(poolOptions.password !== undefined ? { password: poolOptions.password } : {}),
      ...(poolOptions.ssl !== undefined ? { ssl: poolOptions.ssl } : {}),
      ...(poolOptions.connectionTimeoutMillis !== undefined
        ? { connectionTimeoutMillis: poolOptions.connectionTimeoutMillis }
        : {}),
    };
    const client = new pg.Client(config);
    await client.connect();
    return client;
  }
  return pool.connect();
}

async function disposeListenerClient(
  client: RevocationListenerClient,
  unlisten: boolean,
): Promise<void> {
  if (unlisten) {
    await client.query(`UNLISTEN ${AUTH_REVOCATION_CHANNEL}`).catch(() => undefined);
  }
  if (typeof client.end === 'function') {
    await client.end().catch(() => undefined);
  } else if (typeof client.release === 'function') {
    try {
      client.release(true);
    } catch {
      /* connection already discarded */
    }
  }
}

/**
 * Database-backed principal, membership, and capability grant directory with a
 * 3-second TTL in-process cache (zero Redis) invalidated instantaneously via
 * native PostgreSQL LISTEN agentdb_revocation and flushed on connection drop
 * and reconnect.
 */
export function createPrincipalMembershipDirectory(
  pool: Pool,
  telemetryOrOptions?: TelemetryPort | PrincipalDirectoryOptions,
  extraOptions?: PrincipalDirectoryOptions,
): PrincipalMembershipDirectoryAdapter {
  const options: PrincipalDirectoryOptions = isTelemetryPort(telemetryOrOptions)
    ? { ...extraOptions, telemetry: telemetryOrOptions }
    : { ...telemetryOrOptions, ...extraOptions };
  const telemetry = options.telemetry;
  const cache = new AuthGrantCache(
    options.cacheTtlMs ?? DEFAULT_AUTH_CACHE_TTL_MS,
    options.maxCacheEntries ?? DEFAULT_AUTH_CACHE_MAX_ENTRIES,
    options.now ?? Date.now,
  );
  const schemaState = { useV2Tables: false };

  let listenerClient: RevocationListenerClient | undefined;
  let listenerStartPromise: Promise<void> | undefined;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let reconnectAttempt = 0;
  let listening = false;
  let closed = false;

  const reconnectBaseDelayMs = Math.max(10, options.reconnectBaseDelayMs ?? 250);
  const reconnectMaxDelayMs = Math.max(reconnectBaseDelayMs, options.reconnectMaxDelayMs ?? 5_000);

  const invalidate = (target?: { principalId?: string; tenantId?: string }): void => {
    if (!target || (!target.principalId && !target.tenantId)) {
      cache.clear();
      return;
    }
    if (target.principalId) {
      cache.invalidatePrincipal(target.principalId);
    }
    if (target.tenantId) {
      cache.invalidateTenant(target.tenantId);
    }
  };

  const scheduleReconnect = (): void => {
    if (closed || reconnectTimer) return;
    const delay = Math.min(reconnectMaxDelayMs, reconnectBaseDelayMs * 2 ** reconnectAttempt);
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = undefined;
      if (closed) return;
      void startInvalidationListener().catch(() => {
        cache.clear();
        scheduleReconnect();
      });
    }, delay);
    reconnectTimer.unref?.();
  };

  const attachListener = async (): Promise<void> => {
    if (closed) return;
    const client = options.createListenerClient
      ? await options.createListenerClient()
      : await openDefaultListenerClient(pool);
    if (closed) {
      await disposeListenerClient(client, false);
      return;
    }

    let dropped = false;
    const handleNotification = (message: Notification): void => {
      if (message.channel !== AUTH_REVOCATION_CHANNEL) return;
      const parsed = parseRevocationPayload(message.payload);
      if (!parsed) {
        cache.clear();
        return;
      }
      invalidate(parsed);
      options.onRevocation?.(parsed);
    };

    const handleDrop = (): void => {
      if (dropped) return;
      dropped = true;
      listening = false;
      if (listenerClient === client) {
        listenerClient = undefined;
      }
      // Flush the entire in-process cache immediately when the LISTEN stream drops.
      cache.clear();
      void disposeListenerClient(client, false);
      scheduleReconnect();
    };

    client.on('notification', handleNotification);
    client.on('error', handleDrop);
    client.on('end', handleDrop);

    try {
      await client.query(`LISTEN ${AUTH_REVOCATION_CHANNEL}`);
    } catch (error) {
      dropped = true;
      cache.clear();
      await disposeListenerClient(client, false);
      throw error;
    }

    if (closed) {
      dropped = true;
      await disposeListenerClient(client, true);
      return;
    }

    listenerClient = client;
    listening = true;
    reconnectAttempt = 0;
    // Flush on connect/reconnect so any revocation missed while disconnected cannot linger.
    cache.clear();
  };

  const startInvalidationListener = async (): Promise<void> => {
    if (closed || listening) return;
    if (listenerStartPromise) return listenerStartPromise;
    listenerStartPromise = attachListener().finally(() => {
      listenerStartPromise = undefined;
    });
    return listenerStartPromise;
  };

  if (options.listenRevocations) {
    void startInvalidationListener().catch(() => {
      cache.clear();
      scheduleReconnect();
    });
  }

  return {
    async lookupIdentity(issuer, subject) {
      const cached = cache.getIdentity(issuer, subject);
      if (cached) return cached;
      const client = await checkoutTimed(pool, telemetry, 'identity');
      let discard = false;
      try {
        const identity = await lookupIdentityLegacyOrV2(client, issuer, subject, schemaState);
        if (identity) {
          cache.setIdentity(issuer, subject, identity);
        }
        return identity;
      } catch (error) {
        discard = hasUnknownQueryOutcome(error);
        throw error;
      } finally {
        client.release(discard);
      }
    },
    async listActiveMemberships(principalId) {
      const cached = cache.getMemberships(principalId);
      if (cached) return cached;
      const client = await checkoutTimed(pool, telemetry, 'memberships');
      let discard = false;
      try {
        const memberships = await listActiveMembershipsLegacyOrV2(client, principalId, schemaState);
        cache.setMemberships(principalId, memberships);
        return memberships;
      } catch (error) {
        discard = hasUnknownQueryOutcome(error);
        throw error;
      } finally {
        client.release(discard);
      }
    },
    async listActiveGrants(principalId, tenantId) {
      const cached = cache.getGrants(principalId, tenantId);
      if (cached) return cached;
      if (tenantId) {
        const allCached = cache.getGrants(principalId);
        if (allCached) {
          return allCached.filter((grant) => grant.tenantId === tenantId);
        }
      }
      const client = await checkoutTimed(pool, telemetry, 'memberships');
      let discard = false;
      try {
        const grants = await listActiveGrantsV2(client, principalId, tenantId);
        cache.setGrants(principalId, grants, tenantId);
        return grants;
      } catch (error) {
        discard = hasUnknownQueryOutcome(error);
        throw error;
      } finally {
        client.release(discard);
      }
    },
    async resolvePrincipal(issuer, subject) {
      const cachedResolved = cache.getResolved(issuer, subject);
      if (cachedResolved) {
        return cachedResolved.identity
          ? { identity: cachedResolved.identity, memberships: cachedResolved.memberships }
          : { memberships: [] };
      }
      const cachedIdentity = cache.getIdentity(issuer, subject);
      if (cachedIdentity) {
        const cachedMemberships = cache.getMemberships(cachedIdentity.principalId);
        if (cachedMemberships) {
          return { identity: cachedIdentity, memberships: cachedMemberships };
        }
      }
      const client = await checkoutTimed(pool, telemetry, 'identity');
      let discard = false;
      try {
        const resolved = await resolvePrincipalLegacyOrV2(client, issuer, subject, schemaState);
        if (resolved.identity) {
          if (resolved.grants !== undefined && resolved.groupIds !== undefined) {
            cache.setResolved(issuer, subject, {
              identity: resolved.identity,
              memberships: resolved.memberships,
              grants: resolved.grants,
              groupIds: resolved.groupIds,
            });
          } else {
            cache.setIdentity(issuer, subject, resolved.identity);
            cache.setMemberships(resolved.identity.principalId, resolved.memberships);
          }
          return { identity: resolved.identity, memberships: resolved.memberships };
        }
        return { memberships: [] };
      } catch (error) {
        discard = hasUnknownQueryOutcome(error);
        throw error;
      } finally {
        client.release(discard);
      }
    },
    async resolvePrincipalWithGrants(issuer, subject) {
      const cached = cache.getResolved(issuer, subject);
      if (cached) return cached;
      const client = await checkoutTimed(pool, telemetry, 'identity');
      let discard = false;
      try {
        const resolved = await resolvePrincipalWithGrantsV2(client, issuer, subject);
        if (resolved.identity) {
          cache.setResolved(issuer, subject, resolved);
        }
        return resolved;
      } catch (error) {
        discard = hasUnknownQueryOutcome(error);
        throw error;
      } finally {
        client.release(discard);
      }
    },
    startInvalidationListener,
    invalidate,
    getCacheSize: () => cache.size(),
    isListening: () => listening,
    async close() {
      closed = true;
      listening = false;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
      }
      cache.clear();
      const active = listenerClient;
      listenerClient = undefined;
      if (active) {
        await disposeListenerClient(active, true);
      }
    },
  };
}

export async function lookupPrincipalMemberships(
  pool: Pool,
  issuer: string,
  subject: string,
): Promise<{ identity?: DirectoryPrincipal; memberships: readonly DirectoryMembership[] }> {
  const directory = createPrincipalMembershipDirectory(pool, { cacheTtlMs: 0 });
  return directory.resolvePrincipal(issuer, subject);
}
