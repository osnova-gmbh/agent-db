import { describe, expect, it } from 'vitest';
import {
  DOCKER_CLIENTGEN_PYTHON_CONTAINER,
  DOCKER_CLIENTGEN_TS_CONTAINER,
  DOCKER_DISPOSABLE_PROJECT_PREFIX,
  DOCKER_LABEL_KEYS,
  DOCKER_NAMING_FIXTURE,
  DOCKER_POSTGRES_DATABASE,
  DOCKER_STABLE_COMPOSE_PROJECT,
  DOCKER_STABLE_DATABASE_CONTAINER,
  createDockerResourceLabels,
  disposableComposeProjectName,
} from '@agentdb/deployment';

describe('Docker naming constants', () => {
  it('locks Sprint 014 stable and disposable resource names', () => {
    expect(DOCKER_POSTGRES_DATABASE).toBe('agentdb');
    expect(DOCKER_STABLE_COMPOSE_PROJECT).toBe('hndb');
    expect(DOCKER_STABLE_DATABASE_CONTAINER).toBe('hndb-container');
    expect(DOCKER_DISPOSABLE_PROJECT_PREFIX).toBe('hndb-test');
    expect(DOCKER_CLIENTGEN_TS_CONTAINER).toBe('hndb-clientgen-ts');
    expect(DOCKER_CLIENTGEN_PYTHON_CONTAINER).toBe('hndb-clientgen-python');
  });

  it('builds disposable project names without hardcoded shared container names', () => {
    expect(disposableComposeProjectName('database-integration', 'abc123')).toBe(
      'hndb-test-database-integration-abc123',
    );
    expect(disposableComposeProjectName('database-integration', 'abc123')).not.toBe(
      DOCKER_STABLE_COMPOSE_PROJECT,
    );
  });

  it('creates managed resource labels required by Sprint 014 section 4.2', () => {
    const labels = createDockerResourceLabels({
      repository: 'agent-db',
      purpose: 'release-gate',
      owner: 'gate-h',
      createdAt: '2026-09-03T12:00:00.000Z',
      cleanupPermitted: true,
    });
    expect(labels[DOCKER_LABEL_KEYS.repository]).toBe('agent-db');
    expect(labels[DOCKER_LABEL_KEYS.purpose]).toBe('release-gate');
    expect(labels[DOCKER_LABEL_KEYS.owner]).toBe('gate-h');
    expect(labels[DOCKER_LABEL_KEYS.createdAt]).toBe('2026-09-03T12:00:00.000Z');
    expect(labels[DOCKER_LABEL_KEYS.cleanupPermitted]).toBe('true');
  });

  it('exposes a stable fixture for architecture and release-gap tests', () => {
    expect(DOCKER_NAMING_FIXTURE.database).toBe('agentdb');
    expect(DOCKER_NAMING_FIXTURE.stableContainer).toBe('hndb-container');
    expect(DOCKER_NAMING_FIXTURE.disposableProject).toBe('hndb-test-integration-abc123');
    expect(DOCKER_NAMING_FIXTURE.labels[DOCKER_LABEL_KEYS.cleanupPermitted]).toBe('true');
  });
});
