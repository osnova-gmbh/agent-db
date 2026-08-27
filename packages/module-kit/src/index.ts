import type { AgentDbId } from '@agentdb/contracts';
export interface SignedModuleManifest {
  moduleId: AgentDbId;
  version: string;
  checksum: string;
  signature: string;
}
export interface ModuleBundleValidator {
  validate(manifest: SignedModuleManifest): Promise<void>;
}
