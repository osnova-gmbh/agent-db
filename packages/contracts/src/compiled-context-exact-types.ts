import type { AgentDbId } from './ids.js';
import type { ClaimContextSnapshotItemVersion } from './claim-resource-types.js';

export const COMPILED_CONTEXT_EXACT_CONTRACT_VERSION = 'agentdb.compiled-context-exact.v1' as const;

export const COMPILED_CONTEXT_EXACT_LIMITS = {
  maxModelIdLength: 128,
  maxPolicyBindings: 64,
  maxRedactedFieldCount: 1_048_576,
} as const;

export interface CompiledContextPolicyBindingBase {
  policyKey: string;
  policyVersion: number;
}

export interface CompiledContextPolicyBindingBound extends CompiledContextPolicyBindingBase {
  bindingKey: string;
  bindingVersion: number;
}

export type CompiledContextPolicyBindingVersion =
  | CompiledContextPolicyBindingBase
  | CompiledContextPolicyBindingBound;

export interface CompiledContextRedactionResult {
  redactedFieldCount: number;
  redactedTokenCount?: number;
  digest: string;
}

export interface CompiledContextExactRecordInput {
  contractVersion: typeof COMPILED_CONTEXT_EXACT_CONTRACT_VERSION;
  manifestId: AgentDbId;
  snapshotId: AgentDbId;
  executionId?: AgentDbId;
  renderedArtifactId: AgentDbId;
  renderedSha256: string;
  templateVersion: number;
  compilerVersion: number;
  configurationDigest: string;
  redactionPolicyVersion: number;
  redactionResult: CompiledContextRedactionResult;
  policyBindingVersions: CompiledContextPolicyBindingVersion[];
  modelId?: string;
  tokenizerId?: string;
  tokenCount: number;
  itemVersions: ClaimContextSnapshotItemVersion[];
}
