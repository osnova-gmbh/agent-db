import type { AgentDbId, IsoTimestamp } from './ids.js';
import type { QueueDeliveryClaim } from './queue-delivery-contract.js';
import type {
  API_VERSION,
  PRODUCT_VERSION,
  QUEUE_SURFACE,
  SCHEMA_SURFACE,
  SDK_SURFACE,
} from './catalog.js';

export const CLAIM_RESOURCE_CONTRACT_VERSION = 'agentdb.claim-resource.v2' as const;

/**
 * Dedicated worker operation for attempt-scoped artifact fetch (not client-auth getArtifactContent).
 * HTTP catalog/route wiring is deferred to WS6-T02 after claim materialization.
 */
export const CLAIM_FETCH_OPERATION_ID = 'getClaimArtifactContent' as const;
export const CLAIM_FETCH_AUTHORIZATION = 'attempt' as const;
export const CLAIM_FETCH_PATH_TEMPLATE =
  '/v1/worker/attempts/{attemptId}/artifacts/{artifactId}/content' as const;

export const CLAIM_RESOURCE_LIMITS = {
  maxInlineUtf8Bytes: 65_536,
  maxMediaTypeLength: 128,
  maxModelIdLength: 128,
  maxManifestItems: 256,
  maxSnapshotItemVersions: 256,
  maxEffectiveCapabilities: 128,
  maxEffectiveCapabilitiesUtf8Bytes: 32_768,
  claimPayloadVersion: 2,
} as const;

export type ClaimParentShape = 'run' | 'task' | 'run_plus_task';

export type ClaimCheckpointFormat = 'agentdb.checkpoint.v1' | 'agentdb.checkpoint.v2';

export type ClaimClassification = 'public' | 'internal' | 'confidential' | 'restricted';

/** Queue transport identifiers are server-internal and must not appear on claims. */
export const FORBIDDEN_CLAIM_QUEUE_FIELDS = [
  'queueName',
  'jobId',
  'queuePayload',
  'vendorJobId',
  'queueJobId',
  'bossJobId',
] as const;

export interface ClaimArtifactCommitment {
  artifactId: AgentDbId;
  sha256: string;
  byteLength: number;
  mediaType: string;
  classification: ClaimClassification;
  classificationRegistryVersion: number;
}

export interface ClaimAuthorizedFetchRef extends ClaimArtifactCommitment {
  operationId: typeof CLAIM_FETCH_OPERATION_ID;
  authorization: typeof CLAIM_FETCH_AUTHORIZATION;
  pathTemplate: typeof CLAIM_FETCH_PATH_TEMPLATE;
}

export type ClaimDeliverableInline = { inlineUtf8: string };
export type ClaimDeliverableFetch = { fetch: ClaimAuthorizedFetchRef };
export type ClaimDeliverableContent = ClaimDeliverableInline | ClaimDeliverableFetch;

export interface ClaimImmutableRoute {
  installationId: AgentDbId;
  definitionId: AgentDbId;
  versionId: AgentDbId;
  deploymentId: AgentDbId;
  poolId: AgentDbId;
  agentPrincipalId: AgentDbId;
  executableSha256: string;
  manifestSha256: string;
}

export interface ClaimRunOnlyParents {
  parentShape: 'run';
  runId: AgentDbId;
}

export interface ClaimCaseLessTriageParents {
  parentShape: 'run';
  runId: AgentDbId;
  intakeId: AgentDbId;
}

export interface ClaimTaskOnlyParents {
  parentShape: 'task';
  caseId: AgentDbId;
  taskId: AgentDbId;
}

export interface ClaimRunPlusTaskParents {
  parentShape: 'run_plus_task';
  runId: AgentDbId;
  caseId: AgentDbId;
  taskId: AgentDbId;
}

export type ClaimWorkParents =
  | ClaimRunOnlyParents
  | ClaimCaseLessTriageParents
  | ClaimTaskOnlyParents
  | ClaimRunPlusTaskParents;

export interface ClaimExactCommitment extends ClaimArtifactCommitment {
  delivery: ClaimDeliverableContent;
}

export type ClaimInputCommitment = ClaimExactCommitment;

export interface ClaimContextManifestItem {
  itemId: AgentDbId;
  itemVersion: number;
  authorityClass:
    | 'typed_state'
    | 'command_guards'
    | 'user_request'
    | 'evidence'
    | 'preferences'
    | 'summaries';
  position: number;
}

export interface ClaimContextManifest {
  manifestId: AgentDbId;
  maxClassification: ClaimClassification;
  classificationRegistryVersion: number;
  itemCount: number;
  byteLength: number;
  items: ClaimContextManifestItem[];
}

export interface ClaimContextSnapshotProvenance {
  compilerVersion: number;
  configurationDigest: string;
  redactionPolicyVersion: number;
  modelId?: string;
  tokenizerId?: string;
}

export interface ClaimContextSnapshotItemVersion {
  itemId: AgentDbId;
  itemVersion: number;
  authorityClass: ClaimContextManifestItem['authorityClass'];
  sha256: string;
}

export interface ClaimContextSnapshot extends ClaimArtifactCommitment {
  snapshotId: AgentDbId;
  manifestId: AgentDbId;
  provenance: ClaimContextSnapshotProvenance;
  delivery: ClaimDeliverableContent;
  itemVersions: ClaimContextSnapshotItemVersion[];
}

export interface ClaimContextDelivery {
  manifest: ClaimContextManifest;
  snapshot: ClaimContextSnapshot;
}

export interface ClaimResumeState extends ClaimArtifactCommitment {
  checkpointId: AgentDbId;
  checkpointFormat: ClaimCheckpointFormat;
  priorExecutionId: AgentDbId;
  delivery: ClaimDeliverableContent;
}

export interface ClaimReleaseCompatibility {
  productVersion: typeof PRODUCT_VERSION;
  apiVersion: typeof API_VERSION;
  schemaSurface: typeof SCHEMA_SURFACE;
  queueSurface: typeof QUEUE_SURFACE;
  sdkSurface: typeof SDK_SURFACE;
  claimPayloadVersion: typeof CLAIM_RESOURCE_LIMITS.claimPayloadVersion;
}

/** Only exact unscoped or module authority is portable to invocation preflight. */
export interface ClaimEffectiveCapability {
  name: string;
  scope: { moduleKey?: never } | { moduleKey: string };
}

/** Immutable run admission authority plus the ledger state observed at claim time. */
export interface ClaimModelSpend {
  runId: AgentDbId;
  installationId: AgentDbId;
  settingsVersionId: AgentDbId | null;
  settingsSha256: string | null;
  priceVersion: string | null;
  currency: string | null;
  cap: string;
  spent: string;
  outstanding: string;
  available: string;
}

export interface ClaimResource {
  contractVersion: typeof CLAIM_RESOURCE_CONTRACT_VERSION;
  tenantId: AgentDbId;
  tenantDerived: true;
  principalId: AgentDbId;
  effectiveCapabilities: ClaimEffectiveCapability[];
  workItemId: AgentDbId;
  dispatchId: AgentDbId;
  attemptId: AgentDbId;
  generation: number;
  token: string;
  /** Present for a claim backed by a fetched queue delivery. */
  delivery?: QueueDeliveryClaim;
  leaseExpiresAt: IsoTimestamp;
  route: ClaimImmutableRoute;
  parentShape: ClaimParentShape;
  parents: ClaimWorkParents;
  input: ClaimInputCommitment;
  context: ClaimContextDelivery;
  processing?: {
    processingId: string;
    namespace: string;
    contentSha256: string;
    configurationSha256: string;
    sourceArtifactId: string;
    attempts: number;
    maxAttempts: number;
  };
  resume?: ClaimResumeState;
  release: ClaimReleaseCompatibility;
  runId?: AgentDbId;
  modelSpend?: ClaimModelSpend;
}
