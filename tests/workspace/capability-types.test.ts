import type {
  ApiArtifactTransferPort,
  ApiCoreCommandPort,
  CoordinatorArtifactRetentionPort,
  CoordinatorCommandPort,
} from '@agentdb/application';

declare const apiCommands: ApiCoreCommandPort;
declare const coordinatorCommands: CoordinatorCommandPort;
declare const apiArtifacts: ApiArtifactTransferPort;
declare const coordinatorArtifacts: CoordinatorArtifactRetentionPort;
// @ts-expect-error Process-specific command grants are intentionally non-assignable.
const invalidCoordinatorCommands: CoordinatorCommandPort = apiCommands;
// @ts-expect-error Process-specific command grants are intentionally non-assignable.
const invalidApiCommands: ApiCoreCommandPort = coordinatorCommands;
// @ts-expect-error Transfer capability cannot obtain retention deletion authority.
const invalidRetention: CoordinatorArtifactRetentionPort = apiArtifacts;
// @ts-expect-error Retention capability cannot transfer artifact bodies.
const invalidTransfer: ApiArtifactTransferPort = coordinatorArtifacts;
void [invalidCoordinatorCommands, invalidApiCommands, invalidRetention, invalidTransfer];
