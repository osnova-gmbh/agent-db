export const DOCKER_POSTGRES_DATABASE = 'agentdb' as const;

export const DOCKER_STABLE_COMPOSE_PROJECT = 'hndb' as const;

export const DOCKER_STABLE_DATABASE_CONTAINER = 'hndb-container' as const;

export const DOCKER_DISPOSABLE_PROJECT_PREFIX = 'hndb-test' as const;

export const DOCKER_CLIENTGEN_TS_CONTAINER = 'hndb-clientgen-ts' as const;

export const DOCKER_CLIENTGEN_PYTHON_CONTAINER = 'hndb-clientgen-python' as const;

export const DOCKER_LABEL_KEYS = {
  repository: 'agentdb.repository',
  purpose: 'agentdb.purpose',
  owner: 'agentdb.owner',
  createdAt: 'agentdb.created-at',
  cleanupPermitted: 'agentdb.cleanup-permitted',
} as const;

export type DockerLabelKey = (typeof DOCKER_LABEL_KEYS)[keyof typeof DOCKER_LABEL_KEYS];

export interface DockerResourceLabels {
  readonly [DOCKER_LABEL_KEYS.repository]: string;
  readonly [DOCKER_LABEL_KEYS.purpose]: string;
  readonly [DOCKER_LABEL_KEYS.owner]: string;
  readonly [DOCKER_LABEL_KEYS.createdAt]: string;
  readonly [DOCKER_LABEL_KEYS.cleanupPermitted]: 'true' | 'false';
}

export function disposableComposeProjectName(suite: string, uniqueId: string): string {
  const normalizedSuite = suite.replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '');
  const normalizedId = uniqueId.replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '');
  return `${DOCKER_DISPOSABLE_PROJECT_PREFIX}-${normalizedSuite}-${normalizedId}`;
}

export function createDockerResourceLabels(input: {
  repository: string;
  purpose: string;
  owner: string;
  createdAt: string;
  cleanupPermitted: boolean;
}): DockerResourceLabels {
  return {
    [DOCKER_LABEL_KEYS.repository]: input.repository,
    [DOCKER_LABEL_KEYS.purpose]: input.purpose,
    [DOCKER_LABEL_KEYS.owner]: input.owner,
    [DOCKER_LABEL_KEYS.createdAt]: input.createdAt,
    [DOCKER_LABEL_KEYS.cleanupPermitted]: input.cleanupPermitted ? 'true' : 'false',
  };
}

/** Stable naming fixtures for managed runtime resources and disposable tests. */
export const DOCKER_NAMING_FIXTURE = {
  database: DOCKER_POSTGRES_DATABASE,
  stableProject: DOCKER_STABLE_COMPOSE_PROJECT,
  stableContainer: DOCKER_STABLE_DATABASE_CONTAINER,
  disposableProject: disposableComposeProjectName('integration', 'abc123'),
  clientgenTs: DOCKER_CLIENTGEN_TS_CONTAINER,
  clientgenPython: DOCKER_CLIENTGEN_PYTHON_CONTAINER,
  labels: createDockerResourceLabels({
    repository: 'agent-db',
    purpose: 'database-integration',
    owner: 'production-readiness-tests',
    createdAt: '2026-09-03T00:00:00.000Z',
    cleanupPermitted: true,
  }),
} as const;
