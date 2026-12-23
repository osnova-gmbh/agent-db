import { createHmac } from 'node:crypto';
import { chmod, mkdtemp, rm, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProviderCallbackVerificationPort } from '@agentdb/application';
import type { AgentDbDeploymentConfig } from '@agentdb/deployment';
import {
  createHttpJwksFetcher,
  createProviderCallbackVerifier,
  isPlatformScopeRoute,
  jwksTlsOptions,
  parseProviderCallbackSecrets,
  providerCallbackSigningInput,
  resolveRequestScope,
  signProviderCallback,
} from '@agentdb/deployment/auth';
import type { PrincipalMembershipDirectory, ResolvedPrincipal } from '@agentdb/deployment/auth';
import {
  CANONICAL_TENANT_RLS_EXPRESSION,
  tenantTableContractViolations,
  type ModuleTableFacts,
} from '../../packages/database/src/commands/module-control.ts';
import { authenticateHttpRequest } from '../../services/api/src/auth-edge.ts';
import { providerTlsOptions } from '../../services/coordinator/src/http-provider.ts';
import {
  assertModuleSocketPlatform,
  assertPrivateModuleSocketDirectory,
  MODULE_SOCKET_WINDOWS_REFUSAL,
  moduleControlRuntime,
  serveModuleControl,
} from '../../services/agentdb/src/wiring/module-control.ts';

const ITEM = '0b4f3c9e-2a1d-4c3b-9f00-1234567890ab';
const TENANT = '22222222-2222-2222-2222-222222222222';

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

describe('M5: platform scope only on platform routes', () => {
  const admin: ResolvedPrincipal = { principalId: 'p', kind: 'platform_admin', status: 'active' };
  const user: ResolvedPrincipal = { principalId: 'u', kind: 'user', status: 'active' };
  function directory(memberships: { tenantId: string }[]): PrincipalMembershipDirectory {
    return {
      lookupIdentity: async () => undefined,
      listActiveMemberships: async () => memberships,
    };
  }
  const resolve = (
    path: string,
    identity: ResolvedPrincipal,
    memberships: { tenantId: string }[] = [],
  ) =>
    resolveRequestScope({
      path,
      issuer: 'https://idp.example',
      subject: 'admin',
      identity,
      directory: directory(memberships),
    });

  it('classifies the platform routes', () => {
    expect(isPlatformScopeRoute('/v1/admin/tenants')).toBe(true);
    expect(isPlatformScopeRoute(`/v1/queue/dead/${ITEM}/redrive`)).toBe(true);
    expect(isPlatformScopeRoute(`/v1/queue/dead/${ITEM}/discard`)).toBe(true);
    for (const path of [
      '/v1/queue/dead',
      '/v1/queue/stats',
      '/v1/outbox/dead',
      `/v1/outbox/dead/${ITEM}/redrive`,
      '/v1/cases',
      '/v1/administrator',
      `/v1/queue/dead/${ITEM}/redrive/x`,
    ])
      expect(isPlatformScopeRoute(path), path).toBe(false);
  });

  it('gives a platform administrator platform scope on admin and operator routes', async () => {
    await expect(resolve('/v1/admin/tenants', admin)).resolves.toEqual({ scope: 'platform' });
    await expect(resolve(`/v1/queue/dead/${ITEM}/redrive`, admin)).resolves.toEqual({
      scope: 'platform',
    });
  });

  it('never gives platform scope on a tenant route such as the dead-letter list', async () => {
    for (const path of ['/v1/queue/dead', '/v1/cases', '/v1/outbox/dead']) {
      await expect(resolve(path, admin)).rejects.toMatchObject({ code: 'permission_denied' });
      await expect(resolve(path, admin, [{ tenantId: TENANT }])).resolves.toEqual({
        scope: 'tenant',
        tenantId: TENANT,
      });
    }
  });

  it('keeps non-administrators out of admin routes and in tenant scope elsewhere', async () => {
    await expect(resolve('/v1/admin/tenants', user, [{ tenantId: TENANT }])).rejects.toMatchObject({
      code: 'permission_denied',
    });
    await expect(
      resolve(`/v1/queue/dead/${ITEM}/redrive`, user, [{ tenantId: TENANT }]),
    ).resolves.toEqual({ scope: 'tenant', tenantId: TENANT });
  });
});

describe('M7: exact module table RLS contract', () => {
  const good: ModuleTableFacts = {
    relname: 'notes',
    relrowsecurity: true,
    relforcerowsecurity: true,
    firstPk: 'tenant_id',
    policies: [
      {
        name: 'notes_isolation',
        permissive: true,
        command: '*',
        using: CANONICAL_TENANT_RLS_EXPRESSION,
        withCheck: CANONICAL_TENANT_RLS_EXPRESSION,
      },
    ],
  };
  const codes = (facts: ModuleTableFacts) =>
    tenantTableContractViolations('tenant_t_x', facts).map((v) => v.code);
  const policy = good.policies[0]!;

  it('accepts exactly one canonical permissive FOR ALL policy with forced RLS', () => {
    expect(CANONICAL_TENANT_RLS_EXPRESSION).toBe('core.tenant_visible(tenant_id)');
    expect(codes(good)).toEqual([]);
  });

  it.each([
    ['an OR-widened USING', { using: '(true OR core.tenant_visible(tenant_id))' }],
    ['an OR-widened WITH CHECK', { withCheck: 'core.tenant_visible(tenant_id) OR true' }],
    ['an unqualified function', { using: 'tenant_visible(tenant_id)' }],
    ['another column', { using: 'core.tenant_visible(owner_id)' }],
    ['a missing WITH CHECK', { withCheck: null }],
    ['a restrictive policy', { permissive: false }],
    ['a SELECT-only policy', { command: 'r' }],
  ])('rejects %s', (_label, change) => {
    expect(codes({ ...good, policies: [{ ...policy, ...change }] })).toEqual([
      'MISSING_GUC_RLS_POLICY',
    ]);
  });

  it('rejects an extra permissive policy and a table without policy', () => {
    const open = { ...policy, name: 'z_open', using: 'true', withCheck: 'true' };
    expect(codes({ ...good, policies: [policy, open] })).toEqual(['MISSING_GUC_RLS_POLICY']);
    expect(codes({ ...good, policies: [policy, policy] })).toEqual(['MISSING_GUC_RLS_POLICY']);
    expect(codes({ ...good, policies: [] })).toEqual(['MISSING_GUC_RLS_POLICY']);
  });

  it('requires both relrowsecurity and relforcerowsecurity', () => {
    expect(codes({ ...good, relforcerowsecurity: false })).toEqual(['RLS_NOT_FORCED']);
    expect(codes({ ...good, relrowsecurity: false })).toEqual(['RLS_NOT_FORCED']);
    expect(codes({ ...good, firstPk: 'id' })).toEqual(['PRIMARY_KEY_NOT_TENANT_FIRST']);
  });
});

describe('M6: module-control socket is private to the service user', () => {
  async function privateDir(mode: number): Promise<string> {
    const parent = await mkdtemp(join(tmpdir(), 'agentdb-modsock-'));
    cleanups.push(() => rm(parent, { recursive: true, force: true }));
    const dir = join(parent, 'control');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(dir);
    await chmod(dir, mode);
    return dir;
  }
  const config = {
    core: { host: '127.0.0.1', port: 5432, database: 'agentdb' },
    migrator: { role: 'agentdb_migrator', password: { envVar: 'FIXTURE_MIGRATOR_PASSWORD' } },
  } as unknown as AgentDbDeploymentConfig;
  const env = (socket: string): NodeJS.ProcessEnv => ({
    AGENTDB_DEPLOYMENT_MODE: 'test',
    AGENTDB_MODULE_SOCKET: socket,
    FIXTURE_MIGRATOR_PASSWORD: 'fixture',
  });

  // The socket's privacy rests on POSIX ownership and modes: on POSIX the exact modes are
  // checked; on Windows (named pipes, no file modes) the socket is refused, fail closed.
  const POSIX = process.platform !== 'win32';
  const windowsRefusal = /not supported on Windows/;
  const moduleInput = {
    tenantId: TENANT,
    actorPrincipalId: ITEM,
    moduleKey: 'fixture.module',
    version: '1.0.0',
    sql: 'SELECT 1',
  };
  /** Stands in for the in-process migrator runner and records whether the API used it. */
  function runnerSpy() {
    const withMigrator = vi.fn(async () => {
      throw new Error('in-process migrator runner');
    });
    const runner = vi.fn(() => ({ withMigrator, config: {} }));
    return {
      runner: runner as unknown as Parameters<typeof moduleControlRuntime>[3],
      withMigrator,
    };
  }
  const withoutSocket = (socket: string): NodeJS.ProcessEnv => {
    const { AGENTDB_MODULE_SOCKET: _socket, ...rest } = env(socket);
    void _socket;
    return rest;
  };

  it('refuses every module apply on win32 and never reads the migrator login', async () => {
    const socket = join(tmpdir(), `agentdb-modsock-absent-${process.pid}`, 'apply.sock');
    expect(MODULE_SOCKET_WINDOWS_REFUSAL).toMatch(/Linux service image/);
    expect(MODULE_SOCKET_WINDOWS_REFUSAL).not.toMatch(/API process|leave AGENTDB_MODULE_SOCKET/);
    const spy = runnerSpy();
    // Without a socket: the API starts, and each apply is refused with the typed error.
    for (const environment of [withoutSocket(socket), {}]) {
      const runtime = moduleControlRuntime(config, environment, 'win32', spy.runner);
      await expect(runtime.apply(moduleInput)).rejects.toMatchObject({
        code: 'module_control_unavailable',
        detail: MODULE_SOCKET_WINDOWS_REFUSAL,
      });
    }
    // With a socket: the API refuses to start, before any filesystem access.
    expect(() => moduleControlRuntime(config, env(socket), 'win32', spy.runner)).toThrow(
      windowsRefusal,
    );
    expect(spy.runner).not.toHaveBeenCalled();
    expect(spy.withMigrator).not.toHaveBeenCalled();
  });

  it('keeps the POSIX in-process path when no socket is configured', async () => {
    const spy = runnerSpy();
    const runtime = moduleControlRuntime(config, withoutSocket('unused'), 'linux', spy.runner);
    await expect(runtime.apply(moduleInput)).rejects.toThrow('in-process migrator runner');
    expect(spy.runner).toHaveBeenCalledTimes(1);
    expect(spy.withMigrator).toHaveBeenCalledTimes(1);
  });

  it('refuses the socket for win32 on every platform, before touching the filesystem', async () => {
    expect(() => assertModuleSocketPlatform('win32')).toThrow(windowsRefusal);
    expect(() => assertModuleSocketPlatform('linux')).not.toThrow();
    expect(() => assertModuleSocketPlatform('darwin')).not.toThrow();
    const missing = join(tmpdir(), `agentdb-modsock-absent-${process.pid}`, 'apply.sock');
    await expect(assertPrivateModuleSocketDirectory(missing, 'win32')).rejects.toThrow(
      windowsRefusal,
    );
  });

  if (POSIX) {
    it('accepts an owner-only directory and refuses group or world writable ones', async () => {
      await expect(
        assertPrivateModuleSocketDirectory(join(await privateDir(0o700), 'apply.sock')),
      ).resolves.toBeUndefined();
      for (const mode of [0o770, 0o722, 0o777, 0o1777]) {
        await expect(
          assertPrivateModuleSocketDirectory(join(await privateDir(mode), 'apply.sock')),
        ).rejects.toThrow(/group or world writable/);
      }
    });

    it('creates the socket 0600 and refuses to start in a writable directory', async () => {
      const socket = join(await privateDir(0o700), 'apply.sock');
      const server: Server = await serveModuleControl(config, env(socket));
      cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
      const info = await stat(socket);
      expect(info.isSocket()).toBe(true);
      expect(info.mode & 0o777).toBe(0o600);

      const exposed = join(await privateDir(0o777), 'apply.sock');
      await expect(serveModuleControl(config, env(exposed))).rejects.toThrow(
        /group or world writable/,
      );
      await expect(stat(exposed)).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('never falls back to the in-process runner when a configured socket fails its checks', async () => {
      const spy = runnerSpy();
      const exposed = join(await privateDir(0o777), 'apply.sock');
      await expect(
        moduleControlRuntime(config, env(exposed), 'linux', spy.runner).apply(moduleInput),
      ).rejects.toThrow(/group or world writable/);
      const absent = join(await privateDir(0o700), 'apply.sock');
      await expect(
        moduleControlRuntime(config, env(absent), 'linux', spy.runner).apply(moduleInput),
      ).rejects.toMatchObject({ code: 'ENOENT' });
      expect(spy.runner).not.toHaveBeenCalled();
      expect(spy.withMigrator).not.toHaveBeenCalled();
    });
  } else {
    it('refuses a socket directory on Windows, even an owner-only one', async () => {
      for (const mode of [0o700, 0o777]) {
        await expect(
          assertPrivateModuleSocketDirectory(join(await privateDir(mode), 'apply.sock')),
        ).rejects.toThrow(windowsRefusal);
      }
    });

    it('refuses to start module control on Windows and leaves no socket behind', async () => {
      const socket = join(await privateDir(0o700), 'apply.sock');
      await expect(serveModuleControl(config, env(socket))).rejects.toThrow(windowsRefusal);
      await expect(stat(socket)).rejects.toMatchObject({ code: 'ENOENT' });
      // An API configured with the socket refuses to start; without it, it refuses each apply.
      expect(() => moduleControlRuntime(config, env(socket))).toThrow(windowsRefusal);
      await expect(
        moduleControlRuntime(config, withoutSocket(socket)).apply(moduleInput),
      ).rejects.toMatchObject({ code: 'module_control_unavailable' });
    });
  }
});

describe('M8: JWKS and provider fetches use PQ TLS and never follow redirects', () => {
  it('sets TLS 1.3 only, the hybrid group, peer verification and an optional pinned CA', () => {
    for (const options of [jwksTlsOptions({ ca: 'PEM' }), providerTlsOptions('PEM')]) {
      expect(options).toMatchObject({
        minVersion: 'TLSv1.3',
        maxVersion: 'TLSv1.3',
        ecdhCurve: 'X25519MLKEM768',
        rejectUnauthorized: true,
        ca: 'PEM',
      });
    }
    expect(jwksTlsOptions()).not.toHaveProperty('ca');
  });

  it('passes redirect: error to an injected fetch', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ keys: [] }));
    await createHttpJwksFetcher(fetchImpl as unknown as typeof fetch).fetch(
      'https://idp.example/jwks',
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://idp.example/jwks',
      expect.objectContaining({ method: 'GET', redirect: 'error' }),
    );
  });

  it('the default client fails a redirect without following it', async () => {
    const seen: string[] = [];
    const server = createServer((req: IncomingMessage, res) => {
      seen.push(req.url ?? '');
      if (req.url === '/jwks') {
        res.writeHead(302, { location: '/elsewhere' });
        res.end();
      } else res.end(JSON.stringify({ keys: [] }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('listen failed');
    const base = `http://127.0.0.1:${address.port}`;
    const fetcher = createHttpJwksFetcher();
    await expect(fetcher.fetch(`${base}/jwks`)).rejects.toThrow('jwks fetch failed');
    expect(seen).toEqual(['/jwks']);
    await expect(fetcher.fetch(`${base}/ok`)).resolves.toEqual({ keys: [] });
  });
});

describe('M4: provider callbacks are signed per provider over method, path, time and body', () => {
  const now = 1_700_000_000;
  const timestamp = String(now);
  const body = Buffer.from(JSON.stringify({ deliveryId: 'delivery-1' }), 'utf8');
  const path = '/v1/provider-callbacks/payments';
  const verifier = () =>
    createProviderCallbackVerifier({
      providerSecrets: new Map([
        ['payments', 'payments-secret'],
        ['mail', 'mail-secret'],
      ]),
      replayWindowSeconds: 300,
      replayCacheMaxEntries: 100,
      now: () => now,
    });
  const verify = (
    v: ProviderCallbackVerificationPort,
    overrides: Partial<{ method: string; path: string; signature: string }> = {},
  ) =>
    v.verify({
      signatureHeader:
        overrides.signature ??
        signProviderCallback('payments-secret', 'POST', path, timestamp, body),
      timestampHeader: timestamp,
      method: overrides.method ?? 'POST',
      path: overrides.path ?? path,
      body,
      requestId: 'req',
      correlationId: 'corr',
    });

  it('signs the documented canonical string', () => {
    const input = providerCallbackSigningInput('post', path, timestamp, body);
    expect(input.toString('utf8')).toBe(
      `agentdb-provider-callback.v2\nPOST\n${path}\n${timestamp}\n${body.toString('utf8')}`,
    );
    expect(signProviderCallback('payments-secret', 'POST', path, timestamp, body)).toBe(
      createHmac('sha256', 'payments-secret').update(input).digest('hex'),
    );
  });

  it('accepts the path provider and returns it as the verified provider id', async () => {
    await expect(verify(verifier())).resolves.toMatchObject({
      providerId: 'payments',
      callbackId: 'delivery-1',
    });
  });

  it('binds the signature to the provider, method and path', async () => {
    const mailPath = '/v1/provider-callbacks/mail';
    // A payments signature replayed on the mail route, and the mail secret's own signature
    // over the payments path, both fail.
    await expect(verify(verifier(), { path: mailPath })).rejects.toMatchObject({
      code: 'authentication_required',
    });
    await expect(
      verify(verifier(), {
        signature: signProviderCallback('mail-secret', 'POST', path, timestamp, body),
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
    await expect(verify(verifier(), { method: 'PUT' })).rejects.toMatchObject({
      code: 'authentication_required',
    });
    // The old timestamp-and-body MAC is refused.
    const legacy = createHmac('sha256', 'payments-secret')
      .update(Buffer.concat([Buffer.from(timestamp), body]))
      .digest('hex');
    await expect(verify(verifier(), { signature: legacy })).rejects.toMatchObject({
      code: 'authentication_required',
    });
  });

  it('refuses a provider without a configured secret', async () => {
    const other = '/v1/provider-callbacks/other';
    await expect(
      verify(verifier(), {
        path: other,
        signature: signProviderCallback('payments-secret', 'POST', other, timestamp, body),
      }),
    ).rejects.toMatchObject({ code: 'authentication_required' });
  });

  it('parses a provider secret map and binds a legacy single secret to one provider', () => {
    expect([...parseProviderCallbackSecrets('{"payments":"a","mail-2":"b"}', 'default')]).toEqual([
      ['payments', 'a'],
      ['mail-2', 'b'],
    ]);
    expect([...parseProviderCallbackSecrets('plain-secret', 'default')]).toEqual([
      ['default', 'plain-secret'],
    ]);
    for (const raw of ['{}', '{"Payments":"a"}', '{"payments":""}', '{"payments":1}', '{x'])
      expect(() => parseProviderCallbackSecrets(raw, 'default'), raw).toThrow();
  });

  it('the auth edge passes method and path and refuses a provider mismatch', async () => {
    const seen: Array<{ method: string; path: string }> = [];
    const ports = (providerId: string) => ({
      requestAuthentication: {
        capability: 'request-authentication' as const,
        authenticate: async () => {
          throw new Error('unused');
        },
      },
      poolWorkerCredential: {
        capability: 'pool-worker-credential' as const,
        verify: async () => {
          throw new Error('unused');
        },
      },
      attemptCredential: {
        capability: 'attempt-credential' as const,
        verify: async () => {
          throw new Error('unused');
        },
      },
      providerCallbackVerification: {
        capability: 'provider-callback-verification' as const,
        verify: async (input: { method: string; path: string }) => {
          seen.push({ method: input.method, path: input.path });
          return { providerId, callbackId: 'd', requestId: 'r', correlationId: 'c' };
        },
      },
      providerCallbackPrincipalId: '11111111-1111-1111-1111-111111111111',
    });
    const request = { headers: {} } as IncomingMessage;
    await expect(
      authenticateHttpRequest(request, path, 'POST', body, ports('payments')),
    ).resolves.toMatchObject({ principalId: '11111111-1111-1111-1111-111111111111' });
    expect(seen).toEqual([{ method: 'POST', path }]);
    await expect(
      authenticateHttpRequest(request, path, 'POST', body, ports('mail')),
    ).rejects.toMatchObject({ code: 'authentication_required' });
  });
});
