import type { AgentDbId } from '@agentdb/contracts';
export * from './contracts.js';
export * from './assertions.js';
export * from './manifest.js';
export * from './semantic.js';
export * from './bundle.js';
export * from './generate.js';
export * from './schemas.js';
export interface SignedModuleManifest {
  moduleId: AgentDbId;
  version: string;
  checksum: string;
  signature: string;
}
export interface ModuleBundleValidator {
  validate(manifest: SignedModuleManifest): Promise<void>;
}
