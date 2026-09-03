export interface HttpOperation {
  method: 'GET' | 'POST' | 'PUT';
  path: string;
  operationId: string;
  request?: string;
  requestContentType?: 'application/octet-stream';
  response: string;
  status: number;
  auth:
    | 'public'
    | 'platformAdmin'
    | 'tenantAdmin'
    | 'client'
    | 'poolWorker'
    | 'attempt'
    | 'providerCallback';
}

export { HTTP_OPERATIONS } from './catalog-operations.js';
export const PRODUCT_VERSION = '0.1.0';
export const API_VERSION = '0.1.0';
export const SDK_MAJOR = 1;
export const SDK_PACKAGE_VERSION = '0.1.0';
export const SDK_SURFACE = '1/0.1.0';
export const SCHEMA_SURFACE = '000067__coordinator_scheduler_commands';
export const QUEUE_SURFACE = '12.27.0/37';
