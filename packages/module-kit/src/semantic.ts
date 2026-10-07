import {
  MODULE_KEY,
  MODULE_SHA256,
  MODULE_VERSION,
  ModuleContractError,
  type ModuleManifest,
  type SemanticContract,
  type SemanticConstraintKind,
} from './contracts.js';
import { canonicalJson } from './manifest.js';

const structuralKinds = new Set<SemanticConstraintKind>([
  'enum',
  'nullability',
  'required',
  'bound',
]);
const omittedKinds = new Set<SemanticConstraintKind>([
  'arithmetic',
  'date',
  'pattern',
  'cross_field',
]);
const structuralKeywords: Record<string, ReadonlySet<string>> = {
  enum: new Set(['enum']),
  nullability: new Set(['type']),
  required: new Set(['required']),
  bound: new Set(['minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems']),
};

function record(value: unknown, allowed: string[], required = allowed): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !allowed.includes(key)) ||
    required.some((key) => !Object.hasOwn(value, key))
  )
    throw new ModuleContractError('semantic contract fields');
  return value as Record<string, unknown>;
}
function array(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > 128)
    throw new ModuleContractError('semantic contract array');
  return value;
}
function key(value: unknown): string {
  if (typeof value !== 'string' || !MODULE_KEY.test(value))
    throw new ModuleContractError('semantic contract key');
  return value;
}
function pointer(value: unknown): string[] {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.length > 512 ||
    /~(?![01])/.test(value)
  )
    throw new ModuleContractError('semantic contract pointer');
  const segments = value
    .slice(1)
    .split('/')
    .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'));
  if (segments.some((part) => !part || ['__proto__', 'constructor', 'prototype'].includes(part)))
    throw new ModuleContractError('semantic contract pointer');
  return segments;
}
function pointedValue(schema: unknown, segments: string[]): unknown {
  let current = schema;
  for (const part of segments) {
    if (!current || typeof current !== 'object' || !Object.hasOwn(current, part))
      throw new ModuleContractError('semantic assertion pointer unresolved');
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/** Validate every declared source constraint against a structural witness or an explicit omission. */
export function parseSemanticContract(value: unknown, manifest: ModuleManifest): SemanticContract {
  if (!manifest.semanticContract) throw new ModuleContractError('semantic contract not declared');
  const contract = record(
    value,
    ['formatVersion', 'source', 'constraints', 'structural', 'omissions', 'validationQuery'],
    ['formatVersion', 'source', 'constraints', 'structural', 'omissions'],
  );
  if (contract['formatVersion'] !== 1)
    throw new ModuleContractError('semantic contract format version');
  const source = record(contract['source'], ['modelKey', 'modelVersion', 'sha256']);
  key(source['modelKey']);
  if (
    typeof source['modelVersion'] !== 'string' ||
    source['modelVersion'].length > 32 ||
    !MODULE_VERSION.test(source['modelVersion']) ||
    typeof source['sha256'] !== 'string' ||
    !MODULE_SHA256.test(source['sha256'])
  )
    throw new ModuleContractError('semantic source identity');

  const inventory = new Map<string, SemanticConstraintKind>();
  const sourcePointers = new Set<string>();
  for (const item of array(contract['constraints'])) {
    const constraint = record(item, ['id', 'kind', 'sourcePointer']);
    const id = key(constraint['id']);
    const kind = constraint['kind'] as SemanticConstraintKind;
    if (inventory.has(id) || (!structuralKinds.has(kind) && !omittedKinds.has(kind)))
      throw new ModuleContractError('semantic constraint inventory');
    pointer(constraint['sourcePointer']);
    const sourcePointer = constraint['sourcePointer'] as string;
    if (sourcePointers.has(sourcePointer))
      throw new ModuleContractError('duplicate semantic source constraint');
    sourcePointers.add(sourcePointer);
    inventory.set(id, kind);
  }

  const covered = new Set<string>();
  for (const item of array(contract['structural'])) {
    const witness = record(item, [
      'constraintId',
      'exportKey',
      'schema',
      'assertionPointer',
      'expected',
    ]);
    const id = key(witness['constraintId']);
    const kind = inventory.get(id);
    if (!kind || !structuralKinds.has(kind) || covered.has(id))
      throw new ModuleContractError('semantic structural coverage');
    const exportKey = key(witness['exportKey']);
    const exported = manifest.exports.find((entry) => entry.key === exportKey);
    if (!exported || !['input', 'output'].includes(String(witness['schema'])))
      throw new ModuleContractError('semantic structural export');
    const segments = pointer(witness['assertionPointer']);
    if (!structuralKeywords[kind]?.has(segments.at(-1)!))
      throw new ModuleContractError('semantic structural keyword');
    const schema = witness['schema'] === 'input' ? exported.inputSchema : exported.outputSchema;
    const actual = pointedValue(schema, segments);
    if (
      (kind === 'nullability' && (!Array.isArray(actual) || !actual.includes('null'))) ||
      (kind === 'required' && (!Array.isArray(actual) || actual.length === 0)) ||
      canonicalJson(actual) !== canonicalJson(witness['expected'])
    )
      throw new ModuleContractError('semantic structural witness mismatch');
    covered.add(id);
  }

  let queryKey: string | undefined;
  if (contract['validationQuery'] !== undefined) {
    const query = record(contract['validationQuery'], ['exportKey']);
    queryKey = key(query['exportKey']);
    const exported = manifest.exports.find((entry) => entry.key === queryKey);
    if (
      !exported ||
      exported.kind !== 'query' ||
      exported.internal ||
      exported.policyScope !== 'tenant_module' ||
      !exported.callerKinds.includes('tenant_client') ||
      exported.outputSchema.properties?.['valid']?.type !== 'boolean' ||
      !exported.outputSchema.required?.includes('valid')
    )
      throw new ModuleContractError('semantic validation query registration');
  }
  let usesQuery = false;
  for (const item of array(contract['omissions'])) {
    const omission = record(item, ['constraintId', 'reason', 'enforcementExportKey', 'ruleId']);
    const id = key(omission['constraintId']);
    if (!omittedKinds.has(inventory.get(id)!) || covered.has(id))
      throw new ModuleContractError('semantic omission coverage');
    key(omission['ruleId']);
    const exportKey = key(omission['enforcementExportKey']);
    const exported = manifest.exports.find((entry) => entry.key === exportKey);
    if (!exported || exported.internal || !['command', 'query'].includes(exported.kind))
      throw new ModuleContractError('semantic omission export');
    if (omission['reason'] === 'validation_query') {
      if (!queryKey || exportKey !== queryKey)
        throw new ModuleContractError('semantic validation query reference');
      usesQuery = true;
    } else if (omission['reason'] !== 'runtime_rule') {
      throw new ModuleContractError('semantic omission reason');
    }
    covered.add(id);
  }
  if (covered.size !== inventory.size || (queryKey && !usesQuery))
    throw new ModuleContractError('semantic constraint coverage incomplete');
  return value as SemanticContract;
}
