import type { ClaimResource as CurrentClaimResource } from '../../../../packages/contracts/src/claim-resource-types.js';
import {
  API_VERSION,
  PRODUCT_VERSION,
  QUEUE_SURFACE,
  SCHEMA_SURFACE,
  SDK_SURFACE,
} from './catalog.js';
export {
  CLAIM_RESOURCE_CONTRACT_VERSION,
  CLAIM_RESOURCE_LIMITS,
  FORBIDDEN_CLAIM_QUEUE_FIELDS,
} from '../../../../packages/contracts/src/claim-resource-types.js';
export type {
  ClaimEffectiveCapability,
  ClaimImmutableRoute,
  ClaimModelSpend,
  ClaimParentShape,
  ClaimResumeState,
  ClaimWorkParents,
} from '../../../../packages/contracts/src/claim-resource-types.js';
export interface ClaimReleaseCompatibility {
  productVersion: typeof PRODUCT_VERSION;
  apiVersion: typeof API_VERSION;
  schemaSurface: typeof SCHEMA_SURFACE;
  queueSurface: typeof QUEUE_SURFACE;
  sdkSurface: typeof SDK_SURFACE;
  claimPayloadVersion: 2;
}
export type ClaimResource = Omit<CurrentClaimResource, 'release'> & {
  release: ClaimReleaseCompatibility;
};
