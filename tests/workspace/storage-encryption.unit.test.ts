import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  assertStorageEncryptionReady,
  findMountForPath,
  isDmCryptMountSource,
  loadDeploymentConfig,
  parseMountInfo,
  verifyStorageEncryption,
  type StorageEncryptionInput,
  type VerifyStorageEncryptionOptions,
} from '@agentdb/deployment';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const BOOT_ID = '6f1c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';
const MAPPER = '/dev/mapper/cogit-data';
const NOW = new Date('2027-01-01T12:00:00Z');

function escapeMountPath(path: string): string {
  return path
    .replace(/\\/g, '\\134')
    .replace(/ /g, '\\040')
    .replace(/\t/g, '\\011')
    .replace(/\n/g, '\\012');
}

function mountLine(id: number, mountPoint: string, fsType: string, source: string): string {
  return `${id} 1 253:${id} / ${escapeMountPath(mountPoint)} rw,relatime shared:${id} master:1 - ${fsType} ${source} rw`;
}

describe('mountinfo parsing', () => {
  it('handles optional fields, escapes and the separator', () => {
    const entries = parseMountInfo(
      [
        '22 1 8:1 / / rw,relatime shared:1 - ext4 /dev/sda1 rw,errors=remount-ro',
        '30 22 253:0 / /srv/enc\\040data rw,relatime - ext4 /dev/mapper/cogit-data rw',
        '31 30 0:50 / /srv/enc\\040data/tab\\011x\\012y\\134z rw shared:7 master:2 propagate_from:3 unbindable - tmpfs tmpfs rw',
        '',
      ].join('\n'),
    );
    expect(entries).toHaveLength(3);
    expect(entries[1]).toMatchObject({
      mountPoint: '/srv/enc data',
      source: MAPPER,
      fsType: 'ext4',
    });
    expect(entries[2]).toMatchObject({
      mountPoint: '/srv/enc data/tab\tx\ny\\z',
      fsType: 'tmpfs',
      source: 'tmpfs',
    });
  });

  it('throws on malformed lines instead of skipping them', () => {
    expect(() => parseMountInfo('22 1 8:1 / / rw ext4 /dev/sda1 rw')).toThrow(/malformed/);
    expect(() => parseMountInfo('x 1 8:1 / / rw - ext4 /dev/sda1 rw')).toThrow(/malformed/);
    expect(() => parseMountInfo('22 1 8:1 / / rw -')).toThrow(/malformed/);
  });

  it('selects the longest mount on a directory boundary', () => {
    const entries = parseMountInfo(
      [
        mountLine(1, '/', 'ext4', '/dev/sda1'),
        mountLine(2, '/var/lib/agentdb', 'ext4', MAPPER),
        mountLine(3, '/var/lib/agentdb/tmp', 'tmpfs', 'tmpfs'),
      ].join('\n'),
    );
    expect(findMountForPath(entries, '/var/lib/agentdb2/x')?.source).toBe('/dev/sda1');
    expect(findMountForPath(entries, '/var/lib/agentdb')?.source).toBe(MAPPER);
    expect(findMountForPath(entries, '/var/lib/agentdb/artifacts')?.source).toBe(MAPPER);
    expect(findMountForPath(entries, '/var/lib/agentdb/tmp/x')?.source).toBe('tmpfs');
    expect(findMountForPath(entries, 'relative/path')).toBeUndefined();
  });

  it('uses the last of stacked mounts on one mount point', () => {
    const entries = parseMountInfo(
      [
        mountLine(1, '/', 'ext4', '/dev/sda1'),
        mountLine(2, '/data', 'ext4', MAPPER),
        mountLine(3, '/data', 'tmpfs', 'tmpfs'),
      ].join('\n'),
    );
    expect(findMountForPath(entries, '/data/x')?.source).toBe('tmpfs');
  });

  it('accepts only device-mapper volume sources', () => {
    expect(isDmCryptMountSource(MAPPER)).toBe(true);
    expect(isDmCryptMountSource('/dev/mapper/luks-1.2_3')).toBe(true);
    for (const source of [
      '/dev/mapper/control',
      '/dev/mapper/.',
      '/dev/mapper/..',
      '/dev/mapper/',
      '/dev/mapper/a/b',
      '/dev/mapper/a b',
      '/dev/mapper/../sda1',
      '/dev/sda1',
      '/dev/vda1',
      '/dev/dm-0',
      'overlay',
      'tmpfs',
      ' /dev/mapper/cogit-data',
    ]) {
      expect(isDmCryptMountSource(source), source).toBe(false);
    }
  });
});

describe('storage encryption verification', () => {
  let base: string;
  let data: string;
  let artifacts: string;
  let marker: string;
  let outside: string;

  beforeEach(() => {
    base = realpathSync(mkdtempSync(join(tmpdir(), 'agentdb-enc-')));
    data = join(base, 'enc data');
    artifacts = join(data, 'artifacts');
    outside = join(base, 'plain');
    marker = join(artifacts, '.cogit-unlock-marker.json');
    mkdirSync(artifacts, { recursive: true });
    mkdirSync(outside, { recursive: true });
    writeMarker();
  });

  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  function writeMarker(overrides: Record<string, unknown> = {}, path = marker): void {
    writeFileSync(
      path,
      JSON.stringify({
        version: 1,
        service: 'cogit-unlock.service',
        mapper_device: MAPPER,
        unlocked_at: '2027-01-01T11:58:00Z',
        boot_id: BOOT_ID,
        ...overrides,
      }),
    );
  }

  function mounts(dataSource = MAPPER, extra: string[] = []): string {
    return [
      mountLine(1, '/', 'ext4', '/dev/sda1'),
      mountLine(2, data, 'ext4', dataSource),
      ...extra,
    ].join('\n');
  }

  function config(
    overrides: Partial<StorageEncryptionInput['storageEncryption']> = {},
    mode: 'production' | 'test' = 'production',
  ): StorageEncryptionInput {
    return {
      mode,
      artifactStore: { backend: 'filesystem', root: artifacts },
      storageEncryption: { mode: 'dm-crypt', markerPath: marker, checkPaths: [], ...overrides },
    };
  }

  function options(overrides: VerifyStorageEncryptionOptions = {}): VerifyStorageEncryptionOptions {
    return { mountInfoContent: mounts(), bootId: BOOT_ID, now: () => NOW, ...overrides };
  }

  function problems(input: StorageEncryptionInput, opts = options()): string {
    const result = verifyStorageEncryption(input, opts);
    expect(result.ok).toBe(false);
    return result.ok ? '' : result.problems.join('\n');
  }

  it('accepts an encrypted mapper mount with a matching marker', () => {
    const result = verifyStorageEncryption(config(), options());
    expect(result).toMatchObject({ ok: true, mode: 'dm-crypt', mapperDevice: MAPPER });
    expect(() => assertStorageEncryptionReady(config(), options())).not.toThrow();
  });

  it('accepts extra check paths on the encrypted mount', () => {
    const pgdata = join(data, 'pgdata');
    mkdirSync(pgdata);
    const result = verifyStorageEncryption(config({ checkPaths: [pgdata] }), options());
    expect(result.ok).toBe(true);
    expect(result.ok && result.checkedPaths.map((entry) => entry.path)).toEqual([
      artifacts,
      pgdata,
    ]);
  });

  it.each(['/dev/sda1', '/dev/vda1', 'overlay', 'tmpfs'])(
    'refuses a data directory on %s',
    (source) => {
      expect(problems(config(), options({ mountInfoContent: mounts(source) }))).toMatch(
        /not a dm-crypt mapper device/,
      );
    },
  );

  it('refuses a nested unencrypted tmpfs inside the encrypted directory', () => {
    const content = mounts(MAPPER, [mountLine(3, artifacts, 'tmpfs', 'tmpfs')]);
    expect(problems(config(), options({ mountInfoContent: content }))).toMatch(
      /artifacts is on tmpfs/,
    );
  });

  it('refuses an unencrypted extra check path', () => {
    expect(problems(config({ checkPaths: [outside] }))).toMatch(/plain is on \/dev\/sda1/);
  });

  it.each(['/dev/mapper/control', '/dev/mapper/..', '/dev/mapper/a\\040b', '/dev/dm-0'])(
    'refuses the mapper source %s',
    (source) => {
      writeMarker({ mapper_device: source.replace('\\040', ' ') });
      expect(problems(config(), options({ mountInfoContent: mounts(source) }))).toMatch(
        /not a dm-crypt mapper device/,
      );
    },
  );

  it('refuses a missing marker', () => {
    rmSync(marker);
    expect(problems(config())).toMatch(/unlock marker .* is unreadable/);
  });

  it('refuses a symlinked marker even when the target is valid', () => {
    const real = join(data, 'real-marker.json');
    writeMarker({}, real);
    rmSync(marker);
    symlinkSync(real, marker);
    expect(problems(config())).toMatch(/must be a regular file/);
  });

  it('refuses a directory in place of the marker', () => {
    rmSync(marker);
    mkdirSync(marker);
    expect(problems(config())).toMatch(/must be a regular file/);
  });

  it('refuses a marker on an unencrypted mount', () => {
    const tmpMarker = join(outside, 'marker.json');
    writeMarker({}, tmpMarker);
    expect(problems(config({ markerPath: tmpMarker }))).toMatch(
      /not on a dm-crypt mapper mount \(source \/dev\/sda1\)/,
    );
  });

  it('refuses a marker reached through a symlinked directory onto an unencrypted mount', () => {
    const linkDir = join(data, 'link');
    symlinkSync(outside, linkDir);
    writeMarker({}, join(outside, 'marker.json'));
    expect(problems(config({ markerPath: join(linkDir, 'marker.json') }))).toMatch(
      /not on a dm-crypt mapper mount/,
    );
  });

  it('refuses a marker on a different mapper than the data directory', () => {
    const other = join(base, 'other');
    mkdirSync(other);
    const otherMarker = join(other, 'marker.json');
    writeMarker({ mapper_device: '/dev/mapper/other' }, otherMarker);
    const content = mounts(MAPPER, [mountLine(3, other, 'ext4', '/dev/mapper/other')]);
    expect(
      problems(config({ markerPath: otherMarker }), options({ mountInfoContent: content })),
    ).toMatch(/not on the mapper device of the checked data directories/);
  });

  it('refuses malformed JSON and non-object markers', () => {
    writeFileSync(marker, '{"version":1,');
    expect(problems(config())).toMatch(/not valid JSON/);
    writeFileSync(marker, '[1]');
    expect(problems(config())).toMatch(/must be a JSON object/);
  });

  it.each([
    [{ version: 2 }, /version must be 1/],
    [{ version: '1' }, /version must be 1/],
    [{ service: 'other.service' }, /service must be cogit-unlock.service/],
    [{ mapper_device: '/dev/mapper/other' }, /does not match the marker mount source/],
    [{ mapper_device: '/dev/mapper/control' }, /mapper_device must be/],
    [{ mapper_device: undefined }, /mapper_device must be/],
    [{ unlocked_at: 'yesterday' }, /RFC 3339/],
    [{ unlocked_at: '2027-01-01 11:58:00' }, /RFC 3339/],
    [{ unlocked_at: '2027-01-01T12:06:00Z' }, /in the future/],
    [{ boot_id: 'a-previous-boot' }, /stale/],
    [{ boot_id: '' }, /boot_id is missing/],
    [{ boot_id: undefined }, /boot_id is missing/],
  ] as const)('refuses marker %o', (override, pattern) => {
    writeMarker(override);
    expect(problems(config())).toMatch(pattern);
  });

  it('accepts unlocked_at within the clock skew and a trimmed kernel boot id', () => {
    writeMarker({ unlocked_at: '2027-01-01T12:04:00.123+00:00' });
    expect(verifyStorageEncryption(config(), options({ bootId: `${BOOT_ID}\n` })).ok).toBe(true);
  });

  it('reads the kernel boot id through the fs helper when it is not injected', () => {
    const readFile = (path: string): string =>
      path === '/proc/sys/kernel/random/boot_id' ? 'a-new-boot\n' : readFileSync(path, 'utf8');
    expect(problems(config(), options({ bootId: undefined, fs: { readFile } }))).toMatch(/stale/);
  });

  it('skips the boot id comparison only when the kernel boot id is unavailable', () => {
    writeMarker({ boot_id: undefined });
    expect(verifyStorageEncryption(config(), options({ bootId: null })).ok).toBe(true);
  });

  it('fails closed without a mount table', () => {
    const noLinux = { bootId: BOOT_ID, now: () => NOW, platform: 'darwin' as const };
    expect(problems(config(), noLinux)).toMatch(/needs Linux/);
    const unreadable = {
      bootId: BOOT_ID,
      now: () => NOW,
      platform: 'linux' as const,
      fs: {
        readFile: (): string => {
          throw Object.assign(new Error('denied'), { code: 'EACCES' });
        },
      },
    };
    expect(problems(config(), unreadable)).toMatch(/mountinfo is unreadable \(EACCES\)/);
    expect(problems(config(), options({ mountInfoContent: '' }))).toMatch(/lists no mounts/);
    expect(problems(config(), options({ mountInfoContent: 'garbage' }))).toMatch(/malformed/);
  });

  it('refuses a missing data directory', () => {
    rmSync(artifacts, { recursive: true });
    expect(problems(config())).toMatch(/cannot be resolved/);
  });

  it('refuses disabled encryption in production and allows it in test mode', () => {
    expect(problems(config({ mode: 'disabled' }))).toMatch(/cannot be disabled in production/);
    expect(verifyStorageEncryption(config({ mode: 'disabled' }, 'test')).ok).toBe(true);
  });

  it('still refuses an explicit dm-crypt test deployment on an unencrypted volume', () => {
    expect(
      problems(config({}, 'test'), options({ mountInfoContent: mounts('/dev/sda1') })),
    ).toMatch(/not a dm-crypt mapper device/);
  });

  it('checks the customer-managed key reference', () => {
    const cmk = (cmkKeyRef?: string) =>
      config({ mode: 'managed-cloud-cmk', ...(cmkKeyRef === undefined ? {} : { cmkKeyRef }) });
    expect(verifyStorageEncryption(cmk('kms://example.com/keys/agentdb-data')).ok).toBe(true);
    expect(problems(cmk())).toMatch(/non-empty/);
    expect(problems(cmk('   '))).toMatch(/non-empty/);
    for (const placeholder of [
      'replace-me',
      'NONE',
      'test',
      'dummy',
      'todo',
      'changeme',
      'placeholder',
      '<key>',
    ]) {
      expect(problems(cmk(placeholder)), placeholder).toMatch(/placeholder/);
    }
  });

  it('refuses an unknown mode handed in directly', () => {
    const input = config({ mode: 'rot13' as never });
    expect(problems(input)).toMatch(/unknown storage encryption mode/);
  });
});

describe('storage encryption configuration through the loader', () => {
  function env(overrides: Record<string, string | undefined>): NodeJS.ProcessEnv {
    return {
      AGENTDB_DEPLOYMENT_MODE: 'production',
      AGENTDB_ARTIFACT_STORE: 'filesystem',
      AGENTDB_ARTIFACT_ROOT: '/var/lib/agentdb/artifacts',
      ...overrides,
    };
  }
  function storageIssues(overrides: Record<string, string | undefined>) {
    return loadDeploymentConfig({ env: env(overrides), scope: 'migrate' }).diagnostics.filter(
      (issue) => issue.path.startsWith('storageEncryption'),
    );
  }

  it('defaults production to dm-crypt with the marker in the artifact root', () => {
    const loaded = loadDeploymentConfig({ env: env({}) });
    expect(loaded.config.storageEncryption).toEqual({
      mode: 'dm-crypt',
      checkPaths: [],
      markerPath: '/var/lib/agentdb/artifacts/.cogit-unlock-marker.json',
    });
    expect(storageIssues({})).toEqual([]);
  });

  it('defaults test mode to disabled', () => {
    const loaded = loadDeploymentConfig({ env: env({ AGENTDB_DEPLOYMENT_MODE: 'test' }) });
    expect(loaded.config.storageEncryption).toEqual({ mode: 'disabled', checkPaths: [] });
    expect(storageIssues({ AGENTDB_DEPLOYMENT_MODE: 'test' })).toEqual([]);
  });

  it('refuses disabled and unknown modes in production for every scope', () => {
    for (const scope of ['api', 'coordinator', 'migrate', 'verify'] as const) {
      const disabled = loadDeploymentConfig({
        env: env({ AGENTDB_STORAGE_ENCRYPTION_MODE: 'disabled' }),
        scope,
      });
      expect(disabled.diagnostics, scope).toContainEqual(
        expect.objectContaining({
          path: 'storageEncryption.mode',
          code: 'storage-encryption-required',
        }),
      );
    }
    const unknown = loadDeploymentConfig({ env: env({ AGENTDB_STORAGE_ENCRYPTION_MODE: 'luks' }) });
    expect(unknown.diagnostics).toContainEqual(
      expect.objectContaining({
        path: 'storageEncryption.mode',
        code: 'invalid-storage-encryption-mode',
      }),
    );
    expect(unknown.config.storageEncryption.mode).toBe('dm-crypt');
    expect(
      storageIssues({ AGENTDB_DEPLOYMENT_MODE: 'test', AGENTDB_STORAGE_ENCRYPTION_MODE: 'luks' }),
    ).toHaveLength(1);
  });

  it('requires an explicit marker path with the s3 artifact store', () => {
    const s3 = { AGENTDB_ARTIFACT_STORE: 's3', AGENTDB_ARTIFACT_ROOT: undefined };
    expect(storageIssues(s3)).toContainEqual(
      expect.objectContaining({ path: 'storageEncryption.markerPath', code: 'missing-required' }),
    );
    expect(
      storageIssues({ ...s3, AGENTDB_STORAGE_ENCRYPTION_MARKER_PATH: '/srv/enc/marker.json' }),
    ).toEqual([]);
    expect(
      storageIssues({ ...s3, AGENTDB_STORAGE_ENCRYPTION_MARKER_PATH: 'relative/marker.json' }),
    ).toContainEqual(expect.objectContaining({ code: 'invalid-path' }));
  });

  it('parses check paths and refuses relative entries', () => {
    const loaded = loadDeploymentConfig({
      env: env({ AGENTDB_STORAGE_ENCRYPTION_CHECK_PATHS: '/srv/pg, /srv/backups' }),
    });
    expect(loaded.config.storageEncryption.checkPaths).toEqual(['/srv/pg', '/srv/backups']);
    expect(storageIssues({ AGENTDB_STORAGE_ENCRYPTION_CHECK_PATHS: '/srv/pg,pg' })).toContainEqual(
      expect.objectContaining({ path: 'storageEncryption.checkPaths', code: 'invalid-path' }),
    );
  });

  it('requires a real key reference in managed-cloud-cmk mode', () => {
    const cmk = { AGENTDB_STORAGE_ENCRYPTION_MODE: 'managed-cloud-cmk' };
    expect(storageIssues(cmk)).toContainEqual(
      expect.objectContaining({ path: 'storageEncryption.cmkKeyRef', code: 'missing-required' }),
    );
    expect(storageIssues({ ...cmk, AGENTDB_STORAGE_CMK_KEY_REF: 'replace-me' })).toContainEqual(
      expect.objectContaining({ path: 'storageEncryption.cmkKeyRef', code: 'invalid-value' }),
    );
    expect(
      storageIssues({ ...cmk, AGENTDB_STORAGE_CMK_KEY_REF: 'kms://example.com/keys/agentdb' }),
    ).toEqual([]);
  });
});

describe('packaged entrypoint', () => {
  let base: string;
  beforeEach(() => {
    base = realpathSync(mkdtempSync(join(tmpdir(), 'agentdb-bin-')));
  });
  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  function runBin(command: string, overrides: Record<string, string> = {}) {
    const artifacts = join(base, 'artifacts');
    mkdirSync(artifacts, { recursive: true });
    return spawnSync(process.execPath, [join(repoRoot, 'services/agentdb/dist/bin.js'), command], {
      encoding: 'utf8',
      timeout: 30_000,
      env: {
        PATH: process.env['PATH'] ?? '',
        AGENTDB_DEPLOYMENT_MODE: 'production',
        // Nothing listens here; the process must refuse before it connects.
        AGENTDB_PG_HOST: '192.0.2.1',
        POSTGRES_HOST_PORT: '55432',
        POSTGRES_DB: 'agentdb',
        POSTGRES_PASSWORD: 'unused',
        AGENTDB_API_PRODUCT_PORT: '18080',
        AGENTDB_API_PROBE_PORT: '18081',
        AGENTDB_COORDINATOR_PRODUCT_PORT: '18082',
        AGENTDB_COORDINATOR_PROBE_PORT: '18083',
        AGENTDB_OIDC_ISSUER: 'https://idp.example.com',
        AGENTDB_OIDC_AUDIENCE: 'agentdb-api',
        AGENTDB_OIDC_ALGORITHMS: 'ML-DSA-65',
        AGENTDB_OIDC_JWKS_URI: 'https://idp.example.com/jwks.json',
        AGENTDB_WORKER_CREDENTIAL: 'worker-secret',
        AGENTDB_PROVIDER_CALLBACK_SECRET: 'callback-secret',
        AGENTDB_ARTIFACT_STORE: 'filesystem',
        AGENTDB_ARTIFACT_ROOT: artifacts,
        AGENTDB_PASSWORD_agentdb_api: 'api-core',
        AGENTDB_PASSWORD_agentdb_queue_api: 'api-queue',
        AGENTDB_PASSWORD_agentdb_coordinator: 'coord-core',
        AGENTDB_PASSWORD_agentdb_queue_coordinator: 'coord-queue',
        AGENTDB_PASSWORD_agentdb_migrator: 'migrator',
        AGENTDB_PASSWORD_agentdb_queue_migrator: 'queue-migrator',
        AGENTDB_TELEMETRY_EXPORTER: 'none',
        ...overrides,
      },
    });
  }

  it.each(['api', 'coordinator', 'migrate', 'verify'])(
    'refuses to boot %s in production on an unencrypted directory',
    (command) => {
      const result = runBin(command);
      expect(result.status).not.toBe(0);
      expect(result.stderr).toMatch(/storage encryption check failed \(mode dm-crypt\)/);
      expect(result.stdout).not.toMatch(/ok/);
    },
  );

  it('refuses production with storage encryption disabled', () => {
    const result = runBin('migrate', { AGENTDB_STORAGE_ENCRYPTION_MODE: 'disabled' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/storageEncryption\.mode: .*forbidden in production/);
  });
});
