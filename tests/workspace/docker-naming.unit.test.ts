import { describe, expect, it } from 'vitest';
import {
  DERIVED_NAME_SETTINGS,
  DOCKER_CLIENTGEN_PYTHON_CONTAINER,
  DOCKER_CLIENTGEN_TS_CONTAINER,
  DOCKER_LABEL_KEYS,
  NAMING_RULES,
  NamingError,
  cleanupLabelFilters,
  dedicatedStackName,
  devStackName,
  e2eStackName,
  installStackName,
  isDisposableOwner,
  mayCleanUp,
  namedStackName,
  postgresName,
  proofStackName,
  resolveStackNames,
  stackEnvironment,
  stackLabels,
  testStackName,
} from '@agentdb/deployment';

const createdAt = '2026-12-22T20:00:00.000Z';

describe('naming module: defaults', () => {
  it('derives every name of the default stack agentdb', () => {
    const names = resolveStackNames({});
    expect(names.stack).toBe('agentdb');
    expect(names.database).toBe('db');
    expect(names.imageTag).toBe('local');
    expect(names.overridden).toEqual([]);
    expect(names.derived).toEqual({
      AGENTDB_DB_CONTAINER: 'agentdb-db-1',
      AGENTDB_API_CONTAINER: 'agentdb-api-1',
      AGENTDB_COORDINATOR_CONTAINER: 'agentdb-coordinator-1',
      AGENTDB_MIGRATOR_CONTAINER: 'agentdb-migrator-1',
      AGENTDB_MODULE_CONTROL_CONTAINER: 'agentdb-module-control-1',
      AGENTDB_DB_VOLUME: 'agentdb-db',
      AGENTDB_ARTIFACTS_VOLUME: 'agentdb-artifacts',
      AGENTDB_MODULE_CONTROL_VOLUME: 'agentdb-module-control',
      AGENTDB_OBJECTS_VOLUME: 'agentdb-objects',
      AGENTDB_NETWORK: 'agentdb-network',
      AGENTDB_OWNER: 'agentdb',
      AGENTDB_DB_HOST: 'db',
      AGENTDB_DB_IMAGE: 'agentdb-db:local',
      AGENTDB_SERVICE_IMAGE: 'agentdb-service:local',
      AGENTDB_POSTGRES_DATABASE: 'db',
    });
    expect(Object.keys(names.derived)).toEqual(DERIVED_NAME_SETTINGS);
  });

  it('names the client-generation containers without repeating a stack', () => {
    expect(DOCKER_CLIENTGEN_TS_CONTAINER).toBe('agentdb-clientgen-ts');
    expect(DOCKER_CLIENTGEN_PYTHON_CONTAINER).toBe('agentdb-clientgen-python');
  });

  it('uses hyphens only in every Docker name and never the retired prefix', () => {
    const names = resolveStackNames({ AGENTDB_STACK: 'agentdb-playground' });
    for (const [key, value] of Object.entries(names.derived)) {
      if (key === 'AGENTDB_POSTGRES_DATABASE') continue;
      expect(value, key).not.toMatch(/_/);
    }
    expect(JSON.stringify(NAMING_RULES)).not.toMatch(/h[n]db/i);
  });
});

describe('naming module: one changed value carries through', () => {
  it('moves every stack name with AGENTDB_STACK', () => {
    const names = resolveStackNames({ AGENTDB_STACK: 'agentdb-invoice-processor' });
    expect(names.derived.AGENTDB_DB_CONTAINER).toBe('agentdb-invoice-processor-db-1');
    expect(names.derived.AGENTDB_API_CONTAINER).toBe('agentdb-invoice-processor-api-1');
    expect(names.derived.AGENTDB_MODULE_CONTROL_CONTAINER).toBe(
      'agentdb-invoice-processor-module-control-1',
    );
    expect(names.derived.AGENTDB_DB_VOLUME).toBe('agentdb-invoice-processor-db');
    expect(names.derived.AGENTDB_ARTIFACTS_VOLUME).toBe('agentdb-invoice-processor-artifacts');
    expect(names.derived.AGENTDB_NETWORK).toBe('agentdb-invoice-processor-network');
    expect(names.derived.AGENTDB_OWNER).toBe('agentdb-invoice-processor');
    // The database and the images do not depend on the stack.
    expect(names.derived.AGENTDB_POSTGRES_DATABASE).toBe('db');
    expect(names.derived.AGENTDB_DB_IMAGE).toBe('agentdb-db:local');
  });

  it('spells the database with underscores inside PostgreSQL', () => {
    const names = resolveStackNames({ AGENTDB_DATABASE: 'invoice-data' });
    expect(names.database).toBe('invoice_data');
    expect(names.derived.AGENTDB_POSTGRES_DATABASE).toBe('invoice_data');
    expect(postgresName('agentdb-dev-invoice-processor')).toBe('agentdb_dev_invoice_processor');
  });

  it('tags both images with AGENTDB_IMAGE_TAG', () => {
    const names = resolveStackNames({ AGENTDB_IMAGE_TAG: '0123456789abcdef' });
    expect(names.derived.AGENTDB_DB_IMAGE).toBe('agentdb-db:0123456789abcdef');
    expect(names.derived.AGENTDB_SERVICE_IMAGE).toBe('agentdb-service:0123456789abcdef');
  });
});

describe('naming module: a single derived name set on its own', () => {
  it('overrides that name only', () => {
    const names = resolveStackNames({
      AGENTDB_STACK: 'agentdb-playground',
      AGENTDB_DB_VOLUME: 'existing-volume',
    });
    expect(names.overridden).toEqual(['AGENTDB_DB_VOLUME']);
    expect(names.derived.AGENTDB_DB_VOLUME).toBe('existing-volume');
    expect(names.derived.AGENTDB_ARTIFACTS_VOLUME).toBe('agentdb-playground-artifacts');
    expect(names.derived.AGENTDB_DB_CONTAINER).toBe('agentdb-playground-db-1');
  });

  it('adopts an existing resource named before hyphens only, and refuses other names', () => {
    expect(resolveStackNames({ AGENTDB_NETWORK: 'old_local' }).derived.AGENTDB_NETWORK).toBe(
      'old_local',
    );
    expect(() => resolveStackNames({ AGENTDB_NETWORK: 'bad name' })).toThrow(
      'AGENTDB_NETWORK "bad name" is not a Docker name.',
    );
    expect(() => resolveStackNames({ AGENTDB_DB_IMAGE: 'no tag' })).toThrow(NamingError);
  });

  it('keeps a hyphenated database of an older install readable', () => {
    const names = resolveStackNames({ AGENTDB_POSTGRES_DATABASE: 'agentdb-legacy' });
    expect(names.derived.AGENTDB_POSTGRES_DATABASE).toBe('agentdb-legacy');
  });
});

describe('naming module: refused values', () => {
  it('refuses a PostgreSQL name over 63 characters with a clear message', () => {
    const long = `a${'b'.repeat(63)}`;
    expect(() => resolveStackNames({ AGENTDB_DATABASE: long })).toThrow(
      `AGENTDB_DATABASE "${long}" is 64 characters; PostgreSQL identifiers are limited to 63. Choose a shorter name.`,
    );
    expect(postgresName('a'.repeat(63))).toHaveLength(63);
  });

  it('accepts long Docker names; only PostgreSQL names are limited to 63', () => {
    const stack = `agentdb-test-publication-cold-${'0123456789abcdef'.repeat(3)}`;
    const names = resolveStackNames({ AGENTDB_STACK: stack });
    expect(names.derived.AGENTDB_MODULE_CONTROL_CONTAINER).toBe(`${stack}-module-control-1`);
    expect(names.derived.AGENTDB_MODULE_CONTROL_CONTAINER.length).toBeGreaterThan(63);
    expect(() => resolveStackNames({ AGENTDB_STACK: stack, AGENTDB_DATABASE: stack })).toThrow(
      /PostgreSQL identifiers are limited to 63/,
    );
  });

  it('refuses underscores, upper case and system databases', () => {
    expect(() => resolveStackNames({ AGENTDB_STACK: 'agentdb_local' })).toThrow(/single hyphens/);
    expect(() => resolveStackNames({ AGENTDB_STACK: 'AgentDB' })).toThrow(NamingError);
    expect(() => resolveStackNames({ AGENTDB_DATABASE: 'postgres' })).toThrow(/system database/);
    expect(() => resolveStackNames({ AGENTDB_DATABASE: '1db' })).toThrow(NamingError);
  });
});

describe('naming module: stack names', () => {
  it('names every kind of install', () => {
    expect(installStackName()).toBe('agentdb');
    expect(dedicatedStackName('invoice-processor')).toBe('agentdb-invoice-processor');
    expect(namedStackName('playground')).toBe('agentdb-playground');
    expect(testStackName('postgres', 'abc123')).toBe('agentdb-test-postgres-abc123');
    expect(testStackName('Packaged_Runtime', 'ab12')).toBe('agentdb-test-packaged-runtime-ab12');
    expect(proofStackName('1f5978f527')).toBe('agentdb-proof-1f5978f527');
    expect(e2eStackName('0123456789abcdef01234567')).toBe('agentdb-e2e-0123456789abcdef01234567');
  });

  it('names a dev session with the agent id and 6 hex characters', () => {
    expect(devStackName('invoice-processor', '3fa9c1')).toBe(
      'agentdb-dev-invoice-processor-3fa9c1',
    );
    expect(devStackName('invoice-processor', '3fa9c1')).not.toBe(
      devStackName('invoice-processor', '000001'),
    );
    expect(() => devStackName('invoice-processor', '3fa9c')).toThrow(/6 lowercase hex/);
    expect(() => devStackName('invoice-processor', '3FA9C1')).toThrow(/6 lowercase hex/);
    expect(() => devStackName('invoice_processor', '3fa9c1')).toThrow(/Agent id/);
    expect(() => e2eStackName('short')).toThrow(/24 lowercase hex/);
    expect(() => proofStackName('1f5978f52')).toThrow(/10 lowercase hex/);
  });
});

describe('naming module: labels', () => {
  it('labels an install as never cleanable', () => {
    expect(stackLabels({ owner: 'agentdb', purpose: 'install', createdAt })).toEqual({
      [DOCKER_LABEL_KEYS.repository]: 'agent-db',
      [DOCKER_LABEL_KEYS.purpose]: 'install',
      [DOCKER_LABEL_KEYS.owner]: 'agentdb',
      [DOCKER_LABEL_KEYS.agent]: '',
      [DOCKER_LABEL_KEYS.createdAt]: createdAt,
      [DOCKER_LABEL_KEYS.cleanupPermitted]: 'false',
    });
  });

  it('labels dev, e2e, test and proof stacks as cleanable and carries the agent', () => {
    for (const purpose of ['dev', 'e2e', 'test', 'proof'] as const) {
      expect(
        stackLabels({ owner: 'agentdb-x', purpose, createdAt })['agentdb.cleanup-permitted'],
      ).toBe('true');
    }
    const dev = stackLabels({
      owner: 'agentdb-dev-invoice-processor-3fa9c1',
      purpose: 'dev',
      agent: 'invoice-processor',
      createdAt,
    });
    expect(dev['agentdb.agent']).toBe('invoice-processor');
  });

  it('refuses an unknown purpose and a created-at that is not a UTC time', () => {
    expect(() =>
      stackLabels({ owner: 'agentdb', purpose: 'standalone-runtime' as 'install', createdAt }),
    ).toThrow(/Purpose/);
    expect(() =>
      stackLabels({ owner: 'agentdb', purpose: 'install', createdAt: 'unknown' }),
    ).toThrow(/UTC/);
  });

  it('derives cleanup-permitted from the purpose, never from a setting', () => {
    const env = stackEnvironment(
      { AGENTDB_PURPOSE: 'install', AGENTDB_CLEANUP_PERMITTED: 'true' },
      { createdAt },
    );
    expect(env['AGENTDB_CLEANUP_PERMITTED']).toBe('false');
    expect(env['AGENTDB_OWNER']).toBe('agentdb');
    expect(env['AGENTDB_CREATED_AT']).toBe(createdAt);
  });
});

describe('naming module: label cleanup never selects an install', () => {
  const owner = 'agentdb-test-packaged-runtime-ab12';
  const disposable = stackLabels({ owner, purpose: 'test', createdAt });

  it('selects by repository, owner and cleanup-permitted=true', () => {
    expect(cleanupLabelFilters(owner)).toEqual([
      'agentdb.repository=agent-db',
      `agentdb.owner=${owner}`,
      'agentdb.cleanup-permitted=true',
    ]);
    expect(mayCleanUp(disposable, owner)).toBe(true);
  });

  it('refuses an install owner before Docker is asked', () => {
    for (const install of ['agentdb', 'agentdb-invoice-processor', 'agentdb-playground', '']) {
      expect(isDisposableOwner(install)).toBe(false);
      expect(() => cleanupLabelFilters(install)).toThrow(/installs are never cleaned up by label/);
    }
    expect(isDisposableOwner('agentdb-test-')).toBe(false);
    expect(isDisposableOwner('agentdb-dev-invoice-processor-3fa9c1')).toBe(true);
    expect(isDisposableOwner('agentdb-e2e-0123456789abcdef01234567')).toBe(true);
    expect(isDisposableOwner('agentdb-proof-1f5978f527')).toBe(true);
  });

  it('never removes an install, even one labelled with a disposable owner', () => {
    const install = stackLabels({ owner, purpose: 'install', createdAt });
    expect(mayCleanUp(install, owner)).toBe(false);
    expect(mayCleanUp({ ...install, 'agentdb.cleanup-permitted': 'true' }, owner)).toBe(false);
  });

  it('never removes a resource without the labels or with other labels', () => {
    expect(mayCleanUp(null, owner)).toBe(false);
    expect(mayCleanUp({}, owner)).toBe(false);
    expect(mayCleanUp({ 'agentdb.owner': owner, 'agentdb.cleanup-permitted': 'true' }, owner)).toBe(
      false,
    );
    expect(mayCleanUp({ ...disposable, 'agentdb.repository': 'other' }, owner)).toBe(false);
    expect(mayCleanUp({ ...disposable, 'agentdb.owner': 'agentdb' }, owner)).toBe(false);
    expect(mayCleanUp({ ...disposable, 'agentdb.cleanup-permitted': 'TRUE' }, owner)).toBe(false);
    expect(mayCleanUp({ ...disposable, 'agentdb.purpose': 'standalone-runtime' }, owner)).toBe(
      false,
    );
    expect(mayCleanUp(disposable, 'agentdb')).toBe(false);
  });
});
