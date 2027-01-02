import { sign, generateKeyPairSync, type KeyObject } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  AuthError,
  assertProductionRequestAuthentication,
  createHttpJwksFetcher,
  createOidcRequestAuthenticator,
  createPoolWorkerCredentialVerifier,
  createProductionAuthAdapters,
  createProviderCallbackVerifier,
  createTestRequestAuthenticator,
  isPlatformScopeRoute,
  JwksCache,
  readPlatformAdminBinding,
  redactAuthMessage,
} from '@agentdb/deployment/auth';
import type { AgentDbDeploymentConfig, PrincipalMembershipDirectory } from '@agentdb/deployment';
import { assertValidDeploymentConfig, loadDeploymentConfig } from '@agentdb/deployment';

const ISSUER = 'https://idp.example';
const AUDIENCE = 'agentdb-api';
const TENANT_ID = '22222222-2222-2222-2222-222222222222';
const PRINCIPAL_ID = '33333333-3333-3333-3333-333333333333';
const WORKER_PRINCIPAL_ID = '44444444-4444-4444-4444-444444444444';
const KID = 'test-key';

function base64UrlEncode(value: Buffer | string): string {
  const buffer = typeof value === 'string' ? Buffer.from(value, 'utf8') : value;
  return buffer.toString('base64url');
}

function signJwt(
  privateKey: KeyObject,
  payload: Record<string, unknown>,
  header: Record<string, unknown>,
): string {
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = sign(null, Buffer.from(signingInput), privateKey);
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

function exportPublicJwk(publicKey: KeyObject, kid: string) {
  const der = publicKey.export({ format: 'der', type: 'spki' });
  return {
    kty: 'AKP' as const,
    kid,
    alg: 'ML-DSA-65' as const,
    pub: der.subarray(-1952).toString('base64url'),
  };
}

function createKeyMaterial() {
  const pair = generateKeyPairSync('ml-dsa-65');
  const publicJwk = exportPublicJwk(pair.publicKey, KID);
  return { ...pair, publicJwk };
}

function mockDirectory(
  overrides: Partial<PrincipalMembershipDirectory> = {},
): PrincipalMembershipDirectory {
  return {
    lookupIdentity: async () => ({
      principalId: PRINCIPAL_ID,
      kind: 'user',
      status: 'active',
    }),
    listActiveMemberships: async () => [{ tenantId: TENANT_ID }],
    ...overrides,
  };
}

function createAuthenticator(options: {
  directory?: PrincipalMembershipDirectory;
  keys?: ReturnType<typeof createKeyMaterial>;
  now?: () => number;
  issuer?: string;
  audiences?: readonly string[];
  algorithms?: readonly string[];
  jwksUri?: string;
  platformAdminBinding?: { issuer: string; subject: string };
}) {
  const keys = options.keys ?? createKeyMaterial();
  const jwksUri = options.jwksUri ?? 'https://idp.example/.well-known/jwks.json';
  const fetchImpl = vi.fn(async () => Response.json({ keys: [keys.publicJwk] }, { status: 200 }));
  const jwksCache = new JwksCache({
    ttlMs: 60_000,
    maxEntries: 4,
    fetcher: createHttpJwksFetcher(fetchImpl as typeof fetch),
    requireHttps: false,
  });
  const authenticator = createOidcRequestAuthenticator({
    config: {
      mode: 'test',
      issuer: options.issuer ?? ISSUER,
      audiences: options.audiences ?? [AUDIENCE],
      algorithms: options.algorithms ?? ['ML-DSA-65'],
      jwksUri,
      clockSkewSeconds: 30,
      jwksCacheTtlMs: 60_000,
      jwksCacheMaxEntries: 4,
    },
    directory: options.directory ?? mockDirectory(),
    jwksCache,
    platformAdminBinding: options.platformAdminBinding,
    now: options.now,
  });
  return { authenticator, keys, fetchImpl, jwksCache };
}

function validPayload(now: number): Record<string, unknown> {
  return {
    iss: ISSUER,
    sub: 'user-1',
    aud: AUDIENCE,
    exp: now + 3600,
    nbf: now - 10,
    iat: now - 10,
  };
}

function validEnv(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    AGENTDB_DEPLOYMENT_MODE: 'test',
    AGENTDB_PG_HOST: '127.0.0.1',
    POSTGRES_HOST_PORT: '55432',
    POSTGRES_DB: 'agentdb',
    AGENTDB_API_PRODUCT_PORT: '18080',
    AGENTDB_API_PROBE_PORT: '18081',
    AGENTDB_COORDINATOR_PRODUCT_PORT: '18082',
    AGENTDB_COORDINATOR_PROBE_PORT: '18083',
    AGENTDB_OIDC_ISSUER: ISSUER,
    AGENTDB_OIDC_AUDIENCE: AUDIENCE,
    AGENTDB_OIDC_ALGORITHMS: 'ML-DSA-65',
    AGENTDB_OIDC_JWKS_URI: 'https://idp.example/.well-known/jwks.json',
    AGENTDB_OIDC_CLOCK_SKEW_SECONDS: '30',
    AGENTDB_WORKER_CREDENTIAL: 'worker-secret',
    AGENTDB_PROVIDER_CALLBACK_SECRET: 'callback-secret',
    AGENTDB_PROVIDER_CALLBACK_REPLAY_WINDOW_SECONDS: '300',
    AGENTDB_OBJECT_STORE_ENDPOINT: 'http://127.0.0.1:9000',
    AGENTDB_OBJECT_STORE_BUCKET: 'agentdb-artifacts',
    AGENTDB_OBJECT_STORE_REGION: 'us-east-1',
    AGENTDB_OBJECT_STORE_ACCESS_KEY: 'access-key',
    AGENTDB_OBJECT_STORE_SECRET_KEY: 'secret-key',
    AGENTDB_PASSWORD_agentdb_api: 'api-core',
    AGENTDB_PASSWORD_agentdb_queue_api: 'api-queue',
    AGENTDB_PASSWORD_agentdb_coordinator: 'coord-core',
    AGENTDB_PASSWORD_agentdb_queue_coordinator: 'coord-queue',
    AGENTDB_PASSWORD_agentdb_migrator: 'migrator',
    AGENTDB_PASSWORD_agentdb_queue_migrator: 'queue-migrator',
    AGENTDB_TELEMETRY_EXPORTER: 'none',
    AGENTDB_RECOVERY_MODE: 'active',
    ...overrides,
  };
}

describe('deployment auth adapters', () => {
  it('accepts a valid jwt and resolves tenant scope from active membership', async () => {
    const now = 1_700_000_000;
    const { authenticator, keys } = createAuthenticator({ now: () => now });
    const token = signJwt(keys.privateKey, validPayload(now), {
      alg: 'ML-DSA-65',
      kid: KID,
      typ: 'JWT',
    });
    const context = await authenticator.authenticate({
      authorizationHeader: `Bearer ${token}`,
      path: '/v1/runs',
      requestId: 'req-1',
      correlationId: 'corr-1',
    });
    expect(context).toEqual({
      principalId: PRINCIPAL_ID,
      scope: 'tenant',
      tenantId: TENANT_ID,
      requestId: 'req-1',
      correlationId: 'corr-1',
    });
  });

  it('rejects wrong issuer, audience, algorithm, signature, and key', async () => {
    const now = 1_700_000_000;
    const { authenticator, keys } = createAuthenticator({ now: () => now });
    const baseHeader = { alg: 'ML-DSA-65', kid: KID, typ: 'JWT' };
    await expect(
      authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(keys.privateKey, { ...validPayload(now), iss: 'https://evil.example' }, baseHeader)}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
    await expect(
      authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(keys.privateKey, { ...validPayload(now), aud: 'other' }, baseHeader)}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
    await expect(
      authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(keys.privateKey, validPayload(now), { ...baseHeader, alg: 'HS256' })}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
    const otherKeys = createKeyMaterial();
    await expect(
      authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(otherKeys.privateKey, validPayload(now), baseHeader)}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
  });

  it('rejects expired, not-yet-valid, and future iat tokens with clock skew', async () => {
    const now = 1_700_000_000;
    const { authenticator, keys } = createAuthenticator({ now: () => now });
    const header = { alg: 'ML-DSA-65', kid: KID, typ: 'JWT' };
    const missingExpiry = validPayload(now);
    delete missingExpiry['exp'];
    await expect(
      authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(keys.privateKey, missingExpiry, header)}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
    await expect(
      authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(keys.privateKey, { ...validPayload(now), exp: now - 60 }, header)}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
    await expect(
      authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(keys.privateKey, { ...validPayload(now), nbf: now + 120 }, header)}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
    await expect(
      authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(keys.privateKey, { ...validPayload(now), iat: now + 120 }, header)}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
  });

  it('rejects oversized and malformed bearer tokens before cryptographic work', async () => {
    const { authenticator } = createAuthenticator({});
    const input = {
      path: '/v1/runs',
      requestId: 'req',
      correlationId: 'corr',
    };
    await expect(
      authenticator.authenticate({
        ...input,
        authorizationHeader: `Bearer ${'a'.repeat(16_385)}`,
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
    await expect(
      authenticator.authenticate({
        ...input,
        authorizationHeader: 'Bearer abc.@@@.abc',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
  });

  it('refreshes jwks once on unknown kid and fails closed when key remains missing', async () => {
    const now = 1_700_000_000;
    const keys = createKeyMaterial();
    let servedKid = 'missing';
    const fetchImpl = vi.fn(async () =>
      Response.json({ keys: [exportPublicJwk(keys.publicKey, servedKid)] }, { status: 200 }),
    );
    const jwksCache = new JwksCache({
      ttlMs: 60_000,
      maxEntries: 4,
      fetcher: createHttpJwksFetcher(fetchImpl as typeof fetch),
      requireHttps: false,
    });
    const authenticator = createOidcRequestAuthenticator({
      config: {
        mode: 'test',
        issuer: ISSUER,
        audiences: [AUDIENCE],
        algorithms: ['ML-DSA-65'],
        jwksUri: 'https://idp.example/jwks',
        clockSkewSeconds: 30,
        jwksCacheTtlMs: 60_000,
        jwksCacheMaxEntries: 4,
      },
      directory: mockDirectory(),
      jwksCache,
      now: () => now,
    });
    const token = signJwt(keys.privateKey, validPayload(now), {
      alg: 'ML-DSA-65',
      kid: KID,
      typ: 'JWT',
    });
    await expect(
      authenticator.authenticate({
        authorizationHeader: `Bearer ${token}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    servedKid = KID;
    const clock = vi.spyOn(Date, 'now');
    clock.mockReturnValue(Date.now() + 30_001);
    try {
      const accepted = await authenticator.authenticate({
        authorizationHeader: `Bearer ${token}`,
        path: '/v1/runs',
        requestId: 'req-2',
        correlationId: 'corr-2',
      });
      expect(accepted.scope).toBe('tenant');
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });

  it('fails closed when jwks fetch fails', async () => {
    const now = 1_700_000_000;
    const keys = createKeyMaterial();
    const fetchImpl = vi.fn(async () => Response.json({}, { status: 503 }));
    const jwksCache = new JwksCache({
      ttlMs: 60_000,
      maxEntries: 4,
      fetcher: createHttpJwksFetcher(fetchImpl as typeof fetch),
      requireHttps: false,
    });
    const authenticator = createOidcRequestAuthenticator({
      config: {
        mode: 'test',
        issuer: ISSUER,
        audiences: [AUDIENCE],
        algorithms: ['ML-DSA-65'],
        jwksUri: 'https://idp.example/jwks',
        clockSkewSeconds: 30,
        jwksCacheTtlMs: 60_000,
        jwksCacheMaxEntries: 4,
      },
      directory: mockDirectory(),
      jwksCache,
      now: () => now,
    });
    const token = signJwt(keys.privateKey, validPayload(now), {
      alg: 'ML-DSA-65',
      kid: KID,
      typ: 'JWT',
    });
    await expect(
      authenticator.authenticate({
        authorizationHeader: `Bearer ${token}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
  });

  it('rejects revoked identity, missing membership, and ambiguous tenant membership', async () => {
    const now = 1_700_000_000;
    const header = { alg: 'ML-DSA-65', kid: KID, typ: 'JWT' };
    const revoked = createAuthenticator({
      now: () => now,
      directory: mockDirectory({
        lookupIdentity: async () => ({
          principalId: PRINCIPAL_ID,
          kind: 'user',
          status: 'revoked',
        }),
      }),
    });
    await expect(
      revoked.authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(revoked.keys.privateKey, validPayload(now), header)}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });

    const noMembership = createAuthenticator({
      now: () => now,
      directory: mockDirectory({ listActiveMemberships: async () => [] }),
    });
    await expect(
      noMembership.authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(noMembership.keys.privateKey, validPayload(now), header)}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'permission_denied' });

    const ambiguous = createAuthenticator({
      now: () => now,
      directory: mockDirectory({
        listActiveMemberships: async () => [
          { tenantId: TENANT_ID },
          { tenantId: '99999999-9999-9999-9999-999999999999' },
        ],
      }),
    });
    await expect(
      ambiguous.authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(ambiguous.keys.privateKey, validPayload(now), header)}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'permission_denied' });
  });

  it('resolves principal and memberships in one directory call per request, never cached', async () => {
    const now = 1_700_000_000;
    const header = { alg: 'ML-DSA-65', kid: KID, typ: 'JWT' };
    let answer: Awaited<ReturnType<NonNullable<PrincipalMembershipDirectory['resolvePrincipal']>>> =
      {
        identity: { principalId: PRINCIPAL_ID, kind: 'user', status: 'active' },
        memberships: [{ tenantId: TENANT_ID }],
      };
    const resolvePrincipal = vi.fn(async () => answer);
    const lookupIdentity = vi.fn(async () => undefined);
    const listActiveMemberships = vi.fn(async () => []);
    const { authenticator, keys } = createAuthenticator({
      now: () => now,
      directory: { resolvePrincipal, lookupIdentity, listActiveMemberships },
    });
    const authenticate = () =>
      authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(keys.privateKey, validPayload(now), header)}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      });
    const context = await authenticate();
    expect(context).toMatchObject({ scope: 'tenant', tenantId: TENANT_ID });
    expect(resolvePrincipal).toHaveBeenCalledTimes(1);
    expect(resolvePrincipal).toHaveBeenCalledWith(ISSUER, 'user-1');
    expect(lookupIdentity).not.toHaveBeenCalled();
    expect(listActiveMemberships).not.toHaveBeenCalled();

    // Each revocation is seen by the very next request.
    answer = { identity: answer.identity, memberships: [] };
    await expect(authenticate()).rejects.toMatchObject({ code: 'permission_denied' });
    answer = {
      identity: { principalId: PRINCIPAL_ID, kind: 'user', status: 'revoked' },
      memberships: [{ tenantId: TENANT_ID }],
    };
    await expect(authenticate()).rejects.toMatchObject({ code: 'authentication_required' });
    answer = { memberships: [] };
    await expect(authenticate()).rejects.toMatchObject({ code: 'authentication_required' });
    expect(resolvePrincipal).toHaveBeenCalledTimes(4);
    expect(lookupIdentity).not.toHaveBeenCalled();
    expect(listActiveMemberships).not.toHaveBeenCalled();
  });

  it('enforces platform admin binding and admin route scope', async () => {
    const now = 1_700_000_000;
    const header = { alg: 'ML-DSA-65', kid: KID, typ: 'JWT' };
    const adminDirectory = mockDirectory({
      lookupIdentity: async () => ({
        principalId: PRINCIPAL_ID,
        kind: 'platform_admin',
        status: 'active',
      }),
      listActiveMemberships: async () => [],
    });
    const bound = createAuthenticator({
      now: () => now,
      directory: adminDirectory,
      platformAdminBinding: { issuer: ISSUER, subject: 'admin-user' },
    });
    const adminPayload = { ...validPayload(now), sub: 'admin-user' };
    const adminContext = await bound.authenticator.authenticate({
      authorizationHeader: `Bearer ${signJwt(bound.keys.privateKey, adminPayload, header)}`,
      path: '/v1/admin/tenants',
      requestId: 'req',
      correlationId: 'corr',
    });
    expect(adminContext.scope).toBe('platform');

    await expect(
      bound.authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(bound.keys.privateKey, validPayload(now), header)}`,
        path: '/v1/admin/tenants',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'permission_denied' });
  });

  it('denies platform scope to every non-administrator and pins it to the bound admin', async () => {
    const now = 1_700_000_000;
    const header = { alg: 'ML-DSA-65', kid: KID, typ: 'JWT' };
    const OTHER_TENANT = '99999999-9999-9999-9999-999999999999';
    const DEAD_ROW = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const identityOf = (kind: string) => async () => ({
      principalId: PRINCIPAL_ID,
      kind,
      status: 'active',
    });
    const call = (
      auth: ReturnType<typeof createAuthenticator>,
      path: string,
      sub = 'user-1',
      iss = ISSUER,
    ) =>
      auth.authenticator.authenticate({
        authorizationHeader: `Bearer ${signJwt(
          auth.keys.privateKey,
          { ...validPayload(now), sub, iss },
          header,
        )}`,
        path,
        requestId: 'req',
        correlationId: 'corr',
      });

    // A tenant member (any non-admin kind) never reaches the admin surface, with or without
    // a membership, and the dead-letter operator routes stay tenant scoped for it.
    for (const kind of ['user', 'service', 'agent', 'PLATFORM_ADMIN', 'platform_admin ']) {
      const member = createAuthenticator({
        now: () => now,
        directory: mockDirectory({ lookupIdentity: identityOf(kind) }),
      });
      await expect(call(member, '/v1/admin/tenants')).rejects.toMatchObject({
        code: 'permission_denied',
      });
      await expect(call(member, `/v1/queue/dead/${DEAD_ROW}/redrive`)).resolves.toMatchObject({
        scope: 'tenant',
        tenantId: TENANT_ID,
      });
    }

    // Worker routes never accept an OIDC bearer, whatever the principal kind.
    for (const kind of ['user', 'platform_admin']) {
      const anyone = createAuthenticator({
        now: () => now,
        directory: mockDirectory({ lookupIdentity: identityOf(kind) }),
      });
      await expect(call(anyone, '/v1/worker/attempts/x/heartbeat')).rejects.toMatchObject({
        code: 'authentication_required',
      });
    }

    // Outside the platform routes an administrator acts only in the one tenant it belongs
    // to: no membership, or memberships in two tenants, is denied, never widened to platform.
    const memberships: { tenantId: string }[][] = [
      [],
      [{ tenantId: TENANT_ID }, { tenantId: OTHER_TENANT }],
    ];
    for (const list of memberships) {
      const admin = createAuthenticator({
        now: () => now,
        directory: mockDirectory({
          lookupIdentity: identityOf('platform_admin'),
          listActiveMemberships: async () => list,
        }),
        platformAdminBinding: { issuer: ISSUER, subject: 'admin-user' },
      });
      await expect(call(admin, '/v1/runs', 'admin-user')).rejects.toMatchObject({
        code: 'permission_denied',
      });
      await expect(call(admin, '/v1/queue/dead', 'admin-user')).rejects.toMatchObject({
        code: 'permission_denied',
      });
    }
    const memberAdmin = createAuthenticator({
      now: () => now,
      directory: mockDirectory({ lookupIdentity: identityOf('platform_admin') }),
      platformAdminBinding: { issuer: ISSUER, subject: 'admin-user' },
    });
    const tenantContext = await call(memberAdmin, '/v1/runs', 'admin-user');
    expect(tenantContext).toMatchObject({ scope: 'tenant', tenantId: TENANT_ID });
    await expect(
      call(memberAdmin, `/v1/queue/dead/${DEAD_ROW}/discard`, 'admin-user'),
    ).resolves.toMatchObject({ scope: 'platform' });
    expect(await call(memberAdmin, '/v1/admin/tenants', 'admin-user')).not.toHaveProperty(
      'tenantId',
    );
    // A token from a differently spelled issuer fails the issuer policy before any binding.
    await expect(
      call(memberAdmin, '/v1/admin/tenants', 'admin-user', 'HTTPS://IDP.EXAMPLE'),
    ).rejects.toMatchObject({ code: 'authentication_required' });
    // A different subject holding the platform_admin kind is denied on every route,
    // including tenant routes where it has a membership.
    for (const path of ['/v1/admin/tenants', '/v1/runs', `/v1/queue/dead/${DEAD_ROW}/redrive`]) {
      await expect(call(memberAdmin, path, 'Admin-User')).rejects.toMatchObject({
        code: 'permission_denied',
      });
    }
  });

  it('matches only the exact platform-scope routes', () => {
    const row = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    expect(isPlatformScopeRoute('/v1/admin/tenants')).toBe(true);
    expect(isPlatformScopeRoute(`/v1/queue/dead/${row}/redrive`)).toBe(true);
    expect(isPlatformScopeRoute(`/v1/queue/dead/${row}/discard`)).toBe(true);
    for (const path of [
      '/v1/admin',
      '/v1/administrators/x',
      '/V1/admin/tenants',
      '/v1//admin/tenants',
      '/x/v1/admin/tenants',
      '/v1/queue/dead',
      `/v1/queue/dead/${row}`,
      `/v1/queue/dead/${row.toUpperCase()}/redrive`,
      `/v1/queue/dead/${row}/redrive/extra`,
      `/v1/queue/dead/${row}/redrive?x=1`,
      `/v1/queue/dead/${row}/purge`,
      `/v1/queue/dead/${row.replace(/-/g, '')}/redrive`,
      `/v1/queue/dead/../admin/${row}/redrive`,
    ]) {
      expect(isPlatformScopeRoute(path), path).toBe(false);
    }
  });

  it('reads the platform admin binding only as a complete issuer/subject pair', () => {
    expect(readPlatformAdminBinding({})).toBeUndefined();
    expect(
      readPlatformAdminBinding({
        AGENTDB_PLATFORM_ADMIN_ISSUER: '',
        AGENTDB_PLATFORM_ADMIN_SUBJECT: '   ',
      }),
    ).toBeUndefined();
    expect(
      readPlatformAdminBinding({
        AGENTDB_PLATFORM_ADMIN_ISSUER: ` ${ISSUER} `,
        AGENTDB_PLATFORM_ADMIN_SUBJECT: ' admin-user ',
      }),
    ).toEqual({ issuer: ISSUER, subject: 'admin-user' });
    for (const env of [
      { AGENTDB_PLATFORM_ADMIN_ISSUER: ISSUER },
      { AGENTDB_PLATFORM_ADMIN_SUBJECT: 'admin-user' },
      { AGENTDB_PLATFORM_ADMIN_ISSUER: ISSUER, AGENTDB_PLATFORM_ADMIN_SUBJECT: ' ' },
      { AGENTDB_PLATFORM_ADMIN_ISSUER: '\t', AGENTDB_PLATFORM_ADMIN_SUBJECT: 'admin-user' },
    ]) {
      expect(() => readPlatformAdminBinding(env)).toThrow(/must be set together/);
    }
  });

  it('verifies pool worker credentials without accepting caller tenant identity', async () => {
    const verifier = createPoolWorkerCredentialVerifier({
      credential: 'worker-secret',
      workerPrincipalId: WORKER_PRINCIPAL_ID,
    });
    const accepted = await verifier.verify({
      authorizationHeader: 'Bearer worker-secret',
      requestId: 'req',
      correlationId: 'corr',
    });
    expect(accepted.workerPrincipalId).toBe(WORKER_PRINCIPAL_ID);
    await expect(
      verifier.verify({
        authorizationHeader: 'Bearer wrong-secret',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
  });

  it('verifies provider callbacks with replay protection and rejects stale or duplicate deliveries', async () => {
    const now = 1_700_000_000;
    const body = Buffer.from(
      JSON.stringify({
        credentialAccount: 'acct',
        operation: 'op',
        idempotencyKey: 'key',
        deliveryId: 'delivery-1',
        result: 'succeeded',
      }),
      'utf8',
    );
    const verifier = createProviderCallbackVerifier({
      providerSecrets: new Map([['payments', 'callback-secret']]),
      replayWindowSeconds: 300,
      replayCacheMaxEntries: 100,
      now: () => now,
    });
    const timestamp = String(now);
    const path = '/v1/provider-callbacks/payments';
    const { createHmac } = await import('node:crypto');
    const signature = createHmac('sha256', 'callback-secret')
      .update(
        Buffer.concat([
          Buffer.from(`agentdb-provider-callback.v2\nPOST\n${path}\n${timestamp}\n`, 'utf8'),
          body,
        ]),
      )
      .digest('hex');
    const accepted = await verifier.verify({
      signatureHeader: signature,
      timestampHeader: timestamp,
      method: 'POST',
      path,
      body,
      requestId: 'req',
      correlationId: 'corr',
    });
    expect(accepted).toEqual({
      providerId: 'payments',
      callbackId: 'delivery-1',
      requestId: 'req',
      correlationId: 'corr',
    });
    await expect(
      verifier.verify({
        signatureHeader: signature,
        timestampHeader: timestamp,
        method: 'POST',
        path,
        body,
        requestId: 'req-2',
        correlationId: 'corr-2',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
    await expect(
      verifier.verify({
        signatureHeader: 'deadbeef',
        timestampHeader: timestamp,
        method: 'POST',
        path,
        body,
        requestId: 'req-3',
        correlationId: 'corr-3',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
    await expect(
      verifier.verify({
        signatureHeader: signature,
        timestampHeader: String(now - 400),
        method: 'POST',
        path,
        body,
        requestId: 'req-4',
        correlationId: 'corr-4',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
  });

  it('redacts token and secret fragments from auth errors', () => {
    const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature';
    const redacted = redactAuthMessage(`Bearer ${token} secret=top-secret`);
    expect(redacted).not.toContain(token);
    expect(redacted).not.toContain('top-secret');
    expect(redacted).toContain('[redacted]');
    const error = new AuthError('authentication_required', `invalid Bearer ${token}`);
    expect(error.message).not.toContain(token);
  });

  it('rejects test-only request authenticator in production composition', () => {
    const testAuth = createTestRequestAuthenticator({
      directory: mockDirectory(),
      mappings: new Map([['token-a', { issuer: ISSUER, subject: 'user-1' }]]),
    });
    expect(() => assertProductionRequestAuthentication(testAuth, 'production')).toThrow(
      /test-only request authentication adapter forbidden/,
    );
    expect(() => assertProductionRequestAuthentication(testAuth, 'test')).not.toThrow();
  });

  it('builds production adapters with readiness metadata and https jwks policy', async () => {
    const config = assertValidDeploymentConfig(loadDeploymentConfig({ env: validEnv() }));
    const keys = createKeyMaterial();
    const fetchImpl = vi.fn(async () => Response.json({ keys: [keys.publicJwk] }, { status: 200 }));
    const adapters = createProductionAuthAdapters({
      config,
      env: validEnv(),
      directory: mockDirectory(),
      workerPrincipalId: WORKER_PRINCIPAL_ID,
      fetchImpl: fetchImpl as typeof fetch,
    });
    const readiness = adapters.readiness();
    expect(readiness.oidc.issuer).toBe(ISSUER);
    expect(readiness.worker.configured).toBe(true);
    expect(readiness.providerCallback.configured).toBe(true);
    const now = Math.floor(Date.now() / 1000);
    const token = signJwt(keys.privateKey, validPayload(now), {
      alg: 'ML-DSA-65',
      kid: KID,
      typ: 'JWT',
    });
    const context = await adapters.requestAuthentication.authenticate({
      authorizationHeader: `Bearer ${token}`,
      path: '/v1/runs',
      requestId: 'req',
      correlationId: 'corr',
    });
    expect(context.tenantId).toBe(TENANT_ID);

    const productionConfig: AgentDbDeploymentConfig = {
      ...config,
      mode: 'production',
      oidc: { ...config.oidc, jwksUri: 'http://insecure.example/jwks.json' },
    };
    const production = createProductionAuthAdapters({
      config: productionConfig,
      env: validEnv({ AGENTDB_DEPLOYMENT_MODE: 'production', AGENTDB_OIDC_ISSUER: ISSUER }),
      directory: mockDirectory(),
      workerPrincipalId: WORKER_PRINCIPAL_ID,
      fetchImpl: fetchImpl as typeof fetch,
    });
    await expect(
      production.requestAuthentication.authenticate({
        authorizationHeader: `Bearer ${token}`,
        path: '/v1/runs',
        requestId: 'req',
        correlationId: 'corr',
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
  });
});
