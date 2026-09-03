export type { JsonSchema, ContractSchemaRegistry } from './types.js';
export { strictRequest, strictRequestOptional, responseObject, ref } from './types.js';
export {
  CONTRACT_SCHEMA_REGISTRY,
  getContractSchema,
  listContractSchemaNames,
  collectCatalogSchemaNames,
  type CatalogSchemaName,
  type ContractSchemaName,
} from './registry.js';
