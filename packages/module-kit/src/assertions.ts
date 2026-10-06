import { ModuleContractError, type AssertionSchema } from './contracts.js';
const keywords = new Set([
  'type',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'enum',
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'minItems',
  'maxItems',
  'description',
]);
const types = new Set(['object', 'array', 'string', 'integer', 'number', 'boolean', 'null']);
export function validateAssertionSchema(
  value: unknown,
  depth = 0,
): asserts value is AssertionSchema {
  if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 12)
    throw new ModuleContractError('schema shape or depth');
  const schema = value as Record<string, unknown>;
  const declared = Array.isArray(schema['type']) ? schema['type'] : [schema['type']];
  if (
    Object.keys(schema).some((key) => !keywords.has(key)) ||
    declared.some((type) => typeof type !== 'string' || !types.has(type)) ||
    (Array.isArray(schema['type']) &&
      (declared.length !== 2 || !declared.includes('null') || new Set(declared).size !== 2))
  )
    throw new ModuleContractError('unsupported schema assertion');
  const type = declared.find((type) => type !== 'null') ?? 'null';
  const allowed = new Set([
    'type',
    'enum',
    'description',
    ...(type === 'object'
      ? ['properties', 'required', 'additionalProperties']
      : type === 'array'
        ? ['items', 'minItems', 'maxItems']
        : type === 'string'
          ? ['minLength', 'maxLength']
          : type === 'number' || type === 'integer'
            ? ['minimum', 'maximum']
            : []),
  ]);
  if (Object.keys(schema).some((key) => !allowed.has(key)))
    throw new ModuleContractError('misplaced schema assertion');
  for (const [minimum, maximum] of [
    ['minLength', 'maxLength'],
    ['minItems', 'maxItems'],
    ['minimum', 'maximum'],
  ]) {
    if (
      schema[minimum!] !== undefined &&
      schema[maximum!] !== undefined &&
      Number(schema[minimum!]) > Number(schema[maximum!])
    )
      throw new ModuleContractError('contradictory schema bounds');
    for (const key of [minimum!, maximum!])
      if (
        schema[key] !== undefined &&
        (!Number.isFinite(schema[key]) ||
          typeof schema[key] !== 'number' ||
          ((key.startsWith('minL') || key.startsWith('maxL') || key.endsWith('Items')) &&
            (!Number.isSafeInteger(schema[key]) || Number(schema[key]) < 0)))
      )
        throw new ModuleContractError('schema bound');
  }
  if (type === 'object') {
    if (
      schema['additionalProperties'] !== false ||
      !schema['properties'] ||
      typeof schema['properties'] !== 'object' ||
      Array.isArray(schema['properties'])
    )
      throw new ModuleContractError('closed object schema required');
    const properties = schema['properties'] as Record<string, unknown>;
    if (Object.keys(properties).length > 128) throw new ModuleContractError('schema field limit');
    for (const [key, child] of Object.entries(properties)) {
      if (
        !/^[a-zA-Z][a-zA-Z0-9_]{0,95}$/.test(key) ||
        ['__proto__', 'constructor', 'prototype'].includes(key)
      )
        throw new ModuleContractError('schema field name');
      validateAssertionSchema(child, depth + 1);
    }
    if (
      schema['required'] !== undefined &&
      (!Array.isArray(schema['required']) ||
        schema['required'].some(
          (key) => typeof key !== 'string' || !Object.hasOwn(properties, key),
        ) ||
        new Set(schema['required']).size !== schema['required'].length)
    )
      throw new ModuleContractError('schema required fields');
  }
  if (type === 'array') {
    validateAssertionSchema(schema['items'], depth + 1);
    if (
      !Number.isInteger(schema['maxItems']) ||
      Number(schema['maxItems']) > 1000 ||
      Number(schema['maxItems']) < 0
    )
      throw new ModuleContractError('bounded array required');
  }
  if (
    type === 'string' &&
    (!Number.isInteger(schema['maxLength']) ||
      Number(schema['maxLength']) > 65536 ||
      Number(schema['maxLength']) < 0)
  )
    throw new ModuleContractError('bounded string required');
  for (const key of ['minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems'])
    if (
      schema[key] !== undefined &&
      (typeof schema[key] !== 'number' || !Number.isFinite(schema[key]))
    )
      throw new ModuleContractError('schema numeric assertion');
  if (
    schema['description'] !== undefined &&
    (typeof schema['description'] !== 'string' || schema['description'].length > 2048)
  )
    throw new ModuleContractError('schema description');
  if (
    schema['enum'] !== undefined &&
    (!Array.isArray(schema['enum']) ||
      schema['enum'].length < 1 ||
      schema['enum'].length > 128 ||
      new Set(schema['enum']).size !== schema['enum'].length ||
      schema['enum'].some(
        (item) =>
          (item !== null && !['string', 'number', 'boolean'].includes(typeof item)) ||
          (typeof item === 'number' && !Number.isFinite(item)) ||
          (typeof item === 'string' && item.length > 65536),
      ))
  )
    throw new ModuleContractError('schema enum');
}
export function assertValue(schema: AssertionSchema, value: unknown, depth = 0): void {
  if (
    depth > 12 ||
    (value !== null && typeof value === 'object' && JSON.stringify(value).length > 262144)
  )
    throw new ModuleContractError('value limit');
  const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (
    !types.some((type) =>
      type === 'integer'
        ? typeof value === 'number' && Number.isSafeInteger(value)
        : type === 'number'
          ? typeof value === 'number' && Number.isFinite(value)
          : actual === type,
    )
  )
    throw new ModuleContractError('value type');
  if (schema.enum && !schema.enum.some((item) => item === value))
    throw new ModuleContractError('value enum');
  if (
    typeof value === 'number' &&
    ((schema.minimum !== undefined && value < schema.minimum) ||
      (schema.maximum !== undefined && value > schema.maximum))
  )
    throw new ModuleContractError('value range');
  if (
    typeof value === 'string' &&
    ((schema.minLength !== undefined && [...value].length < schema.minLength) ||
      (schema.maxLength !== undefined && [...value].length > schema.maxLength))
  )
    throw new ModuleContractError('string length');
  if (Array.isArray(value)) {
    if (
      (schema.minItems !== undefined && value.length < schema.minItems) ||
      value.length > (schema.maxItems ?? 0)
    )
      throw new ModuleContractError('array length');
    for (const item of value) assertValue(schema.items!, item, depth + 1);
  }
  if (actual === 'object') {
    const record = value as Record<string, unknown>;
    if (schema.required?.some((key) => !Object.hasOwn(record, key)))
      throw new ModuleContractError('missing field');
    for (const [key, item] of Object.entries(record)) {
      const child = schema.properties?.[key];
      if (!child || !Object.hasOwn(schema.properties!, key))
        throw new ModuleContractError('unknown field');
      assertValue(child, item, depth + 1);
    }
  }
}
