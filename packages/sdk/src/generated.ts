import type { AgentDbError, ErrorCode } from '@agentdb/contracts';

export const SDK_SURFACE = '1/0.1.12' as const;
export const SDK_PACKAGE_VERSION = '0.1.12' as const;

export type AcceptCaseIntakeRequest = { inboxId?: string; source: string; externalEventId: string; artifactId: string; artifact: { sha256: string; byteLength: number; mediaType: string; classification: 'public' | 'internal' | 'confidential' | 'restricted' }; sourceType: string; sourceMetadata?: Record<string, unknown>; fingerprint?: string };
export type AcceptQueryRequest = { installationId?: string; caseId?: string; taskId?: string; input: { text?: string; sha256?: string }; inputAttachments?: ReadonlyArray<InputAttachment>; modelSpend?: { currency: string; maxCost: string } };
export type ActionGovernanceSnapshotResource = GovernanceSnapshotResource | { governed: false };
export type ActionResource = { actionId: string; lifecycle: 'prepared' | 'awaiting_approval' | 'retry_authorized' | 'approved' | 'rejected' | 'dispatching' | 'succeeded' | 'failed' | 'unknown' | 'reconciliation_required' | 'review_required' | 'cancelled' | 'compensating'; version: number; caseId?: string; provider?: string; credentialAccount?: string; operation?: string; idempotencyKey?: string; requiresApproval?: boolean; riskClass?: string; inputSha256?: string; inputArtifact?: InputAttachment; inputAttachments?: ReadonlyArray<InputAttachment>; evidenceArtifacts?: ReadonlyArray<InputAttachment>; compensatesActionId?: string };
export type ActionReviewClaimRequest = Record<string, never>;
export type ActionReviewClaimResource = { tenantId: string; actionId: string; transitionVersion: number; jobId: string; deliveryGeneration: number };
export type ActionReviewDecisionRequest = { deliveryGeneration: number; decision: 'approve' | 'reject' | 'ignore' };
export type ActivateTenantRequest = { expectedVersion: number };
export type ActiveBusinessRules = { etag: string; rules: ReadonlyArray<Record<string, unknown>>; ruleSets: ReadonlyArray<Record<string, unknown>> };
export type AddTaskDependencyRequest = { predecessorTaskId: string; condition?: 'completed' | 'terminal' };
export type AdmitCaseIntakeTriageRequest = { installationId?: string; inputAttachments?: ReadonlyArray<InputAttachment> };
export type AdmitMailboxAttachmentRequest = { deliveryGeneration: number; admission: AdmitProcessingIntakeRequest };
export type AdmitProcessingIntakeRequest = { namespace: string; sourceArtifactId: string; contentSha256: string; configurationSha256: string; governanceSnapshotId?: string; intake: AcceptCaseIntakeRequest; installationId?: string; inputAttachments: ReadonlyArray<InputAttachment>; maxAttempts?: number; retryDelaySeconds?: number };
export type AgentSettingsResource = { tenantId: string; installationId: string; settingsKey: string; schemaKey: string; settingsVersionId: string; version: number; values: Record<string, unknown>; contentSha256: string; actorPrincipalId?: string; createdAt?: string };
export type AgentSpecializationCatalogResource = { specialization: AgentSpecializationResource; moduleContract: Record<string, unknown>; tables: ReadonlyArray<{ schemaName: string; tableName: string; purpose: string; mutability: 'module_managed'; columns: Record<string, { sqlType: string; nullable: boolean; meaning: string }> }> };
export type AgentSpecializationContract = { schemaVersion: 1; moduleKey: string; specializationKey: string; extensionFields: ReadonlyArray<SpecializationExtensionField> };
export type AgentSpecializationResource = { installationId: string; specializationVersionId: string; specializationKey?: string; moduleKey?: string; version: number; schemaName: string; contentSha256: string; contract: AgentSpecializationContract };
export type AllocateArtifactUploadRequest = { mediaType: string; classification: 'public' | 'internal' | 'confidential' | 'restricted'; sha256?: string; byteLength?: number };
export type AllocateExecutionArtifactUploadRequest = { generation: number; mediaType: string; sha256: string; byteLength: number };
export type ApplyTenantModuleRequest = { moduleKey: string; version: string; sql: string; maxSchema?: 'closed' | 'open'; installationIds?: ReadonlyArray<string> };
export type ApplyTenantModuleResponse = { status: 'applied' | 'unchanged'; moduleKey: string; version: string; schemaName: string; revision: number; artifactSha256: string; grantedCapability?: string; grantedPrincipalIds?: ReadonlyArray<string> };
export type ArtifactBytes = string;
export type ArtifactContent = { artifactId: string; sha256: string; byteLength?: number; mediaType?: string; classification?: 'public' | 'internal' | 'confidential' | 'restricted'; handle?: string; classificationRegistryVersion?: number; content: string };
export type ArtifactResource = { artifactId: string; sha256: string; byteLength: number; mediaType: string; classification: 'public' | 'internal' | 'confidential' | 'restricted'; handle?: string; classificationRegistryVersion?: number };
export type ArtifactUploadContentResult = { uploadId: string; sha256: string; size: number };
export type AssignTaskRequest = { principalId: string };
export type AttemptResource = { attemptId: string; generation?: number; lifecycle?: 'active' | 'completed' | 'succeeded' | 'failed' | 'parked' | 'expired' | 'superseded'; alive?: boolean; settlementKind?: 'succeeded' | 'failed' | 'cancelled' | 'superseded' | 'continued'; rootWorkItemId?: string; runId?: string; resultArtifactId?: string; jobId?: string };
export type AttentionResource = { attentionId: string; caseId: string; reason: string; lifecycle: 'open' | 'resolved'; version?: number };
export type BindBusinessRuleRequest = { setKey: string; version?: number; system?: boolean; scopeLevel: 'system' | 'tenant' | 'agent_group' | 'agent' | 'agent_user'; scopeGroupId?: string; scopeAgentId?: string; scopeUserId?: string };
export type BindPolicyRequest = { installationId: string; policyVersionId: string; expectedVersion: number; required: boolean; active: boolean };
export type BindUniversalPolicyRequest = { contractVersion: 'universal-policy.v1'; scope: 'platform' | 'organization' | 'agent' | 'agent_user'; policyVersionId: string; agentId: unknown; representedUserPrincipalId: unknown; expectedVersion: number; active: boolean };
export type BusinessRuleBindingResource = { bindingId: string; setKey: string; version: number; versionId: string; scopeLevel: 'system' | 'tenant' | 'agent_group' | 'agent' | 'agent_user'; supersededBindingIds?: ReadonlyArray<string>; created: boolean };
export type BusinessRuleEvaluation = { requestId: string; outcome: 'deny' | 'require_review' | 'require_decision' | 'decide_and_report' | 'allow'; winningRuleId?: string | null; winningScope?: 'system' | 'tenant' | 'agent_group' | 'agent' | 'agent_user' | null; etag: string; matchedRules: ReadonlyArray<Record<string, unknown>>; signals: ReadonlyArray<{ signalId: string; typeKey: string; ruleId?: string | null; sourceIdentity: string; deduplicated: boolean }>; configFingerprint: Record<string, unknown> };
export type BusinessRuleVersionResource = { setKey: string; versionId: string; version: number; etag: string; effect: 'deny' | 'require_review' | 'require_decision' | 'decide_and_report' | 'allow' | 'signal'; isWall: boolean; created: boolean };
export type CancelMessageRequest = { recipientId: string; messageId: string };
export type CancelRunRequest = { expectedVersion: number };
export type CapabilityGrantPage = { items: ReadonlyArray<CapabilityGrantResource>; nextCursor: string | null };
export type CapabilityGrantResource = { tenantId: string; grantId: string; principalId: string; capability: string; scope: Record<string, unknown>; version: number; createdAt: string; updatedAt: string; revokedAt: string | null };
export type CaseBoundedStateValue = unknown;
export type CaseGraphPage = { caseId: string; case: CaseResource; redactionPolicyVersion: number; nodes: ReadonlyArray<{ nodeId: string; kind: 'participant' | 'object' | 'intake' | 'task' | 'run' | 'wait' | 'action' | 'artifact'; refId: string; summary: string; lifecycle?: string; classification?: 'public' | 'internal' | 'confidential' | 'restricted'; version?: number }>; edges: ReadonlyArray<{ edgeId: string; fromNodeId: string; toNodeId: string; kind: string }>; after?: string; edgeAfter?: string };
export type CaseIntakeResource = { intakeId: string; inboxId?: string; source: string; externalEventId: string; artifactId: string; artifact: { sha256: string; byteLength: number; mediaType: string; classification: 'public' | 'internal' | 'confidential' | 'restricted' }; sourceType: string; sourceMetadata: Record<string, unknown>; fingerprint?: string; lifecycle: 'accepted' | 'normalizing' | 'resolving' | 'attached' | 'created_case' | 'unresolved' | 'rejected' | 'reattached'; quarantineStatus: 'none' | 'quarantined' | 'released'; quarantinedAt?: string; quarantineReasonCode?: string; triageRunId?: string; triageWorkItemId?: string; triageDispatchId?: string; resolvedCaseId?: string; currentDecisionId?: string; version: number; receivedAt: string; updatedAt: string };
export type CaseResource = { caseId: string; title: string; lifecycle: 'open' | 'waiting' | 'completed' | 'cancelled'; completionPolicyVersion?: number; outcome?: string; priorOutcome?: string; version: number };
export type CaseStartTemplateResource = { templateKey: string; templateVersion: number; installationId?: string; tasks: ReadonlyArray<{ title: string; required: boolean }>; createdAt: string };
export type CaseStartedWorkResource = { taskId: string; runId: string; workItemId: string; dispatchId: string; rootWorkItemId: string };
export type CheckpointResource = { checkpointId: string; executionId: string; format: 'agentdb.checkpoint.v1' | 'agentdb.checkpoint.v2' };
export type ClaimContextDelivery = { manifest: ClaimContextManifest; snapshot: ClaimContextSnapshot };
export type ClaimContextManifest = { manifestId: string; maxClassification: 'public' | 'internal' | 'confidential' | 'restricted'; classificationRegistryVersion: number; itemCount: number; byteLength: number; items: ReadonlyArray<{ itemId: string; itemVersion: number; authorityClass: 'typed_state' | 'command_guards' | 'user_request' | 'evidence' | 'preferences' | 'summaries'; position: number }> };
export type ClaimContextSnapshot = { artifactId: string; sha256: string; byteLength: number; mediaType: string; classification: 'public' | 'internal' | 'confidential' | 'restricted'; classificationRegistryVersion: number; snapshotId: string; manifestId: string; provenance: ClaimContextSnapshotProvenance; delivery: { inlineUtf8: string } | { fetch: { artifactId: string; sha256: string; byteLength: number; mediaType: string; classification: 'public' | 'internal' | 'confidential' | 'restricted'; classificationRegistryVersion: number; operationId: 'getClaimArtifactContent'; authorization: 'attempt'; pathTemplate: '/v1/worker/attempts/{attemptId}/artifacts/{artifactId}/content' } }; itemVersions: ReadonlyArray<{ itemId: string; itemVersion: number; authorityClass: 'typed_state' | 'command_guards' | 'user_request' | 'evidence' | 'preferences' | 'summaries'; sha256: string }> };
export type ClaimContextSnapshotProvenance = { compilerVersion: number; configurationDigest: string; redactionPolicyVersion: number; modelId?: string; tokenizerId?: string };
export type ClaimEffectiveCapability = { name: string; scope: { moduleKey?: string } };
export type ClaimImmutableRoute = { installationId: string; definitionId: string; versionId: string; deploymentId: string; poolId: string; agentPrincipalId: string; executableSha256: string; manifestSha256: string };
export type ClaimInputCommitment = { artifactId: string; sha256: string; byteLength: number; mediaType: string; classification: 'public' | 'internal' | 'confidential' | 'restricted'; classificationRegistryVersion: number; delivery: { inlineUtf8: string } | { fetch: { artifactId: string; sha256: string; byteLength: number; mediaType: string; classification: 'public' | 'internal' | 'confidential' | 'restricted'; classificationRegistryVersion: number; operationId: 'getClaimArtifactContent'; authorization: 'attempt'; pathTemplate: '/v1/worker/attempts/{attemptId}/artifacts/{artifactId}/content' } } };
export type ClaimModelSpend = { runId: string; installationId: string; settingsVersionId: unknown; settingsSha256: unknown; priceVersion: unknown; currency: unknown; cap: string; spent: string; outstanding: string; available: string };
export type ClaimReleaseCompatibility = { productVersion: '0.1.0'; apiVersion: '0.1.0'; schemaSurface: '20261223000600__governance_policy_settings_and_specializations'; queueSurface: '12.27.0/37'; sdkSurface: '1/0.1.12'; claimPayloadVersion: 2 };
export type ClaimResource = { contractVersion: 'agentdb.claim-resource.v2'; tenantId: string; tenantDerived: true; principalId: string; effectiveCapabilities: ReadonlyArray<ClaimEffectiveCapability>; workItemId: string; dispatchId: string; attemptId: string; generation: number; token: string; delivery?: QueueDeliveryClaim; leaseExpiresAt: string; route: ClaimImmutableRoute; parentShape: 'run' | 'task' | 'run_plus_task'; parents: ClaimWorkParents; input: ClaimInputCommitment; context: ClaimContextDelivery; resume?: ClaimResumeState; release: ClaimReleaseCompatibility; processing?: ProcessingClaim; runId?: string; modelSpend?: ClaimModelSpend };
export type ClaimResumeState = { artifactId: string; sha256: string; byteLength: number; mediaType: string; classification: 'public' | 'internal' | 'confidential' | 'restricted'; classificationRegistryVersion: number; checkpointId: string; checkpointFormat: 'agentdb.checkpoint.v1' | 'agentdb.checkpoint.v2'; priorExecutionId: string; delivery: { inlineUtf8: string } | { fetch: { artifactId: string; sha256: string; byteLength: number; mediaType: string; classification: 'public' | 'internal' | 'confidential' | 'restricted'; classificationRegistryVersion: number; operationId: 'getClaimArtifactContent'; authorization: 'attempt'; pathTemplate: '/v1/worker/attempts/{attemptId}/artifacts/{artifactId}/content' } } };
export type ClaimWorkParents = { parentShape: 'run'; runId: string; intakeId: string } | { parentShape: 'run'; runId: string } | { parentShape: 'task'; caseId: string; taskId: string } | { parentShape: 'run_plus_task'; runId: string; caseId: string; taskId: string };
export type ClaimWorkRequest = { poolId?: string };
export type CohortTransitionRequest = { tenantId: string; deploymentId: string };
export type CohortTransitionResource = { installationId: string; deploymentId: string; status: 'retained' | 'disabled' };
export type CompensateActionRequest = { expectedVersion: number; inputSha256: string };
export type CompleteAttemptRequest = { generation: number; resultSha256: string };
export type CompleteMailboxAttachmentRequest = { deliveryGeneration: number };
export type CompleteMailboxScanRequest = { jobId: string; deliveryGeneration: number; expectedVersion: number; state: Record<string, unknown>; attachments: ReadonlyArray<MailboxAttachmentTarget> };
export type ContextItemResource = { itemId: string; itemVersion: number; authorityClass: 'typed_state' | 'command_guards' | 'user_request' | 'evidence' | 'preferences' | 'summaries'; classification: 'public' | 'internal' | 'confidential' | 'restricted'; sha256: string; byteLength: number; classificationRegistryVersion?: number };
export type ContextManifestResource = { manifestId: string; maxClassification: 'public' | 'internal' | 'confidential' | 'restricted'; classificationRegistryVersion?: number; itemCount: number; byteLength: number; items?: ReadonlyArray<{ itemId: string; itemVersion: number; authorityClass: 'typed_state' | 'command_guards' | 'user_request' | 'evidence' | 'preferences' | 'summaries'; position: number }> };
export type ContextSnapshot = { snapshotId: string; manifestId: string; sha256: string; byteLength: number; canonicalUtf8?: string; itemVersions?: ReadonlyArray<{ itemId: string; itemVersion: number; authorityClass: 'typed_state' | 'command_guards' | 'user_request' | 'evidence' | 'preferences' | 'summaries'; sha256: string }> };
export type CreateCaseRequest = { title: string };
export type CreateCaseStartTemplateRequest = { templateKey: string; templateVersion: number; installationId?: string; tasks: ReadonlyArray<{ title: string; required?: boolean }> };
export type CreateCheckpointRequest = { generation: number; payload: { format: 'agentdb.checkpoint.v1' } | { format: 'agentdb.checkpoint.v2'; cursor: { kind: string; value: string }; completedActions: ReadonlyArray<CaseBoundedStateValue>; pendingWaits: ReadonlyArray<CaseBoundedStateValue>; pendingActions: ReadonlyArray<CaseBoundedStateValue>; resumeFormat: 'agentdb.checkpoint.v2' } };
export type CreateContextItemRequest = { authorityClass: 'typed_state' | 'command_guards' | 'user_request' | 'evidence' | 'preferences' | 'summaries'; provenance: string; classification: 'public' | 'internal' | 'confidential' | 'restricted'; purpose?: string; slot?: string; content?: string; artifactId?: string; itemId?: string };
export type CreateContextManifestRequest = { caseId?: string; maxClassification: 'public' | 'internal' | 'confidential' | 'restricted'; purpose?: string; budgetBytes?: number; budgetItems?: number; budgetTokens?: number; itemIds?: ReadonlyArray<string> };
export type CreateDefinitionRequest = { publisherId: string; stableKey: string; displayName: string };
export type CreateDeploymentRequest = { tenantId: string; installationId: string; poolId: string };
export type CreateExperimentRequest = { experimentId?: string; learningId?: string | null; experimentKind: 'aa' | 'paired_ablation' | 'shadow_trial' | 'budget_pacing'; isWall?: boolean; status?: 'planned' | 'running' | 'completed' | 'aborted'; controlFingerprint?: { policy_set_digest?: string; hook_spec_digest?: string; agent_version_id?: string; model_id?: string; prompt_digest?: string }; treatmentFingerprint?: { policy_set_digest?: string; hook_spec_digest?: string; agent_version_id?: string; model_id?: string; prompt_digest?: string }; metrics?: Record<string, unknown>; predictionInterval?: Record<string, unknown> | null; startedAt?: string | null; finishedAt?: string | null };
export type CreateGovernanceSnapshotRequest = { installationId: string; settingsKey: string; expectedSettingsVersion: number };
export type CreateInstallationRequest = { tenantId: string; definitionId: string; versionId: string; agentPrincipalId: string };
export type CreateLearningRequest = { learningId?: string; proposalKey: string; targetSurface: string; ruleId?: string | null; isWall?: boolean; tier: 1 | 2 | 3; status?: 'proposed' | 'replayed' | 'trial' | 'adopted' | 'rejected' | 'retired'; configFingerprint?: { policy_set_digest?: string; hook_spec_digest?: string; agent_version_id?: string; model_id?: string; prompt_digest?: string }; evidenceSignalIds?: ReadonlyArray<string>; replayEvidence?: Record<string, unknown>; predictionInterval?: Record<string, unknown> | null; proposedDiff?: Record<string, unknown>; rationale: string; proposedByPrincipalId?: string | null };
export type CreateMembershipRequest = { principalId: string; role: 'tenant_admin' | 'member' | 'viewer'; workspaceId?: string; tenantId?: string };
export type CreatePoolRequest = { definitionId: string; versionId: string; name: string };
export type CreatePoolWorkerRequest = { principalId: string };
export type CreatePublisherRequest = { slug: string; displayName: string };
export type CreateTaskRequest = { title: string; required?: boolean };
export type CreateTenantRequest = { slug: string; displayName: string };
export type CreateVersionRequest = { versionLabel: string; executableSha256: string; manifestSha256: string };
export type CreateWaitRequest = { kind: 'time' | 'human' | 'api'; dueAt?: string; mandatory?: boolean; taskId?: string };
export type DeadLetterPage = { items: ReadonlyArray<QueueItemResource>; after?: string };
export type DecideHumanRequest = { decision: 'approve' | 'reject'; operationId: string; payloadSha256: string; agentVersionId: string; packagePinsSha256: string };
export type DefinitionResource = { definitionId: string; publisherId: string; stableKey: string; displayName: string; status: 'active' | 'inactive'; version: number };
export type DeploymentResource = { deploymentId: string; installationId: string; poolId: string; status: 'active' | 'inactive'; version: number };
export type DiscoveryCheckpointResource = { namespace: string; key: string; version: number; state: Record<string, unknown> };
export type EvaluateBusinessRulesRequest = { requestId: string; setKey?: string; agentId?: string; userId?: string; groupIds?: ReadonlyArray<string>; facts: Record<string, unknown>; fingerprint?: { agentVersionId?: string; modelId?: string; promptDigest?: string } };
export type EvaluateGovernanceRequest = { generation: number; enforcementPoint: string; inputArtifactId: string; inputSha256: string; evidenceArtifactId: string; evidenceSha256: string; facts: Record<string, unknown> };
export type EvaluateUniversalPolicyRequest = { contractVersion: 'universal-policy.v1'; actionId: string };
export type EventBoundedPayloadValue = unknown;
export type EventObjectLink = { objectId: string; roleName: string };
export type EventPage = { scopeKind: 'tenant' | 'case' | 'task' | 'run' | 'execution' | 'object'; scopeId: string; redactionPolicyVersion: number; items: ReadonlyArray<EventTimelineItem>; after?: string };
export type EventPayloadArtifactRef = { artifactId: string; sha256: string; byteLength: number; mediaType?: string };
export type EventTimelineItem = { eventId: string; typeKey: string; typeVersion: number; occurredAt: string; classification: 'public' | 'internal' | 'confidential' | 'restricted'; classificationRegistryVersion: number; retentionRegistryVersion: number; retentionProfileVersion: number; payload: Record<string, EventBoundedPayloadValue>; payloadArtifact?: EventPayloadArtifactRef; objectLinks: ReadonlyArray<EventObjectLink>; streamKey: string; position: number; redaction: EventTimelineRedaction };
export type EventTimelineRedaction = { policyVersion: number; payloadRedacted: boolean; linksRedacted: boolean; payloadArtifactRedacted: boolean; digest: string };
export type EvidenceRequest = { generation: number; sha256: string };
export type EvidenceResource = { executionId: string; artifactId: string; sha256: string };
export type ExecutionResource = { executionId: string; attemptId: string; lifecycle: 'running' | 'succeeded' | 'failed' | 'interrupted'; checkpointId?: string; priorExecutionId?: string };
export type ExpectedVersionRequest = { expectedVersion: number };
export type ExperimentPage = { items: ReadonlyArray<ExperimentResource> };
export type ExperimentResource = { tenantId?: string; experimentId: string; learningId?: string | null; experimentKind: string; isWall: boolean; status: string; createdAt?: string };
export type FailAttemptRequest = { generation: number; retryable?: boolean };
export type FinalizeArtifactUploadRequest = { sha256: string; byteLength: number };
export type FinalizeExecutionArtifactUploadRequest = { generation: number; sha256: string; byteLength: number };
export type FinishExecutionRequest = { generation: number; lifecycle: 'succeeded' | 'failed' | 'interrupted' };
export type GovernanceCoverageRequest = { generation: number; enforcementPoint: string; inputSha256: string };
export type GovernanceCoverageResource = { snapshotId: string; enforcementPoint: string; inputSha256: string; complete: boolean; allowed: boolean; missingBindingIds: ReadonlyArray<string>; deniedBindingIds: ReadonlyArray<string>; unknownBindingIds: ReadonlyArray<string>; policies: ReadonlyArray<{ bindingId: string; policyVersionId: string; required: boolean; outcome: string; reasonCode?: unknown; evaluationId?: unknown }> };
export type GovernanceDecisionRequest = { decisionId?: string; requestId?: string; ruleId?: string; predictedAnswer?: string | number | boolean | Record<string, unknown>; predictedConfidence?: number; verdictReceipt?: Record<string, unknown>; signatureHex?: string; signatureAlg?: 'ML-DSA-65' | 'ML-DSA-87'; humanResolution?: { answer: string | number | boolean | Record<string, unknown>; note?: string }; waitId?: string };
export type GovernanceDecisionResource = { decisionId: string; requestId: string; ruleId: string; status: 'pending' | 'resolved'; auditSampled?: boolean; auditMiss?: boolean | null; waitSatisfied?: boolean; signals?: ReadonlyArray<{ signalId: string; typeKey: string; ruleId?: string | null; sourceIdentity: string; deduplicated: boolean }>; sampleRatePpm?: number };
export type GovernanceEvaluationResource = { snapshotId: string; enforcementPoint: string; inputSha256: string; evaluations: ReadonlyArray<{ evaluationId: string; bindingId: string; policyVersionId: string; evaluatorKey: string; evaluatorVersion: number; outcome: 'allowed' | 'denied' | 'not_applicable'; reasonCode: string }> };
export type GovernanceHookRequest = { requestId: string; agentId?: string; userId?: string; groupIds?: ReadonlyArray<string>; facts?: Record<string, unknown>; fingerprint?: { agentVersionId?: string; modelId?: string; promptDigest?: string }; usage?: { currency?: 'EUR' | 'USD'; tokens?: number; costMicros?: number; actualTokens?: number; actualCostMicros?: number } };
export type GovernanceHookResult = { hook: 'pre-agent' | 'post-agent' | 'pre-llm' | 'post-llm' | 'pre-tool' | 'post-tool'; requestId: string; outcome: 'deny' | 'require_review' | 'require_decision' | 'decide_and_report' | 'allow'; winningRuleId?: string | null; winningScope?: 'system' | 'tenant' | 'agent_group' | 'agent' | 'agent_user' | null; reason?: 'budget_exceeded' | null; matchedRules: ReadonlyArray<{ ruleId: string; scopeLevel: 'system' | 'tenant' | 'agent_group' | 'agent' | 'agent_user'; status?: 'trial' | 'active' | 'retired'; effect: 'deny' | 'require_review' | 'require_decision' | 'decide_and_report' | 'allow' | 'signal'; isWall: boolean }>; signals: ReadonlyArray<{ signalId: string; typeKey: string; ruleId?: string | null; sourceIdentity: string; deduplicated: boolean }>; decisions: ReadonlyArray<{ decisionId: string; ruleId: string; effect: 'deny' | 'require_review' | 'require_decision' | 'decide_and_report' | 'allow'; auditSampled: boolean }>; budget?: Record<string, unknown> | null; configFingerprint: Record<string, unknown> };
export type GovernanceSnapshotResource = { snapshotId: string; settings: AgentSettingsResource; policies: ReadonlyArray<{ bindingId: string; bindingVersion: number; policyKey: string; policyVersionId: string; enforcementPoint: string; evaluatorKey: string; evaluatorVersion: number; parameters: Record<string, unknown>; required: boolean }>; contentSha256: string; createdAt?: string; governed?: boolean };
export type GrantCapabilityRequest = { principalId: string; capability: 'messages.send' | 'messages.read' | 'messages.cancel'; scope: { recipientId: string } } | { principalId: string; capability: string; scope: { moduleKey?: string } } | { principalId: string; capability: 'object.read' | 'object.events.read'; scope: { objectId: string; purpose?: string; maxClassification?: 'public' | 'internal' | 'confidential' | 'restricted'; validFrom?: string; validUntil?: string } } | { principalId: string; capability: 'agent.settings.read' | 'agent.settings.write'; scope: { installationId: string } } | { installationId: string; capability: 'messages.send' | 'messages.read' | 'messages.cancel'; scope: { recipientId: string } } | { installationId: string; capability: string; scope: { moduleKey?: string } } | { installationId: string; capability: 'object.read' | 'object.events.read'; scope: { objectId: string; purpose?: string; maxClassification?: 'public' | 'internal' | 'confidential' | 'restricted'; validFrom?: string; validUntil?: string } } | { installationId: string; capability: 'agent.settings.read' | 'agent.settings.write'; scope: { installationId: string } };
export type GrantRunAccessRequest = { principalId: string; permissions: ReadonlyArray<'run.read' | 'run.events' | 'run.result' | 'run.cancel' | 'run.grant'> };
export type HealthResponse = { status: 'alive'; service: 'api' | 'coordinator' };
export type HoldProcessingItemRequest = { reason: string };
export type HumanDecisionResource = { requestId: string; workItemId: string; attemptId: string; generation: number; runId?: string; caseId?: string; taskId?: string; operationId: string; payloadSha256: string; authorizedDeciderId: string; expiresAt: string; agentVersionId: string; agentManifestSha256?: string; packagePins?: ReadonlyArray<{ moduleKey: string; version: string; artifactSha256: string }>; packagePinsSha256: string; waitId: string; attentionId: string; state: 'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled' | 'continued'; successorWorkItemId?: string; successorDispatchId?: string; decision?: 'approve' | 'reject' };
export type ImportProcessingItemRequest = { admission: AdmitProcessingIntakeRequest; state: 'completed' | 'review_required'; reasonCode: string; resultArtifactId: string; attempts: number; legacyId: string };
export type IngestSignalRequest = { contractVersion?: 'agentdb.signal-instance.v1' | 'agentdb.signal-instance.v2'; signalId?: string; sourceIdentity: string; signalTypeKey: string; typeVersion?: number; severity: 'low' | 'medium' | 'high' | 'critical'; recoverability: string; consumerPlanes?: ReadonlyArray<string>; visibilityTier?: 'worker' | 'orchestrator' | 'owner_audit'; relatedObjects?: ReadonlyArray<Record<string, unknown>>; scopeRefs?: Record<string, unknown>; requestId?: string | null; ruleId?: string | null; configFingerprint?: { policy_set_digest?: string; hook_spec_digest?: string; agent_version_id?: string; model_id?: string; prompt_digest?: string }; sourceEvidence?: Record<string, unknown>; normalizedCode: string; details?: Record<string, unknown>; provenance?: Record<string, unknown>; outputHashHex?: string; classification?: 'public' | 'internal' | 'confidential' | 'restricted'; retention?: Record<string, unknown>; supersededSignalId?: string | null; occurredAt?: string };
export type IngestSignalResponse = { signal: ProjectedSignalResource; deduplicated: boolean; supersededSignalId?: string | null; eventId?: string | null };
export type InputAttachment = { artifactId: string; sha256: string; byteLength: number; mediaType: string };
export type InstallationResource = { installationId: string; definitionId: string; versionId: string; status: 'active' | 'inactive'; version: number };
export type InstallationSuccessorResponse = { predecessorInstallationId: string; installationId: string; definitionId?: string; versionId?: string; queueName?: string; deploymentId?: string; configFingerprint: Record<string, unknown>; rotatedWorkers?: ReadonlyArray<string>; handedOffProcessingItems?: number; carriedGrants?: number; carriedBudgetCounters?: number; predecessorLifecycle: 'draining' | 'retired' };
export type IntakeReceiptResource = { intakeId: string; source: string; externalEventId: string; artifactId: string; processingId?: string; artifact?: { sha256: string; byteLength: number; mediaType: string; classification: string }; sourceMetadata: Record<string, unknown> };
export type LearningPage = { items: ReadonlyArray<LearningResource> };
export type LearningResource = { tenantId?: string; learningId: string; proposalKey: string; targetSurface: string; isWall: boolean; tier: 1 | 2 | 3; status: string; createdAt?: string; updatedAt?: string };
export type ListTenantModulesResponse = { modules: ReadonlyArray<TenantModuleSummary> };
export type LookupAgentSettingsRequest = { installationId: string; settingsKey: string };
export type LookupAgentSpecializationRequest = { installationId: string };
export type LookupCaseIntakeRequest = { source: string; externalEventId: string };
export type LookupDiscoveryCheckpointRequest = { namespace: string; key: string };
export type LookupProcessingItemRequest = { namespace: string; contentSha256: string };
export type LookupWorkerActionRequest = { provider: string; credentialAccount: string; operation: string; idempotencyKey: string };
export type MailboxAttachmentClaim = { tenantId: string; sourceId: string; source: string; namespace: string; kind: 'attachment'; jobId: string; deliveryGeneration: number; eventId: string; messageId: string; attachmentRef: string };
export type MailboxAttachmentResult = { sourceId: string; eventId: string; intakeId: string; processingId: string };
export type MailboxAttachmentTarget = { eventId: string; messageId: string; attachmentRef: string };
export type MailboxClaimRequest = Record<string, never>;
export type MailboxHeartbeatRequest = { deliveryGeneration: number };
export type MailboxHeartbeatResult = { jobId: string; deliveryGeneration: number };
export type MailboxScanClaim = { tenantId: string; sourceId: string; source: string; namespace: string; checkpointKey: string; kind: 'scan'; jobId: string; deliveryGeneration: number; checkpointVersion: number; checkpointState: Record<string, unknown> };
export type MailboxScanResult = { sourceId: string; checkpointVersion: number; attachmentJobsQueued: number };
export type MailboxSourceResource = { sourceId: string; source: string; namespace: string; checkpointKey: string };
export type MarkModelSpendUncertainRequest = { generation: number; reasonSha256: string };
export type MembershipResource = { membershipId: string; principalId: string; role: 'tenant_admin' | 'member' | 'viewer'; version: number };
export type MessageIntent = { recipientId: string; messageId: string; operation: string; input: Record<string, unknown>; contextId?: string; taskId?: string; expiresAt: string; expectedVersion?: number };
export type MessagePage = { totalSize: number; tasks: ReadonlyArray<MessageTask>; nextCursor?: string };
export type MessageTask = { taskId: string; contextId: string; state: 'queued' | 'running' | 'waiting' | 'completed' | 'failed' | 'cancelled'; version: number; nativeWorkId?: string; result?: Record<string, unknown>; reason?: string };
export type ModelSpendBalanceResource = { runId: string; currency: string; priceVersion: string; cap: string; spent: string; outstanding: string; available: string; settingsVersionId: string };
export type ModelSpendReconciliationResource = { callId: string; outcome: 'charged' | 'not_charged'; actualCost: string; balance: ModelSpendBalanceResource };
export type ModelSpendReservationResource = { callId: string; reservedCost: string; currency: string; priceVersion: string; balance: ModelSpendBalanceResource };
export type ModelSpendSettlementResource = { callId: string; actualCost: string; balance: ModelSpendBalanceResource };
export type ModelSpendUncertaintyResource = { callId: string; state: 'uncertain'; balance: ModelSpendBalanceResource };
export type ModuleCatalog = { formatVersion: 1; resources: ReadonlyArray<Record<string, unknown>>; packageContracts: ReadonlyArray<{ moduleKey: string; moduleVersion: string; artifactSha256: string; contractKind: 'package_semantic_v1'; structuralDialect: 'agentdb-assertion-v1'; semanticContract: { formatVersion: 1; source: { modelKey: string; modelVersion: string; sha256: string }; constraints: ReadonlyArray<{ id: string; kind: 'enum' | 'nullability' | 'required' | 'bound' | 'arithmetic' | 'date' | 'pattern' | 'cross_field'; sourcePointer: string }>; structural: ReadonlyArray<Record<string, unknown>>; omissions: ReadonlyArray<{ constraintId: string; reason: 'runtime_rule' | 'validation_query'; enforcementExportKey: string; ruleId: string }>; validationQuery?: { exportKey: string } } }> };
export type ModuleDependencies = { agentVersionId: string; runId: string; installationId: string; databasePackages: ReadonlyArray<Record<string, unknown>> };
export type ModuleEnvelopeRequest = { generation: number; executionId: string; moduleVersion: string; artifactSha256: string; exportVersion: string; contractId: string; input: Record<string, unknown>; workerRequestId?: string };
export type ModuleInput = Record<string, unknown>;
export type ModuleReadiness = { ready: boolean; installationId: string; agentVersionId: string; deploymentId: string; poolId: string; cohortStatus: 'active' | 'retained'; runtimeContinuationFormats?: ReadonlyArray<'cogit.runtime.continuation.v1' | 'cogit.runtime.continuation.v2'>; databasePackages: ReadonlyArray<Record<string, unknown>>; failures: ReadonlyArray<{ moduleKey: string; code: string; message: string }> };
export type ModuleResult = Record<string, unknown>;
export type ModuleSettingsRequest = { expectedRevision: number; installationId?: string; values: Record<string, unknown> };
export type MutateParticipantRequest = { principalId: string; role?: 'owner' | 'member' | 'completer'; remove?: boolean };
export type ParkAttemptRequest = { generation: number; checkpointId: string };
export type ParkAttemptResource = { attemptId: string; lifecycle: 'parked'; checkpointId: string; priorExecutionId: string; waiting: boolean; successorDispatchId?: string };
export type ParticipantResource = { participantId?: string; caseId: string; principalId: string; role?: 'owner' | 'member' | 'completer'; removed?: boolean };
export type PolicyBindingResource = { installationId: string; bindingId: string; policyVersionId: string; version: number; required: boolean; active: boolean };
export type PolicyVersionResource = { policyId: string; policyKey: string; policyVersionId: string; version: number; evaluatorKey: string; evaluatorVersion: number; enforcementPoint: string; parameters: Record<string, unknown>; contentSha256: string };
export type PoolResource = { poolId: string; definitionId: string; versionId: string; name: string; status: 'active' | 'inactive'; version: number };
export type PoolWorkerResource = { workerId: string; poolId: string; principalId: string; status: 'active' | 'inactive' };
export type PrepareActionRequest = { provider: string; credentialAccount: string; operation: string; idempotencyKey: string; inputSha256: string; inputArtifactId?: string; inputAttachments?: ReadonlyArray<InputAttachment>; caseId?: string };
export type PrincipalResource = { principalId: string; created: boolean };
export type ProcessingBatchItem = { processingId: string; status: 'available' | 'unavailable'; processing: unknown; run: unknown };
export type ProcessingBatchRequest = { processingIds: ReadonlyArray<string> };
export type ProcessingBatchResponse = { contractVersion: 1; items: ReadonlyArray<ProcessingBatchItem>; generatedAt: string };
export type ProcessingBatchRun = { runId: string; installationId: string; versionId: string };
export type ProcessingClaim = { processingId: string; namespace: string; contentSha256: string; configurationSha256: string; sourceArtifactId: string; attempts: number; maxAttempts: number };
export type ProcessingEventReceipt = { eventId: string; executionId: string; stageKey: string; stageOrder: number; status: 'started' | 'completed' | 'failed' | 'recorded'; replayed: boolean };
export type ProcessingItemHoldResource = { processingId: string; tenantId?: string; state: string; holdReason?: string; heldByPrincipalId?: string | null; heldAt?: string; version: number };
export type ProcessingItemReleaseResource = { processingId: string; tenantId?: string; installationId?: string | null; queueName?: string | null; state: string; releasedByPrincipalId?: string | null; version: number };
export type ProcessingItemResource = { processingId: string; namespace: string; contentSha256: string; configurationSha256: string; governanceSnapshotId?: string; sourceArtifactId: string; inputArtifactId?: string; intakeId: string; runId: string; workItemId: string; dispatchId: string; state: 'queued' | 'processing' | 'retry' | 'completed' | 'review_required' | 'paused'; attempts: number; maxAttempts: number; retryDelaySeconds: number; version: number; retryAt?: string; reasonCode?: string; resultArtifactId?: string; awaitedActionId?: string };
export type ProjectedSignalPage = { role?: 'worker' | 'orchestrator' | 'owner' | 'auditor'; items: ReadonlyArray<ProjectedSignalResource>; nextCursorRecordedAt?: string | null };
export type ProjectedSignalResource = { signalId: string; tenantId?: string; signalTypeKey: string; status: 'active' | 'resolved' | 'superseded'; occurredAt?: string; recordedAt?: string };
export type ProviderCallbackRequest = { credentialAccount: string; operation: string; idempotencyKey: string; deliveryId: string; result: 'succeeded' | 'failed' };
export type ProviderConsumeResource = { consumed: boolean; receiptId: string };
export type ProviderDispatchRequest = { generation: number; inputSha256: string };
export type ProviderDispatchResource = unknown;
export type ProviderEvidenceRequest = { generation: number; mediaType: 'application/json'; sha256: string; content: string };
export type ProviderValidationResource = { valid: boolean; consumed: boolean; receiptId: string };
export type PublishBusinessRuleRequest = { setKey: string; displayName?: string; system?: boolean; factsSchema: Record<string, unknown>; ruleAst: Record<string, unknown>; effect: 'deny' | 'require_review' | 'require_decision' | 'decide_and_report' | 'allow' | 'signal'; isWall?: boolean; rationale: string };
export type PublishModelPriceRequest = { priceVersion: string; currency: 'EUR' | 'USD'; rates: Record<string, { inputPerMillionTokens: string; outputPerMillionTokens: string; cachedInputPerMillionTokens?: string }>; reviewedBy: string };
export type PublishModelPriceResponse = { priceVersion: string; currency: 'EUR' | 'USD'; contentSha256: string; reviewedBy?: string; reviewedAt?: string; deduplicated: boolean };
export type PublishPolicyRequest = { installationId: string; policyKey: string; evaluatorKey: string; evaluatorVersion: number; enforcementPoint: string; parameters: Record<string, unknown> };
export type PublishUniversalPolicyRequest = { contractVersion: 'universal-policy.v1'; scope: 'platform' | 'organization'; policyKey: string; evaluatorKey: 'deny.v1' | 'required_capability.v1' | 'required_review.v1' | 'semantic.v1'; parameters: { capability?: string; reviewerPrincipalId?: string; producerPrincipalId?: string; modelId?: string; modelVersion?: string; question?: string; criteriaSha256?: string; labels?: ReadonlyArray<string>; outcomes?: ReadonlyArray<'pass' | 'deny' | 'review'>; minimumProbability?: number; maxAgeSeconds?: number; deadlineSeconds?: number } };
export type PublisherResource = { publisherId: string; slug: string; displayName: string; status: 'active' | 'inactive'; version: number };
export type PutAgentSettingsRequest = { installationId: string; settingsKey: string; schemaKey: string; expectedVersion: number; values: Record<string, unknown> };
export type PutAgentSpecializationRequest = { installationId: string; specializationKey: string; moduleKey: string; expectedVersion: number; extensionFields: ReadonlyArray<SpecializationExtensionField> };
export type PutDiscoveryCheckpointRequest = { namespace: string; key: string; expectedVersion: number; state: Record<string, unknown> };
export type QuarantineCaseIntakeRequest = { expectedVersion: number; reasonCode: string };
export type QueryAccepted = { runId: string; status: 'queued'; version: number; parentShape?: 'run' | 'run_plus_task'; workItemId?: string; dispatchId?: string; rootWorkItemId: string; links?: { self: string; events: string; result: string } };
export type QueueDeliveryClaim = { contractVersion: 'pgboss-1'; jobId: string; deliveryGeneration: number; businessKey: string; attemptId: string; token: string };
export type QueueItemPage = { items: ReadonlyArray<QueueItemResource>; after?: string };
export type QueueItemResource = { workItemId: string; rootWorkItemId: string; supersedesWorkItemId?: string; parentShape: 'run' | 'task' | 'run_plus_task'; runId?: string; caseId?: string; taskId?: string; intakeId?: string; triageRunId?: string; startedWork?: { taskId: string; runId: string; workItemId: string; dispatchId: string; rootWorkItemId: string }; lifecycle: 'ready' | 'queued' | 'claimed' | 'parked' | 'settled' | 'dead'; generation: number; settlementKind?: 'succeeded' | 'failed' | 'cancelled' | 'superseded' | 'continued'; dispatchId: string; dispatchLifecycle: 'pending' | 'published' | 'obsolete' | 'settled'; attemptId?: string; leaseExpiresAt?: string; updatedAt: string };
export type ReadyResponse = { status: 'ready' | 'unavailable'; dispatchFrozen: boolean };
export type ReconcileModelSpendRequest = { attemptId: string; generation: number; expectedReasonSha256: string; outcome: 'charged' | 'not_charged'; actualInputTokens: number; actualOutputTokens: number; evidenceArtifactId: string; evidenceSha256: string };
export type RecordProcessingEventRequest = { generation: number; stageKey: string; stageOrder: number; status: 'started' | 'completed' | 'failed' | 'recorded'; reasonCode?: string; details?: { contentHashPrefix?: string; margin?: string; elapsedSeconds?: number; attachmentCount?: number; pageCount?: number; fieldCount?: number; candidateCount?: number; validationIssueCount?: number; artifactCount?: number; attempt?: number; promptChars?: number; responseChars?: number; ruleCount?: number; messageCount?: number; acceptedCount?: number; skippedCount?: number; reviewCount?: number; retryCount?: number; outcome?: string; classification?: string; failureCode?: string; model?: string; provider?: string; policyRevision?: string; inputSha256?: string }; evidence?: ReadonlyArray<InputAttachment> };
export type RecordResolutionCandidateRequest = { expectedVersion: number; candidateCaseId: string; disposition: 'attach'; resolverVersion: string; confidence?: number; evidenceRefs: ReadonlyArray<string> } | { expectedVersion: number; disposition: 'create' | 'reject' | 'unresolved'; resolverVersion: string; confidence?: number; evidenceRefs: ReadonlyArray<string> };
export type RecordRuntimeAuditRequest = { generation: number; eventKey: string; kind: 'lifecycle' | 'model' | 'tool' | 'decision'; phase: 'started' | 'completed' | 'failed' | 'parked' | 'requested' | 'succeeded' | 'uncertain' | 'observed' | 'expired'; details?: { operation?: string; model?: string; provider?: string; tool?: string; decisionId?: string; requestSha256?: string; resultSha256?: string; inputTokens?: number; outputTokens?: number; reasonCode?: string; elapsedMs?: number }; payloadArtifact?: { artifactId: string; sha256: string; byteLength: number; mediaType: string } };
export type RecoveryResource = { mode: 'active' | 'freeze' };
export type RedriveWorkResult = { workItemId: string; dispatchId: string; rootWorkItemId: string; supersedesWorkItemId: string; generation: number; lifecycle: 'queued'; taskReopened?: boolean };
export type RegisterMailboxSourceRequest = { source: string; namespace: string; checkpointKey: string; scannerPrincipalId: string };
export type RegistrationAuthority = { tenantId: string; principalId: string; membershipId: string; tenantLifecycle: 'active'; principalKind: 'agent'; principalStatus: 'active' };
export type RegistrationDefinition = { definitionId: string; publisherId: string; stableKey: string; displayName: string; status: 'active' | 'retired'; version: number };
export type RegistrationDeployment = { deploymentId: string; installationId: string; poolId: string; status: 'active' | 'disabled'; version: number; tenantId: string };
export type RegistrationInstallation = { installationId: string; definitionId: string; versionId: string; status: 'active' | 'disabled'; version: number; tenantId: string; agentPrincipalId: string };
export type RegistrationPool = { poolId: string; definitionId: string; versionId: string; name: string; status: 'active' | 'disabled'; version: number };
export type RegistrationPublisher = { publisherId: string; slug: string; displayName: string; status: 'active' | 'retired'; version: number };
export type RegistrationReadback = { authority: RegistrationAuthority; resources: { publisher?: RegistrationPublisher; definition?: RegistrationDefinition; version?: RegistrationVersion; installation?: RegistrationInstallation; pool?: RegistrationPool; worker?: RegistrationWorker; deployment?: RegistrationDeployment } };
export type RegistrationReadbackRequest = { tenantId: string; principalId: string; resources: { publisher?: string; definition?: string; version?: string; installation?: string; pool?: string; worker?: string; deployment?: string } };
export type RegistrationVersion = { versionId: string; definitionId: string; versionLabel: string; executableSha256: string; manifestSha256: string; status: 'published' | 'deprecated' | 'retired' };
export type RegistrationWorker = { workerId: string; poolId: string; principalId: string; status: 'active' | 'disabled' };
export type RejectCaseIntakeRequest = { expectedVersion: number; reasonCode?: string };
export type RequestAttentionRequest = { reason: string };
export type RequestHumanDecisionRequest = { generation: number; operationId: string; payloadSha256: string; authorizedDeciderId: string; expiresAt: string };
export type RequeueProcessingItemRequest = { expectedVersion: number; reasonCode: string };
export type ReserveModelSpendRequest = { generation: number; callId: string; requestId: string; requestSha256: string; modelKey: string; priceVersion: string; currency: string; maxInputTokens: number; maxOutputTokens: number };
export type ResolutionCandidateResource = { candidateId: string; intakeId: string; sequence: number; candidateCaseId?: string; disposition: 'attach' | 'create' | 'reject' | 'unresolved'; resolverVersion: string; confidence?: number; evidenceRefs: ReadonlyArray<string>; requiresAttention: boolean; createdAt: string };
export type ResolveCaseIntakeRequest = { expectedVersion: number; candidateId: string; disposition: 'attach'; caseId: string } | { expectedVersion: number; candidateId: string; disposition: 'create'; caseTitle: string } | { expectedVersion: number; candidateId: string; disposition: 'create'; caseTitle: string; startTemplateKey: string; startTemplateVersion: number } | { expectedVersion: number; candidateId: string; disposition: 'reject' | 'unresolved' };
export type ResolveCaseIntakeResult = { intake: CaseIntakeResource; case?: CaseResource; decisionId: string; resolutionEventId: string; startTemplateKey?: string; startTemplateVersion?: number; startedWork: ReadonlyArray<CaseStartedWorkResource> };
export type ResolvePrincipalRequest = { issuer: string; subject: string; kind: 'user' | 'agent' | 'service'; displayName: string };
export type ResumedTaskResource = { taskId: string; caseId: string; runId?: string; workItemId: string; dispatchId: string; checkpointId: string; priorExecutionId: string; parentShape: 'task' | 'run_plus_task'; rootWorkItemId: string; supersedesWorkItemId: string; manifestId?: string; snapshotId?: string; contextSha256?: string };
export type RevokeCapabilityRequest = { expectedVersion: number };
export type RunGrantResource = { grantId: string; principalId?: string; permissions?: ReadonlyArray<'run.read' | 'run.events' | 'run.result' | 'run.cancel' | 'run.grant'>; revoked?: boolean };
export type RunResource = { runId: string; lifecycle: 'accepted' | 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'; version: number; installationId?: string; versionId?: string };
export type RunResult = { runId: string; lifecycle: 'accepted' | 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'; resultArtifactId: string; sha256: string };
export type RuntimeAuditReceipt = { eventId: string; executionId: string; eventKey: string; kind: 'lifecycle' | 'model' | 'tool' | 'decision'; phase: 'started' | 'completed' | 'failed' | 'parked' | 'requested' | 'succeeded' | 'uncertain' | 'observed' | 'expired'; replayed: boolean };
export type SettleModelSpendRequest = { generation: number; actualInputTokens: number; actualOutputTokens: number; evidenceSha256: string };
export type SettleProcessingAttemptRequest = { generation: number; outcome: 'completed' | 'retry' | 'review_required' | 'paused'; reasonCode: string; resultArtifactId: string; awaitedActionId?: string; checkpointId?: string };
export type SpecializationExtensionField = { name: string; type: 'string'; maxLength: number } | { name: string; type: 'integer' | 'boolean' };
export type StoreExecutionArtifactRequest = { generation: number; mediaType: 'application/json' | 'text/plain'; content: string };
export type SucceedInstallationRequest = { semanticVersion: string; artifactDigest?: string; manifestSha256?: string; policySetDigest: string; hookSpecDigest: string; modelId: string; promptDigest: string; workerTokens: ReadonlyArray<{ workerName: string; tokenSha256: string }>; principalId?: string };
export type TaskResource = { taskId: string; caseId: string; title: string; required?: boolean; lifecycle: 'blocked' | 'ready' | 'in_progress' | 'waiting' | 'completed' | 'failed' | 'cancelled'; version: number };
export type TenantModuleQueryRequest = { moduleVersion?: string; artifactSha256?: string; exportVersion?: string; contractId?: string; input: Record<string, unknown> };
export type TenantModuleSummary = { moduleKey: string; version: string; schemaName: string; artifactSha256?: string; status: string; maxSchema?: string; revision: number };
export type TenantPurgeResource = { tenantId: string; lifecycle: 'provisioning' | 'active' | 'suspended' | 'archived' | 'deleting' | 'deleted'; version?: number; purge: { phase: 'queue' | 'rows' | 'objects' | 'finishing' | 'done'; requestedAt: string; requestedBy?: string; rowCounts?: Record<string, number>; jobCount?: number; objectCount?: number; finishedAt?: string | null; receipt?: Record<string, unknown> | null } };
export type TenantResource = { tenantId: string; workspaceId?: string; slug?: string; displayName?: string; lifecycle: 'provisioning' | 'active' | 'suspended' | 'archived'; version: number };
export type TransitionCaseRequest = { expectedVersion: number; lifecycle: 'open' | 'waiting' };
export type TransitionTaskRequest = { expectedVersion: number; lifecycle: 'blocked' | 'ready' | 'in_progress' | 'waiting' | 'completed' | 'failed' | 'cancelled' };
export type TriageAdmissionResource = { intakeId: string; runId: string; workItemId: string; dispatchId: string; rootWorkItemId: string; parentShape: 'run' };
export type UniversalPolicyBindingResource = { contractVersion: 'universal-policy.v1'; bindingId: string; policyVersionId: string; version: number; scope: 'platform' | 'organization' | 'agent' | 'agent_user'; active: boolean };
export type UniversalPolicyDecision = { contractVersion: 'universal-policy.v1'; operationId: string; decisionId: string; outcome: 'allow' | 'deny' | 'review' | 'unavailable'; applicability: 'policies' | 'no_applicable_policy'; subject: { actionId: string; tenantId: string; actorPrincipalId: string; agentId: unknown; representedUserPrincipalId: unknown; installationId: unknown; action: 'invoice.approve'; operationKey: string; target: { kind: 'action'; id: string; version: string }; payloadSha256: string }; policySet: { revision: string; sha256: string; requirements: ReadonlyArray<{ bindingId: string; policyId: string; policyVersionId: string; scope: 'platform' | 'organization' | 'agent' | 'agent_user'; evaluatorKey: 'deny.v1' | 'required_capability.v1' | 'required_review.v1' | 'semantic.v1'; evaluatorVersion: 1; criteriaSha256: unknown }> }; factsRevision: string; evaluations: ReadonlyArray<{ bindingId: string; policyVersionId: string; evaluationId: string; outcome: 'pass' | 'deny' | 'review' | 'unavailable'; evidenceId: unknown; observedAt: string; expiresAt: unknown }>; reviews: ReadonlyArray<{ requirementKey: string; policyVersionId: string; decisionId: unknown; status: 'pending' | 'approved' | 'rejected' | 'expired' }>; evaluatedAt: string; expiresAt: unknown };
export type UniversalPolicyDelegationRequest = { contractVersion: 'universal-policy.v1'; executionId: string; representedUserPrincipalId: string; expiresAt: string; active: boolean; expectedVersion: number };
export type UniversalPolicyDelegationResource = { contractVersion: 'universal-policy.v1'; executionId: string; representedUserPrincipalId: string; agentId: string; version: number; active: boolean; expiresAt: string };
export type UniversalPolicyEvidenceRequest = { contractVersion: 'universal-policy.v1'; actionId: string; policyVersionId: string; criteriaSha256: string; modelId: string; modelVersion: string; inputSha256: string; factsRevision: string; labels: ReadonlyArray<string>; probabilities: ReadonlyArray<number>; confidence: unknown; observedAt: string; expiresAt: string };
export type UniversalPolicyEvidenceResource = { contractVersion: 'universal-policy.v1'; evidenceId: string; actionId: string; policyVersionId: string; observedAt: string; expiresAt: string };
export type UniversalPolicyReviewRequest = { contractVersion: 'universal-policy.v1'; actionId: string; requirementKey: string; decision: 'approve' | 'reject' };
export type UniversalPolicyReviewResource = { contractVersion: 'universal-policy.v1'; actionId: string; requirementKey: string; decision: 'approve' | 'reject'; decidedAt: string };
export type UniversalPolicyTargetRequest = { contractVersion: 'universal-policy.v1'; actionId: string; businessKey: string; targetVersion: string; payloadSha256: string };
export type UniversalPolicyTargetResource = { contractVersion: 'universal-policy.v1'; actionId: string; operationKey: string; targetVersion: string; payloadSha256: string };
export type UniversalPolicyVersionResource = { contractVersion: 'universal-policy.v1'; policyId: string; policyVersionId: string; policyKey: string; version: number; evaluatorKey: 'deny.v1' | 'required_capability.v1' | 'required_review.v1' | 'semantic.v1'; contentSha256: string };
export type UploadResource = { uploadId: string; handle: string; generation: number; expiresAt: string };
export type VersionResource = { versionId: string; definitionId: string; versionLabel: string; executableSha256: string; manifestSha256: string; status: 'published' | 'retired' };
export type VersionResponse = { product: '0.1.0'; schema: '20261223000600__governance_policy_settings_and_specializations'; api: '0.1.0'; queue: '12.27.0/37'; openapi: string; sdk: '1/0.1.12' };
export type WaitResource = { waitId: string; caseId: string; kind: 'time' | 'human' | 'api'; dueAt?: string; mandatory?: boolean; lifecycle: 'pending' | 'satisfied' | 'expired' | 'cancelled'; version?: number };
export type WorkerArtifactUploadResource = { uploadId: string; generation: number; expiresAt: string };
export type WorkerAttemptRequest = { generation: number };
export type WorkerPrepareActionRequest = { provider: string; credentialAccount: string; operation: string; idempotencyKey: string; inputSha256: string; inputArtifactId?: string; inputAttachments?: ReadonlyArray<InputAttachment>; caseId?: string; generation: number; governanceSnapshotId?: string; evidenceArtifactId?: string; evidenceSha256?: string; governanceFacts?: Record<string, unknown> };

export type AgentDbAuthClass = 'public' | 'platformAdmin' | 'tenantAdmin' | 'client' | 'poolWorker' | 'attempt' | 'providerCallback' | 'providerDispatch';

export interface AgentDbRequestOptions {
  bearerToken?: string;
  serviceToken?: string;
  attemptToken?: string;
  workerRequestId?: string;
  providerSignature?: string;
  providerTimestamp?: string;
  idempotencyKey?: string;
}

export class AgentDbClientError extends Error {
  readonly code: ErrorCode | string;
  readonly correlationId: string;
  readonly retryable: boolean;
  readonly details: Readonly<Record<string, string | number | boolean | null>>;
  readonly status: number;

  constructor(status: number, body: AgentDbError) {
    super(body.message);
    this.name = 'AgentDbClientError';
    this.code = body.code;
    this.correlationId = body.correlationId;
    this.retryable = body.retryable;
    this.details = body.details;
    this.status = status;
  }
}

export interface AgentDbClientOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

function authHeaders(auth: AgentDbAuthClass, options?: AgentDbRequestOptions): Record<string, string> {
  const headers: Record<string, string> = {};
  if (!options) return headers;
  if (['platformAdmin', 'tenantAdmin', 'client', 'providerDispatch'].includes(auth) && options.bearerToken) {
    headers.authorization = `Bearer ${options.bearerToken}`;
  }
  if (auth === 'poolWorker' && options.serviceToken) {
    headers.authorization = `Bearer ${options.serviceToken}`;
  }
  if (auth === 'attempt') {
    if (options.serviceToken) headers.authorization = `Bearer ${options.serviceToken}`;
    if (options.attemptToken) headers['x-agentdb-attempt-token'] = options.attemptToken;
    if (options.workerRequestId) headers['x-agentdb-worker-request-id'] = options.workerRequestId;
  }
  if (auth === 'providerCallback' && options.providerSignature) {
    headers['x-agentdb-signature'] = options.providerSignature;
  }
  if (auth === 'providerCallback' && options.providerTimestamp) {
    headers['x-agentdb-timestamp'] = options.providerTimestamp;
  }
  if (options.idempotencyKey) headers['idempotency-key'] = options.idempotencyKey;
  return headers;
}

function isAgentDbError(value: unknown): value is AgentDbError {
  if (!value || typeof value !== 'object') return false;
  const body = value as Record<string, unknown>;
  return (
    typeof body.code === 'string' &&
    typeof body.message === 'string' &&
    typeof body.correlationId === 'string' &&
    typeof body.retryable === 'boolean' &&
    typeof body.details === 'object' &&
    body.details !== null
  );
}

export class AgentDbClient {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: AgentDbClientOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async request<T>(
    method: string,
    path: string,
    input: unknown,
    auth: AgentDbAuthClass,
    requestOptions?: AgentDbRequestOptions,
  ): Promise<T> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      ...authHeaders(auth, requestOptions),
    };
    const init: RequestInit = { method, headers, redirect: 'error' };
    if (method !== 'GET') {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(input ?? {});
    }
    const response = await this.fetchImpl(`${this.options.baseUrl}${path}`, init);
    const text = await response.text();
    const body = text.length > 0 ? (JSON.parse(text) as unknown) : undefined;
    if (response.status >= 200 && response.status < 300) {
      return body as T;
    }
    if (isAgentDbError(body)) {
      throw new AgentDbClientError(response.status, body);
    }
    throw new AgentDbClientError(response.status, {
      code: 'validation_failed',
      message: 'unexpected error response',
      correlationId: '00000000-0000-4000-8000-000000000000',
      retryable: false,
      details: {},
    });
  }

  async readBinary(path: string, auth: AgentDbAuthClass, options?: AgentDbRequestOptions): Promise<Uint8Array> {
    const response = await this.fetchImpl(`${this.options.baseUrl}${path}`, { redirect: 'error', headers: { accept: 'application/octet-stream', ...authHeaders(auth, options) } });
    if (!response.ok) {
      const error: unknown = await response.json();
      if (isAgentDbError(error)) throw new AgentDbClientError(response.status, error);
      throw new Error('Unexpected artifact error response');
    }
    if (!response.body) throw new Error('Missing artifact body');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > (auth === 'client' ? 104857600 : 5000000)) { await reader.cancel(); throw new Error('Artifact exceeds limit'); }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return bytes;
  }

  async requestBinary<T>(
    method: string,
    path: string,
    body: Uint8Array | ArrayBuffer | string,
    auth: AgentDbAuthClass,
    requestOptions?: AgentDbRequestOptions,
  ): Promise<T> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      'content-type': 'application/octet-stream',
      ...authHeaders(auth, requestOptions),
    };
    const payload =
      typeof body === 'string'
        ? body
        : body instanceof Uint8Array
          ? body
          : new Uint8Array(body);
    const response = await this.fetchImpl(`${this.options.baseUrl}${path}`, {
      method,
      headers,
      redirect: 'error',
      body: payload,
    });
    const text = await response.text();
    const parsed = text.length > 0 ? (JSON.parse(text) as unknown) : undefined;
    if (response.status >= 200 && response.status < 300) {
      return parsed as T;
    }
    if (isAgentDbError(parsed)) {
      throw new AgentDbClientError(response.status, parsed);
    }
    throw new AgentDbClientError(response.status, {
      code: 'validation_failed',
      message: 'unexpected error response',
      correlationId: '00000000-0000-4000-8000-000000000000',
      retryable: false,
      details: {},
    });
  }

  async decideUniversalPolicyReview(input: UniversalPolicyReviewRequest, options?: AgentDbRequestOptions): Promise<UniversalPolicyReviewResource> {
    return this.request('POST', '/v1/universal-policy/reviews', input, 'client', options);
  }

  async evaluateUniversalPolicy(input: EvaluateUniversalPolicyRequest, options?: AgentDbRequestOptions): Promise<UniversalPolicyDecision> {
    return this.request('POST', '/v1/universal-policy/evaluations', input, 'client', options);
  }

  async publishUniversalPolicy(input: PublishUniversalPolicyRequest, options?: AgentDbRequestOptions): Promise<UniversalPolicyVersionResource> {
    return this.request('POST', '/v1/universal-policy/versions', input, 'client', options);
  }

  async bindUniversalPolicy(input: BindUniversalPolicyRequest, options?: AgentDbRequestOptions): Promise<UniversalPolicyBindingResource> {
    return this.request('POST', '/v1/universal-policy/bindings', input, 'client', options);
  }

  async recordUniversalPolicyEvidence(input: UniversalPolicyEvidenceRequest, options?: AgentDbRequestOptions): Promise<UniversalPolicyEvidenceResource> {
    return this.request('POST', '/v1/universal-policy/evidence', input, 'client', options);
  }

  async putUniversalPolicyDelegation(input: UniversalPolicyDelegationRequest, options?: AgentDbRequestOptions): Promise<UniversalPolicyDelegationResource> {
    return this.request('POST', '/v1/universal-policy/delegations', input, 'client', options);
  }

  async registerUniversalPolicyTarget(input: UniversalPolicyTargetRequest, options?: AgentDbRequestOptions): Promise<UniversalPolicyTargetResource> {
    return this.request('POST', '/v1/universal-policy/targets', input, 'client', options);
  }

  async publishPlatformUniversalPolicy(input: PublishUniversalPolicyRequest, options?: AgentDbRequestOptions): Promise<UniversalPolicyVersionResource> {
    return this.request('POST', '/v1/admin/universal-policy/versions', input, 'platformAdmin', options);
  }

  async bindPlatformUniversalPolicy(input: BindUniversalPolicyRequest, options?: AgentDbRequestOptions): Promise<UniversalPolicyBindingResource> {
    return this.request('POST', '/v1/admin/universal-policy/bindings', input, 'platformAdmin', options);
  }

  async getProcessingBatch(input: ProcessingBatchRequest, path: { tenantId: string }, options?: AgentDbRequestOptions): Promise<ProcessingBatchResponse> {
    return this.request('POST', `/v1/tenants/${encodeURIComponent(path.tenantId)}/processing-items/queries/batch`, input, 'client', options);
  }

  async listCapabilityGrants(path: { tenantId: string }, query?: { limit?: number; after?: string }, options?: AgentDbRequestOptions): Promise<CapabilityGrantPage> {
    const resolvedPath = `/v1/admin/tenants/${encodeURIComponent(path.tenantId)}/capability-grants`;
    const queryParams = new URLSearchParams();
    if (query?.limit !== undefined) queryParams.set('limit', String(query.limit));
    if (query?.after) queryParams.set('after', query.after);


    const suffix = queryParams.toString();
    return this.request('GET', suffix ? `${resolvedPath}?${suffix}` : resolvedPath, undefined, 'platformAdmin', options);
  }

  async grantCapability(input: GrantCapabilityRequest, path: { tenantId: string }, options?: AgentDbRequestOptions): Promise<CapabilityGrantResource> {
    return this.request('POST', `/v1/admin/tenants/${encodeURIComponent(path.tenantId)}/capability-grants`, input, 'platformAdmin', options);
  }

  async revokeCapability(input: RevokeCapabilityRequest, path: { tenantId: string; grantId: string }, options?: AgentDbRequestOptions): Promise<CapabilityGrantResource> {
    return this.request('POST', `/v1/admin/tenants/${encodeURIComponent(path.tenantId)}/capability-grants/${encodeURIComponent(path.grantId)}/revoke`, input, 'platformAdmin', options);
  }

  async getHealth(): Promise<HealthResponse> {
    return this.request('GET', '/health', undefined, 'public');
  }

  async requestHumanDecision(input: RequestHumanDecisionRequest, path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<HumanDecisionResource> {
    return this.request('POST', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/human-decisions`, input, 'attempt', options);
  }

  async decideHuman(input: DecideHumanRequest, path: { requestId: string }, options?: AgentDbRequestOptions): Promise<HumanDecisionResource> {
    return this.request('POST', `/v1/human-decisions/${encodeURIComponent(path.requestId)}/decide`, input, 'client', options);
  }

  async wakeHumanDecision(path: { requestId: string }, options?: AgentDbRequestOptions): Promise<HumanDecisionResource> {
    return this.request('POST', `/v1/human-decisions/${encodeURIComponent(path.requestId)}/wake`, undefined, 'client', options);
  }

  async getReady(): Promise<ReadyResponse> {
    return this.request('GET', '/ready', undefined, 'public');
  }

  async getVersion(): Promise<VersionResponse> {
    return this.request('GET', '/version', undefined, 'public');
  }

  async createTenant(input: CreateTenantRequest, options?: AgentDbRequestOptions): Promise<TenantResource> {
    return this.request('POST', '/v1/admin/tenants', input, 'platformAdmin', options);
  }

  async activateTenant(input: ActivateTenantRequest, path: { tenantId: string }, options?: AgentDbRequestOptions): Promise<TenantResource> {
    return this.request('POST', `/v1/admin/tenants/${encodeURIComponent(path.tenantId)}/activate`, input, 'platformAdmin', options);
  }

  async suspendTenant(input: ActivateTenantRequest, path: { tenantId: string }, options?: AgentDbRequestOptions): Promise<TenantResource> {
    return this.request('POST', `/v1/admin/tenants/${encodeURIComponent(path.tenantId)}/suspend`, input, 'platformAdmin', options);
  }

  async purgeTenant(input: ActivateTenantRequest, path: { tenantId: string }, options?: AgentDbRequestOptions): Promise<TenantPurgeResource> {
    return this.request('POST', `/v1/admin/tenants/${encodeURIComponent(path.tenantId)}/purge`, input, 'platformAdmin', options);
  }

  async getTenantPurge(path: { tenantId: string }, options?: AgentDbRequestOptions): Promise<TenantPurgeResource> {
    return this.request('GET', `/v1/admin/tenants/${encodeURIComponent(path.tenantId)}/purge`, undefined, 'platformAdmin', options);
  }

  async resolvePrincipal(input: ResolvePrincipalRequest, options?: AgentDbRequestOptions): Promise<PrincipalResource> {
    return this.request('POST', '/v1/admin/principals/resolve', input, 'platformAdmin', options);
  }

  async createMembership(input: CreateMembershipRequest, options?: AgentDbRequestOptions): Promise<MembershipResource> {
    return this.request('POST', '/v1/admin/memberships', input, 'platformAdmin', options);
  }

  async createPublisher(input: CreatePublisherRequest, options?: AgentDbRequestOptions): Promise<PublisherResource> {
    return this.request('POST', '/v1/admin/publishers', input, 'platformAdmin', options);
  }

  async createDefinition(input: CreateDefinitionRequest, options?: AgentDbRequestOptions): Promise<DefinitionResource> {
    return this.request('POST', '/v1/admin/agent-definitions', input, 'platformAdmin', options);
  }

  async createVersion(input: CreateVersionRequest, path: { definitionId: string }, options?: AgentDbRequestOptions): Promise<VersionResource> {
    return this.request('POST', `/v1/admin/agent-definitions/${encodeURIComponent(path.definitionId)}/versions`, input, 'platformAdmin', options);
  }

  async createInstallation(input: CreateInstallationRequest, options?: AgentDbRequestOptions): Promise<InstallationResource> {
    return this.request('POST', '/v1/admin/installations', input, 'platformAdmin', options);
  }

  async createPool(input: CreatePoolRequest, options?: AgentDbRequestOptions): Promise<PoolResource> {
    return this.request('POST', '/v1/admin/pools', input, 'platformAdmin', options);
  }

  async createPoolWorker(input: CreatePoolWorkerRequest, path: { poolId: string }, options?: AgentDbRequestOptions): Promise<PoolWorkerResource> {
    return this.request('POST', `/v1/admin/pools/${encodeURIComponent(path.poolId)}/workers`, input, 'platformAdmin', options);
  }

  async createDeployment(input: CreateDeploymentRequest, options?: AgentDbRequestOptions): Promise<DeploymentResource> {
    return this.request('POST', '/v1/admin/deployments', input, 'platformAdmin', options);
  }

  async acceptQuery(input: AcceptQueryRequest, options?: AgentDbRequestOptions): Promise<QueryAccepted> {
    return this.request('POST', '/v1/queries', input, 'client', options);
  }

  async getTenantTimeline(query?: { limit?: number; after?: string; purpose?: string }, options?: AgentDbRequestOptions): Promise<EventPage> {
    const resolvedPath = `/v1/tenant/timeline`;
    const queryParams = new URLSearchParams();
    if (query?.limit !== undefined) queryParams.set('limit', String(query.limit));
    if (query?.after) queryParams.set('after', query.after);

    if (query?.purpose) queryParams.set('purpose', query.purpose);
    const suffix = queryParams.toString();
    return this.request('GET', suffix ? `${resolvedPath}?${suffix}` : resolvedPath, undefined, 'client', options);
  }

  async getRun(path: { runId: string }, options?: AgentDbRequestOptions): Promise<RunResource> {
    return this.request('GET', `/v1/runs/${encodeURIComponent(path.runId)}`, undefined, 'client', options);
  }

  async getRunEvents(path: { runId: string }, query?: { limit?: number; after?: string; purpose?: string }, options?: AgentDbRequestOptions): Promise<EventPage> {
    const resolvedPath = `/v1/runs/${encodeURIComponent(path.runId)}/events`;
    const queryParams = new URLSearchParams();
    if (query?.limit !== undefined) queryParams.set('limit', String(query.limit));
    if (query?.after) queryParams.set('after', query.after);

    if (query?.purpose) queryParams.set('purpose', query.purpose);
    const suffix = queryParams.toString();
    return this.request('GET', suffix ? `${resolvedPath}?${suffix}` : resolvedPath, undefined, 'client', options);
  }

  async getRunResult(path: { runId: string }, options?: AgentDbRequestOptions): Promise<RunResult> {
    return this.request('GET', `/v1/runs/${encodeURIComponent(path.runId)}/result`, undefined, 'client', options);
  }

  async cancelRun(input: CancelRunRequest, path: { runId: string }, options?: AgentDbRequestOptions): Promise<RunResource> {
    return this.request('POST', `/v1/runs/${encodeURIComponent(path.runId)}/cancel`, input, 'client', options);
  }

  async grantRunAccess(input: GrantRunAccessRequest, path: { runId: string }, options?: AgentDbRequestOptions): Promise<RunGrantResource> {
    return this.request('POST', `/v1/runs/${encodeURIComponent(path.runId)}/grants`, input, 'client', options);
  }

  async revokeRunGrant(path: { runId: string; grantId: string }, options?: AgentDbRequestOptions): Promise<RunGrantResource> {
    return this.request('POST', `/v1/runs/${encodeURIComponent(path.runId)}/grants/${encodeURIComponent(path.grantId)}/revoke`, undefined, 'client', options);
  }

  async claimWork(input: ClaimWorkRequest, options?: AgentDbRequestOptions): Promise<ClaimResource | undefined> {
    return this.request('POST', '/v1/worker/claims', input, 'poolWorker', options);
  }

  async heartbeatAttempt(input: WorkerAttemptRequest, path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<AttemptResource> {
    return this.request('POST', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/heartbeat`, input, 'attempt', options);
  }

  async parkAttempt(input: ParkAttemptRequest, path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<ParkAttemptResource> {
    return this.request('POST', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/park`, input, 'attempt', options);
  }

  async completeAttempt(input: CompleteAttemptRequest, path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<AttemptResource> {
    return this.request('POST', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/complete`, input, 'attempt', options);
  }

  async failAttempt(input: FailAttemptRequest, path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<AttemptResource> {
    return this.request('POST', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/fail`, input, 'attempt', options);
  }

  async startExecution(input: WorkerAttemptRequest, path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<ExecutionResource> {
    return this.request('POST', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/executions`, input, 'attempt', options);
  }

  async createCheckpoint(input: CreateCheckpointRequest, path: { executionId: string }, options?: AgentDbRequestOptions): Promise<CheckpointResource> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/checkpoints`, input, 'attempt', options);
  }

  async recordEvidence(input: EvidenceRequest, path: { executionId: string }, options?: AgentDbRequestOptions): Promise<EvidenceResource> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/evidence`, input, 'attempt', options);
  }

  async finishExecution(input: FinishExecutionRequest, path: { executionId: string }, options?: AgentDbRequestOptions): Promise<ExecutionResource> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/finish`, input, 'attempt', options);
  }

  async getExecutionTimeline(path: { executionId: string }, query?: { limit?: number; after?: string; purpose?: string }, options?: AgentDbRequestOptions): Promise<EventPage> {
    const resolvedPath = `/v1/executions/${encodeURIComponent(path.executionId)}/timeline`;
    const queryParams = new URLSearchParams();
    if (query?.limit !== undefined) queryParams.set('limit', String(query.limit));
    if (query?.after) queryParams.set('after', query.after);

    if (query?.purpose) queryParams.set('purpose', query.purpose);
    const suffix = queryParams.toString();
    return this.request('GET', suffix ? `${resolvedPath}?${suffix}` : resolvedPath, undefined, 'client', options);
  }

  async createCase(input: CreateCaseRequest, options?: AgentDbRequestOptions): Promise<CaseResource> {
    return this.request('POST', '/v1/cases', input, 'client', options);
  }

  async getCase(path: { caseId: string }, options?: AgentDbRequestOptions): Promise<CaseResource> {
    return this.request('GET', `/v1/cases/${encodeURIComponent(path.caseId)}`, undefined, 'client', options);
  }

  async getCaseTimeline(path: { caseId: string }, query?: { limit?: number; after?: string; purpose?: string }, options?: AgentDbRequestOptions): Promise<EventPage> {
    const resolvedPath = `/v1/cases/${encodeURIComponent(path.caseId)}/timeline`;
    const queryParams = new URLSearchParams();
    if (query?.limit !== undefined) queryParams.set('limit', String(query.limit));
    if (query?.after) queryParams.set('after', query.after);

    if (query?.purpose) queryParams.set('purpose', query.purpose);
    const suffix = queryParams.toString();
    return this.request('GET', suffix ? `${resolvedPath}?${suffix}` : resolvedPath, undefined, 'client', options);
  }

  async transitionCase(input: TransitionCaseRequest, path: { caseId: string }, options?: AgentDbRequestOptions): Promise<CaseResource> {
    return this.request('POST', `/v1/cases/${encodeURIComponent(path.caseId)}/transitions`, input, 'client', options);
  }

  async completeCase(input: ExpectedVersionRequest, path: { caseId: string }, options?: AgentDbRequestOptions): Promise<CaseResource> {
    return this.request('POST', `/v1/cases/${encodeURIComponent(path.caseId)}/complete`, input, 'client', options);
  }

  async cancelCase(input: ExpectedVersionRequest, path: { caseId: string }, options?: AgentDbRequestOptions): Promise<CaseResource> {
    return this.request('POST', `/v1/cases/${encodeURIComponent(path.caseId)}/cancel`, input, 'client', options);
  }

  async reopenCase(input: ExpectedVersionRequest, path: { caseId: string }, options?: AgentDbRequestOptions): Promise<CaseResource> {
    return this.request('POST', `/v1/cases/${encodeURIComponent(path.caseId)}/reopen`, input, 'client', options);
  }

  async mutateParticipant(input: MutateParticipantRequest, path: { caseId: string }, options?: AgentDbRequestOptions): Promise<ParticipantResource> {
    return this.request('POST', `/v1/cases/${encodeURIComponent(path.caseId)}/participants`, input, 'client', options);
  }

  async createTask(input: CreateTaskRequest, path: { caseId: string }, options?: AgentDbRequestOptions): Promise<TaskResource> {
    return this.request('POST', `/v1/cases/${encodeURIComponent(path.caseId)}/tasks`, input, 'client', options);
  }

  async transitionTask(input: TransitionTaskRequest, path: { taskId: string }, options?: AgentDbRequestOptions): Promise<TaskResource> {
    return this.request('POST', `/v1/tasks/${encodeURIComponent(path.taskId)}/transitions`, input, 'client', options);
  }

  async getTaskTimeline(path: { taskId: string }, query?: { limit?: number; after?: string; purpose?: string }, options?: AgentDbRequestOptions): Promise<EventPage> {
    const resolvedPath = `/v1/tasks/${encodeURIComponent(path.taskId)}/timeline`;
    const queryParams = new URLSearchParams();
    if (query?.limit !== undefined) queryParams.set('limit', String(query.limit));
    if (query?.after) queryParams.set('after', query.after);

    if (query?.purpose) queryParams.set('purpose', query.purpose);
    const suffix = queryParams.toString();
    return this.request('GET', suffix ? `${resolvedPath}?${suffix}` : resolvedPath, undefined, 'client', options);
  }

  async assignTask(input: AssignTaskRequest, path: { taskId: string }, options?: AgentDbRequestOptions): Promise<TaskResource> {
    return this.request('POST', `/v1/tasks/${encodeURIComponent(path.taskId)}/assignments`, input, 'client', options);
  }

  async addTaskDependency(input: AddTaskDependencyRequest, path: { taskId: string }, options?: AgentDbRequestOptions): Promise<TaskResource> {
    return this.request('POST', `/v1/tasks/${encodeURIComponent(path.taskId)}/dependencies`, input, 'client', options);
  }

  async resumeTask(path: { taskId: string }, options?: AgentDbRequestOptions): Promise<ResumedTaskResource> {
    return this.request('POST', `/v1/tasks/${encodeURIComponent(path.taskId)}/resume`, undefined, 'client', options);
  }

  async createWait(input: CreateWaitRequest, path: { caseId: string }, options?: AgentDbRequestOptions): Promise<WaitResource> {
    return this.request('POST', `/v1/cases/${encodeURIComponent(path.caseId)}/waits`, input, 'client', options);
  }

  async satisfyWait(path: { waitId: string }, options?: AgentDbRequestOptions): Promise<WaitResource> {
    return this.request('POST', `/v1/waits/${encodeURIComponent(path.waitId)}/satisfy`, undefined, 'client', options);
  }

  async cancelWait(path: { waitId: string }, options?: AgentDbRequestOptions): Promise<WaitResource> {
    return this.request('POST', `/v1/waits/${encodeURIComponent(path.waitId)}/cancel`, undefined, 'client', options);
  }

  async requestAttention(input: RequestAttentionRequest, path: { caseId: string }, options?: AgentDbRequestOptions): Promise<AttentionResource> {
    return this.request('POST', `/v1/cases/${encodeURIComponent(path.caseId)}/attention`, input, 'client', options);
  }

  async getObjectTimeline(path: { objectId: string }, query?: { limit?: number; after?: string; purpose?: string }, options?: AgentDbRequestOptions): Promise<EventPage> {
    const resolvedPath = `/v1/objects/${encodeURIComponent(path.objectId)}/timeline`;
    const queryParams = new URLSearchParams();
    if (query?.limit !== undefined) queryParams.set('limit', String(query.limit));
    if (query?.after) queryParams.set('after', query.after);

    if (query?.purpose) queryParams.set('purpose', query.purpose);
    const suffix = queryParams.toString();
    return this.request('GET', suffix ? `${resolvedPath}?${suffix}` : resolvedPath, undefined, 'client', options);
  }

  async resolveAttention(path: { attentionId: string }, options?: AgentDbRequestOptions): Promise<AttentionResource> {
    return this.request('POST', `/v1/attention/${encodeURIComponent(path.attentionId)}/resolve`, undefined, 'client', options);
  }

  async allocateArtifactUpload(input: AllocateArtifactUploadRequest, options?: AgentDbRequestOptions): Promise<UploadResource> {
    return this.request('POST', '/v1/artifact-uploads', input, 'client', options);
  }

  async putArtifactUploadContent(body: Uint8Array | ArrayBuffer | string, path: { uploadId: string }, options?: AgentDbRequestOptions): Promise<ArtifactUploadContentResult> {
    return this.requestBinary('PUT', `/v1/artifact-uploads/${encodeURIComponent(path.uploadId)}/content`, body, 'client', options);
  }

  async finalizeArtifactUpload(input: FinalizeArtifactUploadRequest, path: { uploadId: string }, options?: AgentDbRequestOptions): Promise<ArtifactResource> {
    return this.request('POST', `/v1/artifact-uploads/${encodeURIComponent(path.uploadId)}/finalize`, input, 'client', options);
  }

  async getArtifact(path: { artifactId: string }, options?: AgentDbRequestOptions): Promise<ArtifactResource> {
    return this.request('GET', `/v1/artifacts/${encodeURIComponent(path.artifactId)}`, undefined, 'client', options);
  }

  async getArtifactContent(path: { artifactId: string }, options?: AgentDbRequestOptions): Promise<ArtifactContent> {
    return this.request('GET', `/v1/artifacts/${encodeURIComponent(path.artifactId)}/content`, undefined, 'client', options);
  }

  async createContextItem(input: CreateContextItemRequest, options?: AgentDbRequestOptions): Promise<ContextItemResource> {
    return this.request('POST', '/v1/context-items', input, 'client', options);
  }

  async createContextManifest(input: CreateContextManifestRequest, options?: AgentDbRequestOptions): Promise<ContextManifestResource> {
    return this.request('POST', '/v1/context-manifests', input, 'client', options);
  }

  async compileContextManifest(path: { manifestId: string }, options?: AgentDbRequestOptions): Promise<ContextSnapshot> {
    return this.request('POST', `/v1/context-manifests/${encodeURIComponent(path.manifestId)}/compile`, undefined, 'client', options);
  }

  async prepareAction(input: PrepareActionRequest, options?: AgentDbRequestOptions): Promise<ActionResource> {
    return this.request('POST', '/v1/actions', input, 'client', options);
  }

  async getAction(path: { actionId: string }, options?: AgentDbRequestOptions): Promise<ActionResource> {
    return this.request('GET', `/v1/actions/${encodeURIComponent(path.actionId)}`, undefined, 'client', options);
  }

  async approveAction(input: ExpectedVersionRequest, path: { actionId: string }, options?: AgentDbRequestOptions): Promise<ActionResource> {
    return this.request('POST', `/v1/actions/${encodeURIComponent(path.actionId)}/approve`, input, 'client', options);
  }

  async claimActionReview(input: ActionReviewClaimRequest, options?: AgentDbRequestOptions): Promise<ActionReviewClaimResource | undefined> {
    return this.request('POST', '/v1/action-reviews/claims', input, 'client', options);
  }

  async decideActionReview(input: ActionReviewDecisionRequest, path: { jobId: string }, options?: AgentDbRequestOptions): Promise<ActionResource> {
    return this.request('POST', `/v1/action-reviews/${encodeURIComponent(path.jobId)}/decision`, input, 'client', options);
  }

  async registerMailboxSource(input: RegisterMailboxSourceRequest, options?: AgentDbRequestOptions): Promise<MailboxSourceResource> {
    return this.request('POST', '/v1/mailbox-sources', input, 'client', options);
  }

  async claimMailboxScan(input: MailboxClaimRequest, path: { sourceId: string }, options?: AgentDbRequestOptions): Promise<MailboxScanClaim | undefined> {
    return this.request('POST', `/v1/mailbox-sources/${encodeURIComponent(path.sourceId)}/scan-claims`, input, 'client', options);
  }

  async heartbeatMailboxScan(input: MailboxHeartbeatRequest, path: { sourceId: string; jobId: string }, options?: AgentDbRequestOptions): Promise<MailboxHeartbeatResult> {
    return this.request('POST', `/v1/mailbox-sources/${encodeURIComponent(path.sourceId)}/scans/${encodeURIComponent(path.jobId)}/heartbeat`, input, 'client', options);
  }

  async completeMailboxScan(input: CompleteMailboxScanRequest, path: { sourceId: string }, options?: AgentDbRequestOptions): Promise<MailboxScanResult> {
    return this.request('POST', `/v1/mailbox-sources/${encodeURIComponent(path.sourceId)}/scan-completions`, input, 'client', options);
  }

  async claimMailboxAttachment(input: MailboxClaimRequest, path: { sourceId: string }, options?: AgentDbRequestOptions): Promise<MailboxAttachmentClaim | undefined> {
    return this.request('POST', `/v1/mailbox-sources/${encodeURIComponent(path.sourceId)}/attachment-claims`, input, 'client', options);
  }

  async heartbeatMailboxAttachment(input: MailboxHeartbeatRequest, path: { sourceId: string; jobId: string }, options?: AgentDbRequestOptions): Promise<MailboxHeartbeatResult> {
    return this.request('POST', `/v1/mailbox-sources/${encodeURIComponent(path.sourceId)}/attachments/${encodeURIComponent(path.jobId)}/heartbeat`, input, 'client', options);
  }

  async admitMailboxAttachment(input: AdmitMailboxAttachmentRequest, path: { sourceId: string; jobId: string }, options?: AgentDbRequestOptions): Promise<ProcessingItemResource> {
    return this.request('POST', `/v1/mailbox-sources/${encodeURIComponent(path.sourceId)}/attachments/${encodeURIComponent(path.jobId)}/admit`, input, 'client', options);
  }

  async completeMailboxAttachment(input: CompleteMailboxAttachmentRequest, path: { sourceId: string; jobId: string }, options?: AgentDbRequestOptions): Promise<MailboxAttachmentResult> {
    return this.request('POST', `/v1/mailbox-sources/${encodeURIComponent(path.sourceId)}/attachments/${encodeURIComponent(path.jobId)}/complete`, input, 'client', options);
  }

  async rejectAction(input: ExpectedVersionRequest, path: { actionId: string }, options?: AgentDbRequestOptions): Promise<ActionResource> {
    return this.request('POST', `/v1/actions/${encodeURIComponent(path.actionId)}/reject`, input, 'client', options);
  }

  async cancelAction(input: ExpectedVersionRequest, path: { actionId: string }, options?: AgentDbRequestOptions): Promise<ActionResource> {
    return this.request('POST', `/v1/actions/${encodeURIComponent(path.actionId)}/cancel`, input, 'client', options);
  }

  async requestActionReconciliation(input: ExpectedVersionRequest, path: { actionId: string }, options?: AgentDbRequestOptions): Promise<ActionResource> {
    return this.request('POST', `/v1/actions/${encodeURIComponent(path.actionId)}/request-reconciliation`, input, 'client', options);
  }

  async compensateAction(input: CompensateActionRequest, path: { actionId: string }, options?: AgentDbRequestOptions): Promise<ActionResource> {
    return this.request('POST', `/v1/actions/${encodeURIComponent(path.actionId)}/compensate`, input, 'client', options);
  }

  async providerCallback(input: ProviderCallbackRequest, path: { provider: string }, options?: AgentDbRequestOptions): Promise<ActionResource> {
    return this.request('POST', `/v1/provider-callbacks/${encodeURIComponent(path.provider)}`, input, 'providerCallback', options);
  }

  async workerPrepareAction(input: WorkerPrepareActionRequest, path: { executionId: string }, options?: AgentDbRequestOptions): Promise<ActionResource> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/actions`, input, 'attempt', options);
  }

  async unfreezeRecovery(options?: AgentDbRequestOptions): Promise<RecoveryResource> {
    return this.request('POST', '/v1/admin/recovery/unfreeze', undefined, 'platformAdmin', options);
  }

  async acceptCaseIntake(input: AcceptCaseIntakeRequest, options?: AgentDbRequestOptions): Promise<CaseIntakeResource> {
    return this.request('POST', '/v1/case-intakes', input, 'client', options);
  }

  async rejectCaseIntake(input: RejectCaseIntakeRequest, path: { intakeId: string }, options?: AgentDbRequestOptions): Promise<CaseIntakeResource> {
    return this.request('POST', `/v1/case-intakes/${encodeURIComponent(path.intakeId)}/reject`, input, 'client', options);
  }

  async quarantineCaseIntake(input: QuarantineCaseIntakeRequest, path: { intakeId: string }, options?: AgentDbRequestOptions): Promise<CaseIntakeResource> {
    return this.request('POST', `/v1/case-intakes/${encodeURIComponent(path.intakeId)}/quarantine`, input, 'client', options);
  }

  async admitCaseIntakeTriage(input: AdmitCaseIntakeTriageRequest, path: { intakeId: string }, options?: AgentDbRequestOptions): Promise<TriageAdmissionResource> {
    return this.request('POST', `/v1/case-intakes/${encodeURIComponent(path.intakeId)}/triage`, input, 'client', options);
  }

  async recordResolutionCandidate(input: RecordResolutionCandidateRequest, path: { intakeId: string }, options?: AgentDbRequestOptions): Promise<ResolutionCandidateResource> {
    return this.request('POST', `/v1/case-intakes/${encodeURIComponent(path.intakeId)}/resolution-candidates`, input, 'client', options);
  }

  async resolveCaseIntake(input: ResolveCaseIntakeRequest, path: { intakeId: string }, options?: AgentDbRequestOptions): Promise<ResolveCaseIntakeResult> {
    return this.request('POST', `/v1/case-intakes/${encodeURIComponent(path.intakeId)}/resolve`, input, 'client', options);
  }

  async createCaseStartTemplate(input: CreateCaseStartTemplateRequest, options?: AgentDbRequestOptions): Promise<CaseStartTemplateResource> {
    return this.request('POST', '/v1/case-start-templates', input, 'client', options);
  }

  async getCaseGraph(path: { caseId: string }, query?: { limit?: number; after?: string; edgeLimit?: number; edgeAfter?: string; purpose?: string }, options?: AgentDbRequestOptions): Promise<CaseGraphPage> {
    const resolvedPath = `/v1/cases/${encodeURIComponent(path.caseId)}/graph`;
    const queryParams = new URLSearchParams();
    if (query?.limit !== undefined) queryParams.set('limit', String(query.limit));
    if (query?.after) queryParams.set('after', query.after);
    if (query?.edgeLimit !== undefined) queryParams.set('edgeLimit', String(query.edgeLimit));
    if (query?.edgeAfter) queryParams.set('edgeAfter', query.edgeAfter);
    if (query?.purpose) queryParams.set('purpose', query.purpose);
    const suffix = queryParams.toString();
    return this.request('GET', suffix ? `${resolvedPath}?${suffix}` : resolvedPath, undefined, 'client', options);
  }

  async listQueueItems(options?: AgentDbRequestOptions): Promise<QueueItemPage> {
    return this.request('GET', '/v1/queue/items', undefined, 'client', options);
  }

  async listDeadLetterWork(options?: AgentDbRequestOptions): Promise<DeadLetterPage> {
    return this.request('GET', '/v1/queue/dead-letter', undefined, 'client', options);
  }

  async redriveDeadLetterWork(path: { workItemId: string }, options?: AgentDbRequestOptions): Promise<RedriveWorkResult> {
    return this.request('POST', `/v1/queue/dead-letter/${encodeURIComponent(path.workItemId)}/redrive`, undefined, 'client', options);
  }

  async storeExecutionArtifact(input: StoreExecutionArtifactRequest, path: { executionId: string }, options?: AgentDbRequestOptions): Promise<ArtifactResource> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/artifacts`, input, 'attempt', options);
  }

  async getClaimArtifactContent(path: { attemptId: string; artifactId: string }, options?: AgentDbRequestOptions): Promise<ArtifactContent> {
    return this.request('GET', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/artifacts/${encodeURIComponent(path.artifactId)}/content`, undefined, 'attempt', options);
  }

  async allocateExecutionArtifactUpload(input: AllocateExecutionArtifactUploadRequest, path: { executionId: string }, options?: AgentDbRequestOptions): Promise<WorkerArtifactUploadResource> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/artifact-uploads`, input, 'attempt', options);
  }

  async putExecutionArtifactUploadContent(body: Uint8Array | ArrayBuffer | string, path: { executionId: string; uploadId: string }, options?: AgentDbRequestOptions): Promise<ArtifactUploadContentResult> {
    return this.requestBinary('PUT', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/artifact-uploads/${encodeURIComponent(path.uploadId)}/content`, body, 'attempt', options);
  }

  async finalizeExecutionArtifactUpload(input: FinalizeExecutionArtifactUploadRequest, path: { executionId: string; uploadId: string }, options?: AgentDbRequestOptions): Promise<ArtifactResource> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/artifact-uploads/${encodeURIComponent(path.uploadId)}/finalize`, input, 'attempt', options);
  }

  async getClaimArtifact(path: { attemptId: string; artifactId: string }, options?: AgentDbRequestOptions): Promise<ArtifactResource> {
    return this.request('GET', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/artifacts/${encodeURIComponent(path.artifactId)}`, undefined, 'attempt', options);
  }

  async getClaimArtifactBytes(path: { attemptId: string; artifactId: string }, options?: AgentDbRequestOptions): Promise<Uint8Array> {
      return this.readBinary(`/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/artifacts/${encodeURIComponent(path.artifactId)}/bytes`, 'attempt', options);
    }

  async getArtifactBytes(path: { artifactId: string }, options?: AgentDbRequestOptions): Promise<Uint8Array> {
      return this.readBinary(`/v1/artifacts/${encodeURIComponent(path.artifactId)}/bytes`, 'client', options);
    }

  async admitProcessingIntake(input: AdmitProcessingIntakeRequest, options?: AgentDbRequestOptions): Promise<ProcessingItemResource> {
    return this.request('POST', '/v1/processing-items/admit', input, 'client', options);
  }

  async lookupProcessingItem(input: LookupProcessingItemRequest, options?: AgentDbRequestOptions): Promise<ProcessingItemResource> {
    return this.request('POST', '/v1/processing-items/lookup', input, 'client', options);
  }

  async getProcessingItem(path: { processingId: string }, options?: AgentDbRequestOptions): Promise<ProcessingItemResource> {
    return this.request('GET', `/v1/processing-items/${encodeURIComponent(path.processingId)}`, undefined, 'client', options);
  }

  async requeueProcessingItem(input: RequeueProcessingItemRequest, path: { processingId: string }, options?: AgentDbRequestOptions): Promise<ProcessingItemResource> {
    return this.request('POST', `/v1/processing-items/${encodeURIComponent(path.processingId)}/requeue`, input, 'client', options);
  }

  async settleProcessingAttempt(input: SettleProcessingAttemptRequest, path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<ProcessingItemResource> {
    return this.request('POST', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/processing-outcome`, input, 'attempt', options);
  }

  async lookupCaseIntake(input: LookupCaseIntakeRequest, options?: AgentDbRequestOptions): Promise<IntakeReceiptResource> {
    return this.request('POST', '/v1/case-intakes/lookup', input, 'client', options);
  }

  async lookupDiscoveryCheckpoint(input: LookupDiscoveryCheckpointRequest, options?: AgentDbRequestOptions): Promise<DiscoveryCheckpointResource> {
    return this.request('POST', '/v1/discovery-checkpoints/lookup', input, 'client', options);
  }

  async putDiscoveryCheckpoint(input: PutDiscoveryCheckpointRequest, options?: AgentDbRequestOptions): Promise<DiscoveryCheckpointResource> {
    return this.request('POST', '/v1/discovery-checkpoints', input, 'client', options);
  }

  async importProcessingItem(input: ImportProcessingItemRequest, options?: AgentDbRequestOptions): Promise<ProcessingItemResource> {
    return this.request('POST', '/v1/processing-items/import', input, 'tenantAdmin', options);
  }

  async getWorkerAction(path: { attemptId: string; actionId: string }, options?: AgentDbRequestOptions): Promise<ActionResource> {
    return this.request('GET', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/actions/${encodeURIComponent(path.actionId)}`, undefined, 'attempt', options);
  }

  async lookupWorkerAction(input: LookupWorkerActionRequest, path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<ActionResource> {
    return this.request('POST', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/actions/lookup`, input, 'attempt', options);
  }

  async getProviderDispatch(path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<ProviderDispatchResource> {
    return this.request('GET', `/v1/provider-dispatches/${encodeURIComponent(path.attemptId)}`, undefined, 'providerDispatch', options);
  }

  async getProviderArtifactBytes(path: { attemptId: string; artifactId: string }, options?: AgentDbRequestOptions): Promise<Uint8Array> {
      return this.readBinary(`/v1/provider-dispatches/${encodeURIComponent(path.attemptId)}/artifacts/${encodeURIComponent(path.artifactId)}/bytes`, 'providerDispatch', options);
    }

  async validateProviderDispatch(input: ProviderDispatchRequest, path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<ProviderValidationResource> {
    return this.request('POST', `/v1/provider-dispatches/${encodeURIComponent(path.attemptId)}/validate`, input, 'providerDispatch', options);
  }

  async consumeProviderDispatch(input: ProviderDispatchRequest, path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<ProviderConsumeResource> {
    return this.request('POST', `/v1/provider-dispatches/${encodeURIComponent(path.attemptId)}/consume`, input, 'providerDispatch', options);
  }

  async recordProviderEvidence(input: ProviderEvidenceRequest, path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<InputAttachment> {
    return this.request('POST', `/v1/provider-dispatches/${encodeURIComponent(path.attemptId)}/evidence`, input, 'providerDispatch', options);
  }

  async putAgentSettings(input: PutAgentSettingsRequest, options?: AgentDbRequestOptions): Promise<AgentSettingsResource> {
    return this.request('POST', '/v1/agent-settings', input, 'client', options);
  }

  async lookupAgentSettings(input: LookupAgentSettingsRequest, options?: AgentDbRequestOptions): Promise<AgentSettingsResource> {
    return this.request('POST', '/v1/agent-settings/lookup', input, 'client', options);
  }

  async getAgentSettingsVersion(path: { settingsVersionId: string }, options?: AgentDbRequestOptions): Promise<AgentSettingsResource> {
    return this.request('GET', `/v1/agent-settings/versions/${encodeURIComponent(path.settingsVersionId)}`, undefined, 'client', options);
  }

  async createGovernanceSnapshot(input: CreateGovernanceSnapshotRequest, options?: AgentDbRequestOptions): Promise<GovernanceSnapshotResource> {
    return this.request('POST', '/v1/governance/snapshots', input, 'client', options);
  }

  async getGovernanceSnapshot(path: { snapshotId: string }, options?: AgentDbRequestOptions): Promise<GovernanceSnapshotResource> {
    return this.request('GET', `/v1/governance/snapshots/${encodeURIComponent(path.snapshotId)}`, undefined, 'client', options);
  }

  async publishPolicy(input: PublishPolicyRequest, options?: AgentDbRequestOptions): Promise<PolicyVersionResource> {
    return this.request('POST', '/v1/policy-versions', input, 'client', options);
  }

  async bindPolicy(input: BindPolicyRequest, options?: AgentDbRequestOptions): Promise<PolicyBindingResource> {
    return this.request('POST', '/v1/policy-bindings', input, 'client', options);
  }

  async getWorkerGovernanceSnapshot(path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<GovernanceSnapshotResource> {
    return this.request('GET', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/governance-snapshot`, undefined, 'attempt', options);
  }

  async getActionGovernanceSnapshot(path: { actionId: string }, options?: AgentDbRequestOptions): Promise<ActionGovernanceSnapshotResource> {
    return this.request('GET', `/v1/actions/${encodeURIComponent(path.actionId)}/governance-snapshot`, undefined, 'client', options);
  }

  async evaluateGovernance(input: EvaluateGovernanceRequest, path: { executionId: string }, options?: AgentDbRequestOptions): Promise<GovernanceEvaluationResource> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/governance/evaluations`, input, 'attempt', options);
  }

  async getGovernanceCoverage(input: GovernanceCoverageRequest, path: { executionId: string }, options?: AgentDbRequestOptions): Promise<GovernanceCoverageResource> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/governance/coverage`, input, 'attempt', options);
  }

  async putAgentSpecialization(input: PutAgentSpecializationRequest, options?: AgentDbRequestOptions): Promise<AgentSpecializationResource> {
    return this.request('POST', '/v1/agent-specializations', input, 'tenantAdmin', options);
  }

  async lookupAgentSpecialization(input: LookupAgentSpecializationRequest, options?: AgentDbRequestOptions): Promise<AgentSpecializationResource> {
    return this.request('POST', '/v1/agent-specializations/lookup', input, 'client', options);
  }

  async getAgentSpecializationVersion(path: { specializationVersionId: string }, options?: AgentDbRequestOptions): Promise<AgentSpecializationResource> {
    return this.request('GET', `/v1/agent-specializations/versions/${encodeURIComponent(path.specializationVersionId)}`, undefined, 'client', options);
  }

  async recordProcessingEvent(input: RecordProcessingEventRequest, path: { executionId: string }, options?: AgentDbRequestOptions): Promise<ProcessingEventReceipt> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/processing-events`, input, 'attempt', options);
  }

  async recordRuntimeAudit(input: RecordRuntimeAuditRequest, path: { executionId: string }, options?: AgentDbRequestOptions): Promise<RuntimeAuditReceipt> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/audit-events`, input, 'attempt', options);
  }

  async getAgentSpecializationCatalog(input: LookupAgentSpecializationRequest, options?: AgentDbRequestOptions): Promise<AgentSpecializationCatalogResource> {
    return this.request('POST', '/v1/agent-specializations/catalog', input, 'client', options);
  }

  async getModuleCatalog(options?: AgentDbRequestOptions): Promise<ModuleCatalog> {
    return this.request('GET', '/v1/data/catalog', undefined, 'client', options);
  }

  async listModuleResource(path: { resourceKey: string }, options?: AgentDbRequestOptions): Promise<ModuleResult> {
    return this.request('GET', `/v1/data/${encodeURIComponent(path.resourceKey)}`, undefined, 'client', options);
  }

  async getModuleResource(path: { resourceKey: string; objectId: string }, options?: AgentDbRequestOptions): Promise<ModuleResult> {
    return this.request('GET', `/v1/data/${encodeURIComponent(path.resourceKey)}/${encodeURIComponent(path.objectId)}`, undefined, 'client', options);
  }

  async createModuleResource(input: ModuleInput, path: { resourceKey: string }, options?: AgentDbRequestOptions): Promise<ModuleResult> {
    return this.request('POST', `/v1/data/${encodeURIComponent(path.resourceKey)}`, input, 'client', options);
  }

  async invokeModuleResourceAction(input: ModuleInput, path: { resourceKey: string; objectId: string; actionKey: string }, options?: AgentDbRequestOptions): Promise<ModuleResult> {
    return this.request('POST', `/v1/data/${encodeURIComponent(path.resourceKey)}/${encodeURIComponent(path.objectId)}/actions/${encodeURIComponent(path.actionKey)}`, input, 'client', options);
  }

  async invokeWorkerModuleCommand(input: ModuleEnvelopeRequest, path: { attemptId: string; moduleKey: string; commandKey: string }, options?: AgentDbRequestOptions): Promise<ModuleResult> {
    return this.request('POST', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/modules/${encodeURIComponent(path.moduleKey)}/commands/${encodeURIComponent(path.commandKey)}`, input, 'attempt', options);
  }

  async invokeWorkerModuleQuery(input: ModuleEnvelopeRequest, path: { attemptId: string; moduleKey: string; queryKey: string }, options?: AgentDbRequestOptions): Promise<ModuleResult> {
    return this.request('POST', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/modules/${encodeURIComponent(path.moduleKey)}/queries/${encodeURIComponent(path.queryKey)}`, input, 'attempt', options);
  }

  async invokeTenantModuleQuery(input: TenantModuleQueryRequest, path: { tenantId: string; moduleKey: string; queryKey: string }, options?: AgentDbRequestOptions): Promise<ModuleResult> {
    return this.request('POST', `/v1/tenants/${encodeURIComponent(path.tenantId)}/modules/${encodeURIComponent(path.moduleKey)}/queries/${encodeURIComponent(path.queryKey)}`, input, 'client', options);
  }

  async getWorkerModuleDependencies(path: { attemptId: string }, options?: AgentDbRequestOptions): Promise<ModuleDependencies> {
    return this.request('GET', `/v1/worker/attempts/${encodeURIComponent(path.attemptId)}/module-dependencies`, undefined, 'attempt', options);
  }

  async getWorkerModuleReadiness(query: { installationId: string }, options?: AgentDbRequestOptions): Promise<ModuleReadiness> {
    const queryParams = new URLSearchParams({ installationId: query.installationId });
    return this.request('GET', `/v1/worker/module-readiness?${queryParams}`, undefined, 'poolWorker', options);
  }

  async putModuleSettings(input: ModuleSettingsRequest, path: { moduleKey: string }, options?: AgentDbRequestOptions): Promise<ModuleResult> {
    return this.request('POST', `/v1/modules/${encodeURIComponent(path.moduleKey)}/settings`, input, 'client', options);
  }

  async reserveModelSpend(input: ReserveModelSpendRequest, path: { executionId: string }, options?: AgentDbRequestOptions): Promise<ModelSpendReservationResource> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/model-spend/reservations`, input, 'attempt', options);
  }

  async settleModelSpend(input: SettleModelSpendRequest, path: { executionId: string; callId: string }, options?: AgentDbRequestOptions): Promise<ModelSpendSettlementResource> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/model-spend/reservations/${encodeURIComponent(path.callId)}/settle`, input, 'attempt', options);
  }

  async markModelSpendUncertain(input: MarkModelSpendUncertainRequest, path: { executionId: string; callId: string }, options?: AgentDbRequestOptions): Promise<ModelSpendUncertaintyResource> {
    return this.request('POST', `/v1/worker/executions/${encodeURIComponent(path.executionId)}/model-spend/reservations/${encodeURIComponent(path.callId)}/uncertain`, input, 'attempt', options);
  }

  async reconcileModelSpend(input: ReconcileModelSpendRequest, path: { runId: string; callId: string }, options?: AgentDbRequestOptions): Promise<ModelSpendReconciliationResource> {
    return this.request('POST', `/v1/runs/${encodeURIComponent(path.runId)}/model-spend/reservations/${encodeURIComponent(path.callId)}/reconcile`, input, 'client', options);
  }

  async retainAgentCohort(input: CohortTransitionRequest, path: { installationId: string }, options?: AgentDbRequestOptions): Promise<CohortTransitionResource> {
    return this.request('POST', `/v1/admin/installations/${encodeURIComponent(path.installationId)}/retain`, input, 'platformAdmin', options);
  }

  async retireAgentCohort(input: CohortTransitionRequest, path: { installationId: string }, options?: AgentDbRequestOptions): Promise<CohortTransitionResource> {
    return this.request('POST', `/v1/admin/installations/${encodeURIComponent(path.installationId)}/retire`, input, 'platformAdmin', options);
  }

  async readRegistration(input: RegistrationReadbackRequest, options?: AgentDbRequestOptions): Promise<RegistrationReadback> {
    return this.request('POST', '/v1/admin/registration/readback', input, 'platformAdmin', options);
  }

  async acceptMessage(input: MessageIntent, options?: AgentDbRequestOptions): Promise<MessageTask> {
    return this.request('POST', '/v1/messages', input, 'client', options);
  }

  async listMessages(query: { recipientId: string; limit?: number; after?: string }, options?: AgentDbRequestOptions): Promise<MessagePage> {
    const queryParams = new URLSearchParams({ recipientId: query.recipientId });
    if (query.limit !== undefined) queryParams.set('limit', String(query.limit));
    if (query.after !== undefined) queryParams.set('after', query.after);
    return this.request('GET', `/v1/messages?${queryParams}`, undefined, 'client', options);
  }

  async getMessage(path: { taskId: string }, query: { recipientId: string }, options?: AgentDbRequestOptions): Promise<MessageTask> {
    const queryParams = new URLSearchParams({ recipientId: query.recipientId });

    return this.request('GET', `/v1/messages/${encodeURIComponent(path.taskId)}?${queryParams}`, undefined, 'client', options);
  }

  async cancelMessage(input: CancelMessageRequest, path: { taskId: string }, options?: AgentDbRequestOptions): Promise<MessageTask> {
    return this.request('POST', `/v1/messages/${encodeURIComponent(path.taskId)}/cancel`, input, 'client', options);
  }

  async ingestSignal(input: IngestSignalRequest, options?: AgentDbRequestOptions): Promise<IngestSignalResponse> {
    return this.request('POST', '/v1/signals', input, 'client', options);
  }

  async listSignals(options?: AgentDbRequestOptions): Promise<ProjectedSignalPage> {
    return this.request('GET', '/v1/signals', undefined, 'client', options);
  }

  async createLearning(input: CreateLearningRequest, options?: AgentDbRequestOptions): Promise<LearningResource> {
    return this.request('POST', '/v1/evolution/learnings', input, 'client', options);
  }

  async listLearnings(options?: AgentDbRequestOptions): Promise<LearningPage> {
    return this.request('GET', '/v1/evolution/learnings', undefined, 'client', options);
  }

  async createExperiment(input: CreateExperimentRequest, options?: AgentDbRequestOptions): Promise<ExperimentResource> {
    return this.request('POST', '/v1/evolution/experiments', input, 'client', options);
  }

  async listExperiments(options?: AgentDbRequestOptions): Promise<ExperimentPage> {
    return this.request('GET', '/v1/evolution/experiments', undefined, 'client', options);
  }

  async holdProcessingItem(input: HoldProcessingItemRequest, path: { processingId: string }, options?: AgentDbRequestOptions): Promise<ProcessingItemHoldResource> {
    return this.request('POST', `/v1/processing-items/${encodeURIComponent(path.processingId)}/hold`, input, 'client', options);
  }

  async releaseProcessingItem(path: { processingId: string }, options?: AgentDbRequestOptions): Promise<ProcessingItemReleaseResource> {
    return this.request('POST', `/v1/processing-items/${encodeURIComponent(path.processingId)}/release`, undefined, 'client', options);
  }

  async applyTenantModule(input: ApplyTenantModuleRequest, path: { tenantId: string }, options?: AgentDbRequestOptions): Promise<ApplyTenantModuleResponse> {
    return this.request('POST', `/v1/admin/tenants/${encodeURIComponent(path.tenantId)}/modules/apply`, input, 'platformAdmin', options);
  }

  async listTenantModules(path: { tenantId: string }, options?: AgentDbRequestOptions): Promise<ListTenantModulesResponse> {
    return this.request('GET', `/v1/admin/tenants/${encodeURIComponent(path.tenantId)}/modules`, undefined, 'platformAdmin', options);
  }

  async publishModelPrice(input: PublishModelPriceRequest, options?: AgentDbRequestOptions): Promise<PublishModelPriceResponse> {
    return this.request('POST', '/v1/admin/model-prices', input, 'platformAdmin', options);
  }

  async succeedInstallation(input: SucceedInstallationRequest, path: { installationId: string }, options?: AgentDbRequestOptions): Promise<InstallationSuccessorResponse> {
    return this.request('POST', `/v1/admin/installations/${encodeURIComponent(path.installationId)}/successor`, input, 'platformAdmin', options);
  }

  async governanceHookPreAgent(input: GovernanceHookRequest, options?: AgentDbRequestOptions): Promise<GovernanceHookResult> {
    return this.request('POST', '/v1/governance/hooks/pre-agent', input, 'client', options);
  }

  async governanceHookPostAgent(input: GovernanceHookRequest, options?: AgentDbRequestOptions): Promise<GovernanceHookResult> {
    return this.request('POST', '/v1/governance/hooks/post-agent', input, 'client', options);
  }

  async governanceHookPreLlm(input: GovernanceHookRequest, options?: AgentDbRequestOptions): Promise<GovernanceHookResult> {
    return this.request('POST', '/v1/governance/hooks/pre-llm', input, 'client', options);
  }

  async governanceHookPostLlm(input: GovernanceHookRequest, options?: AgentDbRequestOptions): Promise<GovernanceHookResult> {
    return this.request('POST', '/v1/governance/hooks/post-llm', input, 'client', options);
  }

  async governanceHookPreTool(input: GovernanceHookRequest, options?: AgentDbRequestOptions): Promise<GovernanceHookResult> {
    return this.request('POST', '/v1/governance/hooks/pre-tool', input, 'client', options);
  }

  async governanceHookPostTool(input: GovernanceHookRequest, options?: AgentDbRequestOptions): Promise<GovernanceHookResult> {
    return this.request('POST', '/v1/governance/hooks/post-tool', input, 'client', options);
  }

  async recordGovernanceDecision(input: GovernanceDecisionRequest, options?: AgentDbRequestOptions): Promise<GovernanceDecisionResource> {
    return this.request('POST', '/v1/governance/decisions', input, 'client', options);
  }

  async publishBusinessRule(input: PublishBusinessRuleRequest, options?: AgentDbRequestOptions): Promise<BusinessRuleVersionResource> {
    return this.request('POST', '/v1/business-rules/publish', input, 'client', options);
  }

  async bindBusinessRule(input: BindBusinessRuleRequest, options?: AgentDbRequestOptions): Promise<BusinessRuleBindingResource> {
    return this.request('POST', '/v1/business-rules/bind', input, 'client', options);
  }

  async evaluateBusinessRules(input: EvaluateBusinessRulesRequest, options?: AgentDbRequestOptions): Promise<BusinessRuleEvaluation> {
    return this.request('POST', '/v1/business-rules/evaluate', input, 'client', options);
  }

  async getActiveBusinessRules(options?: AgentDbRequestOptions): Promise<ActiveBusinessRules> {
    return this.request('GET', '/v1/business-rules/active', undefined, 'client', options);
  }
}
