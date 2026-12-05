import type { Pool } from 'pg';
import type { ApiMessagingPort, RequestIdentity } from '@agentdb/application';
import { CommandError } from '../sql.js';
import { withQueueTransaction, type QueueTransaction } from '../queue-delivery/transaction.js';

export interface AdmissionLimits {
  maxConcurrentAdmissions: number;
  admissionTimeoutMs: number;
}
export function messageTransactions(pool: Pool, limits: AdmissionLimits) {
  if (
    !Number.isSafeInteger(limits.maxConcurrentAdmissions) ||
    limits.maxConcurrentAdmissions < 1 ||
    !Number.isSafeInteger(limits.admissionTimeoutMs) ||
    limits.admissionTimeoutMs < 1 ||
    !(Number(pool.options.connectionTimeoutMillis) > 0)
  ) {
    throw new Error('bounded admission and pool connection timeout required');
  }
  return <T>(identity: RequestIdentity, work: (tx: QueueTransaction) => Promise<T>) =>
    withQueueTransaction(pool, identity, work, { timeoutMs: limits.admissionTimeoutMs });
}
/** Reject excess admissions instead of allocating an unbounded waiter queue. */
export function boundAdmissions<T extends ApiMessagingPort>(api: T, limit: number): T {
  let active = 0;
  const accept = api.accept.bind(api);
  api.accept = async (...args) => {
    if (active >= limit) throw new CommandError('overloaded', 'admission capacity');
    active++;
    try {
      return await accept(...args);
    } finally {
      active--;
    }
  };
  return api;
}
