export interface HttpOperation {
  method: 'GET' | 'POST' | 'PUT';
  path: string;
  operationId: string;
  request?: string;
  requestContentType?: 'application/octet-stream';
  response: string;
  responseContentType?: 'application/octet-stream';
  status: number;
  /** An additional successful status with no response body. */
  emptyStatus?: 204;
  auth:
    | 'public'
    | 'platformAdmin'
    | 'tenantAdmin'
    | 'client'
    /** A client OIDC bearer, or the pool-worker bearer plus `X-AgentDb-Attempt-Token`. */
    | 'clientOrAttempt'
    | 'poolWorker'
    | 'attempt'
    | 'providerCallback'
    | 'providerDispatch';
}

export { HTTP_OPERATIONS } from './catalog-operations.js';
export const PRODUCT_VERSION = '0.1.0';
export const API_VERSION = '0.1.0';
export const SDK_MAJOR = 1;
export const SDK_PACKAGE_VERSION = '0.1.12';
export const SDK_SURFACE = '1/0.1.12';
export const SCHEMA_SURFACE = '20261223000200__worker_wait_and_successor_evidence';
export const QUEUE_SURFACE = '12.27.0/37';
