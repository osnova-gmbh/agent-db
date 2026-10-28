import { isCaseGraph, isCapabilityGrantPage, isPaginated } from './operation-rules.mjs';

const PRIMITIVE = {
  string: 'string',
  integer: 'number',
  number: 'number',
  boolean: 'boolean',
  null: 'null',
};

export function schemaToTs(name, schema, registry, stack = new Set()) {
  if (!schema) return 'unknown';
  if (schema.$ref) {
    const refName = schema.$ref.replace('#/components/schemas/', '');
    if (stack.has(refName)) return refName;
    return refName;
  }
  if (schema.const !== undefined) {
    return typeof schema.const === 'string' ? `'${schema.const}'` : String(schema.const);
  }
  if (schema.enum?.length) {
    return schema.enum
      .map((value) => (typeof value === 'string' ? `'${value}'` : String(value)))
      .join(' | ');
  }
  if (schema.oneOf?.length) {
    return schema.oneOf.map((entry) => schemaToTs(name, entry, registry, stack)).join(' | ');
  }
  if (schema.type === 'array') {
    const itemType = schema.items
      ? schemaToTs(`${name}Item`, schema.items, registry, stack)
      : 'unknown';
    return `ReadonlyArray<${itemType}>`;
  }
  if (schema.type === 'object' || schema.properties) {
    const props = schema.properties ?? {};
    const required = new Set(schema.required ?? []);
    const entries = Object.entries(props).map(([key, value]) => {
      const optional = required.has(key) ? '' : '?';
      return `${key}${optional}: ${schemaToTs(`${name}${key[0].toUpperCase()}${key.slice(1)}`, value, registry, stack)}`;
    });
    if (entries.length === 0) {
      if (schema.additionalProperties === true) return 'Record<string, unknown>';
      if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        return `Record<string, ${schemaToTs(`${name}Value`, schema.additionalProperties, registry, stack)}>`;
      }
      return 'Record<string, never>';
    }
    return `{ ${entries.join('; ')} }`;
  }
  if (typeof schema.type === 'string') return PRIMITIVE[schema.type] ?? 'unknown';
  return 'unknown';
}

export function buildTypeAliases(schemaRegistry, schemaNames) {
  const lines = [];
  for (const name of schemaNames.sort()) {
    if (name === 'AgentDbError') continue;
    const ts = schemaToTs(name, schemaRegistry[name], schemaRegistry);
    lines.push(`export type ${name} = ${ts};`);
  }
  return lines.join('\n');
}

export function methodSignature(operation) {
  const inputType = operation.request ?? 'undefined';
  const outputType = operation.response;
  const pathParams = [...operation.path.matchAll(/\{([a-zA-Z]+)\}/g)].map((match) => match[1]);
  const args = [];
  if (operation.request) args.push(`input: ${inputType}`);
  if (pathParams.length > 0) {
    const fields = pathParams.map((param) => `${param}: string`).join('; ');
    args.push(`path: { ${fields} }`);
  }
  if (isPaginated(operation)) {
    args.push(
      isCaseGraph(operation)
        ? 'query?: { limit?: number; after?: string; edgeLimit?: number; edgeAfter?: string; purpose?: string }'
        : isCapabilityGrantPage(operation)
          ? 'query?: { limit?: number; after?: string }'
          : 'query?: { limit?: number; after?: string; purpose?: string }',
    );
  }
  if (operation.auth !== 'public' && operation.auth !== 'providerCallback') {
    args.push('options?: AgentDbRequestOptions');
  }
  return `  ${operation.operationId}(${args.join(', ')}): Promise<${outputType}>;`;
}
