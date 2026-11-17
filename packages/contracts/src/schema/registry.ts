import { MESSAGING_SCHEMAS } from './messaging-schemas.js';
import { REGISTRATION_READBACK_SCHEMAS } from './registration-readback-schemas.js';
import { CAPABILITY_GRANT_SCHEMAS } from './capability-grant-schemas.js';
import { INVOICE_REVIEW_SCHEMAS } from './invoice-review-schemas.js';
import { OPERATIONAL_ATTENTION_SCHEMAS } from './operational-attention-schemas.js';
import { PROVIDER_DISPATCH_SCHEMAS } from './provider-dispatch-schemas.js';
import { HTTP_OPERATIONS } from '../catalog.js';
import { ADMIN_SCHEMAS } from './admin-schemas.js';
import { ARTIFACTS_ACTIONS_SCHEMAS } from './artifacts-actions-schemas.js';
import { CASE_TYPE_SCHEMAS } from './case-type-schemas.js';
import { CASES_SCHEMAS } from './cases-schemas.js';
import { INFRA_SCHEMAS } from './infra-schemas.js';
import { PUBLICATION_SCHEMAS } from './publication-schemas.js';
import { COHORT_LIFECYCLE_SCHEMAS } from './cohort-lifecycle-schemas.js';
import { CLAIM_RESOURCE_SCHEMAS } from './claim-resource-schemas.js';
import { QUERY_RUN_SCHEMAS } from './query-run-schemas.js';
import { QUEUE_SCHEMAS } from './queue-schemas.js';
import { RELATIONSHIP_SCHEMAS } from './relationship-schemas.js';
import { SIGNAL_TYPE_SCHEMAS } from './signal-type-schemas.js';
import { SIGNAL_INSTANCE_SCHEMAS } from './signal-instance-schemas.js';
import { COMPILED_CONTEXT_EXACT_SCHEMAS } from './compiled-context-exact-schemas.js';
import { EVENT_SCHEMAS } from './event-schemas.js';
import { PROCESSING_SCHEMAS } from './processing-schemas.js';
import { PROCESSING_BATCH_SCHEMAS } from './processing-batch-schemas.js';
import { SPECIALIZATION_SCHEMAS } from './specialization-schemas.js';
import { PROCESSING_EVENTS_SCHEMAS } from './processing-events-schemas.js';
import { RUNTIME_AUDIT_SCHEMAS } from './runtime-audit-schemas.js';
import { GOVERNANCE_SCHEMAS } from './governance-schemas.js';
import { UNIVERSAL_POLICY_SCHEMAS } from './universal-policy-schemas.js';
import { MODULE_SCHEMAS } from './module-schemas.js';
import { INTAKE_SCHEMAS } from './intake-schemas.js';
import { MAILBOX_QUEUE_SCHEMAS } from './mailbox-queue-schemas.js';
import { MODEL_SPEND_SCHEMAS } from './model-spend-schemas.js';
import { HUMAN_DECISION_SCHEMAS } from './human-decision-schemas.js';
import type { ContractSchemaRegistry, JsonSchema } from './types.js';

const DOMAIN_REGISTRIES: readonly ContractSchemaRegistry[] = [
  MESSAGING_SCHEMAS,
  REGISTRATION_READBACK_SCHEMAS,
  CAPABILITY_GRANT_SCHEMAS,
  OPERATIONAL_ATTENTION_SCHEMAS,
  INVOICE_REVIEW_SCHEMAS,
  MODULE_SCHEMAS,
  INFRA_SCHEMAS,
  PROVIDER_DISPATCH_SCHEMAS,
  ADMIN_SCHEMAS,
  PUBLICATION_SCHEMAS,
  COHORT_LIFECYCLE_SCHEMAS,
  QUERY_RUN_SCHEMAS,
  QUEUE_SCHEMAS,
  CLAIM_RESOURCE_SCHEMAS,
  CASES_SCHEMAS,
  INTAKE_SCHEMAS,
  PROCESSING_SCHEMAS,
  PROCESSING_BATCH_SCHEMAS,
  SPECIALIZATION_SCHEMAS,
  PROCESSING_EVENTS_SCHEMAS,
  RUNTIME_AUDIT_SCHEMAS,
  GOVERNANCE_SCHEMAS,
  UNIVERSAL_POLICY_SCHEMAS,
  MAILBOX_QUEUE_SCHEMAS,
  MODEL_SPEND_SCHEMAS,
  HUMAN_DECISION_SCHEMAS,
  CASE_TYPE_SCHEMAS,
  RELATIONSHIP_SCHEMAS,
  SIGNAL_TYPE_SCHEMAS,
  SIGNAL_INSTANCE_SCHEMAS,
  COMPILED_CONTEXT_EXACT_SCHEMAS,
  ARTIFACTS_ACTIONS_SCHEMAS,
  EVENT_SCHEMAS,
];

const LOCAL_SCHEMA_REF_PREFIX = '#/components/schemas/';

function mergeRegistries(registries: readonly ContractSchemaRegistry[]): ContractSchemaRegistry {
  const merged: Record<string, JsonSchema> = {};
  for (const registry of registries) {
    for (const [name, schema] of Object.entries(registry)) {
      if (merged[name] !== undefined) {
        throw new Error(`duplicate contract schema: ${name}`);
      }
      merged[name] = schema;
    }
  }
  return Object.freeze(merged);
}

/** Canonical typed schema registry for HTTP operation bodies and internal contracts. */
export const CONTRACT_SCHEMA_REGISTRY: ContractSchemaRegistry = mergeRegistries(DOMAIN_REGISTRIES);

export function getContractSchema(name: string): JsonSchema | undefined {
  return CONTRACT_SCHEMA_REGISTRY[name];
}

export function listContractSchemaNames(): string[] {
  return Object.keys(CONTRACT_SCHEMA_REGISTRY).sort();
}

const INFRA_SCHEMA_NAMES = [
  'AgentDbError',
  'HealthResponse',
  'ReadyResponse',
  'VersionResponse',
] as const;

export function parseLocalSchemaRef(ref: string): string | undefined {
  if (!ref.startsWith(LOCAL_SCHEMA_REF_PREFIX)) return undefined;
  const name = ref.slice(LOCAL_SCHEMA_REF_PREFIX.length);
  if (!name || name.includes('/')) return undefined;
  return name;
}

function forEachSchemaNode(schema: JsonSchema, visit: (node: JsonSchema) => void): void {
  visit(schema);
  if (schema.properties) {
    for (const child of Object.values(schema.properties)) forEachSchemaNode(child, visit);
  }
  if (schema.items) forEachSchemaNode(schema.items, visit);
  if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
    forEachSchemaNode(schema.additionalProperties, visit);
  }
  if (schema.allOf) {
    for (const branch of schema.allOf) forEachSchemaNode(branch, visit);
  }
  if (schema.oneOf) {
    for (const branch of schema.oneOf) forEachSchemaNode(branch, visit);
  }
  if (schema.anyOf) {
    for (const branch of schema.anyOf) forEachSchemaNode(branch, visit);
  }
  if (schema.not) forEachSchemaNode(schema.not, visit);
  if (schema.if) forEachSchemaNode(schema.if, visit);
  if (schema.then) forEachSchemaNode(schema.then, visit);
}

function collectLocalRefsFromSchema(schema: JsonSchema): string[] {
  const refs: string[] = [];
  forEachSchemaNode(schema, (node) => {
    if (node.$ref === undefined) return;
    const name = parseLocalSchemaRef(node.$ref);
    if (name) refs.push(name);
  });
  return refs;
}

/** Expand catalog roots by recursively following local #/components/schemas/... refs. */
export function expandCatalogSchemaNames(
  rootNames: Iterable<string>,
  registry: ContractSchemaRegistry = CONTRACT_SCHEMA_REGISTRY,
): string[] {
  const collected = new Set<string>();
  const queue: string[] = [];
  for (const name of rootNames) {
    if (!collected.has(name)) {
      collected.add(name);
      queue.push(name);
    }
  }
  while (queue.length > 0) {
    const name = queue.pop()!;
    const schema = registry[name];
    if (!schema) {
      throw new Error(`dangling local schema ref: ${name}`);
    }
    for (const ref of collectLocalRefsFromSchema(schema)) {
      if (!collected.has(ref)) {
        collected.add(ref);
        queue.push(ref);
      }
    }
  }
  return [...collected].sort();
}

/** Every schema name referenced by the HTTP operation catalog plus infra/error types. */
export function collectCatalogSchemaNames(): string[] {
  const roots = new Set<string>(INFRA_SCHEMA_NAMES);
  for (const operation of HTTP_OPERATIONS) {
    roots.add(operation.response);
    if (operation.request) roots.add(operation.request);
  }
  return expandCatalogSchemaNames(roots);
}

export type CatalogSchemaName = ReturnType<typeof collectCatalogSchemaNames>[number];

export type ContractSchemaName = string;
