/**
 * The one AgentDB naming template (T2144).
 *
 * Every Docker and PostgreSQL name an AgentDB stack uses is derived here from a few values:
 * the stack name (`AGENTDB_STACK`, default `agentdb`), the database (`AGENTDB_DATABASE`,
 * default `db`) and the image tag (`AGENTDB_IMAGE_TAG`, default `local`). Docker names use
 * hyphens only. Inside PostgreSQL the same name is spelled with underscores, because a
 * hyphenated identifier would need quoting in every statement.
 *
 * `NAMING_RULES` is the same template as data. `contracts/naming/agentdb-naming.json` is
 * generated from it (`node scripts/generate-naming.mjs`) and checked in CI, so the CLI and the
 * agent template read the same rules. The launcher (`scripts/agentdb.mjs`) imports this file
 * directly; it therefore uses erasable TypeScript syntax only and imports nothing.
 */

export const NAMING_RULES = {
  version: 1,
  product: 'agentdb',
  repository: 'agent-db',
  /** The values a user sets, in `agentdb.env`. Every derived name follows from them. */
  values: {
    AGENTDB_STACK: { default: 'agentdb', spelling: 'docker' },
    AGENTDB_DATABASE: { default: 'db', spelling: 'postgres' },
    AGENTDB_IMAGE_TAG: { default: 'local', spelling: 'docker-tag' },
  },
  /** Stack names by kind of install. `{hexN}` is N random lowercase hex characters. */
  stacks: {
    install: 'agentdb',
    dedicated: 'agentdb-{agent}',
    named: 'agentdb-{name}',
    dev: 'agentdb-dev-{agent}-{hex6}',
    e2e: 'agentdb-e2e-{hex24}',
    test: 'agentdb-test-{suite}-{id}',
    proof: 'agentdb-proof-{hex10}',
  },
  /** The parts inside a stack. The stack name already says AgentDB; the parts do not repeat it. */
  parts: ['db', 'api', 'coordinator', 'migrator', 'module-control'],
  /**
   * Names derived from the values. Each one can also be set on its own, in `agentdb.env`, under
   * its setting name; that override wins over the template and changes nothing else.
   */
  derived: {
    AGENTDB_DB_CONTAINER: { template: '{stack}-db-1', spelling: 'docker' },
    AGENTDB_API_CONTAINER: { template: '{stack}-api-1', spelling: 'docker' },
    AGENTDB_COORDINATOR_CONTAINER: { template: '{stack}-coordinator-1', spelling: 'docker' },
    AGENTDB_MIGRATOR_CONTAINER: { template: '{stack}-migrator-1', spelling: 'docker' },
    AGENTDB_MODULE_CONTROL_CONTAINER: { template: '{stack}-module-control-1', spelling: 'docker' },
    AGENTDB_DB_VOLUME: { template: '{stack}-db', spelling: 'docker' },
    AGENTDB_ARTIFACTS_VOLUME: { template: '{stack}-artifacts', spelling: 'docker' },
    AGENTDB_MODULE_CONTROL_VOLUME: { template: '{stack}-module-control', spelling: 'docker' },
    AGENTDB_OBJECTS_VOLUME: { template: '{stack}-objects', spelling: 'docker' },
    AGENTDB_NETWORK: { template: '{stack}-network', spelling: 'docker' },
    AGENTDB_OWNER: { template: '{stack}', spelling: 'docker' },
    AGENTDB_DB_HOST: { template: 'db', spelling: 'docker' },
    AGENTDB_DB_IMAGE: { template: 'agentdb-db:{tag}', spelling: 'docker-image' },
    AGENTDB_SERVICE_IMAGE: { template: 'agentdb-service:{tag}', spelling: 'docker-image' },
    AGENTDB_POSTGRES_DATABASE: { template: '{database}', spelling: 'postgres' },
  },
  clientgen: {
    typescript: 'agentdb-clientgen-ts',
    python: 'agentdb-clientgen-python',
  },
  labels: {
    repository: 'agentdb.repository',
    purpose: 'agentdb.purpose',
    owner: 'agentdb.owner',
    agent: 'agentdb.agent',
    createdAt: 'agentdb.created-at',
    cleanupPermitted: 'agentdb.cleanup-permitted',
  },
  /** `cleanupPermitted` follows from the purpose and cannot be set: an install is never cleanable. */
  purposes: {
    install: { cleanupPermitted: false },
    dev: { cleanupPermitted: true },
    e2e: { cleanupPermitted: true },
    test: { cleanupPermitted: true },
    proof: { cleanupPermitted: true },
    clientgen: { cleanupPermitted: true },
  },
  /** Stack-name prefixes the label cleanup accepts as an owner. Never the install stack. */
  cleanupOwnerPrefixes: ['agentdb-dev-', 'agentdb-e2e-', 'agentdb-test-', 'agentdb-proof-'],
  patterns: {
    docker: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
    dockerTag: '^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$',
    dockerImage:
      '^[a-z0-9]+(?:[._-][a-z0-9]+)*(?:/[a-z0-9]+(?:[._-][a-z0-9]+)*)*:[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$',
    postgres: '^[a-z_][a-z0-9_]*$',
    agent: '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$',
  },
  limits: { postgresIdentifier: 63, dockerName: 63 },
  reservedDatabases: ['postgres', 'template0', 'template1'],
} as const;

export type NamingPurpose = keyof typeof NAMING_RULES.purposes;
export type DerivedNameSetting = keyof typeof NAMING_RULES.derived;
export type NamingValueSetting = keyof typeof NAMING_RULES.values;
export type DockerLabelKey = (typeof NAMING_RULES.labels)[keyof typeof NAMING_RULES.labels];

export const DOCKER_LABEL_KEYS = NAMING_RULES.labels;
export const DEFAULT_STACK = NAMING_RULES.values.AGENTDB_STACK.default;
export const DEFAULT_DATABASE = NAMING_RULES.values.AGENTDB_DATABASE.default;
export const DEFAULT_IMAGE_TAG = NAMING_RULES.values.AGENTDB_IMAGE_TAG.default;
export const DOCKER_DISPOSABLE_PROJECT_PREFIX = 'agentdb-test' as const;
export const DOCKER_CLIENTGEN_TS_CONTAINER = NAMING_RULES.clientgen.typescript;
export const DOCKER_CLIENTGEN_PYTHON_CONTAINER = NAMING_RULES.clientgen.python;
export const DERIVED_NAME_SETTINGS = Object.keys(NAMING_RULES.derived) as DerivedNameSetting[];

export class NamingError extends Error {
  override name = 'NamingError';
}

const DOCKER = new RegExp(NAMING_RULES.patterns.docker);
const DOCKER_TAG = new RegExp(NAMING_RULES.patterns.dockerTag);
const DOCKER_IMAGE = new RegExp(NAMING_RULES.patterns.dockerImage);
const POSTGRES = new RegExp(NAMING_RULES.patterns.postgres);
const AGENT = new RegExp(NAMING_RULES.patterns.agent);

/** A Docker name: lowercase letters and digits joined by single hyphens, at most 63 characters. */
export function dockerName(value: string, what = 'Docker name'): string {
  if (!DOCKER.test(value)) {
    throw new NamingError(
      `${what} "${value}" must be lowercase letters and digits joined by single hyphens (no underscores).`,
    );
  }
  if (value.length > NAMING_RULES.limits.dockerName) {
    throw new NamingError(
      `${what} "${value}" is ${value.length} characters; the limit is ${NAMING_RULES.limits.dockerName}.`,
    );
  }
  return value;
}

/** The PostgreSQL spelling of a name: hyphens become underscores; 63 bytes at most. */
export function postgresName(value: string, what = 'PostgreSQL name'): string {
  const spelled = value.replace(/-/g, '_');
  if (!POSTGRES.test(spelled)) {
    throw new NamingError(
      `${what} "${value}" must be lowercase letters, digits, hyphens or underscores and start with a letter or underscore.`,
    );
  }
  const limit = NAMING_RULES.limits.postgresIdentifier;
  if (spelled.length > limit) {
    throw new NamingError(
      `${what} "${spelled}" is ${spelled.length} characters; PostgreSQL identifiers are limited to ${limit}. Choose a shorter name.`,
    );
  }
  return spelled;
}

export function agentId(value: string): string {
  if (!AGENT.test(value)) {
    throw new NamingError(
      `Agent id "${value}" must start with a letter and use lowercase letters and digits joined by single hyphens.`,
    );
  }
  return value;
}

function hex(value: string, length: number, what: string): string {
  if (!new RegExp(`^[0-9a-f]{${length}}$`).test(value)) {
    throw new NamingError(`${what} must be ${length} lowercase hex characters, got "${value}".`);
  }
  return value;
}

function normalizePart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function expand(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{([a-z0-9]+)\}/g, (_match, key: string) => {
    const value = values[key];
    if (value === undefined) throw new NamingError(`Naming template value {${key}} is missing.`);
    return value;
  });
}

/** Stack name of the shared install on a PC or server. */
export function installStackName(): string {
  return NAMING_RULES.stacks.install;
}

/** Stack name of a second install dedicated to one agent. */
export function dedicatedStackName(agent: string): string {
  return dockerName(expand(NAMING_RULES.stacks.dedicated, { agent: agentId(agent) }), 'Stack');
}

/** Stack name of any other second install, chosen by the user. */
export function namedStackName(name: string): string {
  return dockerName(expand(NAMING_RULES.stacks.named, { name: dockerName(name, 'Name') }), 'Stack');
}

/** Stack name of a CLI dev session; the 6 hex characters keep two checkouts apart. */
export function devStackName(agent: string, hex6: string): string {
  return dockerName(
    expand(NAMING_RULES.stacks.dev, { agent: agentId(agent), hex6: hex(hex6, 6, 'Dev suffix') }),
    'Stack',
  );
}

/** Stack name of a disposable test or trial stack. */
export function e2eStackName(hex24: string): string {
  return expand(NAMING_RULES.stacks.e2e, { hex24: hex(hex24, 24, 'E2E suffix') });
}

/** Compose project of a test suite. */
export function testStackName(suite: string, id: string): string {
  return dockerName(
    expand(NAMING_RULES.stacks.test, { suite: normalizePart(suite), id: normalizePart(id) }),
    'Stack',
  );
}

/** Compose project of a pg-boss proof run. */
export function proofStackName(hex10: string): string {
  return expand(NAMING_RULES.stacks.proof, { hex10: hex(hex10, 10, 'Proof suffix') });
}

/** @deprecated Use testStackName. */
export function disposableComposeProjectName(suite: string, uniqueId: string): string {
  return testStackName(suite, uniqueId);
}

export type NamingSettings = Readonly<Record<string, string | undefined>>;

export interface StackNames {
  readonly stack: string;
  readonly database: string;
  readonly imageTag: string;
  readonly derived: Readonly<Record<DerivedNameSetting, string>>;
  /** Settings that were set on their own instead of derived. */
  readonly overridden: readonly DerivedNameSetting[];
}

function setting(settings: NamingSettings, key: string): string | undefined {
  const value = settings[key]?.trim();
  return value ? value : undefined;
}

// A name set on its own may adopt an existing Docker resource, which older releases named with
// underscores; derived names always use hyphens only.
const EXISTING_DOCKER = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/;

function checkDerived(key: DerivedNameSetting, value: string, own: boolean): string {
  const spelling = NAMING_RULES.derived[key].spelling;
  if (spelling === 'postgres') {
    if (own && value.includes('-')) return checkLegacyDatabase(value, key);
    return postgresName(value, key);
  }
  if (spelling === 'docker-image') {
    if (!DOCKER_IMAGE.test(value)) {
      throw new NamingError(`${key} "${value}" is not an image:tag name.`);
    }
    return value;
  }
  if (own) {
    if (!EXISTING_DOCKER.test(value)) {
      throw new NamingError(`${key} "${value}" is not a Docker name.`);
    }
    return value;
  }
  return dockerName(value, key);
}

// An install from before T2144 may already have a hyphenated database; keep reading it as is.
function checkLegacyDatabase(value: string, key: string): string {
  if (!/^[a-z][a-z0-9_-]*$/.test(value) || value.length > NAMING_RULES.limits.postgresIdentifier) {
    throw new NamingError(
      `${key} "${value}" must be at most ${NAMING_RULES.limits.postgresIdentifier} lowercase letters, digits, underscores or hyphens.`,
    );
  }
  return value;
}

/**
 * Derives every name from the values in `settings` (an `agentdb.env` merged with the launcher's
 * environment). Unset values take their defaults; a derived name set on its own wins.
 */
export function resolveStackNames(settings: NamingSettings = {}): StackNames {
  const stack = dockerName(setting(settings, 'AGENTDB_STACK') ?? DEFAULT_STACK, 'AGENTDB_STACK');
  const databaseValue = setting(settings, 'AGENTDB_DATABASE') ?? DEFAULT_DATABASE;
  const database = postgresName(databaseValue, 'AGENTDB_DATABASE');
  if ((NAMING_RULES.reservedDatabases as readonly string[]).includes(database)) {
    throw new NamingError(`AGENTDB_DATABASE "${databaseValue}" is a PostgreSQL system database.`);
  }
  const imageTag = setting(settings, 'AGENTDB_IMAGE_TAG') ?? DEFAULT_IMAGE_TAG;
  if (!DOCKER_TAG.test(imageTag)) {
    throw new NamingError(`AGENTDB_IMAGE_TAG "${imageTag}" is not a Docker image tag.`);
  }
  const values = { stack, database, tag: imageTag };
  const derived = {} as Record<DerivedNameSetting, string>;
  const overridden: DerivedNameSetting[] = [];
  for (const key of DERIVED_NAME_SETTINGS) {
    const own = setting(settings, key);
    if (own !== undefined) overridden.push(key);
    derived[key] = own
      ? checkDerived(key, own, true)
      : checkDerived(key, expand(NAMING_RULES.derived[key].template, values), false);
  }
  return { stack, database, imageTag, derived, overridden };
}

export interface StackLabelInput {
  readonly owner: string;
  readonly purpose: NamingPurpose;
  readonly createdAt: string;
  readonly agent?: string;
}

export type DockerResourceLabels = Readonly<Record<DockerLabelKey, string>>;

function purposeOf(value: string): NamingPurpose {
  if (!Object.hasOwn(NAMING_RULES.purposes, value)) {
    throw new NamingError(
      `Purpose "${value}" must be one of ${Object.keys(NAMING_RULES.purposes).join(', ')}.`,
    );
  }
  return value as NamingPurpose;
}

function utcTime(value: string): string {
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) ||
    Number.isNaN(Date.parse(value))
  ) {
    throw new NamingError(`Created-at "${value}" must be a UTC ISO-8601 time.`);
  }
  return value;
}

/** The labels every Docker resource carries. `cleanup-permitted` follows from the purpose. */
export function stackLabels(input: StackLabelInput): DockerResourceLabels {
  const purpose = purposeOf(input.purpose);
  const agent = input.agent ? agentId(input.agent) : '';
  return {
    [NAMING_RULES.labels.repository]: NAMING_RULES.repository,
    [NAMING_RULES.labels.purpose]: purpose,
    [NAMING_RULES.labels.owner]: dockerName(input.owner, 'Owner'),
    [NAMING_RULES.labels.agent]: agent,
    [NAMING_RULES.labels.createdAt]: utcTime(input.createdAt),
    [NAMING_RULES.labels.cleanupPermitted]: NAMING_RULES.purposes[purpose].cleanupPermitted
      ? 'true'
      : 'false',
  };
}

/** @deprecated Use stackLabels; kept for callers that build labels without an agent. */
export function createDockerResourceLabels(input: {
  repository?: string;
  purpose: NamingPurpose;
  owner: string;
  createdAt: string;
}): DockerResourceLabels {
  return stackLabels({ owner: input.owner, purpose: input.purpose, createdAt: input.createdAt });
}

/**
 * The full Compose interpolation environment for a stack: every derived name plus the label
 * values. Compose files read only these; started without them they stop with an error.
 */
export function stackEnvironment(
  settings: NamingSettings,
  input: { readonly purpose?: string; readonly createdAt: string },
): Record<string, string> {
  const names = resolveStackNames(settings);
  const purpose = purposeOf(setting(settings, 'AGENTDB_PURPOSE') ?? input.purpose ?? 'install');
  const agent = setting(settings, 'AGENTDB_AGENT');
  const labels = stackLabels({
    owner: names.derived.AGENTDB_OWNER,
    purpose,
    createdAt: setting(settings, 'AGENTDB_CREATED_AT') ?? input.createdAt,
    ...(agent ? { agent } : {}),
  });
  return {
    AGENTDB_STACK: names.stack,
    AGENTDB_DATABASE: names.database,
    AGENTDB_IMAGE_TAG: names.imageTag,
    ...names.derived,
    AGENTDB_PURPOSE: labels[NAMING_RULES.labels.purpose],
    AGENTDB_AGENT: labels[NAMING_RULES.labels.agent],
    AGENTDB_CREATED_AT: labels[NAMING_RULES.labels.createdAt],
    AGENTDB_CLEANUP_PERMITTED: labels[NAMING_RULES.labels.cleanupPermitted],
  };
}

/** True when `owner` names a disposable stack the label cleanup may remove. */
export function isDisposableOwner(owner: string): boolean {
  return (
    DOCKER.test(owner) &&
    NAMING_RULES.cleanupOwnerPrefixes.some(
      (prefix) => owner.startsWith(prefix) && owner.length > prefix.length,
    )
  );
}

/** Docker `--filter label=` values for a cleanup; refuses any owner that is not disposable. */
export function cleanupLabelFilters(owner: string): string[] {
  if (!isDisposableOwner(owner)) {
    throw new NamingError(
      `Cleanup owner "${owner}" is not a disposable stack (${NAMING_RULES.cleanupOwnerPrefixes.join('*, ')}*); installs are never cleaned up by label.`,
    );
  }
  return [
    `${NAMING_RULES.labels.repository}=${NAMING_RULES.repository}`,
    `${NAMING_RULES.labels.owner}=${owner}`,
    `${NAMING_RULES.labels.cleanupPermitted}=true`,
  ];
}

/**
 * The second check before a resource is removed, on the labels Docker reports for it: it must
 * carry every AgentDB label, belong to `owner`, permit cleanup and not be an install.
 */
export function mayCleanUp(
  labels: Readonly<Record<string, string>> | null | undefined,
  owner: string,
): boolean {
  if (!labels || !isDisposableOwner(owner)) return false;
  const purpose = labels[NAMING_RULES.labels.purpose];
  return (
    labels[NAMING_RULES.labels.repository] === NAMING_RULES.repository &&
    labels[NAMING_RULES.labels.owner] === owner &&
    labels[NAMING_RULES.labels.cleanupPermitted] === 'true' &&
    typeof purpose === 'string' &&
    Object.hasOwn(NAMING_RULES.purposes, purpose) &&
    NAMING_RULES.purposes[purpose as NamingPurpose].cleanupPermitted &&
    typeof labels[NAMING_RULES.labels.createdAt] === 'string'
  );
}
