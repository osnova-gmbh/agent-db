import { createHash } from 'node:crypto';
import {
  MODULE_KEY,
  MODULE_VERSION,
  MODULE_SHA256,
  ModuleContractError,
  type ModuleManifest,
  type ModuleResource,
  type ModuleExport,
} from './contracts.js';
import { assertValue, validateAssertionSchema } from './assertions.js';
import { validateResourceConventions } from './resource-conventions.js';
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(',')}}`;
}
export function manifestDigest(manifest: ModuleManifest): string {
  return createHash('sha256').update(canonicalJson(manifest), 'utf8').digest('hex');
}
function object(value: unknown, keys: string[], required: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ModuleContractError('manifest object');
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).some((key) => !keys.includes(key)) ||
    required.some((key) => !Object.hasOwn(record, key))
  )
    throw new ModuleContractError('manifest fields');
  return record;
}
function boundedArray(value: unknown, limit: number): unknown[] {
  if (!Array.isArray(value) || value.length > limit)
    throw new ModuleContractError('manifest array');
  return value;
}
function key(value: unknown): void {
  if (typeof value !== 'string' || !MODULE_KEY.test(value))
    throw new ModuleContractError('module key');
}
function version(value: unknown): void {
  if (typeof value !== 'string' || !MODULE_VERSION.test(value) || value.length > 32)
    throw new ModuleContractError('module version');
}
function distinct(values: unknown[]): void {
  if (new Set(values).size !== values.length)
    throw new ModuleContractError('duplicate declaration');
}
export function parseModuleManifest(value: unknown): ModuleManifest {
  const m = object(
    value,
    [
      'formatVersion',
      'moduleKey',
      'version',
      'platform',
      'upgradeFrom',
      'retention',
      'migrations',
      'files',
      'semanticContract',
      'exports',
      'resources',
      'settings',
      'policies',
      'evidence',
      'eventTypes',
      'hooks',
    ],
    [
      'formatVersion',
      'moduleKey',
      'version',
      'platform',
      'upgradeFrom',
      'retention',
      'migrations',
      'files',
      'exports',
      'resources',
      'policies',
      'evidence',
    ],
  );
  if (
    (m['formatVersion'] !== 1 && m['formatVersion'] !== 2) ||
    m['retention'] !== 'preserve' ||
    canonicalJson(value).length > 262144
  )
    throw new ModuleContractError('manifest version or size');
  key(m['moduleKey']);
  version(m['version']);
  if (m['formatVersion'] === 1) {
    const platform = object(m['platform'], ['minSchema', 'maxSchema'], ['minSchema', 'maxSchema']);
    if (
      ![platform['minSchema'], platform['maxSchema']].every(
        (n) => Number.isInteger(n) && Number(n) >= 168 && Number(n) <= 999999,
      ) ||
      Number(platform['minSchema']) > Number(platform['maxSchema'])
    )
      throw new ModuleContractError('platform range');
  } else {
    const platform = object(m['platform'], ['contract'], ['contract']);
    const contract = object(platform['contract'], ['major', 'minor'], ['major', 'minor']);
    if (
      !Number.isInteger(contract['major']) ||
      Number(contract['major']) < 1 ||
      Number(contract['major']) > 999 ||
      !Number.isInteger(contract['minor']) ||
      Number(contract['minor']) < 0 ||
      Number(contract['minor']) > 999
    )
      throw new ModuleContractError('platform contract version');
  }
  for (const base of boundedArray(m['upgradeFrom'], 32)) version(base);
  const paths: string[] = [];
  const migrationIds: string[] = [];
  for (const [kind, files] of [
    ['migrations', m['migrations']],
    ['files', m['files']],
  ] as const) {
    for (const file of boundedArray(files, 128)) {
      const f = object(
        file,
        kind === 'migrations' ? ['id', 'path', 'sha256'] : ['path', 'sha256'],
        kind === 'migrations' ? ['id', 'path', 'sha256'] : ['path', 'sha256'],
      );
      if (
        typeof f['path'] !== 'string' ||
        f['path'].length > 240 ||
        !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_.-]+)+$/.test(f['path']) ||
        f['path'].split('/').some((part) => part === '.' || part === '..') ||
        typeof f['sha256'] !== 'string' ||
        !MODULE_SHA256.test(f['sha256'])
      )
        throw new ModuleContractError('resource path or hash');
      paths.push(f['path']);
      if (kind === 'migrations') {
        if (
          typeof f['id'] !== 'string' ||
          !/^[0-9]{6}(?:__[a-z][a-z0-9_]{1,95})?$/.test(f['id']) ||
          !f['path'].endsWith('.sql')
        )
          throw new ModuleContractError('migration identity');
        migrationIds.push(f['id']);
      }
    }
  }
  distinct(paths);
  distinct(migrationIds);
  if (paths.length > 128 || migrationIds.join('|') !== [...migrationIds].sort().join('|'))
    throw new ModuleContractError('ordered migration limit');
  if (m['semanticContract'] !== undefined) {
    const reference = object(
      m['semanticContract'],
      ['formatVersion', 'path', 'sha256'],
      ['formatVersion', 'path', 'sha256'],
    );
    if (
      reference['formatVersion'] !== 1 ||
      typeof reference['path'] !== 'string' ||
      !reference['path'].endsWith('.json') ||
      typeof reference['sha256'] !== 'string' ||
      !MODULE_SHA256.test(reference['sha256']) ||
      !(m['files'] as { path: string; sha256: string }[]).some(
        (file) => file.path === reference['path'] && file.sha256 === reference['sha256'],
      )
    )
      throw new ModuleContractError('semantic contract reference');
  }
  const exports = boundedArray(m['exports'], 128).map((exp) => {
    const e = object(
      exp,
      [
        'key',
        'kind',
        'version',
        'contractId',
        'inputSchema',
        'outputSchema',
        'functionName',
        'callerKinds',
        'capability',
        'policyScope',
        'requiredPolicies',
        'evidence',
        'internal',
      ],
      [
        'key',
        'kind',
        'version',
        'contractId',
        'inputSchema',
        'outputSchema',
        'functionName',
        'callerKinds',
        'capability',
        'policyScope',
        'requiredPolicies',
      ],
    );
    key(e['key']);
    key(e['contractId']);
    key(e['capability']);
    version(e['version']);
    if (
      !['query', 'command', 'validator', 'evaluator', 'evidence'].includes(String(e['kind'])) ||
      typeof e['functionName'] !== 'string' ||
      !/^[a-z][a-z0-9_]{1,62}$/.test(e['functionName']) ||
      !['tenant_module', 'installation'].includes(String(e['policyScope']))
    )
      throw new ModuleContractError('export declaration');
    const callers = boundedArray(e['callerKinds'], 2);
    distinct(callers);
    if (
      !callers.length ||
      callers.some((caller) => !['tenant_client', 'fenced_worker'].includes(String(caller))) ||
      (e['policyScope'] === 'installation' && callers.includes('tenant_client'))
    )
      throw new ModuleContractError('export caller scope');
    const requiredPolicies = boundedArray(e['requiredPolicies'], 32);
    distinct(requiredPolicies);
    requiredPolicies.forEach(key);
    const requiredEvidence = boundedArray(e['evidence'] ?? [], 32);
    distinct(requiredEvidence);
    requiredEvidence.forEach(key);
    if (requiredEvidence.length && e['kind'] !== 'command')
      throw new ModuleContractError('evidence requires a command');
    validateAssertionSchema(e['inputSchema']);
    validateAssertionSchema(e['outputSchema']);
    if (
      (e['internal'] !== undefined && typeof e['internal'] !== 'boolean') ||
      (['command', 'query'].includes(String(e['kind'])) &&
        !e['internal'] &&
        e['outputSchema'].type !== 'object')
    )
      throw new ModuleContractError('public export object result required');
    return e;
  });
  distinct(exports.map((e) => e['key']));
  distinct(exports.map((e) => e['functionName']));
  const resolve = (ref: unknown, kind: string): Record<string, unknown> => {
    const found = exports.find((e) => e['key'] === ref && e['kind'] === kind);
    if (!found) throw new ModuleContractError('unresolved export');
    return found;
  };
  const resources = boundedArray(m['resources'], 64).map((resource) => {
    const r = object(
      resource,
      [
        'key',
        'objectType',
        'objectTypeVersion',
        'list',
        'get',
        'create',
        'actions',
        'fields',
        'filters',
        'sorts',
        'maxPageSize',
      ],
      [
        'key',
        'objectType',
        'objectTypeVersion',
        'list',
        'get',
        'actions',
        'fields',
        'filters',
        'sorts',
        'maxPageSize',
      ],
    );
    key(r['key']);
    if (typeof r['objectType'] !== 'string' || !/^[a-z][a-z0-9_]{1,63}$/.test(r['objectType']))
      throw new ModuleContractError('object type');
    if (
      !Number.isInteger(r['objectTypeVersion']) ||
      Number(r['objectTypeVersion']) < 1 ||
      !Number.isInteger(r['maxPageSize']) ||
      Number(r['maxPageSize']) < 1 ||
      Number(r['maxPageSize']) > 100
    )
      throw new ModuleContractError('resource bounds');
    const refs = [resolve(r['list'], 'query'), resolve(r['get'], 'query')];
    if (r['create'] !== undefined) refs.push(resolve(r['create'], 'command'));
    if (!r['actions'] || typeof r['actions'] !== 'object' || Array.isArray(r['actions']))
      throw new ModuleContractError('resource actions');
    if (Object.keys(r['actions']).length > 32)
      throw new ModuleContractError('resource action limit');
    for (const [action, ref] of Object.entries(r['actions'] as Record<string, unknown>)) {
      key(action);
      refs.push(resolve(ref, 'command'));
    }
    if (refs.some((e) => !(e['callerKinds'] as string[]).includes('tenant_client')))
      throw new ModuleContractError('worker-only export cannot be a resource alias');
    if (!r['fields'] || typeof r['fields'] !== 'object' || Array.isArray(r['fields']))
      throw new ModuleContractError('resource fields');
    if (Object.keys(r['fields']).length > 128)
      throw new ModuleContractError('resource field limit');
    for (const [field, schema] of Object.entries(r['fields'] as Record<string, unknown>)) {
      if (
        !/^[a-zA-Z][a-zA-Z0-9_]{0,95}$/.test(field) ||
        ['__proto__', 'constructor', 'prototype'].includes(field)
      )
        throw new ModuleContractError('resource field name');
      validateAssertionSchema(schema);
    }
    for (const field of [...boundedArray(r['filters'], 32), ...boundedArray(r['sorts'], 32)])
      if (typeof field !== 'string' || !Object.hasOwn(r['fields'], field))
        throw new ModuleContractError('unknown resource field');
    validateResourceConventions(
      r as unknown as ModuleResource,
      exports as unknown as ModuleExport[],
      (left, right) => canonicalJson(left) === canonicalJson(right),
    );
    return r;
  });
  distinct(resources.map((r) => r['key']));
  const policies = boundedArray(m['policies'], 64);
  distinct(
    policies.map(
      (p) =>
        object(
          p,
          [
            'key',
            'version',
            'evaluator',
            'parametersSchema',
            'factsSchema',
            'defaults',
            'enforcementPoints',
            'mandatory',
          ],
          ['key'],
        )['key'],
    ),
  );
  for (const policy of policies) {
    const p = object(
      policy,
      [
        'key',
        'version',
        'evaluator',
        'parametersSchema',
        'factsSchema',
        'defaults',
        'enforcementPoints',
        'mandatory',
      ],
      [
        'key',
        'version',
        'evaluator',
        'parametersSchema',
        'factsSchema',
        'defaults',
        'enforcementPoints',
        'mandatory',
      ],
    );
    key(p['key']);
    version(p['version']);
    resolve(p['evaluator'], 'evaluator');
    validateAssertionSchema(p['parametersSchema']);
    validateAssertionSchema(p['factsSchema']);
    assertValue(p['parametersSchema'], p['defaults']);
    const points = boundedArray(p['enforcementPoints'], 32);
    distinct(points);
    if (!points.length) throw new ModuleContractError('policy enforcement point required');
    for (const point of points) resolve(point, 'command');
    if (typeof p['mandatory'] !== 'boolean') throw new ModuleContractError('policy requirement');
  }
  const evidence = boundedArray(m['evidence'], 32);
  distinct(
    evidence.map(
      (e) =>
        object(
          e,
          ['key', 'version', 'validator', 'materialQuery', 'maxBytes', 'maxItems'],
          ['key'],
        )['key'],
    ),
  );
  for (const item of evidence) {
    const e = object(
      item,
      ['key', 'version', 'validator', 'materialQuery', 'maxBytes', 'maxItems'],
      ['key', 'version', 'validator', 'materialQuery', 'maxBytes', 'maxItems'],
    );
    key(e['key']);
    version(e['version']);
    resolve(e['validator'], 'evidence');
    const material = resolve(e['materialQuery'], 'query');
    if (material['internal'] !== true)
      throw new ModuleContractError('evidence material query must be internal');
    if (
      !Number.isInteger(e['maxBytes']) ||
      Number(e['maxBytes']) < 1 ||
      Number(e['maxBytes']) > 1048576 ||
      !Number.isInteger(e['maxItems']) ||
      Number(e['maxItems']) < 1 ||
      Number(e['maxItems']) > 16
    )
      throw new ModuleContractError('evidence bounds');
  }
  for (const e of exports) {
    for (const ref of e['requiredPolicies'] as string[])
      if (
        !policies.some((p) => {
          const r = p as Record<string, unknown>;
          return (
            r['key'] === ref &&
            Array.isArray(r['enforcementPoints']) &&
            r['enforcementPoints'].includes(e['key'])
          );
        })
      )
        throw new ModuleContractError('unresolved required policy');
    for (const ref of (e['evidence'] ?? []) as string[])
      if (!evidence.some((p) => (p as Record<string, unknown>)['key'] === ref))
        throw new ModuleContractError('unresolved required evidence');
  }
  if (m['settings'] !== undefined) {
    const s = object(m['settings'], ['schema', 'defaults', 'validator'], ['schema', 'defaults']);
    validateAssertionSchema(s['schema']);
    assertValue(s['schema'], s['defaults']);
    if (s['validator'] !== undefined) resolve(s['validator'], 'validator');
  }
  if (m['eventTypes'] !== undefined) {
    const eventTypes = boundedArray(m['eventTypes'], 64);
    distinct(
      eventTypes.map(
        (e) => object(e, ['key', 'version', 'displayName', 'payloadSchema'], ['key'])['key'],
      ),
    );
    for (const event of eventTypes) {
      const e = object(
        event,
        ['key', 'version', 'displayName', 'payloadSchema'],
        ['key', 'version', 'displayName', 'payloadSchema'],
      );
      key(e['key']);
      if (
        !/^[a-z][a-z0-9._]{1,95}$/.test(String(e['key'])) ||
        e['version'] !== 1 ||
        typeof e['displayName'] !== 'string' ||
        e['displayName'].length < 1 ||
        e['displayName'].length > 128
      )
        throw new ModuleContractError('event type');
      validateAssertionSchema(e['payloadSchema']);
      if (e['payloadSchema'].type !== 'object')
        throw new ModuleContractError('event object payload');
    }
  }
  if (m['hooks'] !== undefined) {
    const h = object(
      m['hooks'],
      ['settings', 'legacyPolicies', 'governance', 'specialization'],
      [],
    );
    if (h['settings'] !== undefined) {
      const s = object(
        h['settings'],
        ['schemaKey', 'key', 'validate', 'mailbox'],
        ['schemaKey', 'key', 'validate'],
      );
      key(s['schemaKey']);
      key(s['key']);
      const validator = resolve(s['validate'], 'validator');
      if (
        !m['settings'] ||
        !(validator['inputSchema'] as { properties?: Record<string, unknown> }).properties?.[
          'values'
        ]
      )
        throw new ModuleContractError('settings hook schema missing');
      if (s['mailbox'] !== undefined && resolve(s['mailbox'], 'query')['internal'] !== true)
        throw new ModuleContractError('mailbox hook must be internal');
    }
    if (h['legacyPolicies'] !== undefined) {
      const ps = boundedArray(h['legacyPolicies'], 64);
      distinct(ps.map((p) => (p as Record<string, unknown>)['evaluatorKey']));
      for (const p of ps) {
        const v = object(
          p,
          ['evaluatorKey', 'evaluatorVersion', 'enforcementPoint', 'evaluate'],
          ['evaluatorKey', 'evaluatorVersion', 'enforcementPoint', 'evaluate'],
        );
        key(v['evaluatorKey']);
        if (
          policies.some(
            (policy) => (policy as Record<string, unknown>)['key'] === v['evaluatorKey'],
          )
        )
          throw new ModuleContractError('legacy policy alias collides with package policy');
        key(v['enforcementPoint']);
        if (
          !Number.isSafeInteger(v['evaluatorVersion']) ||
          Number(v['evaluatorVersion']) < 1 ||
          Number(v['evaluatorVersion']) > 2147483647
        )
          throw new ModuleContractError('legacy evaluator version');
        resolve(v['evaluate'], 'evaluator');
      }
    }
    if (h['governance'] !== undefined) {
      const g = object(
        h['governance'],
        ['validate', 'factsSchemaKey', 'action'],
        ['validate', 'factsSchemaKey'],
      );
      key(g['factsSchemaKey']);
      const validator = resolve(g['validate'], 'evidence');
      if (
        !(validator['inputSchema'] as { properties?: Record<string, unknown> }).properties?.[
          'facts'
        ]
      )
        throw new ModuleContractError('governance facts schema missing');
      if (g['action'] !== undefined) {
        const a = object(
          g['action'],
          ['provider', 'operations', 'enforcementPoint', 'prerequisitePoints'],
          ['provider', 'operations', 'enforcementPoint', 'prerequisitePoints'],
        );
        key(a['provider']);
        key(a['enforcementPoint']);
        for (const k of ['operations', 'prerequisitePoints']) {
          const keys = boundedArray(a[k], 16);
          distinct(keys);
          keys.forEach(key);
        }
        if (!(a['operations'] as unknown[]).length)
          throw new ModuleContractError('action operations');
      }
    }
    if (h['specialization'] !== undefined) {
      const s = object(h['specialization'], ['legacyKey'], ['legacyKey']);
      key(s['legacyKey']);
    }
  }
  return value as ModuleManifest;
}
