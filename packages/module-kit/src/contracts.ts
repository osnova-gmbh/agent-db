export const MODULE_KEY = /^[a-z][a-z0-9._-]{1,95}$/;
export const MODULE_VERSION = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;
export const MODULE_SHA256 = /^[0-9a-f]{64}$/;
export type CallerKind = 'tenant_client' | 'fenced_worker';
export type ExportKind = 'command' | 'query' | 'validator' | 'evaluator' | 'evidence';
export interface AssertionSchema {
  type:
    | 'object'
    | 'array'
    | 'string'
    | 'integer'
    | 'number'
    | 'boolean'
    | 'null'
    | ('object' | 'array' | 'string' | 'integer' | 'number' | 'boolean' | 'null')[];
  properties?: Record<string, AssertionSchema>;
  required?: string[];
  additionalProperties?: false;
  items?: AssertionSchema;
  enum?: (string | number | boolean | null)[];
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  description?: string;
}
export interface ModuleExport {
  key: string;
  kind: ExportKind;
  version: string;
  contractId: string;
  inputSchema: AssertionSchema;
  outputSchema: AssertionSchema;
  functionName: string;
  callerKinds: CallerKind[];
  capability: string;
  policyScope: 'tenant_module' | 'installation';
  requiredPolicies: string[];
  evidence?: string[];
  internal?: boolean;
}
export interface ModuleResource {
  key: string;
  objectType: string;
  objectTypeVersion: number;
  list: string;
  get: string;
  create?: string;
  actions: Record<string, string>;
  fields: Record<string, AssertionSchema>;
  filters: string[];
  sorts: string[];
  maxPageSize: number;
}
export interface ModulePolicy {
  key: string;
  version: string;
  evaluator: string;
  parametersSchema: AssertionSchema;
  factsSchema: AssertionSchema;
  defaults: Record<string, unknown>;
  enforcementPoints: string[];
  mandatory: boolean;
}
export interface ModuleEvidence {
  key: string;
  version: string;
  validator: string;
  materialQuery: string;
  maxBytes: number;
  maxItems: number;
}
export interface ModuleFile {
  path: string;
  sha256: string;
}
export interface SemanticContractReference extends ModuleFile {
  formatVersion: 1;
}
export type SemanticConstraintKind =
  | 'enum'
  | 'nullability'
  | 'required'
  | 'bound'
  | 'arithmetic'
  | 'date'
  | 'pattern'
  | 'cross_field';
export interface SemanticContract {
  formatVersion: 1;
  source: { modelKey: string; modelVersion: string; sha256: string };
  constraints: { id: string; kind: SemanticConstraintKind; sourcePointer: string }[];
  structural: {
    constraintId: string;
    exportKey: string;
    schema: 'input' | 'output';
    assertionPointer: string;
    expected: unknown;
  }[];
  omissions: {
    constraintId: string;
    reason: 'runtime_rule' | 'validation_query';
    enforcementExportKey: string;
    ruleId: string;
  }[];
  validationQuery?: { exportKey: string };
}
/** Format 1: an inclusive range of physical core migration heads. */
export interface ModulePlatformRange {
  minSchema: number;
  maxSchema: number;
}
/** Format 2: the module platform contract version the module was built against. */
export interface ModulePlatformContract {
  contract: { major: number; minor: number };
}
export interface ModuleManifest {
  formatVersion: 1 | 2;
  moduleKey: string;
  version: string;
  platform: ModulePlatformRange | ModulePlatformContract;
  upgradeFrom: string[];
  retention: 'preserve';
  migrations: (ModuleFile & { id: string })[];
  files: ModuleFile[];
  semanticContract?: SemanticContractReference;
  exports: ModuleExport[];
  resources: ModuleResource[];
  settings?: { schema: AssertionSchema; defaults: Record<string, unknown>; validator?: string };
  policies: ModulePolicy[];
  evidence: ModuleEvidence[];
  eventTypes?: {
    key: string;
    version: number;
    displayName: string;
    payloadSchema: AssertionSchema;
  }[];
  hooks?: {
    settings?: { schemaKey: string; key: string; validate: string; mailbox?: string };
    legacyPolicies?: {
      evaluatorKey: string;
      evaluatorVersion: number;
      enforcementPoint: string;
      evaluate: string;
    }[];
    governance?: {
      validate: string;
      factsSchemaKey: string;
      action?: {
        provider: string;
        operations: string[];
        enforcementPoint: string;
        prerequisitePoints: string[];
      };
    };
    specialization?: { legacyKey: string };
  };
}
export interface ModuleBundle {
  manifest: ModuleManifest;
  artifactSha256: string;
  files: ReadonlyMap<string, Uint8Array>;
  semanticContract?: SemanticContract;
}
export class ModuleContractError extends Error {
  readonly code = 'validation_failed';
  constructor(readonly detail: string) {
    super('validation_failed');
  }
}
