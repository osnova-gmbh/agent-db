import {
  ModuleContractError,
  type AssertionSchema,
  type ModuleExport,
  type ModuleResource,
} from './contracts.js';
import { assertValue } from './assertions.js';

function requireObject(schema: AssertionSchema, detail: string): void {
  if (schema.type !== 'object' || schema.enum) throw new ModuleContractError(detail);
}

function accepts(schema: AssertionSchema | undefined, values: unknown[], detail: string): void {
  if (!schema) throw new ModuleContractError(detail);
  try {
    for (const value of values) assertValue(schema, value);
  } catch {
    throw new ModuleContractError(detail);
  }
}

function identityInput(entry: ModuleExport, get: boolean): void {
  const input = entry.inputSchema;
  requireObject(input, 'resource identity input');
  const identity = input.properties?.['objectId'];
  if (
    identity?.type !== 'string' ||
    identity.enum ||
    !input.required?.includes('objectId') ||
    (get && input.required.some((field) => field !== 'objectId'))
  )
    throw new ModuleContractError('resource objectId calling convention');
  accepts(identity, ['11111111-1111-1111-1111-111111111111'], 'resource UUID bounds');
}

function listInput(resource: ModuleResource, entry: ModuleExport): void {
  const input = entry.inputSchema;
  requireObject(input, 'resource list input');
  const properties = input.properties!;
  if (
    Object.keys(properties).some(
      (field) => !['limit', 'after', 'filters', 'sort'].includes(field),
    ) ||
    input.required?.some((field) => field !== 'limit') ||
    properties['limit']?.type !== 'integer' ||
    properties['limit'].enum ||
    properties['after']?.type !== 'string' ||
    properties['after'].enum
  )
    throw new ModuleContractError('resource list calling convention');
  accepts(properties['limit'], [1, resource.maxPageSize], 'resource page bounds');
  accepts(properties['after'], [''], 'resource cursor bounds');
  if ((properties['after'].maxLength ?? 0) < 1 || properties['after'].maxLength! > 256)
    throw new ModuleContractError('resource cursor bounds');
}

function filterInput(resource: ModuleResource, input: AssertionSchema): void {
  const filters = input.properties?.['filters'];
  if (!filters && !resource.filters.length) return;
  if (!filters) throw new ModuleContractError('resource filters input');
  requireObject(filters, 'resource filters input');
  if (
    filters.required?.length ||
    Object.keys(filters.properties!).some((field) => !resource.filters.includes(field)) ||
    resource.filters.some((field) => !Object.hasOwn(filters.properties!, field))
  )
    throw new ModuleContractError('resource filter fields');
  for (const field of resource.filters) {
    const filter = filters.properties![field]!;
    requireObject(filter, 'resource equality filter');
    if (Object.keys(filter.properties!).join() !== 'eq' || filter.required?.join() !== 'eq')
      throw new ModuleContractError('resource equality filter');
  }
}

function sortInput(resource: ModuleResource, input: AssertionSchema): void {
  const sort = input.properties?.['sort'];
  if (!sort && !resource.sorts.length) return;
  if (!sort) throw new ModuleContractError('resource sort input');
  requireObject(sort, 'resource sort input');
  if (
    Object.keys(sort.properties!).some((field) => !['field', 'direction'].includes(field)) ||
    !sort.required?.includes('field') ||
    !sort.required.includes('direction') ||
    sort.properties!['field']?.type !== 'string' ||
    sort.properties!['direction']?.type !== 'string' ||
    sort.properties!['field'].enum?.some((field) => !resource.sorts.includes(String(field))) ||
    sort.properties!['direction'].enum?.some(
      (direction) => !['asc', 'desc'].includes(String(direction)),
    )
  )
    throw new ModuleContractError('resource sort calling convention');
  accepts(sort.properties!['field'], resource.sorts, 'resource sort fields');
  accepts(sort.properties!['direction'], ['asc', 'desc'], 'resource sort direction');
}

/** Validate the existing resource facade's injected inputs before approving a bundle. */
export function validateResourceConventions(
  resource: ModuleResource,
  exports: ModuleExport[],
  sameSchema: (left: unknown, right: unknown) => boolean,
): void {
  if (resource.key === 'catalog') throw new ModuleContractError('reserved resource key');
  const find = (key: string): ModuleExport => exports.find((entry) => entry.key === key)!;
  identityInput(find(resource.get), true);
  for (const action of Object.values(resource.actions)) identityInput(find(action), false);
  const list = find(resource.list);
  listInput(resource, list);
  filterInput(resource, list.inputSchema);
  sortInput(resource, list.inputSchema);
  requireObject(list.outputSchema, 'resource list result');
  const items = list.outputSchema.properties?.['items'];
  if (
    items?.type !== 'array' ||
    items.enum ||
    !list.outputSchema.required?.includes('items') ||
    items.items?.type !== 'object' ||
    items.items.enum ||
    (items.minItems ?? 0) > 0 ||
    (items.maxItems ?? 0) < resource.maxPageSize ||
    !sameSchema(items.items.properties, resource.fields)
  )
    throw new ModuleContractError('resource list item fields');
  for (const field of resource.filters)
    if (
      !sameSchema(
        list.inputSchema.properties!['filters']!.properties![field]!.properties!['eq'],
        resource.fields[field],
      )
    )
      throw new ModuleContractError('resource filter field contract');
  if (
    new Set(resource.filters).size !== resource.filters.length ||
    new Set(resource.sorts).size !== resource.sorts.length
  )
    throw new ModuleContractError('duplicate resource field');
}
